/** A small in-memory stand-in for the Twilio Functions runtime, REST client and Sync. */
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const asset = (name) => fileURLToPath(new URL(`../assets/${name}`, import.meta.url));

export function installRuntime() {
  globalThis.Runtime = {
    getAssets: () => ({
      '/red-flags.js': { path: asset('red-flags.private.js') },
      '/guard.js': { path: asset('guard.private.js') },
      '/runtime.js': { path: asset('runtime.private.js') },
    }),
  };
  globalThis.Twilio = {
    Response: class {
      constructor() { this.status = 200; this.headers = {}; this.body = ''; }
      setStatusCode(s) { this.status = s; }
      appendHeader(k, v) { this.headers[k] = v; }
      setBody(b) { this.body = b; }
    },
  };
}

export const loadFunction = (name) => require(fileURLToPath(new URL(`../functions/${name}.js`, import.meta.url))).handler;

export function fakeClient() {
  const docs = new Map();
  const lists = new Map();
  const log = [];
  let sidCounter = 0;
  const conferences = new Map();
  const preconditionFailed = () => Object.assign(new Error('revision mismatch'), { status: 412 });
  const notFound = () => Object.assign(new Error('not found'), { status: 404 });

  const documentsFn = (name) => ({
    fetch: async () => {
      if (!docs.has(name)) throw notFound();
      return { ...docs.get(name), data: structuredClone(docs.get(name).data) };
    },
    update: async ({ data, ifMatch }) => {
      if (!docs.has(name)) throw notFound();
      const doc = docs.get(name);
      if (ifMatch && ifMatch !== doc.revision) throw preconditionFailed();
      docs.set(name, { data: structuredClone(data), revision: String(Number(doc.revision) + 1), ttl: doc.ttl });
      return docs.get(name);
    },
  });
  documentsFn.create = async ({ uniqueName, data, ttl }) => {
    if (docs.has(uniqueName)) throw Object.assign(new Error('exists'), { status: 409 });
    docs.set(uniqueName, { data: structuredClone(data), revision: '0', ttl });
    return docs.get(uniqueName);
  };
  const syncListsFn = (name) => ({
    syncListItems: {
      create: async ({ data, ttl }) => {
        if (!lists.has(name)) throw notFound();
        lists.get(name).push({ data: structuredClone(data), ttl });
      },
      list: async () => (lists.get(name) || []).map((x) => ({ data: x.data })),
    },
  });
  syncListsFn.create = async ({ uniqueName, ttl }) => { lists.set(uniqueName, []); return { uniqueName, ttl }; };

  const callsFn = (sid) => ({ update: async (params) => { log.push(['call.update', sid, params]); return {}; } });
  callsFn.create = async (params) => {
    const sid = `CA${String(++sidCounter).padStart(32, '0')}`;
    log.push(['call.create', sid, params]);
    return { sid };
  };
  const conferencesFn = (sid) => ({
    participants: (callSid) => ({ update: async (params) => { log.push(['participant.update', sid, callSid, params]); return {}; } }),
  });
  conferencesFn.list = async ({ friendlyName }) => (conferences.has(friendlyName) ? [{ sid: conferences.get(friendlyName) }] : []);

  const client = {
    sync: { v1: { services: () => ({ documents: documentsFn, syncLists: syncListsFn }) } },
    calls: callsFn,
    conferences: conferencesFn,
  };
  return { client, docs, lists, log, conferences };
}

export const SYNC = `IS${'a'.repeat(32)}`;
export const PARENT = `CA${'b'.repeat(32)}`;

export function contextFor(client, env = {}) {
  return {
    DOMAIN_NAME: 'guard-1234.twil.io',
    OWNER_NUMBER: '+12025550123',
    OWNER_NAME: 'Grandma',
    ALLOW_LIST: '+12025550188=Sam',
    CIRCLE_NUMBERS: '+12025550177',
    SYNC_SERVICE_SID: SYNC,
    EXPORT_TOKEN: 'x'.repeat(40),
    ...env,
    getTwilioClient: () => client,
  };
}

/** Calls a Function handler and resolves with what it passed to callback. */
export function invoke(handler, context, event) {
  return new Promise((resolve, reject) => {
    Promise.resolve(handler(context, event, (err, res) => (err ? reject(err) : resolve(res)))).catch(reject);
  });
}
