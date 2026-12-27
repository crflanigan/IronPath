/**
 * IronPath service worker.
 *
 * Two rules drive everything here:
 *
 * 1. The app must work with no signal. Someone in a basement gym needs the
 *    shell, the logging UI, and the exercise pictures to be there.
 * 2. A deployed update must actually reach people, without ever interrupting
 *    a workout in progress.
 *
 * Those pull in opposite directions, so the strategy splits by request type:
 * opening the app is answered from the cache at once and checked against the
 * network in the background, so a deploy lands on the next start; everything
 * else is served cache-first (hashed bundles and pictures never change in place,
 * so the cache is both correct and faster).
 *
 * Deliberately absent: `skipWaiting()` during install, and any automatic
 * `location.reload()`. A worker that takes over mid-session can leave the
 * running page asking for chunks that no longer exist, and the reload that
 * used to follow would discard anything not yet written by the 2s autosave.
 * The new worker waits, then takes over on the next cold start.
 */

const CACHE_VERSION = 'v3-ironpath';
const CACHE_NAME = `ironpath-${CACHE_VERSION}`;
const APP_SHELL = '/index.html';

/**
 * Match on URL alone, ignoring `Vary`.
 *
 * Static hosts commonly answer with `Vary: Origin` on assets. Precaching runs
 * from this worker, whose requests carry no `Origin` header, while the page
 * requests its own bundles via `<script crossorigin>` and `<link crossorigin>`,
 * which do. Honouring `Vary` therefore misses every precached bundle, and the
 * app boots fine online and then fails to start the first time it is opened
 * without signal. These are content-hashed, immutable files — a URL match is
 * exactly the right identity for them.
 */
const MATCH_OPTIONS = { ignoreVary: true };

// Without these there is no offline app, so a failure here should fail the
// install rather than leave a half-populated cache behind.
const CORE_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/favicon-32x32.png',
  '/icon-180x180.png',
  '/icon-192x192.png',
  '/icon-512x512.png',
];

// Exercise pictures. Precached because the moment you need one is standing in
// front of a machine you don't recognise, with no signal. Cached individually
// and tolerantly below: one missing picture must not cost you the entire
// offline app.
//
// Kept in step with both directories by a unit test, so adding a picture
// without listing it here fails CI rather than silently shipping it
// un-precached.
const EXERCISE_IMAGES = [
  '/exercise-images/close-grip-pulldown.jpg',
  '/exercise-images/high-pulley-kick-back.jpg',
  '/exercise-images/low-pulley-1-arm-curl.jpg',
  '/exercise-images/placeholder.svg',
  '/exercise-images/preacher-curl.jpg',
  '/exercise-images/standing-calf-raise.jpg',
  '/exercise-images/standing-wrist-curl-with-extension.jpg',
  '/exercise-images/v-bar-pushdown.jpg',
];

// Each loop is a video and a still, in light and in dark.
const EXERCISE_LOOPS = [
  '1-arm-curl-with-twist',
  '45-degree-leg-press',
  'abductor',
  'adductor',
  'adjustable-cable-crossover',
  'bar-curl',
  'bent-over-rear-deltoid',
  'body-squat',
  'cable-front-deltoid-raise',
  'crunch',
  'glute-machine',
  'jack-knife',
  'kick-back',
  'lateral-raise',
  'lateral-raise-machine',
  'low-pulley-straight-bar-curl',
  'pec-fly',
  'push-up',
  'reverse-crunch',
  'seated-back-extension',
  'seated-calf-raise',
  'seated-chest-press',
  'seated-dip',
  'seated-lateral-raise',
  'seated-leg-curl',
  'seated-leg-extension',
  'seated-leg-press',
  'seated-row',
  'seated-shoulder-press',
  'seated-shrug',
  'standing-1-leg-calf-raise',
  'standing-barbell-shrug',
  'standing-shrug',
  'straight-bar-pushdown',
  'wide-grip-pulldown',
].flatMap(name =>
  ['light', 'dark'].flatMap(theme => [
    `/exercise-loops/${name}-${theme}.webp`,
    `/exercise-loops/${name}-${theme}.mp4`,
  ])
);

const PICTURES = EXERCISE_IMAGES.concat(EXERCISE_LOOPS);

/**
 * Cache the content-hashed bundles this build actually references.
 *
 * Their filenames change every build, so they cannot be listed statically.
 * They also cannot be left to be cached on demand: the page that triggers the
 * very first install fetches its own bundles *before* this worker controls
 * anything, so those requests never pass through `fetch` above and nothing
 * would be cached. The app would look fine until the first time it was opened
 * without signal, and then fail to boot.
 *
 * Reading the shell out of the cache avoids a second trip to the network.
 */
async function precacheBuildAssets(cache) {
  const shell = await cache.match(APP_SHELL, MATCH_OPTIONS);
  if (!shell) return;

  const urls = assetsIn(await shell.text());
  await Promise.allSettled(urls.map(url => cache.add(url)));
}

