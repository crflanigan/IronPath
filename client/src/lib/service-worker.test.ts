import { describe, expect, it, vi, beforeEach } from 'vitest';
import SW_SRC from '../../public/sw.js?raw';

// Enumerated through Vite rather than `fs` so the lookup does not depend on
// the working directory the runner happens to start in.
const PICTURE_MODULES = import.meta.glob('../../public/exercise-{images,loops}/*', { eager: false });

/**
 * The service worker is plain script served as-is, so it is exercised here by
 * evaluating it against a stand-in `self` and Cache API and then invoking the
 * handlers it registers. That is enough to pin the caching strategy; the
 * browser-level behaviour (no self-reload, genuinely working offline) is
 * covered by e2e/offline.spec.ts.
 */

const SHELL_HTML =
  '<!doctype html><html><head>' +
  '<link rel="stylesheet" crossorigin href="/assets/index-ABC123.css">' +
  '</head><body><div id="root"></div>' +
  '<script type="module" crossorigin src="/assets/index-XYZ789.js"></script>' +
  '</body></html>';

/** Later builds, as a deploy would serve them. */
const NEXT_HTML = SHELL_HTML.replace('ABC123', 'NEXT11').replace('XYZ789', 'NEXT22');
const LATER_HTML = SHELL_HTML.replace('ABC123', 'LATER1').replace('XYZ789', 'LATER3');

type StoredResponse = {
  url: string;
  ok: boolean;
  type: string;
  clone: () => StoredResponse;
  text: () => Promise<string>;
};

function makeResponse(url: string, body = '', ok = true): StoredResponse {
  const response: StoredResponse = {
    url,
    ok,
    type: 'basic',
    clone: () => makeResponse(url, body, ok),
    text: async () => body,
  };
  return response;
}

const ORIGIN = 'https://ironpath.app';

/**
 * The real Cache API keys entries by fully-resolved URL, so `cache.add('/')`
 * and a request for `https://host/` are the same entry. Modelling that matters
 * here: a fake that keys on the literal string would report a cache miss where
 * the browser reports a hit, and a cache-first worker would look like a
 * network-first one.
 */
const cacheKey = (key: string | { url: string }) =>
  new URL(typeof key === 'string' ? key : key.url, ORIGIN).href;

function createHarness({ offline = false }: { offline?: boolean } = {}) {
  const store = new Map<string, Map<string, StoredResponse>>();
  const fetched: string[] = [];
  /** What the server answers for a URL, when it is not the default. */
  const pages = new Map<string, string>();
  /** URLs the server fails (not ok), like a bundle missing mid-deploy. */
  const down = new Set<string>();
  /** A signal that connects and then never delivers. */
  const network = { hang: false };

  const fetchImpl = vi.fn(async (request: string | { url: string }) => {
    const url = typeof request === 'string' ? request : request.url;
    fetched.push(url);
    if (offline) throw new Error('offline');
    if (network.hang) return new Promise<StoredResponse>(() => {});
    const full = cacheKey(url);
    if (down.has(full)) return makeResponse(url, '', false);
    if (pages.has(full)) return makeResponse(url, pages.get(full));
    return makeResponse(url, url.endsWith('index.html') || url.endsWith('/') ? SHELL_HTML : 'body');
  });

  function openCache(name: string) {
    if (!store.has(name)) store.set(name, new Map());
    const entries = store.get(name)!;
    // Like the real Cache API, a response that is not ok is a failure, and
    // addAll stores nothing at all if any one of its requests fails.
    return {
      async addAll(urls: string[]) {
        const responses: StoredResponse[] = [];
        for (const url of urls) responses.push(await fetchImpl(url));
        if (responses.some(r => !r.ok)) throw new TypeError('addAll: a request failed');
        urls.forEach((url, i) => entries.set(cacheKey(url), responses[i]));
      },
      async add(url: string) {
        const response = await fetchImpl(url);
        if (!response.ok) throw new TypeError('add: request failed');
        entries.set(cacheKey(url), response);
      },
      async keys() {
        return Array.from(entries.keys(), url => ({ url }));
      },
      async delete(key: string | { url: string }) {
        return entries.delete(cacheKey(key));
      },
      async put(key: string | { url: string }, value: StoredResponse) {
        entries.set(cacheKey(key), value);
      },
      async match(key: string | { url: string }) {
        return entries.get(cacheKey(key));
      },
    };
  }

  const caches = {
    open: vi.fn(async (name: string) => openCache(name)),
    keys: vi.fn(async () => Array.from(store.keys())),
    delete: vi.fn(async (name: string) => store.delete(name)),
    match: vi.fn(async (key: string | { url: string }) => {
      const resolved = cacheKey(key);
      for (const entries of store.values()) {
        if (entries.has(resolved)) return entries.get(resolved);
      }
      return undefined;
    }),
  };

  const handlers: Record<string, (event: unknown) => void> = {};
  const self = {
    addEventListener: (type: string, fn: (event: unknown) => void) => {
      handlers[type] = fn;
    },
    skipWaiting: vi.fn(),
    clients: { claim: vi.fn(async () => {}) },
    location: { origin: 'https://ironpath.app' },
  };

  // eslint-disable-next-line no-new-func
  new Function('self', 'caches', 'fetch', 'console', 'URL', 'Response', SW_SRC)(
    self,
    caches,
    fetchImpl,
    { log: () => {}, error: () => {} },
    URL,
    { error: () => makeResponse('error', '', false) },
  );

  /** Work a fetch event handed to waitUntil, so a test can wait for it. */
  const pending: Promise<unknown>[] = [];
  const settle = async () => {
    while (pending.length) await pending.shift();
  };

  return { handlers, self, caches, store, fetched, fetchImpl, pages, down, network, pending, settle };
}

