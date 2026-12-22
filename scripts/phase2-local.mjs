/** Disposable real Workers for the Phase 2 integration checks. No production configuration. */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { access, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { localApi } from './phase2-api.mjs';
import { browserWorkerEntry } from './phase2-browser-entry.mjs';
import { SERVICES, audience } from '../app/js/services.js';

/** Launch only owned process groups; an occupied port never causes another server to stop. */
export async function startPhase2Stack({ repos, base, browserOrigins = false }) {
  const children = [];
  const cleanups = new Set();
  const secrets = new Set();
  const state = await mkdtemp(join(tmpdir(), 'p2pmfa-phase2-'));
  let closing;
  const close = () => closing ||= (async () => {
    await Promise.allSettled([...cleanups].map(cleanup => cleanup()));
    for (const child of children) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* Already exited. */ }
    }
    const exists = pid => { try { process.kill(-pid, 0); return true; } catch { return false; } };
    const deadline = Date.now() + 3000;
    while (children.some(child => exists(child.pid)) && Date.now() < deadline) await new Promise(resolve => setTimeout(resolve, 100));
    for (const child of children) {
      try { process.kill(-child.pid, 'SIGKILL'); } catch { /* Already exited. */ }
    }
    await rm(state, { recursive: true, force: true });
  })();
  const signals = ['SIGINT', 'SIGTERM', 'SIGHUP'];
  const interrupted = () => { void close().then(() => process.exit(130)); };
  signals.forEach(signal => process.on(signal, interrupted));
  const dispose = async () => { await close(); signals.forEach(signal => process.off(signal, interrupted)); };
  try {
    for (let offset = 0; offset < 10; offset++) {
      for (const host of ['127.0.0.1', '::1']) {
        const server = createServer();
        try {
          await new Promise((resolve, reject) => { server.once('error', reject); server.listen({ port: base + offset, host, exclusive: true }, resolve); });
        } catch (error) {
          if (error.code === 'EADDRINUSE') throw new Error(`Port ${base + offset} is occupied. Choose another --port-base; existing processes are left running.`);
          throw new Error(`Cannot listen on ${host}:${base + offset} (${error.code}). Local integration needs permission to open loopback ports.`);
        }
        finally { if (server.listening) await new Promise(resolve => server.close(resolve)); }
      }
    }
    const envFile = join(state, 'empty.env');
    await writeFile(envFile, '', { mode: 0o600 });
    const env = {
      PATH: process.env.PATH, HOME: process.env.HOME, TMPDIR: tmpdir(), CI: '1',
      WRANGLER_SEND_METRICS: 'false', WRANGLER_REGISTRY_PATH: join(state, 'registry'),
      WRANGLER_LOG_PATH: join(state, 'wrangler.log'), XDG_CONFIG_HOME: join(state, 'config'),
      CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false', CLOUDFLARE_INCLUDE_PROCESS_ENV: 'false',
    };
    const command = async (cwd, args, environmentFile = envFile) => {
      const bin = join(cwd, 'node_modules/.bin/wrangler');
      await access(bin);
      // Only the explicit generated file may supply a local verifier secret.
      const childEnv = environmentFile === envFile ? env : { ...env, CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'true' };
      const child = spawn(bin, [...args, '--env-file', environmentFile], { cwd, env: childEnv, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
      children.push(child);
      // Local launch diagnostics only; responses and credentials are never logged here.
      let log = '';
      child.stdout.on('data', data => { log = (log + data).slice(-16000); });
      child.stderr.on('data', data => { log = (log + data).slice(-16000); });
      child.on('error', () => {});
      return { child, log: () => {
        let redacted = log;
        for (const secret of secrets) redacted = redacted.replaceAll(secret, '[redacted]');
        return redacted;
      } };
    };
    const origin = offset => `http://localhost:${base + offset}`;
    const sites = { dba: origin(0), hashbin: origin(1), cronly: origin(2), subetha: origin(3), tally: origin(8) };
    const mapping = JSON.stringify({ [audience('hashbin')]: sites.hashbin, [audience('cronly')]: sites.cronly, [audience('subetha')]: sites.subetha });
    const workers = {};
    const start = async (name, cwd, config, offset, vars, environmentFile, entry) => {
      const task = await command(cwd, ['dev', ...(entry ? [entry] : []), '--config', config, '--local', '--port', String(base + offset), '--inspector-port', String(offset === 8 ? base + 9 : base + offset + 4), '--persist-to', join(state, name),
        ...Object.entries(vars).flatMap(([key, value]) => ['--var', `${key}:${value}`])], environmentFile);
      workers[name] = task;
      const health = name === 'subetha' ? '/v1/status' : '/health';
      const deadline = Date.now() + 90000;
      while (Date.now() < deadline) {
        if (task.child.exitCode !== null || task.child.signalCode !== null) throw new Error(`${name} exited during startup. Check its local dependencies and config.`);
        try {
          const response = await fetch(`${sites[name]}${health}`, { signal: AbortSignal.timeout(1000) });
          await response.body?.cancel();
          if (response.ok) return;
        } catch { /* Starting. */ }
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      throw new Error(`${name} did not start. Check its local dependencies and config.\n${task.log().replace(/(?:se_|dbak_)[A-Za-z0-9_-]+/g, '[redacted]')}`);
    };
    // Values reach a Worker through a mode-0600 file, never process arguments or output.
    const secretFile = async (name, values) => {
      Object.values(values).forEach(value => secrets.add(value));
      const path = join(state, `${name}.env`);
      await writeFile(path, Object.entries(values).map(([key, value]) => `${key}=${JSON.stringify(value)}\n`).join(''), { mode: 0o600 });
      return path;
    };
    // tally holds the play money. Each service meters against it with a key issued for this launch.
    const operatorKey = crypto.randomUUID();
    await start('tally', repos.tally, 'wrangler.local.toml', 8, { APP_ORIGIN: sites.tally, DBA_ISSUER: sites.dba }, await secretFile('tally', { OPERATOR_KEY: operatorKey }));
    const tallyKeys = {};
    for (const id of ['dba', 'hashbin', 'cronly', 'subetha']) {
      const response = await fetch(`${sites.tally}/v1/admin/services`, {
        method: 'POST', headers: { Authorization: 'LocalDev local-operator', 'X-Operator-Key': operatorKey, 'Content-Type': 'application/json', 'Idempotency-Key': `register-${id}` },
        body: JSON.stringify({ id, name: id }), signal: AbortSignal.timeout(15000),
      });
      const { service_key: key } = await response.json();
      if (!response.ok || !key) throw new Error(`Local tally did not register ${id} (${response.status})`);
      tallyKeys[id] = { TALLY_KEY: key };
    }
    const tallyOrigin = { TALLY_ORIGIN: sites.tally };
    const dbaEntry = browserOrigins ? await browserWorkerEntry(state, 'dba', join(repos.dba, 'src/index.js'), SERVICES.dba) : null;
    await start('dba', repos.dba, 'wrangler.local.toml', 0, { APP_ORIGIN: sites.dba, ISSUER: sites.dba, STATUS_ORIGIN: `${sites.dba}/status`, JOINED_STUBS: 'false', LOCAL_JOINED_ORIGINS: mapping, ...tallyOrigin }, await secretFile('dba', tallyKeys.dba), dbaEntry);
    const api = localApi(sites);
    await api('dba', '/api/v1/dev/deposit', { method: 'POST', auth: 'LocalDev operator', body: { amount_microdollars: 5000000 } });
    const verifierKey = await api('dba', '/api/v1/keys', { method: 'POST', auth: 'LocalDev operator', body: { name: 'Disposable HashBin online verifier', scopes: ['authorize'] } });
    const hashbinEnv = await secretFile('hashbin', { DBA_API_KEY: verifierKey.secret, DOWNLOAD_TOKEN_SECRET: crypto.randomUUID(), OAUTH_SIGNING_KEY: crypto.randomUUID(), ...tallyKeys.hashbin });
    const hashbinEntry = browserOrigins ? await browserWorkerEntry(state, 'hashbin', join(repos.hashbin, 'src/index.js'), SERVICES.hashbin) : null;
    await start('hashbin', repos.hashbin, 'wrangler.local.toml', 1, { DBA_ISSUER: sites.dba, CONTENT_DOMAIN: sites.hashbin, LOG_LEVEL: 'warn', ...tallyOrigin }, hashbinEnv, hashbinEntry);
    await start('cronly', repos.cronly, 'wrangler.local.toml', 2, { DBA_ISSUER: sites.dba, APP_ORIGIN: sites.cronly, LOCAL_JOINED_ORIGINS: mapping, ...tallyOrigin }, await secretFile('cronly', tallyKeys.cronly));
    const sub = join(repos.subetha, 'workers/api');
    const migration = await command(sub, ['d1', 'migrations', 'apply', 'DB', '--config', 'wrangler.jsonc', '--local', '--persist-to', join(state, 'subetha')]);
    const migrationCode = await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('SubEtha migrations timed out')), 60000);
      migration.child.once('error', error => { clearTimeout(timer); reject(error); });
      migration.child.once('exit', code => { clearTimeout(timer); resolve(code); });
    });
    if (migrationCode !== 0) throw new Error('SubEtha migrations failed. Check its local dependencies.');
    const subethaEntry = browserOrigins ? await browserWorkerEntry(state, 'subetha', join(sub, 'src/index.ts'), SERVICES.subetha) : null;
    await start('subetha', sub, 'wrangler.jsonc', 3, { DBA_ISSUER: sites.dba, ...(browserOrigins ? { DBA_STATUS_TTL: '0' } : {}), BASE_URL: sites.subetha, DEV_BOOTSTRAP_SECRET: 'phase2-local-only', ...tallyOrigin }, await secretFile('subetha', tallyKeys.subetha), subethaEntry);
    console.log('Started five real local Workers with isolated state and no production environment files.');
    return { sites, close: dispose, ownCleanup: cleanup => cleanups.add(cleanup) };
  } catch (error) { await dispose(); throw error; }
}
