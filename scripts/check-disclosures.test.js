import { describe, expect, it } from 'vitest';
import { check, connectHosts, scan } from './check-disclosures.mjs';

const statement = (extra = {}) => ({ feature: 'f', title: 't', files: ['app/'], summary: 'Nothing leaves.', shown_on: 'app/index.html', sends: [{ what: 'Nothing' }], network: [], ...extra });

describe('check-disclosures', () => {
  it('finds network APIs and remote resources', () => {
    expect(scan('a.js', 'await fetch("/x"); new WebSocket(u)').map((f) => f.api)).toEqual(['fetch', 'WebSocket']);
    expect(scan('a.html', '<script src="https://cdn.example/x.js"></script><a href="https://ok.example">')).toEqual([{ api: '<script src>', target: 'cdn.example' }]);
    expect(scan('a.html', '<script>navigator.sendBeacon("/x")</script>').map((f) => f.api)).toEqual(['sendBeacon']);
    expect(scan('a.css', 'fetch(')).toEqual([]);
    expect(scan('a.js', 'const C = scope.webkitSpeechRecognition;').map((f) => f.api)).toEqual(['SpeechRecognition']);
    expect(scan('a.js', '{ "api": "SpeechRecognition" }')).toEqual([]);
  });

  it('passes declared uses and fails undeclared ones', () => {
    const files = new Map([['app/index.html', '<p>Nothing leaves.</p>'], ['app/sw.js', 'fetch(e.request)']]);
    expect(check(files, [statement()])).toEqual(['app/sw.js uses fetch but no statement in disclosures/ declares it']);
    expect(check(files, [statement({ network: [{ file: 'app/sw.js', api: 'fetch', target: 'same-origin' }] })])).toEqual([]);
  });

  it('flags stale entries, uncovered files, missing summaries and connect-src hosts', () => {
    const files = new Map([['app/index.html', '<p>Other</p>'], ['other/x.js', ''], ['app/_headers', "Content-Security-Policy: connect-src 'self' api.example"]]);
    const problems = check(files, [statement({ network: [{ file: 'app/gone.js', api: 'fetch', target: 'same-origin' }] })]);
    expect(problems.join('\n')).toMatch(/other\/x.js is not covered/);
    expect(problems.join('\n')).toMatch(/no longer does/);
    expect(problems.join('\n')).toMatch(/word for word/);
    expect(problems.join('\n')).toMatch(/connect-src api.example/);
    expect(connectHosts("connect-src 'none'; img-src 'self'")).toEqual([]);
  });

  it('supports multiple declared destinations in a shared transport', () => {
    const files = new Map([['app/index.html', '<p>Nothing leaves.</p>'], ['app/http.js', 'fetch(url)']]);
    const network = ['first.example', 'second.example'].map(target => ({ file: 'app/http.js', api: 'fetch', target }));
    expect(check(files, [statement({ network })])).toEqual([]);
  });
});
