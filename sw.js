/* 수업모아 — 방과후 강사 보드 · Service Worker
 * - 앱 셸(HTML/CSS/JS/아이콘): cache-first (오프라인에서도 즉시 실행)
 * - ./data/*.json: network-first (온라인이면 항상 최신 데이터, 오프라인이면 마지막 캐시로 폴백)
 * 버전을 올리면 이전 캐시는 activate 단계에서 자동 정리됩니다.
 */
const VERSION = 'v1.5.0';
const SHELL_CACHE = 'afterschool-shell-' + VERSION;
const DATA_CACHE = 'afterschool-data-' + VERSION;

const SHELL_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './manifest.json',
  './icon.svg',
  './icon-maskable.svg',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-512.png'
];

// 첫 설치 때 데이터 JSON도 최선 노력(best-effort)으로 미리 캐시해 두어 첫 오프라인 진입도 열리게 한다.
// (온라인이면 이후 network-first가 항상 최신 데이터로 갱신)
const DATA_ASSETS = [
  './data/postings.json',
  './data/schools.json',
  './data/meta.json'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => warmDataCache())
      .then(() => self.skipWaiting())
  );
});

async function warmDataCache() {
  try {
    const cache = await caches.open(DATA_CACHE);
    await Promise.all(DATA_ASSETS.map(async (url) => {
      try {
        const res = await fetch(url, { cache: 'no-store' });
        if (res && res.ok) await cache.put(url, res);
      } catch (err) {
        /* 데이터가 아직 없거나 오프라인이어도 설치는 계속 진행 */
      }
    }));
  } catch (err) {
    /* ignore */
  }
}

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys
          .filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE)
          .map((key) => caches.delete(key))
      ))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  let url;
  try {
    url = new URL(req.url);
  } catch (err) {
    return;
  }
  if (url.origin !== self.location.origin) return;

  if (/\/data\//.test(url.pathname)) {
    event.respondWith(networkFirstData(req));
    return;
  }
  event.respondWith(cacheFirstShell(req));
});

async function networkFirstData(req) {
  const cache = await caches.open(DATA_CACHE);
  const isOptionalGroups = /\/subject-groups\.json$/.test(req.url.split('?')[0]);
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
      return res;
    }
    if (isOptionalGroups) {
      // v4 · 유사 과목 매핑은 아직 배포 전일 수 있다 → 404여도 조용히 빈 그룹으로 응답
      const cached = await cache.match(req);
      if (cached) return cached;
      return new Response(JSON.stringify({ version: 0, groups: [] }), {
        status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    if (isOptionalGroups) {
      return new Response(JSON.stringify({ version: 0, groups: [] }), {
        status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' }
      });
    }
    return new Response(
      JSON.stringify({ error: 'offline', message: '오프라인 상태이고 저장된 데이터가 없습니다.' }),
      { status: 503, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
}

async function cacheFirstShell(req) {
  const cache = await caches.open(SHELL_CACHE);
  const cached = await cache.match(req, { ignoreSearch: true });
  if (cached) return cached;
  try {
    const res = await fetch(req);
    if (res && res.ok) {
      cache.put(req, res.clone()).catch(() => {});
    }
    return res;
  } catch (err) {
    if (req.mode === 'navigate') {
      const fallback = await cache.match('./index.html');
      if (fallback) return fallback;
    }
    return new Response('오프라인 상태입니다.', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' }
    });
  }
}
