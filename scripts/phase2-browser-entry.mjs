/** Disposable local ingress: preserve the URL signed by an unmodified browser frame. */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function browserWorkerEntry(directory, name, source, origin) {
  const origins = { dba: 'https://devicebasedauth.org', subetha: 'https://subetha.us', hashbin: 'https://hashbin.org' };
  if (!Object.hasOwn(origins, name) || origin !== origins[name]) throw new Error('Invalid browser Worker origin');
  const path = join(directory, `${name}-browser-entry.mjs`);
  await writeFile(path, `import worker from ${JSON.stringify(source)};
export * from ${JSON.stringify(source)};
export default { ...worker, fetch(request, env, context) {
  const origin = request.headers.get('X-P2PMFA-Browser-Origin');
  if (origin !== null) {
    if (env.ENVIRONMENT !== 'local' || origin !== ${JSON.stringify(origin)}) return new Response('Invalid local browser origin', { status: 400 });
    const url = new URL(request.url), target = new URL(origin);
    url.protocol = target.protocol; url.hostname = target.hostname; url.port = target.port;
    const headers = new Headers(request.headers); headers.delete('X-P2PMFA-Browser-Origin');
    request = new Request(url, new Request(request, { headers }));
  }
  return worker.fetch(request, env, context);
} };
`);
  return path;
}
