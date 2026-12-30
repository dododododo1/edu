/* 수업모아 — 일당백하자! · Service Worker
 * - 앱 셸(HTML/CSS/JS/아이콘): cache-first (오프라인에서도 즉시 실행)
 * - ./data/*.json: network-first (온라인이면 항상 최신 데이터, 오프라인이면 마지막 캐시로 폴백)
 * 버전을 올리면 이전 캐시는 activate 단계에서 자동 정리됩니다.
 * v1.5.3 · 새 버전이 설치되면 열려 있던 탭도 새 화면으로 한 번만 바꿔 구버전 고착을 없앱니다.
 * v1.8.0 · 수업모아 v4.5.0(초대제·미리보기 제한) 앱 셸 갱신
 * v1.8.1 · 수업모아 v4.5.1(홈 바로가기 버튼 항상 활성) 앱 셸 갱신
 * v1.8.2 · 수업모아 v4.5.2(standalone에서도 홈 바로가기 버튼 유지) 앱 셸 갱신
 * v1.8.3 · 수업모아 v4.5.3(QA P0·P1 패치) 앱 셸 갱신
 * v1.8.4 · 수업모아 v4.5.4(초대 링크 환영 모달) 앱 셸 새 버전
 * v1.8.7 · 수업모아 v4.5.7(홈 초대 배지 흔들림 CLS 수정) 앱 셸 갱신
 * v1.8.8 · 수업모아 v4.5.8(자동로그인 복구 · 홈 외 5탭 상단 초대/로그인 알약 · 초기 CLS 수정) 앱 셸 갱신
 * v1.8.9 · 수업모아 v4.5.9(무제한 초대 · 맞춤 추천 학교 지표 · 관리자 화면/API 캐시 예외) 앱 셸 새 버전
 * v1.9.0 · 수업모아 v4.6.0(3일 무료 체험권 적립 표시 · 체험 타이머 제거) 앱 셸 새 버전
 * v1.9.1 · 수업모아 v4.6.1(방학 시간 표시: 방학: 09:30~10:50) 앱 셸 새 버전
 * v1.9.2 · 수업모아 v4.6.2(무료 이용권 일 표시 · 오늘의 공유왕 배지·축하 팝업) 앱 셸 새 버전
 * v1.9.3 · 수업모아 v4.6.3(PWA 설치 추적 · 오늘의 공유왕 팝업 문구) 앱 셸 새 버전
 * v1.9.4 · 수업모아 v4.6.4(QA P2 반영: 참여율 표기 · 카드 줄 수 · 설정 안내 · 문구·터치 개선) 앱 셸 새 버전
 * v1.9.5 · 수업모아 v4.6.5(소통 게시판: 7탭 · 공지 고정 · 태그 필터 · 상세/댓글 · 글쓰기 시트) 앱 셸 새 버전
 * v1.9.6 · 수업모아 v4.6.6(방문·사용시간 수집 · 관리자 사용 현황) 앱 셸 새 버전
 * v1.9.7 · 수업모아 v4.6.7(하단 7탭 사용성 개선: 필터 접힘 · 안내 통일 · 용어 단순화 · 일정/강사료 표기 · 추천/캘린더 보완) 앱 셸 새 버전
 * v1.9.8 · 수업모아 v4.6.8(친구 초대 혜택 안내 팝업: 정회원 최초 1회 · 내 초대 코드 복사 · 다시 보지 않기) 앱 셸 새 버전
 * v1.9.9 · 수업모아 v4.6.9(인앱 탈출 1줄 바 · 날짜 옆 D-day 배지 · 겹침 1줄 · 저장 상태 알약 · 마감 정리 · 잠긴 미리보기 정리 · 공고 오류 제보 · 관리자 앱 개선) 앱 셸 새 버전
 * v1.9.10 · 수업모아 v4.6.10(홈 화면 추가 안내 팝업: 저장·내 캘린더 탭 진입 시 안내 · 설치 버튼 · 다시 보지 않기) 앱 셸 새 버전
 * v1.9.11 · 수업모아 v4.6.11(수업모아 단독 의뢰: 공개 카드·단독 의뢰만 토글·간단 지원 모달·관리자 지원자 섹션) 앱 셸 새 버전
 * v1.9.12 · 수업모아 v4.6.12(공고 상세 심플 정리: 자동 시간표·공고 요약·겹침 미리보기 제거 · 원문 공고 보기 큰 버튼) 앱 셸 새 버전
 * v1.9.13 · 수업모아 v4.6.13(방학 시간표 제외: 카드·프리셋·겹침·미리보기에서 방학 슬롯 제외 · 방학만 있는 공고·원문 확인 필요 보류) 앱 셸 새 버전
 */
const VERSION = 'v1.9.13';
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
    refreshShellCache()
      .then(() => warmDataCache())
      .then(() => self.skipWaiting())
  );
});

/* 브라우저 HTTP 캐시에 남은 옛 파일이 아니라 서버의 최신 파일을 받아 새 셸 캐시를 채운다. */
async function refreshShellCache() {
  const cache = await caches.open(SHELL_CACHE);
  await Promise.all(SHELL_ASSETS.map(async (url) => {
    try {
      const res = await fetch(url, { cache: 'reload' });
      if (res && res.ok) await cache.put(url, res);
    } catch (err) {
      try {
        const old = await caches.match(url);
        if (old) await cache.put(url, old);
      } catch (e2) { /* offline */ }
    }
  }));
}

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
  const cleanup = (async () => {
    let hadOldCache = false;
    try {
      const keys = await caches.keys();
      const stale = keys.filter((key) => key !== SHELL_CACHE && key !== DATA_CACHE);
      hadOldCache = stale.some((key) => key.indexOf('afterschool-') === 0);
      await Promise.all(stale.map((key) => caches.delete(key)));
    } catch (err) {
      /* ignore */
    }
    try { await self.clients.claim(); } catch (err) { /* ignore */ }
    return hadOldCache;
  })();
  event.waitUntil(cleanup);

  /* v4.2.2 · 구버전 앱 셸을 들고 있던 열린 탭은 새 버전으로 한 번만 새로고침한다.
     - activate가 끝난 뒤에 실행해야 한다(활성화 도중 새로고침을 기다리면 서로 막혀 멈춤).
     - 새 코드의 controllerchange 리스너가 없는 예전 버전 사용자도 첫 진입에 새 버전을 보게 된다. */
  cleanup.then((hadOldCache) => {
    if (!hadOldCache) return;
    setTimeout(() => { reloadOpenTabs(); }, 30);
  });
});

async function reloadOpenTabs() {
  try {
    const clients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    clients.forEach((client) => {
      try {
        const url = new URL(client.url);
        if (url.origin !== self.location.origin) return;
        if (/[?&](code|state|access_token|refresh_token|error_description|error_code)=/.test(url.search)) return;
        if (/[#&](access_token|refresh_token|provider_token|state|code)=/.test(url.hash)) return;
        if (typeof client.navigate !== 'function') return;
        Promise.resolve(client.navigate(client.url)).catch(() => {});
      } catch (err) { /* ignore */ }
    });
  } catch (err) {
    /* ignore */
  }
}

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

  /* v1.8.9 · 관리자 API(/api/…)와 관리자 화면(/admin.html · /admin-manifest.json)은
     캐시에 저장하거나 cache-first로 응답하지 않고 네트워크로 바로 보낸다. */
  if (url.pathname.indexOf('/api/') === 0 || url.pathname.indexOf('/admin') === 0) return;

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