/** The content-hashed bundles a page references, as paths. */
function assetsIn(html) {
  return Array.from(html.matchAll(/(?:src|href)="(\/assets\/[^"]+)"/g), match => match[1]);
}

self.addEventListener('install', event => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await cache.addAll(CORE_ASSETS);
      await precacheBuildAssets(cache);
      // allSettled, not all: a single 404 here must not fail the install.
      await Promise.allSettled(PICTURES.map(url => cache.add(url)));
    })()
  );
  // No skipWaiting — see the note at the top of this file.
});

self.addEventListener('activate', event => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names.filter(name => name !== CACHE_NAME).map(name => caches.delete(name))
      );
      await dropOldPictures();
      await self.clients.claim();
    })()
  );
});

/**
 * Pictures this version no longer has would otherwise stay on the phone for
 * good: the cache keeps its name from one version to the next.
 */
async function dropOldPictures() {
  const cache = await caches.open(CACHE_NAME);
  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (/^\/exercise-(images|loops)\//.test(path) && !PICTURES.includes(path)) {
      await cache.delete(request);
    }
  }
}

/**
 * Let a page promote a waiting worker.
 *
 * Nothing in the current index.html sends this. It exists so clients still
 * running the *previous* registration script — which posts SKIP_WAITING on
 * `updatefound` — can activate this worker immediately, instead of being
 * stranded on the old cache-first worker until every tab is closed. Without
 * it, the fix for "updates never arrive" could not itself arrive. It also
 * leaves room for an explicit "update now" control later.
 */
self.addEventListener('message', event => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', event => {
  const { request } = event;

  if (request.method !== 'GET') return;

  // Leave cross-origin requests alone entirely.
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === 'navigate') {
    event.respondWith(openApp(event));
    return;
  }

  event.respondWith(cacheFirst(request));
});

/**
 * Opening the app: the copy on the phone, at once; the network, for next time.
 *
 * This used to go to the network first and wait for it, with no time limit,
 * before showing anything. Fine on good signal and fine with none, since a
 * dead network fails fast, but a weak one, a gym's usual, held a cold start
 * on a black screen for as long as the page took to arrive: seconds. Measured
 * with the page request held back three seconds, the app took 3.1s to appear;
 * answered from here, it takes about 0.1s whatever the network is doing.
 *
 * The network is still asked every time, in the background, and the answer
 * becomes the cached page for the next start (see keepAsShell). A deploy
 * therefore lands one start later than it used to, but it still lands, which
 * is what the network-first rule was protecting: a cache that is never
 * refreshed pins the app to whichever build was installed first.
 */
async function openApp(event) {
  const cache = await caches.open(CACHE_NAME);
  const cached =
    (await cache.match(APP_SHELL, MATCH_OPTIONS)) ||
    (await cache.match('/', MATCH_OPTIONS));

  const network = fetch(event.request);
  // Registered before anything reads the response, so the copy is taken
  // before the page is handed the body.
  const refresh = network.then(response => keepAsShell(cache, response.clone())).catch(() => {});
  event.waitUntil(refresh);

  if (cached) return cached;

  // Nothing cached yet (a first visit, or storage cleared): the network is
  // all there is.
  try {
    return await network;
  } catch {
    return Response.error();
  }
}

/**
 * Keep a freshly fetched page as the one the next start opens.
 *
 * Only once every bundle it references is cached too: a page whose scripts
 * are not on the phone cannot start without signal, and the next start may
 * have none. If any of them cannot be fetched, the current page stays, and the
 * next start tries again.
 *
 * Every route is the same document, so it is kept once, under the shell key.
 * Bundles that neither this page nor the one it replaces refer to are then
 * deleted, so the cache does not grow by a build with every deploy. The page
 * being replaced keeps its bundles because it may be the one still running.
 */
async function keepAsShell(cache, response) {
  if (!response || !response.ok || response.type !== 'basic') return;

  const html = await response.clone().text();
  const needed = assetsIn(html);
  const missing = [];
  for (const url of needed) {
    if (!(await cache.match(url, MATCH_OPTIONS))) missing.push(url);
  }
  // All or nothing: addAll stores none of them if any one fails.
  await cache.addAll(missing);

  const previous = await cache.match(APP_SHELL, MATCH_OPTIONS);
  const keep = new Set(needed.concat(previous ? assetsIn(await previous.text()) : []));

  await cache.put(APP_SHELL, response);

  for (const request of await cache.keys()) {
    const path = new URL(request.url).pathname;
    if (path.startsWith('/assets/') && !keep.has(path)) await cache.delete(request);
  }
}

/** Everything else: hashed bundles, icons and pictures never change in place. */
async function cacheFirst(request) {
  const cache = await caches.open(CACHE_NAME);
  const cached = await cache.match(request, MATCH_OPTIONS);
  if (cached) return cached;

  try {
    const response = await fetch(request);
    if (response && response.ok && response.type === 'basic') {
      cache.put(request, response.clone());
    }
    return response;
  } catch {
    return Response.error();
  }
}
