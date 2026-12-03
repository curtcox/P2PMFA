import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./build-release.py', import.meta.url));
const dirs = [];
function fixture(format) {
  const cwd = mkdtempSync(join(tmpdir(), 'p2pmfa-release-'));
  dirs.push(cwd);
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  git('init', '-q', `--object-format=${format}`);
  git('config', 'user.name', 'Release test');
  git('config', 'user.email', 'release@example.invalid');
  const files = {
    'app/.assetsignore': '# Not published\n*.test.js\n', 'site/.assetsignore': '*.test.js\n',
    'app/index.html': '<h1>Local app</h1>', 'site/index.html': '<h1>Public site</h1>',
    'app/sw.js': '// offline', 'app/js/secret.test.js': 'never publish test fixtures',
    'workers/redirect/index.js': '// redirect', 'workers/redirect/index.test.js': '// tests',
    'spec/protocol.md': 'protocol', 'disclosures/id-app.json': '{}',
    'LICENSE': 'MIT', 'package.json': '{}', 'package-lock.json': '{}',
    'wrangler.app.toml': 'app config', 'wrangler.site.toml': 'site config', 'wrangler.redirect.toml': 'redirect config',
    'private-owner-notes.txt': 'never publish', '.env': 'never publish credentials',
  };
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(join(cwd, path, '..'), { recursive: true });
    writeFileSync(join(cwd, path), text);
  }
  const commit = () => { git('add', '.'); git('commit', '-qm', 'fixture'); return git('rev-parse', 'HEAD'); };
  const sha = commit();
  const run = (...args) => execFileSync('python3', [script, ...args], { cwd, stdio: ['ignore', 'pipe', 'pipe'] }).toString();
  return { cwd, run, git, commit, sha, read: (name) => readFileSync(join(cwd, 'dist/release', name)) };
}

afterEach(() => dirs.splice(0).forEach((dir) => rmSync(dir, { recursive: true, force: true })));

describe('reproducible release', () => {
  for (const format of ['sha1', 'sha256']) {
    it(`rebuilds identical bytes from committed ${format} objects despite dirty or private files`, () => {
      const f = fixture(format);
      f.run();
      const first = f.read('p2pmfa-release.tar');
      const archivedFiles = execFileSync('tar', ['-tf', 'dist/release/p2pmfa-release.tar'], { cwd: f.cwd, encoding: 'utf8' }).trim().split('\n');
      expect(archivedFiles.some((path) => /secret|private|\.env|\.test\.js/.test(path))).toBe(false);
      expect(execFileSync('tar', ['-xOf', 'dist/release/p2pmfa-release.tar', 'app/index.html'], { cwd: f.cwd, encoding: 'utf8' })).toBe('<h1>Local app</h1>');
      const manifest = JSON.parse(f.read('manifest.json'));
      expect(manifest.source.commit).toBe(f.sha);
      expect(manifest.source.object_format).toBe(format);
      expect(manifest.files.map((file) => file.path)).not.toEqual(expect.arrayContaining(['.env', 'private-owner-notes.txt', 'app/.assetsignore', 'app/js/secret.test.js', 'workers/redirect/index.test.js']));
      expect(manifest.files).toContainEqual(expect.objectContaining({ path: 'app/index.html', bytes: 18 }));
      writeFileSync(join(f.cwd, 'app/index.html'), 'uncommitted change');
      writeFileSync(join(f.cwd, 'app/local-secret.txt'), 'untracked secret');
      f.run('--out', 'second');
      expect(readFileSync(join(f.cwd, 'second/p2pmfa-release.tar'))).toEqual(first);
      expect(f.run('--verify', 'dist/release/p2pmfa-release.tar')).toContain('Verified every archive byte');
      first[600] ^= 1;
      writeFileSync(join(f.cwd, 'tampered.tar'), first);
      expect(() => f.run('--verify', 'tampered.tar')).toThrow();
      // A caller must supply the expected commit; an archive cannot choose its own source.
      f.git('add', 'app/index.html');
      f.git('commit', '-qm', 'new committed app');
      expect(() => f.run('--verify', 'dist/release/p2pmfa-release.tar')).toThrow();
      expect(f.run('--commit', f.sha, '--verify', 'dist/release/p2pmfa-release.tar')).toContain('Verified every archive byte');
    });
  }

  it('refuses changed deployment exclusions and symbolic links', () => {
    const f = fixture('sha256');
    writeFileSync(join(f.cwd, 'app/.assetsignore'), '*.test.js\nprivate/*\n');
    f.commit();
    expect(() => f.run()).toThrow();
    writeFileSync(join(f.cwd, 'app/.assetsignore'), '*.test.js\n');
    symlinkSync('../../.env', join(f.cwd, 'app/leak'));
    f.commit();
    expect(() => f.run()).toThrow();
  });
});