async function runInstall(h: ReturnType<typeof createHarness>) {
  let waited: Promise<unknown> = Promise.resolve();
  h.handlers.install({ waitUntil: (p: Promise<unknown>) => (waited = p) });
  await waited;
}

async function runActivate(h: ReturnType<typeof createHarness>) {
  let waited: Promise<unknown> = Promise.resolve();
  h.handlers.activate({ waitUntil: (p: Promise<unknown>) => (waited = p) });
  await waited;
}

async function runFetch(
  h: ReturnType<typeof createHarness>,
  request: { method?: string; mode?: string; url: string },
) {
  let responded: Promise<StoredResponse | undefined> | undefined;
  h.handlers.fetch({
    request: { method: 'GET', mode: 'no-cors', ...request },
    respondWith: (p: Promise<StoredResponse | undefined>) => (responded = p),
    waitUntil: (p: Promise<unknown>) => h.pending.push(p),
  });
  return responded ? await responded : undefined;
}

let harness: ReturnType<typeof createHarness>;
beforeEach(() => {
  harness = createHarness();
});

describe('lifecycle', () => {
  it('registers the handlers it needs', () => {
    expect(Object.keys(harness.handlers).sort()).toEqual(
      ['activate', 'fetch', 'install', 'message'].sort(),
    );
  });

  it('does not seize control of open pages during install', async () => {
    await runInstall(harness);
    // skipWaiting here is what let a new worker take over mid-session and,
    // with the old registration script, reload the page out from under you.
    expect(harness.self.skipWaiting).not.toHaveBeenCalled();
  });

  it('still honours an explicit SKIP_WAITING message', () => {
    harness.handlers.message({ data: { type: 'SKIP_WAITING' } });
    expect(harness.self.skipWaiting).toHaveBeenCalled();
  });

  it('ignores unrelated messages', () => {
    harness.handlers.message({ data: { type: 'SOMETHING_ELSE' } });
    harness.handlers.message({});
    expect(harness.self.skipWaiting).not.toHaveBeenCalled();
  });
});

describe('install precaching', () => {
  it('caches the app shell', async () => {
    await harness.caches.open('ironpath-v3-ironpath');
    await runInstall(harness);
    expect(harness.fetched).toContain('/index.html');
    expect(harness.fetched).toContain('/manifest.json');
  });

  it('caches the exercise pictures', async () => {
    await runInstall(harness);
    const images = harness.fetched.filter(url => url.startsWith('/exercise-images/'));
    expect(images).toContain('/exercise-images/placeholder.svg');
    expect(harness.fetched).toContain('/exercise-loops/seated-row-light.mp4');
    expect(harness.fetched).toContain('/exercise-loops/seated-row-dark.webp');
  });

  it('caches the hashed bundles this build references', async () => {
    await runInstall(harness);
    // Discovered by reading the shell, since their names change per build.
    expect(harness.fetched).toContain('/assets/index-XYZ789.js');
    expect(harness.fetched).toContain('/assets/index-ABC123.css');
  });
});

