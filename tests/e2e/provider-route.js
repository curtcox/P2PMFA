/** WebKit lets service-worker requests bypass Playwright routes. Keep invented tokens local. */
let next = 0;
function install({ prefix, binding }) {
  const original = window.fetch;
  window.fetch = async (input, options) => {
    const url = typeof input === 'string' ? new URL(input, location.href).href : input.url;
    if (!url.startsWith(prefix)) return original(input, options);
    const request = new Request(input, options), signal = request.signal;
    signal.throwIfAborted();
    const body = ['GET', 'HEAD'].includes(request.method) ? null : await request.text();
    let abort;
    const stopped = new Promise((_, reject) => { abort = () => reject(new DOMException('Stopped', 'AbortError')); });
    signal.addEventListener('abort', abort, { once: true });
    try {
      signal.throwIfAborted();
      const reply = await Promise.race([window[binding]({ url, method: request.method, headers: Object.fromEntries(request.headers), body }), stopped]);
      signal.throwIfAborted();
      if (reply.error) throw new TypeError('Invented provider request failed');
      return new Response(reply.body, { status: reply.status, headers: reply.headers });
    } finally { signal.removeEventListener('abort', abort); }
  };
}

/** Chromium uses real route interception; WebKit uses the same response fixture over a page binding. */
export async function routeProvider(context, pattern, handler) {
  await context.route(pattern, handler);
  if (context.browser().browserType().name() !== 'webkit') return;
  if (!pattern.endsWith('/**')) throw new Error('Use an exact provider URL prefix');
  const prefix = pattern.slice(0, -2), binding = `providerFixture${++next}`;
  await context.exposeBinding(binding, async (_source, value) => {
    let reply;
    const request = { url: () => value.url, method: () => value.method, headers: () => value.headers,
      postData: () => value.body, postDataJSON: () => JSON.parse(value.body) };
    await handler({ request: () => request,
      async abort() { reply = { error: true }; },
      async fulfill({ status = 200, headers = {}, contentType, body = '' }) {
        reply = { status, headers: { ...headers, ...(contentType ? { 'content-type': contentType } : {}) }, body };
      },
    });
    if (!reply) throw new Error('Provider fixture did not answer');
    return reply;
  });
  const config = { prefix, binding };
  await context.addInitScript(install, config);
  for (const page of context.pages()) await page.evaluate(install, config);
}