describe('fetch strategy', () => {
  it('opens the app from the cache at once, without waiting for the network', async () => {
    await runInstall(harness);
    // Weak signal: connected, and nothing ever arrives. Waiting on the
    // network here is what held a cold start on a black screen for seconds;
    // if the worker waited, this would never resolve.
    harness.network.hang = true;

    const response = await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });

    expect(await response?.text()).toBe(SHELL_HTML);
  });

  it('still asks the network every time, so a deploy opens on the next start', async () => {
    await runInstall(harness);
    harness.pages.set(`${ORIGIN}/`, NEXT_HTML);

    const first = await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    expect(await first?.text(), 'this start opens what is cached').toBe(SHELL_HTML);
    expect(harness.fetched).toContain(`${ORIGIN}/`);
    await harness.settle();

    const second = await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/history` });
    expect(await second?.text(), 'the next start opens the deploy').toBe(NEXT_HTML);
  });

  it("caches a deploy's bundles before switching to it, so the next start works offline", async () => {
    await runInstall(harness);
    harness.pages.set(`${ORIGIN}/`, NEXT_HTML);
    await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    await harness.settle();

    const cache = await harness.caches.open('ironpath-v3-ironpath');
    expect(await cache.match('/assets/index-NEXT22.js')).toBeDefined();
    expect(await cache.match('/assets/index-NEXT11.css')).toBeDefined();
  });

  it("keeps the current app when a deploy's bundles cannot all be fetched", async () => {
    await runInstall(harness);
    harness.pages.set(`${ORIGIN}/`, NEXT_HTML);
    harness.down.add(`${ORIGIN}/assets/index-NEXT22.js`);

    await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    await harness.settle();

    const next = await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    expect(await next?.text(), 'a page whose script is missing must not become the app').toBe(SHELL_HTML);
  });

  it('drops bundles two deploys old, and keeps the ones the running app may need', async () => {
    await runInstall(harness);
    const cache = await harness.caches.open('ironpath-v3-ironpath');

    harness.pages.set(`${ORIGIN}/`, NEXT_HTML);
    await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    await harness.settle();
    expect(await cache.match('/assets/index-XYZ789.js'), 'the app replaced may still be running').toBeDefined();

    harness.pages.set(`${ORIGIN}/`, LATER_HTML);
    await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    await harness.settle();
    expect(await cache.match('/assets/index-XYZ789.js')).toBeUndefined();
    expect(await cache.match('/assets/index-ABC123.css')).toBeUndefined();
    expect(await cache.match('/assets/index-NEXT22.js')).toBeDefined();
    expect(await cache.match('/assets/index-LATER3.js')).toBeDefined();
  });

  it('goes to the network on a first visit, when nothing is cached yet', async () => {
    const response = await runFetch(harness, { mode: 'navigate', url: `${ORIGIN}/` });
    expect(await response?.text()).toBe(SHELL_HTML);
    expect(harness.fetched).toContain(`${ORIGIN}/`);
  });

  it('falls back to the cached shell when the network is gone', async () => {
    await runInstall(harness);
    const offline = createHarness({ offline: true });
    // Prime the offline harness with an installed cache, then go dark.
    const cache = await offline.caches.open('ironpath-v3-ironpath');
    await cache.put('/index.html', makeResponse('/index.html', SHELL_HTML));

    const response = await runFetch(offline, {
      mode: 'navigate',
      url: 'https://ironpath.app/history',
    });

    expect(await response?.text()).toBe(SHELL_HTML);
  });

  it('serves hashed assets from cache without touching the network', async () => {
    const url = 'https://ironpath.app/assets/index-XYZ789.js';
    const cache = await harness.caches.open('ironpath-v3-ironpath');
    await cache.put(url, makeResponse(url, 'js'));
    harness.fetched.length = 0;

    const response = await runFetch(harness, { url });

    expect(await response?.text()).toBe('js');
    expect(harness.fetched).toHaveLength(0);
  });

  it('leaves cross-origin requests alone', async () => {
    const result = await runFetch(harness, { url: 'https://example.com/tracker.js' });
    expect(result).toBeUndefined();
  });

  it('leaves non-GET requests alone', async () => {
    const result = await runFetch(harness, { method: 'POST', url: 'https://ironpath.app/api' });
    expect(result).toBeUndefined();
  });
});

describe('the precache list stays in step with the repo', () => {
  it('fetches every exercise picture there is, and none there is not', async () => {
    const onDisk = Object.keys(PICTURE_MODULES)
      .map(path => path.replace('../../public', ''))
      .sort();
    await runInstall(harness);
    const fetched = harness.fetched.filter(url => /^\/exercise-/.test(url)).sort();

    expect(onDisk.length).toBeGreaterThan(0);
    expect(fetched).toEqual(onDisk);
  });

  it('drops pictures an earlier version kept, and nothing else', async () => {
    const cache = await harness.caches.open('ironpath-v3-ironpath');
    await cache.add('/exercise-images/seated-row.jpg');
    await runInstall(harness);
    await runActivate(harness);

    expect(await cache.match('/exercise-images/seated-row.jpg')).toBeUndefined();
    expect(await cache.match('/exercise-images/v-bar-pushdown.jpg')).toBeDefined();
    expect(await cache.match('/exercise-loops/seated-row-light.mp4')).toBeDefined();
    expect(await cache.match('/index.html')).toBeDefined();
    expect(await cache.match('/assets/index-XYZ789.js')).toBeDefined();
  });
});
