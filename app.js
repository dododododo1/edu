/* ==========================================================================
   수업모아 — 일당백하자! · app.js (v4.6.11)
   초·중·고 외부강사 공고(홈 · 맞춤 추천 · 전체 공고 · 내 캘린더 · 저장 · 소통 · 설정) PWA
   - 프레임워크/CDN 없음 (vanilla ES6+)
   - 데이터: ./data/postings.json, ./data/schools.json, ./data/meta.json
   - 저장: localStorage
       · afterschool.settings.v1 : 첫 화면·추천 조건·기준 위치·이동 버퍼 등
       · afterschool.events.v1   : 내 캘린더 수업 일정
       · afterschool.scraps.v1   : 저장한 공고 · 지원 완료 체크
   - 보안: 데이터의 모든 문자열은 esc()로 이스케이프해서만 innerHTML에 넣는다.
           docs의 <br>만 줄바꿈으로 안전 변환하고 나머지 태그는 전부 텍스트로 표시.
   ========================================================================== */
(function () {
  'use strict';

  /* ------------------------------------------------------------------ */
  /* 상수                                                                */
  /* ------------------------------------------------------------------ */

  var DATA_URLS = {
    postings: './data/postings.json',
    schools: './data/schools.json',
    meta: './data/meta.json'
  };

  var APP_VERSION = '4.6.11';
  /* v4.6.9 · 저장 공고 지원 상태 4단계 (저장 항목의 status 필드에 기기 저장) */
  var SCRAP_STATUS_ORDER = ['interest', 'planned', 'applied', 'result'];
  var SCRAP_STATUS_LABEL = { interest: '관심', planned: '지원 예정', applied: '지원 완료', result: '결과 대기' };
  function normalizeScrapStatus(v) {
    var s = String(v == null ? '' : v).trim();
    return SCRAP_STATUS_LABEL[s] ? s : '';
  }
  function scrapStatusLabel(v) {
    var s = normalizeScrapStatus(v);
    return s ? SCRAP_STATUS_LABEL[s] : SCRAP_STATUS_LABEL.interest;
  }
  function scrapStatusOf(sc) {
    if (!sc) return 'interest';
    var s = normalizeScrapStatus(sc.status);
    if (s) return s;
    return sc.applied ? 'applied' : 'interest';
  }
  var LS_SETTINGS = 'afterschool.settings.v1';
  var LS_EVENTS = 'afterschool.events.v1';
  var LS_SCRAPS = 'afterschool.scraps.v1';
  var LS_DOCS = 'afterschool.docs.v1';
  var LS_TODOS = 'afterschool.todos.v1';
  var LS_WATCH = 'afterschool.watchlinks.v1';
  var LS_ONBOARD = 'suupmoa.onboarded.v1';
  var LS_SETUP_DONE = 'suupmoa.setupDone.v1';
  var LS_PENDING_INVITE = 'suupmoa.pendingInviteCode.v1';
  /* v4.6.11 · 수업모아 단독 의뢰 — 내 지원 프로필(자동 입력) · 지원한 공고 기록 */
  var LS_EXCLUSIVE_PROFILE = 'afterschool.exclusiveProfile.v1';
  var LS_EXCLUSIVE_APPLIED = 'afterschool.exclusiveApplied.v1';
  var INVITE_FREE_LIMIT = 10; /* v4.5.0 · 미리보기 제한: 정상 카드 10건 */
  var INVITE_BLUR_COUNT = 3;  /* v4.5.0 · 흐림 미리보기 카드 최대 3건 */
  /* v4.6.7 · 비로그인 안내 공통 문구 — 상단 로그인 알약 · 저장 · 일정 추가 · 소통 글쓰기/댓글 · 초대 잠금에서 같은 말로 안내 */
  var GUEST_LEAD = '로그인하면 저장·일정 추가·소통 글쓰기를 할 수 있어요';
  var GUEST_INVITE_TITLE = '초대받으면 전체 공고와 상세 정보를 볼 수 있어요';
  var GUEST_INVITE_LINE = '초대코드가 없어요? 초대받는 방법 보기';
  var GUEST_FREE_NOTE = '맞춤 추천과 전체 공고 보기는 로그인 없이도 그대로 할 수 있어요';
  var INSTALL_SPLASH_ICON = './icon-192.png';
  var SUBJECT_GROUPS_URL = './data/subject-groups.json';

  /* 내 보유 서류 체크리스트 (민감 서류 원본은 저장하지 않음 — 체크 상태만 기기 보관) */
  var DOC_ITEMS = [
    { id: 'resume', label: '이력서', keys: ['이력서'] },
    { id: 'cover', label: '자기소개서', keys: ['자기소개서', '자소서'] },
    { id: 'plan', label: '프로그램(수업) 운영계획서', keys: ['운영계획서', '운영 계획서', '수업계획서', '수업 계획서', '프로그램 계획서', '프로그램(수업)', '지도안', '제안서'] },
    { id: 'career', label: '경력증명서', keys: ['경력증명서', '경력 증명서', '재직증명서'] },
    { id: 'cert', label: '관련 자격증/면허증', keys: ['자격증', '면허증', '면허'] },
    { id: 'sexoffense', label: '성범죄·아동학대 전력조회 동의서', keys: ['성범죄', '아동학대', '전력조회', '아동 학대'] },
    { id: 'health', label: '채용신체검사서/건강진단서', keys: ['신체검사', '건강진단서', '건강검진', '채용신체검사서'] },
    { id: 'tb', label: '잠복결핵확인서', keys: ['결핵', '잠복결핵'] },
    { id: 'resident', label: '주민등록등본/초본', keys: ['주민등록', '등본', '초본'] },
    { id: 'bank', label: '통장사본', keys: ['통장', '계좌'] },
    { id: 'idcard', label: '신분증 사본', keys: ['신분증'] }
  ];

  var DAY_NAMES = ['', '월', '화', '수', '목', '금', '토', '일'];
  var DAY_FULL = ['', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
  var BYDAY = ['', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  var BYDAY_TO_DAY = { MO: 1, TU: 2, WE: 3, TH: 4, FR: 5, SA: 6, SU: 7 };
  /* 8개 시·도 기본 목록(v4.0.1) — 데이터(meta.byRegion·postings.sido/region)에 다른 시·도가 있으면 syncRegionsFromData()가 안전하게 동적 병합 */
  var REGIONS = ['서울', '경기', '인천', '부산', '대구', '대전', '광주', '세종'];
  /* 저장 설정 검증용 완화 화이트리스트 — 8개 시·도 + 동적 지역 + 전국 표준 시·도 약칭 허용 */
  var STANDARD_SIDO = ['서울', '부산', '대구', '인천', '광주', '대전', '울산', '세종', '경기', '강원', '충북', '충남', '전북', '전남', '경북', '경남', '제주'];
  function isAllowedRegion(x) {
    if (typeof x !== 'string') return false;
    return REGIONS.indexOf(x) !== -1 || STANDARD_SIDO.indexOf(x) !== -1;
  }
  function syncRegionsFromData() {
    var found = [];
    if (state.meta && state.meta.byRegion && typeof state.meta.byRegion === 'object') {
      Object.keys(state.meta.byRegion).forEach(function (k) { found.push(k); });
    }
    (state.postings || []).forEach(function (p) { if (p) { found.push(p.sido); found.push(p.region); } });
    found.forEach(function (raw) {
      var r = String(raw || '').trim();
      if (r && REGIONS.indexOf(r) === -1) REGIONS.push(r);
    });
  }
  var LEVELS = ['유치원', '초등학교', '중학교', '고등학교', '특수학교'];
  var DEFAULT_TYPES = ['방과후', '늘봄·맞춤형', '기간제교원', '유치원특성화', '시간강사', '디지털튜터', '협력강사', '돌봄', '동아리·자유학기', '기타'];
  var CONF_LABEL = { high: '높음', medium: '보통', low: '낮음', none: '없음' };
  var KST_MS = 9 * 60 * 60 * 1000;

  /* 서울 25개 구 (표준 목록) — 데이터에 누락이 있어도 전 지역 선택 가능 */
  var SEOUL_GU = ['강남구', '강동구', '강북구', '강서구', '관악구', '광진구', '구로구', '금천구', '노원구', '도봉구', '동대문구', '동작구', '마포구', '서대문구', '서초구', '성동구', '성북구', '송파구', '양천구', '영등포구', '용산구', '은평구', '종로구', '중구', '중랑구'];

  /* 방과후 과목 칩 (실데이터 매칭 빈도 기반 20개) */
  var SUBJECT_OPTIONS = ['영어', '수학', '과학', '코딩', '로봇', '미술', '공예', '음악', '체육', '방송댄스', '바둑', '주산', '한자', '요리', '독서논술', '드론', 'AI', '국악', '우쿨렐레', '바이올린'];
  var SUBJECT_ALIASES = {
    '코딩': ['코딩', '프로그래밍', '소프트웨어'],
    '로봇': ['로봇'],
    'AI': ['ai', '인공지능'],
    '독서논술': ['독서논술', '독서', '논술'],
    '우쿨렐레': ['우쿨렐레', '우크렐레'],
    '음악': ['음악', '피아노', '합창', '오케스트라', '가야금', '해금', '첼로', '플루트', '사물놀이', '난타', '드럼'],
    '미술': ['미술', '만화', '애니메이션', '웹툰', '캘리그라피'],
    '체육': ['체육', '축구', '농구', '배드민턴', '줄넘기', '태권도', '무용', '발레', '요가'],
    '과학': ['과학', '생태', '천문'],
    '공예': ['공예', '도예', '목공'],
    '방송댄스': ['방송댄스', '방송 댄스'],
    '국악': ['국악', '판소리', '가야금', '해금', '사물놀이', '난타'],
    '바이올린': ['바이올린'],
    '드론': ['드론'],
    '바둑': ['바둑'],
    '주산': ['주산'],
    '한자': ['한자'],
    '요리': ['요리', '제과', '제빵', '쿠킹'],
    '영어': ['영어'],
    '수학': ['수학']
  };

  /* v4 · 유사 과목 그룹(내장 기본값) — 도도 님 측이 ./data/subject-groups.json을 배포하면 런타임에 덮어씀
     스키마: { version, groups: [{ id, label, canonical, members: [], keywords: [], relatedGroups: [] }] } */
  var DEFAULT_SUBJECT_GROUPS = {
    version: 1,
    groups: [
      { id: 'coding', label: '코딩·로봇·AI', canonical: '코딩',
        members: ['코딩', '프로그래밍', '소프트웨어', 'SW', '로봇', '로보틱스', 'AI', '인공지능', '스크래치', '엔트리', '드론', '3D프린팅', '메이커', '피지컬컴퓨팅'],
        keywords: ['코딩', '프로그래밍', '소프트웨어', '로봇', '로보틱스', 'AI', '인공지능', '스크래치', '엔트리', '드론', '3D프린터', '메이커'],
        relatedGroups: [] },
      { id: 'art', label: '미술·회화', canonical: '미술',
        members: ['미술', '회화', '드로잉', '소묘', '웹툰', '만화', '애니메이션', '색채', '판화'],
        keywords: ['미술', '회화', '드로잉', '소묘', '웹툰', '만화', '애니메이션', '판화'],
        relatedGroups: ['craft'] },
      { id: 'craft', label: '공예·만들기', canonical: '공예',
        members: ['공예', '도예', '도자기', '클레이', '목공', '캘리그라피', '만들기', '업사이클', '양초', '비즈'],
        keywords: ['공예', '도예', '도자기', '클레이', '목공', '캘리그라피', '만들기', '업사이클', '양초', '비즈'],
        relatedGroups: ['art'] },
      { id: 'english', label: '영어·원어민', canonical: '영어',
        members: ['영어', '원어민', '파닉스', '영어회화', '영어독서', '영어연극'],
        keywords: ['영어', '원어민', '파닉스', '영어회화', '영어독서', '영어연극'],
        relatedGroups: [] },
      { id: 'math', label: '수학·주산', canonical: '수학',
        members: ['수학', '주산', '암산', '주산암산', '창의수학', '보드게임', '수리', '퍼즐', '바둑', '체스'],
        keywords: ['수학', '주산', '암산', '창의수학', '보드게임', '수리', '퍼즐', '바둑', '체스'],
        relatedGroups: [] },
      { id: 'music', label: '음악·악기', canonical: '음악',
        members: ['음악', '피아노', '우쿨렐레', '바이올린', '국악', '가야금', '해금', '칼림바', '합창', '오케스트라', '난타', '사물놀이', '드럼', '첼로', '플루트', '리코더', '밴드'],
        keywords: ['음악', '피아노', '우쿨렐레', '바이올린', '국악', '가야금', '해금', '칼림바', '합창', '오케스트라', '난타', '사물놀이', '드럼', '첼로', '플루트', '리코더', '밴드'],
        relatedGroups: [] },
      { id: 'sport', label: '체육·무용', canonical: '체육',
        members: ['체육', '방송댄스', '댄스', '요가', '뉴스포츠', '줄넘기', '배드민턴', '축구', '농구', '태권도', '무용', '발레', '인라인', '스케이트', '피구', '티볼'],
        keywords: ['체육', '방송댄스', '댄스', '요가', '뉴스포츠', '줄넘기', '배드민턴', '축구', '농구', '태권도', '무용', '발레', '인라인', '피구', '티볼'],
        relatedGroups: [] },
      { id: 'reading', label: '독서·논술·한자', canonical: '독서논술',
        members: ['독서논술', '독서', '논술', '글쓰기', '동화구연', '한자', '토론', '신문활용', 'NIE'],
        keywords: ['독서논술', '독서', '논술', '글쓰기', '동화구연', '한자', '토론', '신문활용', 'NIE'],
        relatedGroups: [] },
      { id: 'cooking', label: '요리·베이킹', canonical: '요리',
        members: ['요리', '베이킹', '아동요리', '제과', '제빵', '쿠킹', '쿠키', '영양'],
        keywords: ['요리', '베이킹', '아동요리', '제과', '제빵', '쿠킹', '쿠키', '영양'],
        relatedGroups: [] },
      { id: 'science', label: '과학·생태', canonical: '과학',
        members: ['과학', '생태', '환경', '천문', '발명', '실험', '창의과학'],
        keywords: ['과학', '생태', '환경', '천문', '발명', '실험', '창의과학'],
        relatedGroups: [] }
    ]
  };

  var DEFAULT_SETTINGS = {
    startScreen: 'recommend',
    regions: [],
    subRegions: [],
    levels: [],
    types: [],
    subjects: [],
    days: [],
    keywords: [],
    baseLocation: null,
    travelBuffer: 15,
    maxDistanceKm: null,
    showWeekend: false
  };

  var ICON = {
    chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 11.5a8 8 0 0 1-8 8H5l-2 2.5V11.5a8 8 0 0 1 8-8h2a8 8 0 0 1 8 8z"/><path d="M8 10.5h8M8 14.5h5"/></svg>',
    star: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 3l1.8 4.4L17 9l-4.2 1.6L11 15l-1.8-4.4L5 9l4.2-1.6z"/><path d="M18.5 14.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/><path d="M5.5 16.5l.6 1.4 1.4.6-1.4.6-.6 1.4-.6-1.4L3.5 19l1.4-.6z"/></svg>',
    list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="3"/><path d="M7 9h10M7 13h10M7 17h6"/></svg>',
    calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M3 10h18M8 3v4M16 3v4"/><path d="M8 14h2M12 14h2M16 14h2M8 17h2M12 17h2"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.2a1.7 1.7 0 0 0-1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.2a1.7 1.7 0 0 0 1.5-1 1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3h.1a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.2a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9v.1a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.2a1.7 1.7 0 0 0-1.4 1z"/></svg>',
    school: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 21h18"/><path d="M5 21V10l7-5 7 5v11"/><path d="M9 21v-5h6v5"/><path d="M12 5V3l3 1-3 1"/></svg>',
    pin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>',
    clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="6" width="18" height="14" rx="3"/><path d="M3 10h18"/><path d="M16 15h2"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6L9 17l-5-5"/></svg>',
    checkCircle: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M8.5 12.5l2.5 2.5 4.5-5"/></svg>',
    alert: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3.5l9.5 16.5H2.5z"/><path d="M12 9.5v4.5"/><circle cx="12" cy="17.2" r=".9" fill="currentColor" stroke="none"/></svg>',
    info: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v5"/><circle cx="12" cy="7.8" r=".9" fill="currentColor" stroke="none"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3v12"/><path d="M7.5 10.5L12 15l4.5-4.5"/><path d="M4 20h16"/></svg>',
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/></svg>',
    external: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
    phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A16 16 0 0 1 4 5a1 1 0 0 1 1-1z"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 7l8 6 8-6"/></svg>',
    trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16"/><path d="M9 7V4h6v3"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>',
    upload: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V4"/><path d="M7.5 8.5L12 4l4.5 4.5"/><path d="M4 20h16"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/></svg>',
    sliders: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h8M16 7h4M4 12h2M10 12h10M4 17h12"/><circle cx="14" cy="7" r="2"/><circle cx="8" cy="12" r="2"/><circle cx="18" cy="17" r="2"/></svg>',
    database: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6"/><path d="M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 6.1"/><path d="M20 4v7h-7"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z"/><path d="M9 12l2 2 4-4"/></svg>',
    save: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4"/><path d="M8 20v-6h8v6"/></svg>',
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 4h11a1 1 0 0 1 1 1v15l-6.5-4-6.5 4V5a1 1 0 0 1 1-1z"/></svg>',
    more: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="12" cy="19" r="2"/></svg>',
    expand: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 10V4h6"/><path d="M20 14v6h-6"/><path d="M4 4l7 7"/><path d="M20 20l-7-7"/></svg>',
    bookmarkFill: '<svg viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6.5 4h11a1 1 0 0 1 1 1v15l-6.5-4-6.5 4V5a1 1 0 0 1 1-1z"/></svg>'
  };

  /* v4.6.5 · 하단 탭바 7탭: 홈 | 맞춤 추천 | 전체 공고 | 내 캘린더 | 저장 | 소통 | 설정 (소통은 설정 바로 앞) */
  var TABS = [
    { id: 'home', label: '홈', icon: '🏠' },
    { id: 'recommend', label: '맞춤 추천', icon: '✨' },
    { id: 'postings', label: '전체 공고', icon: '📋' },
    { id: 'calendar', label: '내 캘린더', icon: '📅' },
    { id: 'scraps', label: '저장', icon: '🔖' },
    { id: 'board', label: '소통', icon: '💬' },
    { id: 'settings', label: '설정', icon: '⚙️' }
  ];

  /* ------------------------------------------------------------------ */
  /* 유틸                                                                */
  /* ------------------------------------------------------------------ */

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function esc(v) {
    if (v === null || v === undefined) return '';
    return String(v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* docs 필드: <br> 태그만 줄바꿈으로 바꾸고, 나머지 HTML은 전부 이스케이프 */
  function textWithBreaks(v) {
    if (v === null || v === undefined) return '';
    var parts = String(v).split(/<br\s*\/?>/gi);
    return parts.map(function (part) { return esc(part); }).join('<br>');
  }

  function safeHttpUrl(v) {
    if (typeof v !== 'string') return '';
    var t = v.trim();
    return /^https?:\/\//i.test(t) ? t : '';
  }

  function isFiniteNum(v) { return typeof v === 'number' && isFinite(v); }
  function pad2(n) { return (n < 10 ? '0' : '') + n; }
  function minToHHMM(m) {
    m = ((Math.round(m) % 1440) + 1440) % 1440;
    return pad2(Math.floor(m / 60)) + ':' + pad2(m % 60);
  }
  function uniqueSortedNums(arr) {
    var set = {};
    (arr || []).forEach(function (v) { var n = Number(v); if (Number.isInteger(n) && n >= 1 && n <= 7) set[n] = true; });
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }
  function uniqueStrings(arr, max) {
    var seen = {}, out = [];
    (arr || []).forEach(function (v) {
      var s = String(v === null || v === undefined ? '' : v).trim();
      if (!s) return;
      var k = s.toLowerCase();
      if (seen[k]) return;
      seen[k] = true; out.push(s);
    });
    return max ? out.slice(0, max) : out;
  }

  function parseTimeToMin(hhmm) {
    if (typeof hhmm !== 'string') return null;
    var m = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
    if (!m) return null;
    var h = Number(m[1]), mi = Number(m[2]);
    if (h > 23 || mi > 59) return null;
    return h * 60 + mi;
  }
  function ampmOf(hhmm) {
    var s = parseTimeToMin(hhmm);
    return s !== null && s < 720 ? 'am' : 'pm';
  }
  function ampmLabel(hhmm) { return ampmOf(hhmm) === 'am' ? '오전' : '오후'; }

  function toDate(v) {
    if (!v) return null;
    var d = new Date(v);
    return isNaN(d.getTime()) ? null : d;
  }

  /* KST(UTC+9) 기준 달력 정보: 기기 시간대와 무관하게 Asia/Seoul 기준으로 계산 */
  function kstInfo(date) {
    var t = date ? date.getTime() : Date.now();
    var k = new Date(t + KST_MS);
    var y = k.getUTCFullYear();
    var m = k.getUTCMonth() + 1;
    var d = k.getUTCDate();
    var hh = k.getUTCHours();
    var mm = k.getUTCMinutes();
    var dow = ((k.getUTCDay() + 6) % 7) + 1; // 1=월 .. 7=일
    return {
      y: y, m: m, d: d, hh: hh, mm: mm, dow: dow,
      ymd: y + '-' + pad2(m) + '-' + pad2(d),
      dayUTC: Date.UTC(y, m - 1, d)
    };
  }

  /* v4.1 · 날짜(YYYY-MM-DD) 도우미 — 일정 모델(정기/단발·기간·휴강·방학)의 기준 */
  function dowOfYmd(ymd) {
    var dayUTC = ymdToDayUTC(ymd);
    if (dayUTC === null) return null;
    return ((new Date(dayUTC).getUTCDay() + 6) % 7) + 1;
  }
  function addDaysYmd(ymd, n) {
    var dayUTC = ymdToDayUTC(ymd);
    if (dayUTC === null) return '';
    var dt = new Date(dayUTC + n * 86400000);
    return dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
  }
  function compactYmd(ymd) { return String(ymd || '').replace(/-/g, ''); }
  function fmtYmdShort(ymd) {
    if (!isValidYmd(ymd)) return '';
    return Number(ymd.slice(5, 7)) + '/' + Number(ymd.slice(8, 10));
  }
  function fmtYmdMdDow(ymd) {
    var dow = dowOfYmd(ymd);
    return fmtYmdShort(ymd) + (dow ? ' (' + DAY_NAMES[dow] + ')' : '');
  }
  /* 학교명 정규화 키: 지역 접두·'초등학교/초' 차이를 같은 학교로 묶는다 (연희초 == 서울연희초등학교) */
  function normSchoolKey(name) {
    var s = String(name || '').trim().toLowerCase().replace(/\s+/g, '');
    if (!s) return '';
    s = s.replace(/^(서울특별시|서울시|서울|부산광역시|부산|대구광역시|대구|인천광역시|인천|광주광역시|광주|대전광역시|대전|울산광역시|울산|세종특별자치시|세종|경기도|경기|강원특별자치도|강원도|강원|충청북도|충북|충청남도|충남|전북특별자치도|전라북도|전북|전라남도|전남|경상북도|경북|경상남도|경남|제주특별자치도|제주도|제주)/, '');
    s = s.replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고').replace(/유치원$/, '유');
    return s;
  }
  function sameSchool(a, b) {
    var ka = normSchoolKey(a), kb = normSchoolKey(b);
    return !!(ka && kb && ka === kb);
  }

  function fmtDateTime(iso) {
    var d = toDate(iso);
    if (!d) return '';
    var k = kstInfo(d);
    return k.y + '-' + pad2(k.m) + '-' + pad2(k.d) + ' (' + DAY_NAMES[k.dow] + ') ' + pad2(k.hh) + ':' + pad2(k.mm);
  }
  function fmtMdHi(iso) {
    var d = toDate(iso);
    if (!d) return '';
    var k = kstInfo(d);
    return k.m + '/' + k.d + ' ' + pad2(k.hh) + ':' + pad2(k.mm);
  }

  function fmtNum(n) {
    if (!isFiniteNum(n)) return '';
    try { return Number(n).toLocaleString('ko-KR'); } catch (e) { return String(n); }
  }

  function fmtKm(km) {
    if (!isFiniteNum(km)) return '';
    if (km < 1) return Math.max(10, Math.round(km * 1000 / 10) * 10) + 'm';
    return (km < 10 ? km.toFixed(1) : Math.round(km)) + 'km';
  }

  function haversineKm(lat1, lng1, lat2, lng2) {
    var R = 6371;
    var toRad = function (deg) { return deg * Math.PI / 180; };
    var dLat = toRad(lat2 - lat1);
    var dLng = toRad(lng2 - lng1);
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  }

  function newId(prefix) {
    return (prefix || 'id') + '_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
  }

  function downloadBlob(blob, filename) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    a.style.display = 'none';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      try { URL.revokeObjectURL(url); } catch (e) {}
      if (a.parentNode) a.parentNode.removeChild(a);
    }, 2000);
  }

  /* ------------------------------------------------------------------ */
  /* 저장소 (localStorage)                                               */
  /* ------------------------------------------------------------------ */

  function normalizeBaseLocation(raw) {
    if (!raw || typeof raw !== 'object') return null;
    if (!isFiniteNum(raw.lat) || !isFiniteNum(raw.lng) ||
        Math.abs(raw.lat) > 90 || Math.abs(raw.lng) > 180) return null;
    var mode = (raw.mode === 'sgg' || raw.mode === 'dong' || raw.mode === 'school' || raw.mode === 'address') ? raw.mode : 'school';
    var label = String(raw.label || '기준 위치');
    var out = {
      mode: mode,
      label: label,
      lat: Number(raw.lat),
      lng: Number(raw.lng),
      address: String(raw.address || ''),
      ref: String(raw.ref || (label + ' 기준'))
    };
    if (raw.sido) out.sido = String(raw.sido);
    if (raw.sgg) out.sgg = String(raw.sgg);
    if (raw.dong) out.dong = String(raw.dong);
    if (raw.query) out.query = String(raw.query);
    return out;
  }

  function normalizeSettings(raw) {
    var out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!raw || typeof raw !== 'object') return out;

    /* v4.3.1 · 첫 화면은 ‘맞춤 추천’으로 고정 (예전에 저장된 첫 화면 선택값은 무시) */
    out.startScreen = 'recommend';
    if (Array.isArray(raw.regions)) out.regions = raw.regions.filter(function (x) { return isAllowedRegion(x); });
    if (Array.isArray(raw.subRegions)) {
      out.subRegions = raw.subRegions.filter(function (x) {
        if (typeof x !== 'string') return false;
        var ps = parseSubKey(x);
        return !!(ps && isAllowedRegion(ps.sido) && ps.sub);
      });
    }
    if (Array.isArray(raw.levels)) out.levels = raw.levels.filter(function (x) { return typeof x === 'string' && x; });
    if (Array.isArray(raw.types)) out.types = raw.types.filter(function (x) { return typeof x === 'string' && x; });
    if (Array.isArray(raw.subjects)) out.subjects = uniqueStrings(raw.subjects, 30);
    if (Array.isArray(raw.days)) out.days = uniqueSortedNums(raw.days);
    if (Array.isArray(raw.keywords)) out.keywords = uniqueStrings(raw.keywords, 30);
    out.baseLocation = normalizeBaseLocation(raw.baseLocation);
    if (isFiniteNum(raw.travelBuffer)) {
      out.travelBuffer = Math.max(0, Math.min(180, Math.round(raw.travelBuffer)));
    }
    if (isFiniteNum(raw.maxDistanceKm) && raw.maxDistanceKm > 0) out.maxDistanceKm = Number(raw.maxDistanceKm);
    else out.maxDistanceKm = null;
    if (typeof raw.showWeekend === 'boolean') out.showWeekend = raw.showWeekend;
    return out;
  }

  function loadSettings() {
    var out = normalizeSettings(null);
    try {
      var raw = localStorage.getItem(LS_SETTINGS);
      if (raw) out = normalizeSettings(JSON.parse(raw));
    } catch (e) {}
    return out;
  }

  function saveSettings() {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(state.settings));
      /* v4.2.3 · 맞춤 조건을 하나라도 저장하면 ‘설정 마침’으로 보고 다음부터 맞춤 추천으로 연다 */
      if (hasSetupPrefs(state.settings)) markSetupDone(true);
      scheduleUsageSync(); /* v4.3 · 변경 시(최대 1회/분) 익명 통계 upsert */
      return true;
    } catch (e) {
      toast('설정을 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  function normalizeYmdList(arr) {
    var out = [], seen = {};
    (arr || []).forEach(function (v) {
      var s = String(v || '').trim();
      if (!isValidYmd(s) || seen[s]) return;
      seen[s] = true; out.push(s);
    });
    return out.sort();
  }

  /* v4.1 일정 모델 — 기존 localStorage(v4.0.x) 일정은 kind:'recurring'으로 그대로 이어받는다(하위 호환) */
  function sanitizeEvents(arr) {
    if (!Array.isArray(arr)) return [];
    var out = [];
    var seen = {};
    arr.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') return;
      /* v4.3 · 일정 종류: class(수업, 기본) / interview(면접) / announce(합격자 발표). 면접·발표는 하루짜리(all-day 가능) */
      var evType = (raw.evType === 'interview' || raw.evType === 'announce') ? raw.evType : 'class';
      var kind = evType !== 'class' ? 'single' : (raw.kind === 'single' ? 'single' : 'recurring');
      var start = String(raw.start || '').trim();
      var end = String(raw.end || '').trim();
      if (evType !== 'class' && !start && !end) { start = ''; end = ''; }
      else {
        if (parseTimeToMin(start) === null || parseTimeToMin(end) === null) return;
        if (parseTimeToMin(end) <= parseTimeToMin(start)) return;
      }
      var singleDate = (kind === 'single' && isValidYmd(raw.singleDate)) ? raw.singleDate : '';
      if (kind === 'single' && !singleDate) { if (evType !== 'class') return; kind = 'recurring'; }
      var day = Number(raw.day);
      if (kind === 'single') day = dowOfYmd(singleDate);
      if (!(day >= 1 && day <= 7)) return;
      var id = (typeof raw.id === 'string' && raw.id) ? raw.id : newId('ev');
      if (seen[id]) id = newId('ev');
      seen[id] = true;

      var startDate = isValidYmd(raw.startDate) ? raw.startDate : '';
      var endDate = isValidYmd(raw.endDate) ? raw.endDate : '';
      if (startDate && endDate && endDate < startDate) { var tmp = startDate; startDate = endDate; endDate = tmp; }
      if (kind === 'single') { startDate = ''; endDate = ''; }
      var skipDates = kind === 'single' ? [] : normalizeYmdList(raw.skipDates);
      var vacationPeriods = [];
      if (kind === 'recurring' && Array.isArray(raw.vacationPeriods)) {
        var vpSeen = {};
        raw.vacationPeriods.forEach(function (p) {
          if (!p || typeof p !== 'object') return;
          var ps = String(p.start || '').trim(), pe = String(p.end || '').trim();
          if (!isValidYmd(ps) || !isValidYmd(pe)) return;
          if (pe < ps) { var t = ps; ps = pe; pe = t; }
          var k = ps + '~' + pe;
          if (vpSeen[k]) return;
          vpSeen[k] = true;
          vacationPeriods.push({ start: ps, end: pe });
        });
        vacationPeriods.sort(function (a, b) { return a.start.localeCompare(b.start); });
      }
      var vacationSchedules = [];
      if (kind === 'recurring' && Array.isArray(raw.vacationSchedules)) {
        raw.vacationSchedules.forEach(function (s) {
          if (!s || typeof s !== 'object') return;
          var sd = Number(s.day), ss = String(s.start || '').trim(), se = String(s.end || '').trim();
          if (!(sd >= 1 && sd <= 7)) return;
          if (parseTimeToMin(ss) === null || parseTimeToMin(se) === null) return;
          if (parseTimeToMin(se) <= parseTimeToMin(ss)) return;
          vacationSchedules.push({ day: sd, start: ss, end: se });
        });
        vacationSchedules.sort(function (a, b) { return a.day - b.day || a.start.localeCompare(b.start); });
      }

      out.push({
        id: id,
        kind: kind,
        evType: evType,
        day: day,
        start: start,
        end: end,
        singleDate: singleDate,
        startDate: startDate,
        endDate: endDate,
        skipDates: skipDates,
        vacationPeriods: vacationPeriods,
        vacationSchedules: vacationSchedules,
        school: String(raw.school || '').trim(),
        subject: String(raw.subject || '').trim(),
        note: String(raw.note || '').trim(),
        term: (raw.term === 'vacation') ? 'vacation' : 'semester',
        postingId: (typeof raw.postingId === 'string' && raw.postingId) ? raw.postingId : null,
        lat: isFiniteNum(raw.lat) ? raw.lat : null,
        lng: isFiniteNum(raw.lng) ? raw.lng : null,
        createdAt: (typeof raw.createdAt === 'string') ? raw.createdAt : new Date().toISOString()
      });
    });
    return out;
  }

  function loadEvents() {
    try {
      var raw = localStorage.getItem(LS_EVENTS);
      if (raw) return sanitizeEvents(JSON.parse(raw));
    } catch (e) {}
    return [];
  }

  function saveEvents() {
    try {
      localStorage.setItem(LS_EVENTS, JSON.stringify(state.events));
      scheduleUsageSync(); /* v4.3 · 변경 시(최대 1회/분) 익명 통계 upsert */
      return true;
    } catch (e) {
      toast('일정을 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 저장 (afterschool.scraps.v1 — 기존 저장 키 그대로 호환)                  */
  /* ------------------------------------------------------------------ */

  function normalizeScraps(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [], seen = {};
    raw.forEach(function (r) {
      if (!r) return;
      var id = (typeof r === 'string') ? r : (typeof r.id === 'string' ? r.id : '');
      if (!id || seen[id]) return;
      seen[id] = true;
      var applied = !!(r && typeof r === 'object' && r.applied);
      var status = normalizeScrapStatus(r && typeof r === 'object' ? r.status : '');
      if (status === 'applied' || status === 'result') applied = true;
      else if (status === 'interest' || status === 'planned') applied = false;
      out.push({
        id: id,
        applied: applied,
        status: status || (applied ? 'applied' : 'interest'),
        savedAt: (r && typeof r === 'object' && typeof r.savedAt === 'string') ? r.savedAt : new Date().toISOString()
      });
    });
    return out;
  }

  function loadScraps() {
    try {
      var raw = localStorage.getItem(LS_SCRAPS);
      if (raw) return normalizeScraps(JSON.parse(raw));
    } catch (e) {}
    return [];
  }

  function saveScraps() {
    try {
      localStorage.setItem(LS_SCRAPS, JSON.stringify(state.scraps));
      scheduleUsageSync(); /* v4.3 · 변경 시(최대 1회/분) 익명 통계 upsert */
      return true;
    } catch (e) {
      toast('저장 목록에 담지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  function getScrap(id) {
    for (var i = 0; i < state.scraps.length; i++) {
      if (state.scraps[i].id === id) return state.scraps[i];
    }
    return null;
  }
  function isScrapped(id) { return !!getScrap(id); }

  /* ------------------------------------------------------------------ */
  /* 보유 서류 체크 (afterschool.docs.v1)                                  */
  /* ------------------------------------------------------------------ */

  function normalizeDocs(raw) {
    if (!Array.isArray(raw)) return [];
    var valid = {};
    DOC_ITEMS.forEach(function (it) { valid[it.id] = true; });
    var out = [];
    raw.forEach(function (x) {
      if (typeof x === 'string' && valid[x] && out.indexOf(x) === -1) out.push(x);
    });
    return out;
  }

  function loadDocs() {
    try {
      var raw = localStorage.getItem(LS_DOCS);
      if (raw) return normalizeDocs(JSON.parse(raw));
    } catch (e) {}
    return [];
  }

  function saveDocs() {
    try {
      localStorage.setItem(LS_DOCS, JSON.stringify(state.docs));
      return true;
    } catch (e) {
      toast('보유 서류 체크를 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 상태                                                                */
  /* ------------------------------------------------------------------ */

  var state = {
    tab: 'home',
    loading: false,
    loaded: false,
    postings: [],
    schools: [],
    meta: null,
    postingsError: null,
    metaError: null,
    schoolsError: null,
    settings: loadSettings(),
    events: loadEvents(),
    previewPostings: [],
    scraps: loadScraps(),
    docs: loadDocs(),
    todos: loadTodos(),
    watchlinks: loadWatchlinks(),
    subjectGroups: null,
    subjectGroupsSource: 'builtin',
    /* v4.6.5 · 소통 게시판 상태 (게시글 목록·필터·상세/댓글·글쓰기) */
    board: createBoardState(),
    /* v4.6.11 · 수업모아 단독 의뢰 상태 */
    exclusive: { loading: false, loaded: false, source: '', items: [] },
    ui: {
      filters: { q: '', regions: [], sggs: [], level: '', type: '', subjects: [], days: [], sort: 'deadline', includeHidden: false, includeClosed: false },
      scrapFilter: 'all',
      /* v4.3.1 · 전체 공고 ‘조건 더 보기’ 펼침 / 내 캘린더 ⋮ 메뉴 열림 */
      filtersMoreOpen: false,
      subjectsMoreOpen: false,
      calMenuOpen: false,
      /* v4.4 · 맞춤 추천 상위 10장 + 더 보기 / 상세 상단 경고 1줄 접힘 */
      recShowAll: false,
      detailNoticeOpen: false,
      timetableWide: false, /* v4.4 · 시간표 넓게 보기 모달 */
      calView: 'grid',
      calWeekOffset: 0,
      onboarding: false,
      postingsHint: null, /* v4.4.6 · 홈 ‘지원서 점검’ 행에서 전체 공고로 온 경우 안내 배너 */
      icsGuide: false,
      icsPreview: null,
      /* v4.3 · 관리자 1장 통계 화면 / 간편 오류 제보 모달 / 면접·발표일 추가 모달 */
      statsOpen: false,
      errorReport: null,
      postingReport: null, /* v4.6.9 · 잘못된 공고·오류 제보 모달 { postingId, message, sending, error } */
      resultDates: null,
      loginPrompt: null,
      inviteHelp: false, /* v4.6.7 · ‘초대받는 방법’ 안내 모달 */
      inviteLock: null, /* v4.5.0 · 초대 잠금 모달 { code, error, busy } */
      rewardPopup: null, /* v4.6.2 · 오늘의 공유왕 축하 팝업 — 로그인 후 1회만 */
      inviteBenefit: false, /* v4.6.8 · 친구 초대 혜택 안내 팝업 — 정회원 최초 1회만 */
      homeAddPrompt: null, /* v4.6.10 · 홈 화면 추가 안내 팝업 — 저장·내 캘린더 탭 진입 시 (standalone 제외) */
      exclusiveOnly: false, /* v4.6.11 · 전체 공고·맞춤 추천 ‘단독 의뢰만’ 토글 */
      exclusiveDetailId: null, /* v4.6.11 · 단독 의뢰 상세 모달 */
      exclusiveApply: null, /* v4.6.11 · 단독 의뢰 간단 지원 모달 */
      exclusiveAppliedDirty: false, /* v4.6.11 · 지원 완료 후 목록 갱신용 */
      detailId: null,
      detailAdd: false,
      detailDraft: null,
      eventForm: null,
      efMoreOpen: false, /* v4.4.3 · 일정 입력 모달 '세부 설정 더 보기' 펼침 상태 */
      confirm: null,
      draftHelper: null,
      watchlinksOpen: false,
      blankCheck: { text: '', result: null, note: '' },
      appCheck: null,
      schoolQuery: '',
      baseMode: 'sgg',
      baseSido: '서울',
      baseSgg: '',
      dongQuery: '',
      addressQuery: ''
    }
  };
  /* v4.2.3 · 처음 방문이면 설정부터, 설정을 마치면 맞춤 추천이 첫 화면 */
  function hasSetupPrefs(s) {
    s = s || (state && state.settings) || {};
    return !!((s.regions && s.regions.length) || (s.subRegions && s.subRegions.length) ||
      (s.levels && s.levels.length) || (s.types && s.types.length) ||
      (s.subjects && s.subjects.length) || (s.days && s.days.length) ||
      (s.keywords && s.keywords.length));
  }
  function isSetupDone() {
    try {
      var v = localStorage.getItem(LS_SETUP_DONE);
      if (v === '1') return true;
      if (v === '0') return false;
    } catch (e) {}
    return hasSetupPrefs(state && state.settings);
  }
  function markSetupDone(on) {
    try { localStorage.setItem(LS_SETUP_DONE, on ? '1' : '0'); } catch (e) {}
  }
  function initialTab() {
    /* v4.4.6 · 첫 방문·재방문 모두 ‘홈’ 탭에서 시작 (시안 v7) */
    return 'home';
  }
  state.tab = initialTab();
  if (state.settings.baseLocation && state.settings.baseLocation.mode) state.ui.baseMode = state.settings.baseLocation.mode;
  if (state.settings.baseLocation && state.settings.baseLocation.mode === 'sgg') {
    state.ui.baseSido = state.settings.baseLocation.sido || '서울';
    state.ui.baseSgg = state.settings.baseLocation.sgg || '';
  }

  /* ------------------------------------------------------------------ */
  /* 토스트                                                              */
  /* ------------------------------------------------------------------ */

  function toast(msg, type, ms) {
    var root = $('#toastRoot');
    if (!root) return;
    while (root.children.length >= 3) root.removeChild(root.firstChild);
    var el = document.createElement('div');
    el.className = 'toast' + (type ? ' toast-' + type : '');
    el.setAttribute('role', 'status');
    el.textContent = msg;
    root.appendChild(el);
    var life = (typeof ms === 'number' && ms > 0) ? ms : 2400;
    setTimeout(function () { el.classList.add('out'); }, life);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, life + 400);
  }

  /* ------------------------------------------------------------------ */
  /* v4.4.4 · 홈 화면에 바로가기 추가 (v4.4.6 홈 탭 버튼)                  */
  /*   - v4.4.5 전체 화면 스플래시·닫기 팝업은 제거, 홈 탭 큰 버튼 하나로 통일 */
  /*   - v4.5.1 · 완료(비활성) 상태 제거: 폰에 추가한 뒤 브라우저로 다시
         열어도 버튼은 항상 '수업모아 바로가기 추가 ↓' 활성 상태로 둔다.
         (저장값으로 막지 않는다. 실제 앱(standalone)으로 실행 중일 때만 숨김) */
  /*   - 안드로이드 크롬: beforeinstallprompt를 저장해 두었다가 클릭 시 설치창 */
  /*   - 그 밖의 브라우저: homeShortcutGuideText() 3종 인라인 안내 문구 표시   */
  /*   - v4.5.3 · 안드로이드 네이버 앱(또는 beforeinstallprompt 없는 안드로이드)은
         naversearchapp://addshortcut 스킴으로 바로가기 추가를 시도하고,
         1초 안에 열리지 않으면 기존 인라인 안내로 복귀한다                  */
  /* ------------------------------------------------------------------ */

  var installState = { deferredPrompt: null, accepted: false, guideOpen: false };

  function isStandaloneMode() {
    try {
      if (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches) return true;
    } catch (e) {}
    try {
      if (window.navigator && window.navigator.standalone === true) return true;
    } catch (e2) {}
    return false;
  }

  function isInAppBrowserUA() {
    var ua = String((window.navigator && window.navigator.userAgent) || '');
    return /KAKAOTALK|NAVER\(inapp|NAVER\(search|DaumApps|Instagram|FBAN|FBAV|FB_IAB|Line\/|MicroMessenger|BAND\//i.test(ua);
  }

  function isIOSDeviceUA() {
    var nav = window.navigator || {};
    var ua = String(nav.userAgent || '');
    if (/iPhone|iPad|iPod/i.test(ua)) return true;
    return /Macintosh/i.test(ua) && Number(nav.maxTouchPoints || 0) > 1;
  }

  function isAndroidDeviceUA() {
    var ua = String((window.navigator && window.navigator.userAgent) || '');
    return /Android/i.test(ua);
  }

  function isNaverAppUA() {
    var ua = String((window.navigator && window.navigator.userAgent) || '');
    return /NAVER\(inapp|NAVER\(search|NAVER_APP|naverapp/i.test(ua);
  }

  /* v4.6.9 · 인앱 브라우저(카톡·네이버·인스타·페북)일 때만 상단 1줄 탈출 안내 바.
     일반 브라우저·설치된 앱(PWA standalone)에서는 숨김. */
  function inappBarWanted() {
    return isInAppBrowserUA() && !isStandaloneMode();
  }
  function syncInappBarHeight() {
    var bar = document.getElementById('inappBar');
    if (!bar || bar.hidden) return;
    try {
      var h = Math.ceil(bar.getBoundingClientRect().height);
      if (h > 0) document.documentElement.style.setProperty('--inapp-h', h + 'px');
    } catch (e) {}
  }
  function setupInappBar() {
    var bar = document.getElementById('inappBar');
    if (!bar) return;
    var show = inappBarWanted();
    bar.hidden = !show;
    if (document.body) document.body.classList.toggle('has-inapp-bar', show);
    if (show) {
      syncInappBarHeight();
      setTimeout(syncInappBarHeight, 200);
      setTimeout(syncInappBarHeight, 800);
      try { window.addEventListener('resize', syncInappBarHeight); } catch (e) {}
    }
  }
  function onInappOpenExternal() {
    var url = String(window.location.href || '');
    if (isAndroidDeviceUA() && /^https?:\/\//i.test(url)) {
      var scheme = /^https:/i.test(url) ? 'https' : 'http';
      var body = url.replace(/^https?:\/\//i, '');
      var intentUrl = 'intent://' + body + '#Intent;scheme=' + scheme + ';package=com.android.chrome;S.browser_fallback_url=' + encodeURIComponent(url) + ';end';
      try { window.location.href = intentUrl; return; } catch (e) {}
    }
    toast('오른쪽 위 ⋮(또는 ≡) → 다른 브라우저로 열기(아이폰은 Safari로 열기)를 눌러 주세요', 'info', 3600);
  }

  /* v4.5.3 · 안드로이드 네이버 앱 바로가기 추가 스킴 (실패하면 인라인 안내로 자동 복귀) */
  function naverAddShortcutUrl() {
    var base = 'https://suupmoa.vercel.app/';
    return 'naversearchapp://addshortcut?url=' + encodeURIComponent(base)
      + '&icon=' + encodeURIComponent(base + 'icon-192.png')
      + '&title=' + encodeURIComponent('수업모아')
      + '&serviceCode=suupmoa&version=7';
  }

  function tryNaverAddShortcut() {
    var frame = null;
    installState.guideOpen = false;
    syncHomeInstallGuide();
    try {
      frame = document.createElement('iframe');
      frame.setAttribute('aria-hidden', 'true');
      frame.setAttribute('data-role', 'naver-addshortcut');
      frame.tabIndex = -1;
      frame.style.display = 'none';
      frame.src = naverAddShortcutUrl();
      document.body.appendChild(frame);
    } catch (e) { frame = null; }
    setTimeout(function () {
      try { if (frame && frame.parentNode) frame.parentNode.removeChild(frame); } catch (e) {}
      /* 1초 안에 앱 전환(document.hidden)이 없으면 미설치로 보고 기존 인라인 안내를 보여 준다 */
      installState.guideOpen = !(document.hidden || document.visibilityState === 'hidden');
      syncHomeInstallGuide();
    }, 1000);
  }

  function homeShortcutGuideText() {
    if (isInAppBrowserUA()) {
      return "오른쪽 위 점 세 개(⋮) 또는 ≡ → '다른 브라우저로 열기'(아이폰은 'Safari로 열기') 후 '홈 화면에 추가'를 눌러 주세요.";
    }
    if (isIOSDeviceUA()) {
      return "사파리 아래 공유(□↑) → '홈 화면에 추가'를 눌러 주세요.";
    }
    return "오른쪽 위 점 세 개(⋮) 또는 삼성 인터넷 ≡ → '홈 화면에 추가'를 눌러 주세요.";
  }

  function syncHomeInstallGuide() {
    var guide = document.getElementById('homeInstallGuide');
    if (!guide) return;
    guide.hidden = !installState.guideOpen;
    var txt = document.getElementById('homeInstallGuideText');
    if (txt) txt.textContent = homeShortcutGuideText();
    var btn = document.getElementById('homeInstallBtn');
    if (btn) btn.setAttribute('aria-expanded', installState.guideOpen ? 'true' : 'false');
    var root = document.getElementById('homeTab');
    if (root) root.classList.toggle('is-guide-open', !!installState.guideOpen);
  }

  function onHomeInstallClick() {
    /* v4.5.3 · 안드로이드 네이버 앱은 네이버 바로가기 추가 스킴을 먼저 호출 */
    if (isAndroidDeviceUA() && isNaverAppUA()) {
      tryNaverAddShortcut();
      return;
    }
    var dp = installState.deferredPrompt;
    if (dp && typeof dp.prompt === 'function') {
      installState.deferredPrompt = null;
      installState.guideOpen = false;
      syncHomeInstallGuide();
      var choicePromise = null;
      try {
        dp.prompt();
        choicePromise = dp.userChoice;
      } catch (e) {
        choicePromise = null;
      }
      if (choicePromise && typeof choicePromise.then === 'function') {
        choicePromise.then(function (choice) {
          if (choice && choice.outcome === 'accepted') {
            installState.accepted = true;
            /* v4.5.1 · 토스트만 띄우고 버튼은 계속 활성 상태로 둔다 */
            toast('홈 화면에 수업모아를 추가했어요', 'ok');
          }
        }).catch(function () {});
      }
      return;
    }
    /* v4.5.3 · beforeinstallprompt가 없는 안드로이드는 네이버 스킴을 시도하고, 안 열리면 1초 뒤 인라인 안내로 복귀 */
    if (isAndroidDeviceUA()) {
      tryNaverAddShortcut();
      return;
    }
    installState.guideOpen = !installState.guideOpen;
    syncHomeInstallGuide();
  }

  function closeHomeInstallGuide() {
    installState.guideOpen = false;
    syncHomeInstallGuide();
  }

  /* ------------------------------------------------------------------ */
  /* v4.6.10 · 홈 화면 추가 안내 팝업 (PWA 설치 유도)                      */
  /*   - 독립 실행(standalone)이 아닐 때만, '저장'·'내 캘린더' 탭에 들어올 때 노출
     - 다른 모달(친구 초대 팝업 등)이 열려 있으면 겹치지 않게 기다렸다가 노출
     - × / 딤 / 나중에 할게요: sessionStorage로 이번 세션만 닫기
     - 다시 보지 않기: localStorage에 영구 저장
     - 📲 홈 화면에 추가하기: beforeinstallprompt 있으면 바로 설치창,
       없으면 안내 박스 강조 + 현재 환경에 맞는 1줄 안내                     */
  /* ------------------------------------------------------------------ */
  var LS_HOME_ADD_PROMPT_NEVER = 'suupmoa_home_add_prompt_never_v1';
  var LS_HOME_ADD_PROMPT_DONE = 'suupmoa_home_add_prompt_done_v1';
  var SS_HOME_ADD_PROMPT_DISMISSED = 'suupmoa_home_add_prompt_dismissed_v1';
  var homeAddPromptTimer = null;
  var homeAddPromptTries = 0;

  function isHomeAddPromptNever() {
    try { return localStorage.getItem(LS_HOME_ADD_PROMPT_NEVER) === '1'; } catch (e) { return false; }
  }
  function isHomeAddPromptDone() {
    try { return localStorage.getItem(LS_HOME_ADD_PROMPT_DONE) === '1'; } catch (e) { return false; }
  }
  function isHomeAddPromptSessionDismissed() {
    try { return sessionStorage.getItem(SS_HOME_ADD_PROMPT_DISMISSED) === '1'; } catch (e) { return false; }
  }
  function markHomeAddPromptDone() {
    try { localStorage.setItem(LS_HOME_ADD_PROMPT_DONE, '1'); } catch (e) {}
  }
  function markHomeAddPromptSessionDismissed() {
    try { sessionStorage.setItem(SS_HOME_ADD_PROMPT_DISMISSED, '1'); } catch (e) {}
  }
  function homeAddPromptCanShow() {
    if (isStandaloneMode()) return false;
    if (isHomeAddPromptNever() || isHomeAddPromptDone()) return false;
    if (isHomeAddPromptSessionDismissed()) return false;
    if (state.tab !== 'scraps' && state.tab !== 'calendar') return false;
    return true;
  }
  function clearHomeAddPromptTimer() {
    if (homeAddPromptTimer) { clearTimeout(homeAddPromptTimer); homeAddPromptTimer = null; }
  }
  /* 다른 모달이 열려 있으면 겹치지 않게 잠시 기다렸다가 연다 */
  function maybeShowHomeAddPrompt() {
    if (state.ui.homeAddPrompt) return;
    if (!homeAddPromptCanShow()) return;
    if (isAnyModalOpen() || inviteState.redeemBusy) {
      if (!homeAddPromptTimer && homeAddPromptTries < 75) {
        homeAddPromptTries += 1;
        homeAddPromptTimer = setTimeout(function () { homeAddPromptTimer = null; maybeShowHomeAddPrompt(); }, 400);
      }
      return;
    }
    homeAddPromptTries = 0;
    state.ui.homeAddPrompt = { highlight: false, guide: '', tick: 0 };
    renderModal();
  }
  function dismissHomeAddPrompt(permanent) {
    if (permanent) {
      try { localStorage.setItem(LS_HOME_ADD_PROMPT_NEVER, '1'); } catch (e) {}
    } else {
      markHomeAddPromptSessionDismissed();
    }
    clearHomeAddPromptTimer();
    if (!state.ui.homeAddPrompt) return;
    state.ui.homeAddPrompt = null;
    renderModal();
  }
  function homeAddPromptGuideText() {
    if (isInAppBrowserUA()) return '카톡·인앱 메뉴(⋮) → 다른 브라우저로 열기 후 홈 화면에 추가해 주세요.';
    if (isIOSDeviceUA()) return '사파리 아래 공유(□↑) → 홈 화면에 추가를 눌러 주세요.';
    return '크롬·삼성 오른쪽 위 ⋮ → 홈 화면에 추가를 눌러 주세요.';
  }
  function highlightHomeAddGuide(text) {
    if (!state.ui.homeAddPrompt) return;
    state.ui.homeAddPrompt.highlight = true;
    state.ui.homeAddPrompt.guide = text || homeAddPromptGuideText();
    state.ui.homeAddPrompt.tick = (Number(state.ui.homeAddPrompt.tick) || 0) + 1;
    renderModal();
  }
  function onHomeAddPromptInstall() {
    if (!state.ui.homeAddPrompt) return;
    var dp = installState.deferredPrompt;
    if (dp && typeof dp.prompt === 'function') {
      installState.deferredPrompt = null;
      var choicePromise = null;
      try {
        dp.prompt();
        choicePromise = dp.userChoice;
      } catch (e) { choicePromise = null; }
      if (choicePromise && typeof choicePromise.then === 'function') {
        choicePromise.then(function (choice) {
          if (choice && choice.outcome === 'accepted') {
            installState.accepted = true;
            markHomeAddPromptDone();
            clearHomeAddPromptTimer();
            state.ui.homeAddPrompt = null;
            renderModal();
            toast('홈 화면에 수업모아를 추가했어요', 'ok');
          } else if (state.ui.homeAddPrompt) {
            highlightHomeAddGuide('설치 창을 닫았어요. 위 방법으로도 홈 화면에 추가할 수 있어요.');
          }
        }).catch(function () {});
      } else {
        highlightHomeAddGuide(homeAddPromptGuideText());
      }
      return;
    }
    /* beforeinstallprompt 없음(아이폰·사파리·카톡 인앱 등): 안내 박스 강조 + 1줄 안내 */
    highlightHomeAddGuide(homeAddPromptGuideText());
  }
  function renderHomeAddPromptModal() {
    var p = state.ui.homeAddPrompt || {};
    var hl = !!p.highlight;
    var tick = String(Number(p.tick) || 0);
    var guide = p.guide ? String(p.guide) : '';
    return '<div class="pwaadd-layer" id="homeAddPromptModal" role="dialog" aria-modal="true" aria-labelledby="homeAddPromptTitle">'
      + '<div class="pwaadd-backdrop" data-action="pwaadd-close" aria-hidden="true"></div>'
      + '<div class="pwaadd-modal" data-tick="' + esc(tick) + '">'
      +   '<button type="button" class="pwaadd-close" data-action="pwaadd-close" aria-label="닫기">×</button>'
      +   '<div class="pwaadd-icon"><img src="./icon-192.png" alt="수업모아 앱 아이콘" width="64" height="64"></div>'
      +   '<div class="pwaadd-badge"><span aria-hidden="true">💡</span> 처음 오셨다면 꼭 확인해 주세요</div>'
      +   '<h2 class="pwaadd-title" id="homeAddPromptTitle">저장한 공고가 사라지지 않게<br>홈 화면에 추가해 주세요</h2>'
      +   '<p class="pwaadd-body">카톡·일반 브라우저로 열면 저장 공간이 나뉘어<br><b>저장한 공고와 설정이 안 보일 수 있어요.</b><br>홈 화면에 추가해 두고 쓰시면 그대로 유지돼요.</p>'
      +   '<div class="pwaadd-guide' + (hl ? ' is-highlight' : '') + '" id="homeAddPromptGuideBox"' + (hl ? ' data-tick="' + esc(tick) + '"' : '') + '>'
      +     '<div class="pwaadd-row"><span class="pwaadd-chip">갤럭시</span><span class="pwaadd-row-text">크롬·삼성 오른쪽 위 ⋮ → <b>홈 화면에 추가</b></span></div>'
      +     '<div class="pwaadd-sep" aria-hidden="true"></div>'
      +     '<div class="pwaadd-row"><span class="pwaadd-chip">아이폰</span><span class="pwaadd-row-text">사파리 아래 공유 □↑ → <b>홈 화면에 추가</b></span></div>'
      +     '<p class="pwaadd-note">※ 카톡 안에서 열었다면 먼저 메뉴(⋮) → <b>다른 브라우저로 열기</b> 후 추가해 주세요.</p>'
      +   '</div>'
      +   (guide ? '<p class="pwaadd-guide-tip" id="homeAddPromptGuide" role="status" aria-live="polite">' + esc(guide) + '</p>' : '')
      +   '<button type="button" class="pwaadd-primary" data-action="pwaadd-install"><span aria-hidden="true">📲</span> 홈 화면에 추가하기</button>'
      +   '<div class="pwaadd-foot">'
      +     '<button type="button" class="pwaadd-textbtn" data-action="pwaadd-close">나중에 할게요</button>'
      +     '<span class="pwaadd-foot-sep" aria-hidden="true">|</span>'
      +     '<button type="button" class="pwaadd-textbtn pwaadd-textbtn-muted" data-action="pwaadd-never">다시 보지 않기</button>'
      +   '</div>'
      + '</div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* v4.6.3 · PWA 홈 화면 설치 추적 (public.pwa_install_events)            */
  /*   - appinstalled: 홈 화면 설치가 끝났을 때 1회 전송                   */
  /*   - standalone_open: 설치된 앱(standalone)으로 열 때 기기당 1일 1회   */
  /*   - 네트워크·4xx·5xx·CORS·오프라인 실패는 조용히 무시(콘솔 오류 0)    */
  /* ------------------------------------------------------------------ */
  var LS_PWA_DEVICE_ID = 'suupmoa_device_id';
  var LS_PWA_OPEN_DATE = 'suupmoa_pwa_open_date';
  var pwaAppInstalledSent = false;

  function pwaDeviceId() {
    var id = '';
    try { id = localStorage.getItem(LS_PWA_DEVICE_ID) || ''; } catch (e) { id = ''; }
    if (id) return id;
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') id = String(window.crypto.randomUUID());
    } catch (e2) { id = ''; }
    if (!id) {
      id = 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
        var r = Math.random() * 16 | 0;
        var v = (c === 'x') ? r : ((r & 0x3) | 0x8);
        return v.toString(16);
      });
    }
    try { localStorage.setItem(LS_PWA_DEVICE_ID, id); } catch (e3) {}
    return id;
  }

  function pwaPlatform() {
    try {
      var nav = window.navigator || {};
      var ua = String(nav.userAgent || '');
      if (/Android/i.test(ua)) return 'android';
      if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
      if (/Macintosh/i.test(ua) && Number(nav.maxTouchPoints || 0) > 1) return 'ios';
      if (/Windows NT|Macintosh|X11|Linux|CrOS/i.test(ua)) return 'desktop';
    } catch (e) {}
    return 'unknown';
  }

  function pwaTodayKey() {
    var d = new Date();
    var m = d.getMonth() + 1;
    var day = d.getDate();
    return d.getFullYear() + '-' + (m < 10 ? '0' + m : m) + '-' + (day < 10 ? '0' + day : day);
  }

  function pwaStoredAccessToken() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (!k || !/^sb-.*-auth-token/i.test(k)) continue;
        var raw = localStorage.getItem(k);
        if (!raw) continue;
        try {
          var obj = JSON.parse(raw);
          if (obj && typeof obj.access_token === 'string' && obj.access_token) return obj.access_token;
        } catch (e2) {}
      }
    } catch (e) {}
    return '';
  }

  /* 로그인 세션 확인이 끝난 뒤에 보내 사용자 ID·토큰을 payload에 담는다 (최대 1.5초 기다림) */
  function pwaWhenAuthSettled(cb) {
    var waited = 0;
    function run() {
      var pending = false;
      try { pending = !!(authState && authState.loading); } catch (e) {}
      if (pending && waited < 1500) {
        waited += 100;
        setTimeout(run, 100);
        return;
      }
      try { cb(); } catch (e2) {}
    }
    run();
  }

  function sendPwaInstallEvent(eventType) {
    try {
      if (eventType !== 'appinstalled' && eventType !== 'standalone_open') return;
      var cfg = getAuthConfig();
      if (!cfg.configured || !cfg.url) return;
      var deviceId = pwaDeviceId();
      if (!deviceId) return;
      var user = (authState && authState.user) ? authState.user : null;
      var session = (authState && authState.session) ? authState.session : null;
      var token = (session && session.access_token) ? String(session.access_token) : '';
      if (!token) token = pwaStoredAccessToken();
      if (!token) token = cfg.anon;
      var payload = {
        device_id: deviceId,
        user_id: (user && user.id) ? user.id : null,
        event_type: eventType,
        platform: pwaPlatform(),
        app_version: APP_VERSION
      };
      var res = fetch(cfg.url.replace(/\/+$/, '') + '/rest/v1/pwa_install_events', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'apikey': cfg.anon,
          'Authorization': 'Bearer ' + token,
          'Prefer': 'return=minimal'
        },
        body: JSON.stringify(payload),
        keepalive: true
      });
      if (res && typeof res.catch === 'function') res.catch(function () {});
    } catch (e) {}
  }

  function trackPwaAppInstalled() {
    try {
      if (pwaAppInstalledSent) return;
      pwaAppInstalledSent = true;
      pwaWhenAuthSettled(function () { sendPwaInstallEvent('appinstalled'); });
    } catch (e) {}
  }

  function trackPwaStandaloneOpen() {
    try {
      if (isStandaloneMode() !== true) return;
      var today = pwaTodayKey();
      var last = '';
      try { last = localStorage.getItem(LS_PWA_OPEN_DATE) || ''; } catch (e) { last = ''; }
      if (last === today) return;
      try { localStorage.setItem(LS_PWA_OPEN_DATE, today); } catch (e2) {}
      pwaWhenAuthSettled(function () { sendPwaInstallEvent('standalone_open'); });
    } catch (e3) {}
  }

  /* ------------------------------------------------------------------ */
  /* v4.6.6 · 방문·사용시간 수집 (POST /api/usage)                        */
  /*   - 앱 진입마다 새 session_id · start 1회, 화면이 보일 때 30초마다 ping */
  /*   - 탭 전환: 이전 탭에 머문 시간은 이전 탭으로 정산, 새 탭 조회는 1회 기록 */
  /*   - 숨김/종료: sendBeacon(end) · 복귀: ping(0초)으로 이어서 기록        */
  /*   - 오프라인·실패·CORS 오류는 모두 조용히 무시 (UI·콘솔 오류 0)        */
  /* ------------------------------------------------------------------ */
  var USAGE_API_URL = 'https://suupmoa.vercel.app/api/usage';
  var USAGE_PING_MS = 30000;
  var USAGE_MAX_DELTA_SEC = 120;
  var USAGE_VIEW_DEBOUNCE_MS = 400;
  var usageTrack = {
    sessionId: '',
    started: false,
    active: false,
    lastSentAt: 0,
    lastToken: '',
    pingTimer: null,
    viewTimer: null,
    queue: null,
    backoffUntil: 0 /* v4.6.9 · /api/usage 429 rate_limited + Retry-After 시 잠시 쉼 */
  };

  function usageUuid() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return String(window.crypto.randomUUID());
    } catch (e) {}
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0;
      var v = (c === 'x') ? r : ((r & 0x3) | 0x8);
      return v.toString(16);
    });
  }

  function usageCurrentToken() {
    try {
      if (authState && authState.session && authState.session.access_token) return String(authState.session.access_token);
    } catch (e) {}
    return pwaStoredAccessToken();
  }

  function usageIsVisible() {
    try { return document.visibilityState !== 'hidden'; } catch (e) { return true; }
  }

  function usageElapsedSec() {
    if (!usageTrack.lastSentAt) return 0;
    return Math.max(0, Math.floor((Date.now() - usageTrack.lastSentAt) / 1000));
  }

  function usageClampDelta(sec) {
    var n = Number(sec);
    if (!isFinite(n) || n < 0) n = 0;
    return Math.min(USAGE_MAX_DELTA_SEC, Math.floor(n));
  }

  /* v4.6.7 · 큐에 넣은 작업이 돌려준 Promise(요청 응답 완료·실패)를 기다린 뒤 다음 작업을 실행한다.
     탭을 빨리 바꿔도 ping(이전 탭) → ping(새 탭)이 응답 순서대로 보내진다. */
  function usageEnqueue(fn) {
    var prev = usageTrack.queue || Promise.resolve();
    usageTrack.queue = prev.then(fn, fn).then(function () {}, function () {});
  }

  function usagePayload(event, tab, delta) {
    return {
      session_id: usageTrack.sessionId,
      device_id: pwaDeviceId(),
      event: event,
      tab: (typeof tab === 'string' && tab) ? tab : state.tab,
      duration_delta_sec: usageClampDelta(delta),
      is_standalone: isStandaloneMode() === true,
      platform: pwaPlatform()
    };
  }

  function usageFetch(payload) {
    try {
      var headers = { 'Content-Type': 'application/json' };
      var token = usageCurrentToken();
      if (token) headers['Authorization'] = 'Bearer ' + token;
      usageTrack.lastToken = token;
      var req = fetch(USAGE_API_URL, {
        method: 'POST',
        headers: headers,
        body: JSON.stringify(payload),
        keepalive: true,
        credentials: 'omit',
        cache: 'no-store'
      });
      /* v4.6.7 · 응답이 끝날 때(또는 실패할 때) 이 Promise가 풀리고, 그 뒤에 큐의 다음 요청이 나간다 */
      /* v4.6.9 · 429 rate_limited + Retry-After를 받으면 그 시간만큼 새 usage 요청을 쉰다 */
      if (req && typeof req.then === 'function') return req.then(function (res) {
        try {
          if (res && res.status === 429) {
            var ra = res.headers && typeof res.headers.get === 'function' ? Number(res.headers.get('Retry-After')) : NaN;
            var waitSec = (isFinite(ra) && ra > 0) ? Math.min(300, Math.ceil(ra)) : 60;
            usageTrack.backoffUntil = Date.now() + waitSec * 1000;
          } else if (res && res.ok) {
            usageTrack.backoffUntil = 0;
          }
        } catch (e) {}
      }, function () {});
      return Promise.resolve();
    } catch (e) { return Promise.resolve(); }
  }

  function usageSendBeacon(payload) {
    var body = JSON.stringify(payload);
    try {
      if (navigator && typeof navigator.sendBeacon === 'function') {
        var blob = new Blob([body], { type: 'text/plain;charset=UTF-8' });
        if (navigator.sendBeacon(USAGE_API_URL, blob)) return;
      }
    } catch (e) {}
    try {
      var req = fetch(USAGE_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=UTF-8' },
        body: body,
        keepalive: true,
        credentials: 'omit',
        cache: 'no-store'
      });
      if (req && typeof req.then === 'function') req.then(function () {}, function () {});
    } catch (e2) {}
  }

  function usageSend(event, tab, delta) {
    if (!usageTrack.sessionId) return;
    /* v4.6.9 · /api/usage가 429를 보낸 뒤 Retry-After 시간 동안은 보내지 않고 건너뜀 */
    if (event !== 'end' && usageTrack.backoffUntil && Date.now() < usageTrack.backoffUntil) return;
    var d = (typeof delta === 'number') ? delta : usageElapsedSec();
    var payload = usagePayload(event, tab, d);
    usageTrack.lastSentAt = Date.now();
    if (event === 'end') {
      usageSendBeacon(payload);
      return;
    }
    usageEnqueue(function () { return usageFetch(payload); });
  }

  function usageStopTimer() {
    if (usageTrack.pingTimer) {
      clearInterval(usageTrack.pingTimer);
      usageTrack.pingTimer = null;
    }
    if (usageTrack.viewTimer) {
      clearTimeout(usageTrack.viewTimer);
      usageTrack.viewTimer = null;
    }
  }

  function usageStartTimer() {
    if (usageTrack.pingTimer) clearInterval(usageTrack.pingTimer);
    usageTrack.pingTimer = setInterval(function () {
      try {
        if (!usageTrack.started || !usageTrack.active || !usageIsVisible()) return;
        var elapsed = usageElapsedSec();
        if (elapsed <= 0) return;
        usageSend('ping', state.tab, elapsed);
      } catch (e) {}
    }, USAGE_PING_MS);
  }

  function startUsageTracking() {
    try {
      if (usageTrack.started) return;
      usageTrack.sessionId = usageUuid();
      usageTrack.started = true;
      usageTrack.active = true;
      usageTrack.lastSentAt = Date.now();
      usageTrack.lastToken = usageCurrentToken();
      usageSend('start', state.tab, 0);
      usageStartTimer();
      /* 로그인 세션 확인 중이면 확인되자마자 ping으로 회원 귀속 */
      var wasLoading = false;
      try { wasLoading = !!(authState && authState.loading); } catch (e) {}
      if (wasLoading) {
        pwaWhenAuthSettled(function () {
          try {
            if (!usageTrack.started || !usageTrack.active || !usageIsVisible()) return;
            if (usageTrack.lastToken) return;
            if (!usageCurrentToken()) return;
            usageSend('ping', state.tab, usageElapsedSec());
          } catch (e) {}
        });
      }
    } catch (e) {}
  }

  /* 탭 전환: 직전 탭에 머문 시간은 직전 탭으로 보내고, 새 탭 조회는 잠깐 모아 1회만 보낸다 */
  function usageOnTabChange(prevTab) {
    try {
      if (!usageTrack.started || !usageTrack.active || !usageIsVisible()) return;
      if (prevTab && prevTab !== state.tab) {
        var elapsed = usageElapsedSec();
        if (elapsed >= 1) usageSend('ping', prevTab, elapsed);
      }
      if (usageTrack.viewTimer) { clearTimeout(usageTrack.viewTimer); usageTrack.viewTimer = null; }
      usageTrack.viewTimer = setTimeout(function () {
        usageTrack.viewTimer = null;
        try {
          if (!usageTrack.started || !usageTrack.active || !usageIsVisible()) return;
          usageSend('ping', state.tab, usageElapsedSec());
        } catch (e) {}
      }, USAGE_VIEW_DEBOUNCE_MS);
    } catch (e) {}
  }

  /* 로그인·로그아웃으로 토큰이 바뀌면 바로 ping으로 회원 귀속(익명 세션 → 회원) */
  function usageOnAuthSessionChange() {
    try {
      if (!usageTrack.started || !usageTrack.active || !usageIsVisible()) return;
      var token = usageCurrentToken();
      if (token === usageTrack.lastToken) return;
      if (!token) { usageTrack.lastToken = ''; return; }
      usageSend('ping', state.tab, usageElapsedSec());
    } catch (e) {}
  }

  function usageOnHidden() {
    try {
      if (!usageTrack.started || !usageTrack.active) return;
      usageTrack.active = false;
      usageStopTimer();
      usageSend('end', state.tab, usageElapsedSec());
    } catch (e) {}
  }

  function usageOnVisible() {
    try {
      if (!usageTrack.started || usageTrack.active) return;
      usageTrack.active = true;
      usageTrack.lastSentAt = Date.now();
      usageTrack.lastToken = usageCurrentToken();
      usageSend('ping', state.tab, 0);
      usageStartTimer();
    } catch (e) {}
  }

  try {
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState === 'hidden') usageOnHidden();
      else if (document.visibilityState === 'visible') usageOnVisible();
    });
    window.addEventListener('pagehide', function () { usageOnHidden(); });
  } catch (e) {}

  /* 설치창을 띄울 수 있을 때(안드로이드 크롬 등)와 설치가 끝났을 때를 기억해 둔다 */
  try {
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      installState.deferredPrompt = e;
      /* 설치창을 바로 띄울 수 있게 되면 열려 있던 안내 문구는 닫는다 */
      if (installState.guideOpen) { installState.guideOpen = false; syncHomeInstallGuide(); }
    });
    window.addEventListener('appinstalled', function () {
      /* v4.5.1 · 토스트만 띄우고 버튼은 계속 '수업모아 바로가기 추가 ↓' 활성 유지 */
      installState.guideOpen = false;
      syncHomeInstallGuide();
      toast('홈 화면에 수업모아를 추가했어요', 'ok');
      markHomeAddPromptDone(); /* v4.6.10 · 홈 화면 추가 안내 팝업 완료 상태 */
      if (state.ui.homeAddPrompt) { clearHomeAddPromptTimer(); state.ui.homeAddPrompt = null; renderModal(); }
      trackPwaAppInstalled(); /* v4.6.3 · 설치 완료 1회 전송 */
    });
  } catch (e) {}

  /* ------------------------------------------------------------------ */
  /* 데이터 로드                                                          */
  /* ------------------------------------------------------------------ */

  function fetchJson(url) {
    return fetch(url, { cache: 'no-store' }).then(function (res) {
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res.json();
    });
  }

  function loadData() {
    if (state.loading) return;
    state.loading = true;
    state.postingsError = null;
    state.metaError = null;
    state.schoolsError = null;
    subRegionCache = {};
    dongIndexCache = null;
    subjectAnalysisCache = {};
    render();

    var pPromise = fetchJson(DATA_URLS.postings).then(function (data) {
      if (!Array.isArray(data)) throw new Error('공고 데이터 형식이 올바르지 않아요');
      state.postings = data.filter(function (x) { return x && typeof x === 'object' && typeof x.id === 'string'; });
    }).catch(function (err) {
      state.postingsError = (err && err.message) ? err.message : '불러오기 실패';
    });

    var sPromise = fetchJson(DATA_URLS.schools).then(function (data) {
      state.schools = Array.isArray(data) ? data.filter(function (x) { return x && typeof x === 'object' && x.name; }) : [];
    }).catch(function (err) {
      state.schools = [];
      state.schoolsError = (err && err.message) ? err.message : '불러오기 실패';
    });

    var mPromise = fetchJson(DATA_URLS.meta).then(function (data) {
      state.meta = (data && typeof data === 'object' && !Array.isArray(data)) ? data : null;
      if (!state.meta) state.metaError = '메타 데이터 형식 오류';
    }).catch(function (err) {
      state.meta = null;
      state.metaError = (err && err.message) ? err.message : '불러오기 실패';
    });

    var ePromise = loadExclusivePostings(); /* v4.6.11 · 수업모아 단독 의뢰(API 우선 · 실패 시 공개용 6건 폴백) */

    Promise.all([pPromise, sPromise, mPromise, ePromise]).then(function () {
      state.loading = false;
      state.loaded = !state.postingsError;
      syncRegionsFromData();
      hydrateTodoSchools();
      render();
    });
  }

  function getPosting(id) {
    for (var i = 0; i < state.postings.length; i++) {
      if (state.postings[i].id === id) return state.postings[i];
    }
    return null;
  }
  function getEvent(id) {
    for (var i = 0; i < state.events.length; i++) {
      if (state.events[i].id === id) return state.events[i];
    }
    return null;
  }
  function sortedEvents() {
    return state.events.slice().sort(function (a, b) {
      if (a.day !== b.day) return a.day - b.day;
      return (parseTimeToMin(a.start) || 0) - (parseTimeToMin(b.start) || 0);
    });
  }

  /* ------------------------------------------------------------------ */
  /* 공고 계산 로직                                                       */
  /* ------------------------------------------------------------------ */

  function effectiveDays(p) {
    var set = {};
    if (Array.isArray(p.days)) {
      p.days.forEach(function (d) { if (Number.isInteger(d) && d >= 1 && d <= 7) set[d] = true; });
    }
    if (Array.isArray(p.schedules)) {
      p.schedules.forEach(function (s) {
        if (s && Number.isInteger(s.day) && s.day >= 1 && s.day <= 7) set[s.day] = true;
      });
    }
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }

  function resolveDeadline(p) {
    if (!p || !p.deadline) return null;
    var d = toDate(p.deadline);
    if (!d) return null;
    if (p.deadlinePrecision === 'date') {
      var k = kstInfo(d);
      // 날짜만 있는 마감은 그날 23:59:59(KST)까지로 본다
      d = new Date(Date.UTC(k.y, k.m - 1, k.d, 14, 59, 59));
    }
    return d;
  }

  function deadlineInfo(p, now) {
    now = now || new Date();
    var dl = resolveDeadline(p);
    if (!dl) return { status: 'unknown', short: '마감일 미기재', daysLeft: null, urgency: 0, date: null };
    if (dl.getTime() <= now.getTime()) return { status: 'closed', short: '마감됨', daysLeft: 0, urgency: 0, date: dl };
    var a = kstInfo(now), b = kstInfo(dl);
    var days = Math.round((b.dayUTC - a.dayUTC) / 86400000);
    if (days <= 0) return { status: 'today', short: 'D-DAY', daysLeft: 0, urgency: 3, date: dl };
    if (days <= 3) return { status: 'soon', short: 'D-' + days + ' · 임박', daysLeft: days, urgency: 2, date: dl };
    return { status: 'open', short: 'D-' + days, daysLeft: days, urgency: 1, date: dl };
  }

  /* v4.6.9 · 카드 날짜 옆 컴팩트 D-day 배지: D-N / 오늘 마감 / 마감 */
  function deadlineBadgeText(dl) {
    if (!dl || dl.status === 'unknown') return '';
    if (dl.status === 'closed') return '마감';
    if (dl.status === 'today') return '오늘 마감';
    return 'D-' + dl.daysLeft;
  }
  function deadlineBadgeHTML(dl) {
    var t = deadlineBadgeText(dl);
    if (!t) return '';
    return '<span class="ddl ddl-' + esc(dl.status) + '">' + esc(t) + '</span>';
  }

  function deadlineFullText(p) {
    var dl = resolveDeadline(p);
    if (!dl) return '마감일 미기재';
    var k = kstInfo(dl);
    var hasTime = p.deadlinePrecision !== 'date';
    return k.y + '-' + pad2(k.m) + '-' + pad2(k.d) + ' (' + DAY_NAMES[k.dow] + ')' + (hasTime ? ' ' + pad2(k.hh) + ':' + pad2(k.mm) : '');
  }

  function deadlineFootText(p) {
    var dl = resolveDeadline(p);
    if (!dl) return '마감일 미기재';
    var k = kstInfo(dl);
    var t = kstInfo(new Date());
    var hasTime = p.deadlinePrecision !== 'date';
    var prefix = (k.ymd === t.ymd) ? '오늘 ' : (k.m + '/' + k.d + ' ');
    return '마감 ' + prefix + (hasTime ? pad2(k.hh) + ':' + pad2(k.mm) : '');
  }

  /* v4.1.2 · 강사료 칸에 공고문 문단(대전신계초 등)이 들어온 경우 카드·상세에 그대로 뿌리지 않는다 */
  function looksLikeParagraphPay(txt) {
    var t = String(txt || '').trim();
    if (t.length <= 60) return false;
    var hasWon = /\d[\d,]*\s*원/.test(t);
    var docLike = /(공고\s*제|모집\s*공고|모집하오니|지원\s*바랍니다|운영과\s*관련|아래와\s*같이|1\.\s|Ⅰ\.|가\.\s|순\s*프로그램|프로그램명|모집\s*분야|담당\s*업무)/.test(t);
    if (docLike) return true;
    if (!hasWon) return true;
    return t.length > 110;
  }

  function payTextInfo(p) {
    if (p.payText !== null && p.payText !== undefined) {
      var txt = String(p.payText).trim();
      if (txt) {
        if (looksLikeParagraphPay(txt)) return { text: '상세 원문 확인 필요', paragraph: true };
        // payText가 "시급"처럼 금액 없는 짧은 표현이면 payAmount와 합쳐 보여준다.
        if (!/\d/.test(txt)) {
          if (isFiniteNum(p.payAmount) && p.payAmount > 0) {
            return { text: txt + ' ' + fmtNum(p.payAmount) + '원', paragraph: false };
          }
          /* v4.6.7 · 금액 없이 '시급'·'월급'만 있는 경우 → '시급(금액 미기재)'처럼 금액이 없다는 것을 분명히 */
          return { text: txt + '(금액 미기재)', paragraph: false };
        }
        return { text: txt, paragraph: false };
      }
    }
    if (isFiniteNum(p.payAmount) && p.payAmount > 0) {
      return { text: (p.payType ? p.payType + ' ' : '') + fmtNum(p.payAmount) + '원', paragraph: false };
    }
    /* v4.6.7 · 금액은 없고 payType('시급'·'월급' 등)만 있는 경우 → '시급(금액 미기재)' */
    var pt = (p.payType === null || p.payType === undefined) ? '' : String(p.payType).trim();
    if (pt) return { text: pt + '(금액 미기재)', paragraph: false };
    return { text: '미기재', paragraph: false };
  }

  function payText(p) {
    return payTextInfo(p).text;
  }

  /* ---- v4.1.2 · 과목 추출 · 복합 공고 · 시간표 복제 방어 ---- */
  var subjectAnalysisCache = {};

  var SUBJECT_DETECT_ORDER = ['요리', '수학', '보드게임', '코딩', '컴퓨터', '과학', '미술', '음악', '체육', '영어', '제2외국어', '국어', '독서논술', '사회', '연극영상', '인성상담', '진로동아리'];
  var SUBJECT_DETECT_LABEL = { '제2외국어': '중국어·한자', '연극영상': '연극·영상', '인성상담': '인성·상담', '진로동아리': '진로·동아리' };
  var SUBJECT_DETECT = {
    '요리': ['요리', '제과', '제빵', '베이킹', '쿠킹', '키즈셰프', '아동요리', '창의요리', '전통음식'],
    '수학': ['수학', '주산', '암산', '산수', '퍼즐수학', '교구수학', '사고력수학', '창의수학', '놀이수학', '기초수학'],
    '보드게임': ['보드게임', '바둑', '체스', '장기', '멘사보드'],
    '코딩': ['코딩', '로봇', '프로그래밍', '소프트웨어', '인공지능', '스크래치', '엔트리', '드론', '3D프린팅', '레고', '피지컬컴퓨팅', 'SW'],
    '컴퓨터': ['컴퓨터', '타자', '파워포인트', 'PPT', '엑셀', '스마트폰', '영상편집', '사진편집', '정보컴퓨터'],
    '과학': ['과학', '생명과학', '물리', '화학', '천문', '발명', '생태', '과학탐구', '과학실험', '창의과학', '생명탐구', '교과과학'],
    '미술': ['미술', '회화', '드로잉', '공예', '클레이', '도예', '목공', '캘리그라피', '만화', '애니메이션', '웹툰', '종이접기', '토탈공예', '창의미술', '색채', '판화', '업사이클', '종이공예'],
    '음악': ['음악', '피아노', '바이올린', '첼로', '우쿨렐레', '우크렐레', '오카리나', '국악', '가야금', '해금', '사물놀이', '난타', '합창', '오케스트라', '밴드', '리코더', '칼림바', '플루트', '드럼', '관악', '현악'],
    '체육': ['체육', '스포츠', '축구', '농구', '배드민턴', '탁구', '배구', '야구', '피구', '줄넘기', '태권도', '유도', '검도', '수영', '스케이트', '인라인', '댄스', '방송댄스', 'K-POP', '케이팝', '무용', '발레', '요가', '뉴스포츠', '풋살', '골프', '음악줄넘기', '표현무용', '한국무용', '스트리트댄스', '치어리딩', '유아체육', '놀이체육', '신체활동', '신체놀이'],
    '영어': ['영어', '원어민', '파닉스', '영어회화', '영어놀이', '영어독서', '영어교실'],
    '제2외국어': ['중국어', '일본어', '한자', '한문', '스페인어', '프랑스어', '독일어', '러시아어', '베트남어', '아랍어'],
    '국어': ['국어', '문학', '작문', '화법'],
    '독서논술': ['독서', '논술', '글쓰기', '토론', '동화구연', '책놀이', '창의독서', '신문활용', 'NIE', '그림책', '독서논술'],
    '사회': ['한국사', '세계사', '역사', '지리', '도덕', '윤리', '경제', '정치'],
    '연극영상': ['연극', '영화', '뮤지컬', '영상제작', '영상편집', '미디어', '스피치', '방송제작'],
    '인성상담': ['인성', '심리', '상담', '놀이치료', '사회정서', '예절', '다문화', '자존감'],
    '진로동아리': ['진로', '직업', '창업', '자유학기', '동아리']
  };
  var SUBJECT_TOKEN_HINTS = ['국어', '수학', '영어', '과학', '사회', '역사', '도덕', '음악', '미술', '체육', '한자', '한문', '중국어', '일본어', '물리', '화학', '생물', '지리', '윤리', '가정', '정보', '컴퓨터', '코딩', '로봇', '요리', '제과', '제빵', '보드게임', '바둑', '체스', '댄스', '연극', '영화', '미디어', '상담', '보건', '특수', '유아', '주산', '바이올린', '피아노', '우쿨렐레', '합창', '오케스트라', '독서', '논술', '글쓰기', '토론', '만화', '애니메이션', '공예', '클레이', '도예', '드론', 'AI', 'SW', '소프트웨어', '발명', '생태', '과학실험', '과학탐구', '영어회화', '원어민', '파닉스', '쿠킹', '쿠키', '셰프', '베이킹'];

  function cleanSubjectTokens(p) {
    var raw = (p && p.subject !== null && p.subject !== undefined) ? String(p.subject).trim() : '';
    if (!raw || raw === '-') return [];
    var parts = [];
    if (raw.indexOf('>') !== -1) {
      var re = /([가-힣A-Za-z]+)\s*>/g, m;
      while ((m = re.exec(raw))) parts.push(m[1]);
      if (!parts.length) parts = [raw];
    } else {
      parts = raw.split(/[,\n\/·ㆍ|]+/);
    }
    var out = [];
    parts.forEach(function (t) {
      t = String(t || '').replace(/\([^)]*\)/g, '').replace(/\s*\d+\s*명.*$/, '').trim();
      if (!t) return;
      if (t.length > 12) t = t.slice(0, 11) + '…';
      if (out.indexOf(t) === -1) out.push(t);
    });
    return out;
  }

  function isSubjectLikeToken(t) {
    var s = String(t || '').trim();
    if (!s) return false;
    for (var i = 0; i < SUBJECT_TOKEN_HINTS.length; i++) {
      if (s.indexOf(SUBJECT_TOKEN_HINTS[i]) !== -1) return true;
    }
    return false;
  }

  function detectSubjectHits(p) {
    var hay = [p && p.title, p && p.descExcerpt, p && p.subject, p && p.jobField].filter(Boolean).join(' ').toLowerCase();
    if (!hay) return [];
    var out = [];
    SUBJECT_DETECT_ORDER.forEach(function (cat) {
      var terms = SUBJECT_DETECT[cat] || [];
      for (var i = 0; i < terms.length; i++) {
        if (termInHaystack(hay, terms[i])) {
          out.push({ cat: cat, label: SUBJECT_DETECT_LABEL[cat] || cat, term: terms[i] });
          break;
        }
      }
    });
    return out;
  }

  function scheduleNoteDayInfo(note) {
    var n = String(note || '');
    if (/월\s*[~\-–]\s*금|매일|주\s*5일|주5일/.test(n)) return { all: true, days: ['월', '화', '수', '목', '금'] };
    n = n.replace(/\d+\s*월/g, ' ').replace(/\d+\s*일/g, ' ');
    var set = {}, re = /(월|화|수|목|금|토|일)/g, m;
    while ((m = re.exec(n))) set[m[1]] = true;
    return { all: false, days: Object.keys(set) };
  }

  function scheduleAmbiguity(p) {
    var ss = Array.isArray(p && p.schedules) ? p.schedules : [];
    if (!ss.length) return false;
    var groups = {};
    ss.forEach(function (s) {
      if (!schedHasDay(s)) return;
      var d = Number(s.day);
      var hasTime = schedHasTime(s);
      var note = String(s.note || '');
      var key = note + '||' + (hasTime ? (s.start + '~' + s.end) : '');
      if (!groups[key]) groups[key] = { note: note, hasTime: hasTime, days: {} };
      groups[key].days[d] = true;
    });
    var keys = Object.keys(groups);
    for (var i = 0; i < keys.length; i++) {
      var g = groups[keys[i]];
      var dayNums = Object.keys(g.days);
      if (dayNums.length < 3) continue;
      var info = scheduleNoteDayInfo(g.note);
      if (info.all) continue;
      if (g.note.length > 60) return true;
      if (g.note.length > 0 && info.days.length >= 1 && info.days.length < dayNums.length) return true;
    }
    return false;
  }

  function analyzePosting(p) {
    if (!p || !p.id) return { tokens: [], hits: [], derived: [], bundle: false, ambiguousSchedule: false };
    if (subjectAnalysisCache[p.id]) return subjectAnalysisCache[p.id];
    var tokens = cleanSubjectTokens(p);
    var hits = detectSubjectHits(p);
    var derived = [];
    hits.forEach(function (h) { if (derived.indexOf(h.label) === -1) derived.push(h.label); });
    var subjectLikeCount = 0;
    tokens.forEach(function (t) { if (isSubjectLikeToken(t)) subjectLikeCount++; });
    var bundle = (derived.length >= 3) || (subjectLikeCount >= 2);
    var ambiguous = scheduleAmbiguity(p);
    var res = { tokens: tokens, hits: hits, derived: derived, bundle: bundle, ambiguousSchedule: ambiguous };
    subjectAnalysisCache[p.id] = res;
    return res;
  }

  function derivedSchoolFromTitle(p) {
    var t = String((p && p.title) || '');
    var m = t.match(/([가-힣A-Za-z0-9]{2,12}(?:초등학교|중학교|고등학교|유치원|특수학교))/);
    if (m) return m[1];
    var re = /(?:^|[\s(\[])([가-힣]{2,6}[초중고])(?=[\s)\]\/,.]|$)/g, mm;
    while ((mm = re.exec(t))) {
      var cand = mm[1];
      if (/(공고|재공|광고|모집|채용)$/.test(cand)) continue;
      return cand;
    }
    var m2 = t.match(/([가-힣A-Za-z0-9]{2,10}학교)/);
    if (m2 && m2[1] !== '방과후학교' && m2[1] !== '늘봄학교' && m2[1] !== '학교') return m2[1];
    return '';
  }

  function displaySchoolName(p) {
    if (!p) return '';
    var name = (p.school && String(p.school).trim()) || (p.schoolRaw && String(p.schoolRaw).trim()) || '';
    if (name) return name;
    return derivedSchoolFromTitle(p);
  }

  function levelFromSchoolName(name) {
    var s = String(name || '').trim();
    if (!s) return '';
    if (s.indexOf('유치원') !== -1) return '유치원';
    if (s.indexOf('초등학교') !== -1 || /초$/.test(s)) return '초등학교';
    if (s.indexOf('중학교') !== -1 || /중$/.test(s)) return '중학교';
    if (s.indexOf('고등학교') !== -1 || /고$/.test(s)) return '고등학교';
    if (s.indexOf('특수학교') !== -1) return '특수학교';
    return '';
  }

  function effectiveLevel(p) {
    if (!p) return '';
    var lv = p.level || '';
    var school = (p.school && String(p.school).trim()) || '';
    if (!school) {
      var dl = levelFromSchoolName(derivedSchoolFromTitle(p));
      if (dl) return dl;
    }
    if (!lv) {
      var dl2 = levelFromSchoolName(displaySchoolName(p));
      if (dl2) return dl2;
    }
    return lv;
  }

  function defaultSubject(p) {
    var raw = (p && p.subject !== null && p.subject !== undefined) ? String(p.subject).trim() : '';
    if (raw && raw !== '-') {
      var toks = cleanSubjectTokens(p);
      return toks.length ? toks.slice(0, 2).join('·') : raw;
    }
    var a = analyzePosting(p);
    if (a.derived.length) return a.derived[0];
    if (p.subjectGroupName) return String(p.subjectGroupName);
    if (p.type) return String(p.type);
    return '';
  }

  /* ---- 학교알리미 지표 (schools.json의 9개 필드, null 허용) ---- */

  function getSchoolForPosting(p) {
    if (!p || !state.schools.length) return null;
    var i;
    if (p.schoolId) {
      for (i = 0; i < state.schools.length; i++) {
        if (state.schools[i] && state.schools[i].id === p.schoolId) return state.schools[i];
      }
    }
    var names = [p.school, p.schoolRaw].filter(Boolean);
    for (var n = 0; n < names.length; n++) {
      for (i = 0; i < state.schools.length; i++) {
        if (state.schools[i] && state.schools[i].name === names[n]) return state.schools[i];
      }
    }
    var derived = derivedSchoolFromTitle(p);
    if (derived && derived.length <= 8) {
      for (i = 0; i < state.schools.length; i++) {
        var sc2 = state.schools[i];
        if (!sc2 || !sc2.name) continue;
        if (p.sido && sc2.sido !== p.sido) continue;
        if (sc2.name.indexOf(derived) === 0) return sc2;
      }
    }
    return null;
  }

  function fmtMetricNum(v) {
    if (!isFiniteNum(v)) return '';
    if (Number.isInteger(v)) return fmtNum(v);
    return Number(v).toFixed(1).replace(/\.0$/, '');
  }

  /*
   * schools.json 지표 필드 (각각 null일 수 있음 → null 값은 표시에서 제외)
   * students(전교생) · classes(학급 수) · avgClassSize(학급당 평균)
   * aslPrograms(방과후 강좌 수) · aslParticipants(참여 학생 수) · aslParticipationRate(참여율)
   * aslAvgClassSize(강좌당 평균) · aslBudget(예산, 원) · metricsYear(공시연도)
   *
   * [데이터 계약] aslParticipationRate는 백분율이 아니라 비율(ratio)이다.
   *   예: 0.48 → 48%, 1.25 → 125%, 5.05 → 505% (중복 수강으로 1 초과 가능)
   *   표시할 때만 Math.round(rate * 100)로 변환한다.
   */
  function rateToPercentNum(rate) {
    if (!isFiniteNum(rate)) return null;
    return Math.round(rate * 100);
  }
  function rateToPercentText(rate) {
    var pct = rateToPercentNum(rate);
    return pct === null ? '' : fmtNum(pct) + '%';
  }
  /* v4.6.4 · QA P2 — 참여율 100% 초과는 같은 학생이 여러 강좌를 듣는 중복 수강을 포함한 값 */
  function rateIsOver100(rate) {
    var pct = rateToPercentNum(rate);
    return pct !== null && pct > 100;
  }

  function schoolMetrics(p) {
    var sc = getSchoolForPosting(p);
    if (!sc) return { school: null, year: null, items: [], hasMetrics: false };
    var defs = [
      { key: 'students', label: '전교생', unit: '명' },
      { key: 'classes', label: '학급 수', unit: '개' },
      { key: 'avgClassSize', label: '학급당 평균', unit: '명' },
      { key: 'aslPrograms', label: '방과후 강좌 수', unit: '개' },
      { key: 'aslParticipants', label: '참여 학생 수', unit: '명' },
      { key: 'aslParticipationRate', label: '방과후 참여율', unit: '%', hl: true },
      { key: 'aslAvgClassSize', label: '강좌당 평균', unit: '명' },
      { key: 'aslBudget', label: '방과후 예산', unit: '원' }
    ];
    var items = [];
    defs.forEach(function (d) {
      var v = sc[d.key];
      if (!isFiniteNum(v)) return;
      var display;
      if (d.key === 'aslParticipationRate') {
        display = fmtNum(rateToPercentNum(v)); // 비율(0.48) → 48
      } else {
        display = fmtMetricNum(v);
      }
      items.push({ key: d.key, label: d.label, unit: d.unit, value: v, display: display, hl: !!d.hl, over: (d.key === 'aslParticipationRate' && rateIsOver100(v)) });
    });
    var year = sc.metricsYear;
    if (typeof year === 'string') year = year.trim();
    if (year === '' || year === undefined || year === null) year = null;
    return { school: sc, year: year, items: items, hasMetrics: items.length > 0 };
  }

  /* 공고 카드용 학교 한 줄 메타: 학교명(크게) + 전교생 650명 · 방과후 참여율 48%(작게)
     v4.6.4 · QA P2 — 참여율 100% 초과는 '(중복 수강 포함)'을 붙이고, 지표가 없는 학교는 '지표 없음'으로 구분 */
  function cardSchoolLineHTML(p) {
    var sc = getSchoolForPosting(p);
    var name = displaySchoolName(p) || '학교명 미상';
    var meta = [];
    if (sc) {
      if (isFiniteNum(sc.students)) meta.push('전교생 ' + esc(fmtMetricNum(sc.students)) + '명');
      if (isFiniteNum(sc.aslParticipationRate)) {
        var over = rateIsOver100(sc.aslParticipationRate);
        meta.push('방과후 참여율 ' + esc(rateToPercentText(sc.aslParticipationRate))
          + (over ? ' <span class="rate-extra">(중복 수강 포함)</span>' : ''));
      }
    }
    var metaHTML = meta.length
      ? '<span class="card-school-meta">' + meta.join('<span class="dot-sep">·</span>') + '</span>'
      : '<span class="card-school-meta is-none">지표 없음</span>';
    return '<div class="card-school"><span class="card-school-name">' + esc(name) + '</span>' + metaHTML + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* v4.1 · 날짜 기준 수업 발생(occurrence) · 겹침 계산                   */
  /* ------------------------------------------------------------------ */

  function eventKind(ev) { return (ev && ev.kind === 'single') ? 'single' : 'recurring'; }
  function inPeriods(ymd, periods) {
    for (var i = 0; i < (periods || []).length; i++) {
      var p = periods[i];
      if (p && ymd >= p.start && ymd <= p.end) return true;
    }
    return false;
  }
  /* 특정 날짜(YYYY-MM-DD)에 그 수업이 실제로 열리는지 → 없으면 null */
  function eventOccurrenceOn(ev, ymd) {
    if (!ev || !isValidYmd(ymd)) return null;
    var day = dowOfYmd(ymd);
    if (!day) return null;
    if (eventKind(ev) === 'single') {
      if (ev.singleDate !== ymd) return null;
      return { ymd: ymd, day: day, start: ev.start, end: ev.end, vacation: ev.term === 'vacation' };
    }
    if (Number(ev.day) !== day) return null;
    if (ev.startDate && ymd < ev.startDate) return null;
    if (ev.endDate && ymd > ev.endDate) return null;
    if ((ev.skipDates || []).indexOf(ymd) !== -1) return null;
    if (inPeriods(ymd, ev.vacationPeriods)) {
      var vs = ev.vacationSchedules || [];
      if (vs.length) {
        for (var i = 0; i < vs.length; i++) {
          if (Number(vs[i].day) === day) return { ymd: ymd, day: day, start: vs[i].start, end: vs[i].end, vacation: true };
        }
        return null; /* 방학 중에는 지정된 요일·시간에만 수업(중복 카운트 방지) */
      }
      return { ymd: ymd, day: day, start: ev.start, end: ev.end, vacation: true };
    }
    return { ymd: ymd, day: day, start: ev.start, end: ev.end, vacation: ev.term === 'vacation' };
  }

  /* 한 주(월~일)의 실제 날짜 정보 */
  function weekInfo(offset) {
    var t = kstInfo(new Date());
    var off = Number(offset) || 0;
    var mondayUTC = t.dayUTC - (t.dow - 1) * 86400000 + off * 7 * 86400000;
    var dates = [], map = {};
    for (var d = 1; d <= 7; d++) {
      var dt = new Date(mondayUTC + (d - 1) * 86400000);
      var ymd = dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
      dates.push(ymd);
      map[d] = { m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), ymd: ymd };
    }
    return { dates: dates, map: map, monday: dates[0], sunday: dates[6], todayDow: t.dow, todayYmd: t.ymd, offset: off };
  }

  /* 그 주에 실제로 열리는 수업 목록 (학기중·방학중을 날짜로 갈라 1회씩만) */
  function expandWeekOccurrences(events, wk) {
    var out = [];
    (events || []).forEach(function (ev) {
      wk.dates.forEach(function (ymd) {
        var occ = eventOccurrenceOn(ev, ymd);
        if (!occ) return;
        out.push({
          ev: ev, id: ev.id, ymd: ymd, day: occ.day, start: occ.start, end: occ.end,
          vacation: !!occ.vacation, school: ev.school, subject: ev.subject, note: ev.note,
          evType: (ev.evType === 'interview' || ev.evType === 'announce') ? ev.evType : 'class',
          term: occ.vacation ? 'vacation' : ev.term
        });
      });
    });
    out.sort(function (a, b) {
      return a.ymd.localeCompare(b.ymd) || parseTimeToMin(a.start) - parseTimeToMin(b.start) || String(a.school).localeCompare(String(b.school));
    });
    return out;
  }

  function pairConflictAt(aOcc, bOcc, bufferMin) {
    var as = parseTimeToMin(aOcc.start), ae = parseTimeToMin(aOcc.end);
    var bs = parseTimeToMin(bOcc.start), be = parseTimeToMin(bOcc.end);
    if (as === null || ae === null || bs === null || be === null) return false;
    var buf = isFiniteNum(bufferMin) ? bufferMin : 15;
    return as < be + buf && bs < ae + buf;
  }

  /* 두 규칙(일정 또는 공고 시간표)의 실제 날짜·시간 겹침. 같은 학교면 이동 버퍼 0분 */
  function findRuleConflict(aEv, bEv, bufferMin, rangeStart, rangeEnd) {
    var buf = isFiniteNum(bufferMin) ? bufferMin : 15;
    var same = sameSchool(aEv.school, bEv.school);
    if (same) buf = 0;
    var aKind = eventKind(aEv), bKind = eventKind(bEv);
    var dates = [];
    if (aKind === 'single' && bKind === 'single') {
      if (aEv.singleDate === bEv.singleDate && aEv.singleDate) dates.push(aEv.singleDate);
    } else if (aKind === 'single' || bKind === 'single') {
      var single = aKind === 'single' ? aEv : bEv;
      dates.push(single.singleDate);
    } else {
      if (Number(aEv.day) !== Number(bEv.day)) return null;
      var today = kstInfo(new Date()).ymd;
      var lo = [aEv.startDate, bEv.startDate, rangeStart, today].filter(function (x) { return isValidYmd(x); }).sort().pop() || today;
      var his = [aEv.endDate, bEv.endDate, rangeEnd].filter(function (x) { return isValidYmd(x); }).sort();
      var hi = his.length ? his[0] : addDaysYmd(lo, 8 * 7 - 1);
      if (hi < lo) return null;
      var endUTC = ymdToDayUTC(hi);
      var startUTC = ymdToDayUTC(lo);
      if (startUTC === null || endUTC === null) return null;
      if (endUTC - startUTC > 120 * 7 * 86400000) endUTC = startUTC + 120 * 7 * 86400000;
      var first = lo;
      for (var k = 0; k < 7; k++) { if (dowOfYmd(first) === Number(aEv.day)) break; first = addDaysYmd(first, 1); }
      for (var t = ymdToDayUTC(first); t <= endUTC; t += 7 * 86400000) {
        var dt = new Date(t);
        dates.push(dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate()));
      }
    }
    for (var i = 0; i < dates.length; i++) {
      var ymd = dates[i];
      if (!isValidYmd(ymd)) continue;
      if (rangeStart && ymd < rangeStart) continue;
      if (rangeEnd && ymd > rangeEnd) continue;
      var aOcc = eventOccurrenceOn(aEv, ymd);
      if (!aOcc) continue;
      var bOcc = eventOccurrenceOn(bEv, ymd);
      if (!bOcc) continue;
      if (pairConflictAt(aOcc, bOcc, buf)) return { ymd: ymd, aOcc: aOcc, bOcc: bOcc, buffer: buf, sameSchool: same };
    }
    return null;
  }

  /* 시간 겹침: 같은 요일·실제 날짜 기준, 이동 버퍼(분) 고려. 같은 학교는 버퍼 0분. */
  function findConflicts(schedules, events, bufferMin, excludeEventId, opts) {
    var out = [];
    var buf = isFiniteNum(bufferMin) ? bufferMin : 15;
    var o = opts || {};
    (schedules || []).forEach(function (s) {
      if (!s || s.day === null || s.day === undefined) return;
      var day = Number(s.day);
      if (!(day >= 1 && day <= 7)) return;
      var rule;
      if (s.kind === 'single') {
        rule = { kind: 'single', day: day, singleDate: s.singleDate, start: s.start, end: s.end, school: s.school || o.school || '', term: s.term || 'semester' };
      } else {
        rule = {
          kind: 'recurring', day: day, start: s.start, end: s.end, school: s.school || o.school || '',
          startDate: s.startDate || '', endDate: s.endDate || '', skipDates: s.skipDates || [],
          vacationPeriods: s.vacationPeriods || [], vacationSchedules: s.vacationSchedules || [],
          term: s.term || 'semester'
        };
      }
      if (parseTimeToMin(rule.start) === null || parseTimeToMin(rule.end) === null) return;
      if (parseTimeToMin(rule.end) <= parseTimeToMin(rule.start)) return;
      (events || []).forEach(function (ev) {
        if (excludeEventId && ev.id === excludeEventId) return;
        var hit = findRuleConflict(rule, ev, buf, o.rangeStart, o.rangeEnd);
        if (hit) out.push({ schedule: s, event: ev, ymd: hit.ymd, buffer: hit.buffer, sameSchool: hit.sameSchool, aOcc: hit.aOcc, bOcc: hit.bOcc });
      });
    });
    return out;
  }

  function postingConflictState(p) {
    if (analyzePosting(p).ambiguousSchedule) return { state: 'unknown', conflicts: [] };
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
    var known = scheds.filter(function (s) {
      return s && s.day !== null && s.day !== undefined && Number(s.day) >= 1 && Number(s.day) <= 7 &&
        parseTimeToMin(s.start) !== null && parseTimeToMin(s.end) !== null;
    });
    var conflicts = findConflicts(scheds, state.events, state.settings.travelBuffer, null, {
      school: displaySchoolName(p) || '',
      rangeStart: isValidYmd(p.workStart) ? p.workStart : '',
      rangeEnd: isValidYmd(p.workEnd) ? p.workEnd : ''
    });
    if (conflicts.length) return { state: 'conflict', conflicts: conflicts };
    if (!known.length) return { state: 'unknown', conflicts: [] };
    return { state: 'free', conflicts: [] };
  }

  /* ------------------------------------------------------------------ */
  /* v4.1 · 가상 매칭(내 시간표에 미리 올려 보기) — 메모리 전용, 저장 안 함 */
  /* ------------------------------------------------------------------ */

  function postingPreviewSchedules(p) {
    var out = [];
    if (analyzePosting(p).ambiguousSchedule) return out;
    (Array.isArray(p.schedules) ? p.schedules : []).forEach(function (s) {
      if (!s) return;
      var day = Number(s.day);
      var st = parseTimeToMin(s.start), en = parseTimeToMin(s.end);
      if (!(day >= 1 && day <= 7) || st === null || en === null || en <= st) return;
      out.push({ day: day, start: s.start, end: s.end, vacNote: schedVacationText(s) });
    });
    return out;
  }
  function previewPostingList() {
    var out = [];
    (state.previewPostings || []).forEach(function (id) {
      var p = getPosting(id);
      if (p) out.push(p);
    });
    return out;
  }
  function previewOccurrencesForWeek(wk) {
    var occs = [];
    previewPostingList().forEach(function (p) {
      var scheds = postingPreviewSchedules(p);
      if (!scheds.length) return;
      var rangeStart = isValidYmd(p.workStart) ? p.workStart : '';
      var rangeEnd = isValidYmd(p.workEnd) ? p.workEnd : '';
      wk.dates.forEach(function (ymd) {
        if (rangeStart && ymd < rangeStart) return;
        if (rangeEnd && ymd > rangeEnd) return;
        var day = dowOfYmd(ymd);
        scheds.forEach(function (s) {
          if (s.day !== day) return;
          occs.push({
            ev: null, virtual: true, postingId: p.id, id: p.id, ymd: ymd, day: day,
            start: s.start, end: s.end, vacation: false, evType: 'class',
            school: displaySchoolName(p) || '학교', subject: defaultSubject(p),
            note: p.title || '', term: 'semester', vacNote: s.vacNote || ''
          });
        });
      });
    });
    occs.sort(function (a, b) {
      return a.ymd.localeCompare(b.ymd) || parseTimeToMin(a.start) - parseTimeToMin(b.start) || String(a.school).localeCompare(String(b.school));
    });
    return occs;
  }
  function previewMatchSummary() {
    var list = previewPostingList();
    var conflicts = [];
    var buf = state.settings.travelBuffer;
    list.forEach(function (p) {
      var scheds = postingPreviewSchedules(p);
      if (!scheds.length) return;
      var rules = scheds.map(function (s) { return { day: s.day, start: s.start, end: s.end, school: displaySchoolName(p) || '' }; });
      var hits = findConflicts(rules, state.events, buf, null, {
        rangeStart: isValidYmd(p.workStart) ? p.workStart : '',
        rangeEnd: isValidYmd(p.workEnd) ? p.workEnd : ''
      });
      hits.forEach(function (h) { conflicts.push({ posting: p, event: h.event, ymd: h.ymd, sameSchool: h.sameSchool }); });
    });
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var pa = list[i], pb = list[j];
        var sa = postingPreviewSchedules(pa), sb = postingPreviewSchedules(pb);
        if (!sa.length || !sb.length) continue;
        sa.forEach(function (a) {
          sb.forEach(function (b) {
            if (a.day !== b.day) return;
            var ruleA = { kind: 'recurring', day: a.day, start: a.start, end: a.end, school: displaySchoolName(pa) || '', startDate: isValidYmd(pa.workStart) ? pa.workStart : '', endDate: isValidYmd(pa.workEnd) ? pa.workEnd : '' };
            var ruleB = { kind: 'recurring', day: b.day, start: b.start, end: b.end, school: displaySchoolName(pb) || '', startDate: isValidYmd(pb.workStart) ? pb.workStart : '', endDate: isValidYmd(pb.workEnd) ? pb.workEnd : '' };
            var hit = findRuleConflict(ruleA, ruleB, buf);
            if (hit) conflicts.push({ posting: pa, postingB: pb, ymd: hit.ymd, sameSchool: hit.sameSchool });
          });
        });
      }
    }
    return { list: list, conflicts: conflicts };
  }
  function weekOffsetForYmd(ymd) {
    if (!isValidYmd(ymd)) return null;
    var t = kstInfo(new Date());
    var mondayUTC = t.dayUTC - (t.dow - 1) * 86400000;
    var targetUTC = ymdToDayUTC(ymd);
    if (targetUTC === null) return null;
    return Math.round((targetUTC - mondayUTC) / (7 * 86400000));
  }

  /* v4.1.2 · 가상 매칭 진입 시 공고의 첫 수업 주로 자동 이동 (이번 주에 이미 수업이 있으면 이번 주 유지) */
  function previewTargetWeekOffset(p) {
    var scheds = postingPreviewSchedules(p);
    if (!scheds.length) return 0;
    var start = isValidYmd(p.workStart) ? p.workStart : '';
    var end = isValidYmd(p.workEnd) ? p.workEnd : '';
    var hasInWeek = function (wk) {
      return wk.dates.some(function (ymd) {
        if (start && ymd < start) return false;
        if (end && ymd > end) return false;
        var dow = dowOfYmd(ymd);
        return scheds.some(function (s) { return s.day === dow; });
      });
    };
    if (hasInWeek(weekInfo(0))) return 0;
    var startOff = start ? weekOffsetForYmd(start) : null;
    if (startOff !== null && startOff > 0) {
      for (var i = 0; i < 4; i++) {
        if (hasInWeek(weekInfo(startOff + i))) return startOff + i;
      }
      return startOff;
    }
    if (startOff !== null && startOff < 0) return 0; /* 이미 시작된 지난 공고는 이번 주 기준 유지 */
    for (var k = 1; k <= 52; k++) {
      if (hasInWeek(weekInfo(k))) return k;
    }
    return 0;
  }

  function previewPosting(id) {
    var p = getPosting(id);
    if (!p) return;
    if (analyzePosting(p).ambiguousSchedule) {
      toast('복합 공고라 자동 시간표가 불확실해 겹치는지 미리 볼 수 없어요 · 원문에서 요일 확인 후 ‘내 캘린더에 추가’로 넣어 주세요', 'warn', 3600);
      return;
    }
    if (!postingPreviewSchedules(p).length) {
      toast('시간 직접 확인 필요 — 이 공고는 수업 시간이 확인되지 않아 겹치는지 미리 볼 수 없어요', 'warn', 3200);
      return;
    }
    if (state.previewPostings.indexOf(id) === -1) state.previewPostings.push(id);
    var targetOff = previewTargetWeekOffset(p);
    state.ui.calWeekOffset = targetOff;
    switchTab('calendar');
    var jumpNote = (targetOff && targetOff > 0) ? (' · ' + fmtYmdShort(weekInfo(targetOff).monday) + ' 주부터') : '';
    toast('겹치는지 미리 보기 · ' + state.previewPostings.length + '건' + jumpNote, 'ok', 3000);
  }
  function previewScrapAll() {
    var added = 0;
    previewPostingList().forEach(function (p) {
      if (!getScrap(p.id)) { state.scraps.push({ id: p.id, applied: false, savedAt: new Date().toISOString() }); added++; }
    });
    if (added) { saveScraps(); renderTabbar(); }
    toast(added ? ('미리 보기 공고 ' + added + '건을 저장했어요') : '이미 모두 저장한 공고예요', added ? 'ok' : 'warn');
  }

  /* 직선거리: 기준 위치(구·시·군 / 동 / 특정 주소지·학교) → 없으면 같은 요일 내 수업 중 가장 가까운 곳 */
  function distanceInfo(p) {
    if (!p || !isFiniteNum(p.lat) || !isFiniteNum(p.lng)) return null;
    var base = state.settings.baseLocation;
    if (base && isFiniteNum(base.lat) && isFiniteNum(base.lng)) {
      return { km: haversineKm(base.lat, base.lng, p.lat, p.lng), ref: base.ref || ((base.label || '기준 위치') + ' 기준') };
    }
    var pDays = effectiveDays(p);
    var candidates = state.events.filter(function (ev) {
      if (!isFiniteNum(ev.lat) || !isFiniteNum(ev.lng)) return false;
      if (pDays.length && pDays.indexOf(ev.day) === -1) return false;
      return true;
    });
    var best = null;
    candidates.forEach(function (ev) {
      var km = haversineKm(ev.lat, ev.lng, p.lat, p.lng);
      if (!best || km < best.km) {
        best = { km: km, ref: DAY_NAMES[ev.day] + ' ' + (ev.start || '') + ' ' + shortSchoolName(ev.school) + ' 기준' };
      }
    });
    return best;
  }

  function hasPreferences() {
    var s = state.settings;
    return !!(s.regions.length || s.subRegions.length || s.levels.length || s.types.length ||
      s.subjects.length || s.days.length || s.keywords.length);
  }

  function scorePosting(p, now) {
    var s = state.settings;
    var score = 0;
    var reasons = [];

    if (s.regions.length || s.subRegions.length) {
      if (matchesArea(p, s.regions, s.subRegions)) {
        var pSub = baseSggName(p);
        var matchedSub = !!(pSub && s.subRegions.indexOf(subKey(p.sido, pSub)) !== -1);
        if (matchedSub) { score += 35; reasons.push('선호 지역(' + pSub + ')'); }
        else { score += 30; reasons.push('선호 지역(' + p.sido + ')'); }
      } else {
        score -= 40;
      }
    }
    if (s.levels.length) {
      var plv = effectiveLevel(p);
      if (plv && s.levels.indexOf(plv) !== -1) { score += 20; reasons.push('선호 학교급(' + plv + ')'); }
      else score -= 10;
    }
    if (s.types.length) {
      if (p.type && s.types.indexOf(p.type) !== -1) { score += 25; reasons.push('선호 유형(' + p.type + ')'); }
      else score -= 10;
    }
    if (s.days.length) {
      var pDays = effectiveDays(p);
      var hitDays = pDays.filter(function (d) { return s.days.indexOf(d) !== -1; });
      if (hitDays.length) {
        score += 18;
        reasons.push('선호 요일(' + hitDays.map(function (d) { return DAY_NAMES[d]; }).join(', ') + ')');
      } else {
        score -= 8;
      }
    }
    if (s.subjects.length) {
      var subHits = [];
      var simHits = [];
      var simSeen = {};
      s.subjects.forEach(function (sub) {
        if (postingMatchesSubject(p, sub)) { subHits.push(sub); return; }
        var sm = similarSubjectMatch(p, sub);
        if (sm) {
          var key = String(sm.term).toLowerCase();
          if (!simSeen[key]) { simSeen[key] = true; simHits.push(sm); }
        }
      });
      if (subHits.length) {
        score += Math.min(30, subHits.length * 15);
        reasons.push('관심 과목(' + subHits.slice(0, 2).join(', ') + ')');
      }
      if (simHits.length) {
        var simScore = 0;
        simHits.forEach(function (m) { simScore += m.related ? 5 : 8; });
        score += Math.min(16, simScore);
        /* v4.4.3 · ‘비슷한 과목: …’ 배지는 공고 카드·상세에서 제거(점수 반영만 유지) */
      }
      if (!subHits.length && !simHits.length) score -= 10;
    }
    if (s.keywords.length) {
      var hay = postingHaystack(p);
      var hits = s.keywords.filter(function (k) { return termInHaystack(hay, String(k)); });
      if (hits.length) {
        score += Math.min(30, hits.length * 15);
        reasons.push('과목 키워드(' + hits.slice(0, 2).join(', ') + ')');
      } else {
        score -= 10;
      }
    }

    var cs = postingConflictState(p);
    if (cs.state === 'free') { score += 20; reasons.push('시간 겹침 없음'); }
    else if (cs.state === 'conflict') { score -= 25; reasons.push('시간 겹침 ' + cs.conflicts.length + '건'); }
    else { reasons.push('시간 직접 확인 필요'); }

    var dl = deadlineInfo(p, now);
    if (dl.status === 'today') { score += 12; reasons.push('오늘 마감'); }
    else if (dl.status === 'soon') { score += 8; reasons.push('마감 임박(D-' + dl.daysLeft + ')'); }
    else if (dl.status === 'open' && dl.daysLeft <= 7) { score += 4; reasons.push('마감 D-' + dl.daysLeft); }

    /* v4.2.3 · 거리/기준 위치 기능은 화면에서 숨겨 추천 점수·이유에도 쓰지 않는다 */
    var dist = null;

    if (p.scheduleConfidence === 'high') score += 5;
    else if (p.scheduleConfidence === 'medium') score += 2;
    if (isFiniteNum(p.payAmount) && p.payAmount > 0) score += 1;

    return { score: score, reasons: reasons, dist: dist, conflict: cs, deadline: dl };
  }

  /* v4.4 · 기간제교원·기간제교사·계약제교원 같은 ‘비방과후’ 교원 공고 판별.
     · 모집 유형이 기간제교원이면 hiddenByDefault로 이미 숨겨져 있고,
     · 유치원특성화 등 다른 유형으로 들어와도 모집분야(jobField)·제목에
       ‘기간제교사/기간제교원/계약제교원’이 보이면 같은 계열로 본다.
     · 설정에서 그 모집 유형을 직접 고르거나 ‘기간제·계약’ 키워드를 넣은 경우에만 추천에 포함한다. */
  var CONTRACT_TEACHER_RE = /기간제\s*교(?:원|사)/;
  function isContractTeacherPosting(p) {
    if (!p) return false;
    if (p.hiddenByDefault) return true;
    var text = [p.jobField, p.title].filter(Boolean).join(' ');
    return CONTRACT_TEACHER_RE.test(text);
  }
  function isExplicitContractChoice(p, s) {
    if (!p || !s) return false;
    if (p.type && Array.isArray(s.types) && s.types.indexOf(p.type) !== -1) return true;
    if (Array.isArray(s.keywords) && s.keywords.some(function (k) { return /기간제|계약제|계약\s*교/.test(String(k || '')); })) return true;
    return false;
  }
  /* v4.4 · 선택 과목 우선순위: 0 = 실제 일치, 1 = 비슷한 과목, 2 = 불일치(또는 과목 조건 없음) */
  function recommendationSubjectRank(p, s) {
    if (!s || !Array.isArray(s.subjects) || !s.subjects.length) return 0;
    var direct = false, similar = false;
    s.subjects.forEach(function (sub) {
      if (direct) return;
      if (postingMatchesSubject(p, sub)) { direct = true; return; }
      if (!similar && similarSubjectMatch(p, sub)) similar = true;
    });
    if (direct) return 0;
    if (similar) return 1;
    return 2;
  }

  function buildRecommendations(now) {
    now = now || new Date();
    var s = state.settings;
    var list = [];
    state.postings.forEach(function (p) {
      // hiddenByDefault 공고는 ‘선호 유형’에 그 유형을 넣었을 때만 추천에 포함
      if (p.hiddenByDefault && !(p.type && s.types.indexOf(p.type) !== -1)) return;
      // v4.4 · 기간제교원·기간제교사 등 비방과후 공고는 명시적으로 고른 경우에만 추천
      if (isContractTeacherPosting(p) && !isExplicitContractChoice(p, s)) return;
      var dl = deadlineInfo(p, now);
      if (dl.status === 'closed') return; // 진행 중인 공고만
      if ((s.regions.length || s.subRegions.length) && !matchesArea(p, s.regions, s.subRegions)) return;
      var r = scorePosting(p, now);
      var subjRank = recommendationSubjectRank(p, s);
      if ((s.levels.length || s.types.length || s.keywords.length || s.subjects.length || s.days.length) && r.score < 0 && subjRank !== 0) return;
      list.push({ p: p, score: r.score, reasons: r.reasons, dist: r.dist, conflict: r.conflict, deadline: r.deadline, subjRank: subjRank });
    });
    list.sort(function (a, b) {
      /* v4.4 · 선택 과목과 실제로 일치하는 공고를 무조건 최우선(1순위)으로 */
      if (a.subjRank !== b.subjRank) return a.subjRank - b.subjRank;
      if (b.score !== a.score) return b.score - a.score;
      var da = a.deadline.date ? a.deadline.date.getTime() : Infinity;
      var db = b.deadline.date ? b.deadline.date.getTime() : Infinity;
      if (da !== db) return da - db;
      return String(a.p.id).localeCompare(String(b.p.id));
    });
    return list.slice(0, 60);
  }

  function getTypeOptions() {
    var out = [];
    var seen = {};
    var add = function (t) { if (t && !seen[t]) { seen[t] = true; out.push(t); } };
    DEFAULT_TYPES.forEach(add);
    if (state.meta && state.meta.byType && typeof state.meta.byType === 'object') {
      Object.keys(state.meta.byType).forEach(add);
    }
    state.postings.forEach(function (p) { add(p.type); });
    return out;
  }

  /* 면접 학교급 옵션: 기본 목록 + 실데이터에 있는 추가 학교급(예: 기타) */
  function getLevelOptions() {
    var out = LEVELS.slice();
    var seen = {};
    out.forEach(function (l) { seen[l] = true; });
    state.postings.forEach(function (p) {
      var lv = effectiveLevel(p);
      if (typeof lv === 'string' && lv.trim() && !seen[lv]) { seen[lv] = true; out.push(lv); }
    });
    return out;
  }

  function getDayOptions() {
    var set = { 1: true, 2: true, 3: true, 4: true, 5: true };
    state.postings.forEach(function (p) {
      effectiveDays(p).forEach(function (d) { if (d >= 6 && d <= 7) set[d] = true; });
    });
    return Object.keys(set).map(Number).sort(function (a, b) { return a - b; });
  }

  /* ---- 지역(구·시·군) · 과목 · 기준 위치 헬퍼 ---- */
  var subRegionCache = {};
  var dongIndexCache = null;

  function parseSubKey(key) {
    var s = String(key || '');
    var i = s.indexOf('|');
    if (i < 0) return null;
    return { sido: s.slice(0, i), sub: s.slice(i + 1) };
  }
  function subKey(sido, sub) { return String(sido || '') + '|' + String(sub || ''); }

  function baseSggName(p) {
    if (!p) return '';
    var raw = (p.sgg === null || p.sgg === undefined) ? '' : String(p.sgg).trim();
    if (!raw) return '';
    if (p.sido === '경기') return raw.split(/\s+/)[0];
    return raw;
  }

  function getAllSubRegions(sido) {
    if (subRegionCache[sido]) return subRegionCache[sido];
    var set = {};
    if (sido === '서울') SEOUL_GU.forEach(function (g) { set[g] = true; });
    state.postings.forEach(function (p) {
      if (p && p.sido === sido) { var s = baseSggName(p); if (s) set[s] = true; }
    });
    state.schools.forEach(function (sc) {
      if (sc && sc.sido === sido) { var s = baseSggName(sc); if (s) set[s] = true; }
    });
    var list = Object.keys(set).sort(function (a, b) { return a.localeCompare(b, 'ko'); });
    subRegionCache[sido] = list;
    return list;
  }

  function selectedSubsForSido(subRegions, sido) {
    var out = [];
    (subRegions || []).forEach(function (k) {
      var ps = parseSubKey(k);
      if (ps && ps.sido === sido && ps.sub) out.push(ps.sub);
    });
    return out;
  }

  function matchesArea(p, regions, subRegions) {
    var hasRegion = !!(regions && regions.length);
    var hasSub = !!(subRegions && subRegions.length);
    if (!hasRegion && !hasSub) return true;
    var sido = p ? p.sido : '';
    var sub = baseSggName(p);
    var subsForSido = selectedSubsForSido(subRegions, sido);
    if (subsForSido.length) return !!sub && subsForSido.indexOf(sub) !== -1;
    if (hasRegion && regions.indexOf(sido) !== -1) return true;
    return false;
  }

  /* v4.4 · skipGroupName=true면 데이터 파이프라인이 붙인 subjectGroupName을 뺀다.
     · subjectGroupName은 파생값이라 ‘특수학급→창의수학’처럼 오분류된 값이 있어
     · ‘수학’ 매칭은 제목·과목·모집분야·요약 같은 원문 필드에서만 확인한다. */
  function postingHaystack(p, skipGroupName) {
    return [p.title, p.school, p.schoolRaw, p.subject, skipGroupName ? '' : p.subjectGroupName, p.jobField, p.descExcerpt, p.sgg, p.type, p.address]
      .filter(Boolean).join(' ').toLowerCase();
  }

  /* v4.4 · 과목 키워드 경계 검사용 제외 규칙
     · ‘특수학급·특수학교·특수학생’의 ‘수학’은 수학 과목이 아니다(앞 글자 ‘특’ 제외)
     · ‘수학여행’(修學旅行)·‘수학습’의 ‘수학’도 과목이 아니다
     · ‘외국어’의 ‘국어’도 국어 과목이 아니다 */
  var SUBJECT_BOUNDARY_STOP = {
    '수학': { prev: ['특'], next: ['여', '습'] },
    '국어': { prev: ['외'], next: [] }
  };
  function koreanTermHit(hay, term) {
    var t = String(term || '').toLowerCase();
    if (!t || !hay) return false;
    var stop = SUBJECT_BOUNDARY_STOP[t] || null;
    var idx = hay.indexOf(t);
    while (idx !== -1) {
      if (!stop) return true;
      var prev = idx > 0 ? hay.charAt(idx - 1) : '';
      var next = hay.charAt(idx + t.length);
      var badPrev = stop.prev && stop.prev.indexOf(prev) !== -1;
      var badNext = stop.next && stop.next.indexOf(next) !== -1;
      if (!badPrev && !badNext) return true;
      idx = hay.indexOf(t, idx + 1);
    }
    return false;
  }

  function postingMatchesSubject(p, subject) {
    var subj = String(subject || '').trim();
    if (!subj) return false;
    var hay = postingHaystack(p, subj === '수학');
    var list = SUBJECT_ALIASES[subj] || [subj];
    for (var i = 0; i < list.length; i++) {
      var kw = String(list[i]).toLowerCase();
      if (kw && termInHaystack(hay, kw)) return true;
    }
    return false;
  }

  function centroidOf(points) {
    var sumLat = 0, sumLng = 0, n = 0;
    (points || []).forEach(function (pt) {
      if (pt && isFiniteNum(pt.lat) && isFiniteNum(pt.lng)) { sumLat += pt.lat; sumLng += pt.lng; n++; }
    });
    if (!n) return null;
    return { lat: sumLat / n, lng: sumLng / n, count: n };
  }

  function shortSchoolName(name) {
    var s = String(name || '').trim();
    if (!s) return '학교';
    s = s.replace(/^(서울특별시|서울|인천광역시|인천|경기도|경기)\s*/, '');
    s = s.replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고').replace(/유치원$/, '유').replace(/학교$/, '교');
    return s || '학교';
  }

  function normDongBase(s) {
    return String(s || '').trim().replace(/\s+/g, '').replace(/동$/, '');
  }

  function roadBase(tok) {
    var s = String(tok || '').replace(/[0-9\-]/g, '');
    for (var i = 0; i < 3; i++) {
      var next = s.replace(/(번길|길|로|대로)$/g, '');
      if (next === s) break;
      s = next;
    }
    if (/[로길]/.test(s)) return '';
    return s;
  }

  function getDongIndex() {
    if (dongIndexCache) return dongIndexCache;
    var map = {};
    function add(sido, sgg, base) {
      base = String(base || '').trim();
      if (base.length < 2 || base.length > 4) return;
      if (/[0-9]/.test(base)) return;
      if (/(초등학교|중학교|고등학교|유치원|학교|시|군|구)$/.test(base)) return;
      var dong = base + '동';
      var k = sido + '|' + sgg + '|' + dong;
      if (!map[k]) map[k] = { dong: dong, sido: sido || '', sgg: sgg || '', base: base, count: 0 };
      map[k].count++;
    }
    var prefixes = ['서울특별시', '서울', '인천광역시', '인천', '경기도', '경기', '부산광역시', '부산', '대구광역시', '대구', '광주광역시', '광주', '대전광역시', '대전', '울산광역시', '울산', '세종특별자치시', '세종', '강원특별자치도', '강원도', '강원', '충청북도', '충북', '충청남도', '충남', '전북특별자치도', '전북', '전라남도', '전남', '경상북도', '경북', '경상남도', '경남', '제주특별자치도', '제주'];
    state.schools.forEach(function (sc) {
      if (!sc) return;
      var sido = sc.sido || '', sgg = sc.sgg || '';
      var nm = String(sc.name || '').replace(/(초등학교|중학교|고등학교|유치원)$/, '');
      for (var i = 0; i < prefixes.length; i++) {
        if (nm.indexOf(prefixes[i]) === 0 && nm.length > prefixes[i].length) { nm = nm.slice(prefixes[i].length); break; }
      }
      var cityBase = String(sgg).split(/\s+/)[0].replace(/(시|군|구)$/, '');
      if (cityBase && nm.indexOf(cityBase) === 0 && nm.length > cityBase.length) nm = nm.slice(cityBase.length);
      if (nm.length >= 2 && nm.length <= 4) add(sido, sgg, nm);
      String(sc.address || '').split(/\s+/).forEach(function (tk, idx) {
        if (idx < 2) return;
        var b = roadBase(tk);
        if (b.length >= 2 && b.length <= 4) add(sido, sgg, b);
      });
    });
    dongIndexCache = Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) {
      if (b.count !== a.count) return b.count - a.count;
      return a.dong.localeCompare(b.dong, 'ko');
    });
    return dongIndexCache;
  }

  function filterDongSchools(entry) {
    var base = normDongBase(entry.dong || entry.base || '');
    if (!base) return [];
    var list = state.schools.filter(function (sc) {
      if (!sc) return false;
      if (entry.sido && sc.sido !== entry.sido) return false;
      if (entry.sgg && sc.sgg !== entry.sgg) return false;
      var addr = String(sc.address || '').replace(/\s+/g, '');
      return addr.indexOf(base) !== -1 || String(sc.name || '').indexOf(base) !== -1;
    });
    if (!list.length && entry.sido) {
      list = state.schools.filter(function (sc) {
        if (!sc || sc.sido !== entry.sido) return false;
        return String(sc.address || '').indexOf(base) !== -1 || String(sc.name || '').indexOf(base) !== -1;
      });
    }
    return list;
  }

  function dlRank(p) {
    var st = deadlineInfo(p).status;
    if (st === 'closed') return 2;
    if (st === 'unknown') return 1;
    return 0;
  }

  function distanceSortValue(p) {
    var d = distanceInfo(p);
    return d ? d.km : Infinity;
  }

  var SORTERS = {
    deadline: function (a, b) {
      var ra = dlRank(a), rb = dlRank(b);
      if (ra !== rb) return ra - rb;
      var da = resolveDeadline(a), db = resolveDeadline(b);
      var ta = da ? da.getTime() : Infinity, tb = db ? db.getTime() : Infinity;
      if (ta !== tb) return ta - tb;
      return 0;
    },
    latest: function (a, b) {
      var ta = toDate(b.firstSeen) || toDate(b.receiptStart);
      var tb = toDate(a.firstSeen) || toDate(a.receiptStart);
      return (ta ? ta.getTime() : 0) - (tb ? tb.getTime() : 0);
    },
    pay: function (a, b) {
      var pa = isFiniteNum(a.payAmount) ? a.payAmount : -1;
      var pb = isFiniteNum(b.payAmount) ? b.payAmount : -1;
      return pb - pa;
    },
    /* v4.6.7 · 추천순 — 맞춤 추천과 같은 점수(높은 순), 같으면 마감 임박 순 */
    score: function (a, b) {
      var sa = scorePosting(a, new Date()).score;
      var sb = scorePosting(b, new Date()).score;
      return (sb - sa) || SORTERS.deadline(a, b);
    },
    distance: function (a, b) {
      return distanceSortValue(a) - distanceSortValue(b);
    }
  };

  function filteredPostings(skipClosedFilter) {
    var f = state.ui.filters;
    var q = f.q.trim().toLowerCase();
    var now = new Date();
    var list = state.postings.filter(function (p) {
      if (p.hiddenByDefault && !f.includeHidden) return false;
      if (!skipClosedFilter && !f.includeClosed && deadlineInfo(p, now).status === 'closed') return false;
      if (!matchesArea(p, f.regions, f.sggs)) return false;
      if (f.level && effectiveLevel(p) !== f.level) return false;
      if (f.type && p.type !== f.type) return false;
      if (f.days && f.days.length) {
        var days = effectiveDays(p);
        var dayHit = f.days.some(function (d) { return days.indexOf(Number(d)) !== -1; });
        if (!dayHit) return false;
      }
      if (f.subjects && f.subjects.length) {
        var subHit = f.subjects.some(function (sub) { return postingMatchesSubject(p, sub); });
        if (!subHit) return false;
      }
      if (q) {
        var hay = postingHaystack(p);
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    /* v4.6.7 · 추천순은 점수를 공고마다 한 번만 계산해 정렬한다(비교마다 다시 계산하지 않음) */
    if (f.sort === 'score') {
      var scored = list.map(function (p) { return { p: p, s: scorePosting(p, now).score }; });
      scored.sort(function (a, b) { return (b.s - a.s) || SORTERS.deadline(a.p, b.p); });
      return scored.map(function (x) { return x.p; });
    }
    list.sort(SORTERS[f.sort] || SORTERS.deadline);
    return list;
  }

  /* ------------------------------------------------------------------ */
  /* 공통 HTML 조각                                                      */
  /* ------------------------------------------------------------------ */

  function tagRowHTML(p) {
    var out = [];
    var lv = effectiveLevel(p);
    if (lv) out.push('<span class="tag tag-level">' + esc(lv) + '</span>');
    if (p.type) out.push('<span class="tag">' + esc(p.type) + '</span>');
    if (p.sido) out.push('<span class="tag tag-region">' + esc(p.sido) + (p.sgg ? ' · ' + esc(p.sgg) : '') + '</span>');
    return out.join('');
  }

  /* 실데이터 schedules[]: day만 있고 start/end가 null·빈 값인 경우가 있다 → ‘시간 확인 필요’로 안전 처리 */
  function schedHasDay(s) {
    return !!(s && s.day !== null && s.day !== undefined && Number(s.day) >= 1 && Number(s.day) <= 7);
  }
  function schedHasTime(s) {
    if (!s) return false;
    var st = parseTimeToMin(s.start), en = parseTimeToMin(s.end);
    return st !== null && en !== null && en > st;
  }
  /* v4.6.1 · 방학 시간 표시 — vacationStart/vacationEnd(또는 vacationNote)가 있을 때만 '방학: 09:30~10:50'.
     둘 다 없는 기존 공고는 빈 문자열이라 화면에 아무것도 더하지 않는다. */
  function schedVacationText(s) {
    if (!s) return '';
    var vs = (s.vacationStart !== null && s.vacationStart !== undefined) ? String(s.vacationStart).trim() : '';
    var ve = (s.vacationEnd !== null && s.vacationEnd !== undefined) ? String(s.vacationEnd).trim() : '';
    var note = (s.vacationNote !== null && s.vacationNote !== undefined) ? String(s.vacationNote).trim() : '';
    if (vs && ve) return '방학: ' + vs + '~' + ve;
    if (note) return '방학: ' + note;
    if (vs || ve) return '방학: ' + (vs || '?') + '~' + (ve || '?');
    return '';
  }

  function shortLevelLabel(level) {
    if (!level) return '';
    return String(level)
      .replace(/초등학교$/, '초등')
      .replace(/중학교$/, '중')
      .replace(/고등학교$/, '고')
      .replace(/특수학교$/, '특수');
  }
  function shortTypeLabel(type) {
    if (!type) return '';
    return String(type).split('·')[0];
  }

  /* 카드 상단 메타 한 줄: 서울 마포 · 초등 · 늘봄 */
  function cardMetaText(p) {
    var parts = [];
    if (p.sido) parts.push(p.sido + (p.sgg ? ' ' + p.sgg : ''));
    var lv = effectiveLevel(p);
    if (lv) parts.push(shortLevelLabel(lv));
    if (p.type) parts.push(shortTypeLabel(p.type));
    return parts.join(' · ');
  }

  /* 카드 시간 한 줄: 월 09:00~10:20, 월 13:00~14:20 / 목 · 시간 직접 확인 필요
     v4.6.7 · 같은 일정은 한 번만, 4개가 넘으면 '+N개'로 요약
     v4.6.9 · 일정·시간이 없는 공고는 '시간 직접 확인 필요'로 한 번만 명확히 표시 */
  function cardSchedText(p) {
    if (analyzePosting(p).ambiguousSchedule) return '복합 공고 · 시간표 원문 확인';
    var scheds = displaySchedulesFor(p);
    if (!scheds.length) return '시간 직접 확인 필요';
    var parts = [];
    scheds.forEach(function (s) {
      if (!s) return;
      var dayOk = schedHasDay(s);
      var timeOk = schedHasTime(s);
      var vacTxt = schedVacationText(s);
      var base;
      if (dayOk && timeOk) base = DAY_NAMES[Number(s.day)] + ' ' + s.start + '~' + s.end;
      else if (dayOk && !timeOk) base = DAY_NAMES[Number(s.day)] + ' · 시간 직접 확인 필요';
      else if (!dayOk && timeOk) base = '요일 확인 · ' + s.start + '~' + s.end;
      else base = '시간 직접 확인 필요';
      var part = vacTxt ? (base + ' (' + vacTxt + ')') : base;
      if (parts.indexOf(part) === -1) parts.push(part);
    });
    if (!parts.length) return '시간 직접 확인 필요';
    var MAX_SCHED_PARTS = 4;
    var head = parts.slice(0, MAX_SCHED_PARTS);
    var more = parts.length - head.length;
    return head.join(', ') + (more > 0 ? ' +' + more + '개' : '');
  }

  function statusBadgeHTML(cs) {
    if (cs.state === 'free') return '<span class="status status-free"><span class="status-dot"></span>시간 겹침 없음</span>';
    if (cs.state === 'conflict') return '<span class="status status-conflict"><span class="status-dot"></span>시간 겹침 ' + cs.conflicts.length + '</span>';
    return '<span class="status status-unknown"><span class="status-dot"></span>시간 직접 확인 필요</span>';
  }

  /* v4.6.9 · 카드에서 내 캘린더와 겹칠 때 — 겹치는 내 수업 이름 + 시간을 1줄로 */
  function conflictCardLineHTML(cs) {
    if (!cs || cs.state !== 'conflict' || !cs.conflicts || !cs.conflicts.length) return '';
    var c = cs.conflicts[0] || {};
    var ev = c.event || {};
    var bOcc = c.bOcc || null;
    var clsName = [ev.school || '', ev.subject || ''].filter(Boolean).join(' ').trim() || '내 수업';
    var dayNum = (bOcc && bOcc.day) ? Number(bOcc.day) : Number(ev.day);
    var st = String((bOcc && bOcc.start) || ev.start || '');
    var en = String((bOcc && bOcc.end) || ev.end || '');
    var when = (DAY_NAMES[dayNum] ? DAY_NAMES[dayNum] + ' ' : '') + (st && en ? (st + '~' + en) : '');
    var more = cs.conflicts.length > 1 ? ' 외 ' + (cs.conflicts.length - 1) + '건' : '';
    return '<div class="card-conflict-line">' + ICON.alert + '<span><b>' + esc(clsName) + '</b>' + (when ? ' · ' + esc(when) : '') + ' 겹침' + esc(more) + '</span></div>';
  }

  /* 추천 이유 등 캡션 한 줄: 시간 겹침 없음 · 오늘 마감 (v4.2.3 · 거리 표시는 숨김)
     v4.6.9 · 날짜(마감 …) 옆에 D-N / 오늘 마감 / 마감 컴팩트 배지 */
  function cardCaptionHTML(p, dl, reasons, dist) {
    var parts = [];
    if (reasons && reasons.length) {
      reasons.slice(0, 3).forEach(function (r) { parts.push(r); });
      var hasDeadlineReason = reasons.some(function (r) { return /마감/.test(r); });
      if (!hasDeadlineReason && dl && dl.status !== 'unknown') parts.push(deadlineFootText(p));
    } else {
      parts.push(deadlineFootText(p));
    }
    var badge = deadlineBadgeHTML(dl);
    return '<div class="card-caption">' + parts.map(function (t) {
      return esc(t);
    }).join(' · ') + (badge ? ' ' + badge : '') + '</div>';
  }

  function bookmarkBtnHTML(p, extraClass) {
    var on = isScrapped(p.id);
    return '<button type="button" class="bookmark-btn' + (on ? ' is-on' : '') + (extraClass ? ' ' + extraClass : '') + '" data-action="toggle-scrap" data-id="' + esc(p.id) + '" aria-label="' + (on ? '저장 해제' : '저장하기') + '" aria-pressed="' + (on ? 'true' : 'false') + '" title="' + (on ? '저장 해제' : '저장하기') + '">' + (on ? ICON.bookmarkFill : ICON.bookmark) + '</button>';
  }

  /* v4.6.9 · 저장 탭 카드의 지원 상태 알약 — 누를 때마다 관심 → 지원 예정 → 지원 완료 → 결과 대기 순환 */
  function scrapAppliedHTML(p) {
    var sc = getScrap(p.id);
    var key = scrapStatusOf(sc);
    var label = scrapStatusLabel(key);
    return '<div class="scrap-status-row">'
      + '<button type="button" class="scrap-status-pill is-' + esc(key) + '" data-action="scrap-status-cycle" data-id="' + esc(p.id) + '" aria-label="지원 상태: ' + esc(label) + ' · 눌러서 바꾸기" title="눌러서 상태 바꾸기">'
      + '<span class="ssp-dot" aria-hidden="true"></span>' + esc(label) + '</button>'
      + '</div>';
  }

  /* 카드/상세용 과목 표시·복합 공고 경고 */
  function activeSubjectHighlights() {
    if (state.tab === 'postings') return state.ui.filters.subjects || [];
    return (state.settings && state.settings.subjects) || [];
  }

  function subjectRowHTML(p) {
    var a = analyzePosting(p);
    var highlights = activeSubjectHighlights();
    var parts = [];
    var shown = {};
    var hitCount = 0;
    highlights.forEach(function (sub) {
      var s = String(sub || '').trim();
      if (!s || shown[s]) return;
      if (postingMatchesSubject(p, s)) {
        shown[s] = true;
        hitCount++;
        if (hitCount <= 2) parts.push('<span class="subject-chip is-hit" data-subject-hit="' + esc(s) + '" title="고른 과목과 일치">✓ ' + esc(s) + '</span>');
      }
    });
    var plain = a.tokens.length ? a.tokens : a.derived;
    var isDerived = !a.tokens.length && a.derived.length;
    var remaining = 0;
    plain.forEach(function (t) {
      if (shown[t]) return;
      if (parts.length >= 4) { remaining++; return; }
      shown[t] = true;
      parts.push('<span class="subject-chip' + (isDerived ? ' is-derived" title="과목 칸이 비어 원문 키워드에서 추출"' : '"') + '>' + esc(t) + '</span>');
    });
    if (remaining > 0) parts.push('<span class="subject-chip is-more">+' + remaining + '</span>');
    if (!parts.length) parts.push('<span class="subject-chip is-none">과목 미기재</span>');
    if (a.bundle) parts.push('<span class="bundle-tag">복합 공고 · 원문 요일 확인 필요</span>');
    return '<div class="subject-row" data-bundle="' + (a.bundle ? '1' : '0') + '">' + parts.join('') + '</div>';
  }

  function displaySchedulesFor(p) {
    var a = analyzePosting(p);
    var ss = Array.isArray(p.schedules) ? p.schedules : [];
    var out = [], seen = {};
    ss.forEach(function (s) {
      if (!s) return;
      var key = a.ambiguousSchedule
        ? ((s.start || '') + '~' + (s.end || ''))
        : [s.day, s.start, s.end, s.note].join('|');
      if (seen[key]) return;
      seen[key] = true;
      if (a.ambiguousSchedule) {
        var note = String(s.note || '');
        out.push({ day: null, start: s.start, end: s.end, confidence: 'low', note: (note.length <= 60 && note.charAt(0) !== '<') ? note : '' });
      } else {
        out.push(s);
      }
    });
    return out;
  }

  function renderPostingCard(p, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var dl = opts.deadline || deadlineInfo(p, now);
    var cs = opts.conflict || postingConflictState(p);
    var dist = opts.dist !== undefined ? opts.dist : distanceInfo(p);
    var reasons = opts.reasons || [];
    var payInfo = payTextInfo(p);
    var pay = payInfo.text;
    var schedTxt = cardSchedText(p);
    var badgeHTML = statusBadgeHTML(cs);
    /* v4.6.7 · 시간표가 없거나 확인이 필요한 공고는 일정 줄 문구와 같은 안내라 배지를 한 번만 보여 준다 */
    if (cs.state === 'unknown' && /요일 확인|확인 필요|원문 확인/.test(schedTxt)) badgeHTML = '';
    var sc = getScrap(p.id);
    var applied = !!(sc && sc.applied);
    var cls = 'card posting-card'
      + ((opts.scrapView && applied) ? ' is-applied' : '')
      + ((opts.scrapView && dl.status === 'closed') ? ' is-closed' : '');

    return '<article class="' + cls + '" role="button" tabindex="0" data-action="open-detail" data-id="' + esc(p.id) + '" aria-label="' + esc(String(p.title || '')) + ' 상세 보기">'
      + '<div class="card-top"><div class="card-meta">' + esc(cardMetaText(p)) + '</div>'
      + '<div class="card-top-right">'
      + bookmarkBtnHTML(p)
      + '</div></div>'
      + '<h3 class="card-title">' + esc(p.title || '(제목 없음)') + '</h3>'
      + cardSchoolLineHTML(p)
      + subjectRowHTML(p)
      + '<div class="card-pay' + (payInfo.paragraph ? ' is-muted' : '') + '" title="' + esc(pay) + '">' + esc(pay) + '</div>'
      + '<div class="card-sched"><span class="card-sched-text">' + esc(schedTxt) + '</span>' + badgeHTML + '</div>'
      + conflictCardLineHTML(cs)
      + cardCaptionHTML(p, dl, reasons, dist)
      + (opts.scrapView ? scrapAppliedHTML(p) : '')
      + '</article>';
  }

  function emptyStateHTML(icon, title, desc, actionsHTML) {
    return '<div class="empty">'
      + '<div class="empty-icon">' + icon + '</div>'
      + '<h3>' + esc(title) + '</h3>'
      + '<p>' + desc + '</p>'
      + (actionsHTML ? '<div class="empty-actions">' + actionsHTML + '</div>' : '')
      + '</div>';
  }

  function errorBannerHTML(title, detail) {
    return '<div class="banner banner-error">' + ICON.alert + '<div>'
      + '<div class="banner-title">' + esc(title) + '</div>'
      + (detail ? '<div>' + esc(detail) + '</div>' : '')
      + '<div class="banner-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="reload-data">' + ICON.refresh + '다시 불러오기</button>'
      + '<button type="button" class="btn btn-ghost btn-sm" data-action="open-error-report">' + ICON.alert + '오류 제보하기</button></div>'
      + '</div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* 공통 요약 카드 (탭별 상단)                                            */
  /* ------------------------------------------------------------------ */

  function summaryCardHTML(kicker, lineHTML) {
    return '<div class="summary-card" id="tabSummary">'
      + '<div class="summary-kicker">' + esc(kicker) + '</div>'
      + '<div class="summary-line">' + lineHTML + '</div>'
      + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 탭 0: 저장 (첫 화면 기본값)                                          */
  /* ------------------------------------------------------------------ */

  /* v4.4 · 비로그인 사용자가 ‘저장’ 탭에 들어왔을 때의 친절한 안내 화면 (팝업으로 막지 않는다) */
  function renderScrapsGuestHTML() {
    var loading = !!authState.loading;
    return '<section class="section-head"><h1 class="page-title">저장</h1><p class="page-sub">저장한 공고를 마감 빠른 순으로</p></section>'
      + '<div class="guest-card" id="scrapGuestCard">'
      +   '<div class="guest-icon">' + ICON.bookmark + '</div>'
      +   '<h3 class="guest-title">' + esc(GUEST_LEAD) + '</h3>'
      +   '<p class="guest-desc">' + esc(GUEST_INVITE_TITLE) + '<br>공고 카드의 북마크를 누르면 저장되고, 마감 빠른 순으로 정리돼요.</p>'
      +   '<button type="button" class="btn btn-block kakao-login-btn guest-login-btn" data-action="login-prompt-kakao"' + (loading ? ' disabled' : '') + '>' + (loading ? '로그인 확인 중…' : '카카오로 로그인') + '</button>'
      +   '<button type="button" class="guest-invite-line" data-action="open-invite-help">' + esc(GUEST_INVITE_LINE) + '</button>'
      +   '<p class="guest-note">' + esc(GUEST_FREE_NOTE) + '</p>'
      + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 탭 0: 홈 (v4.4.6 · 시안 v7)                                          */
  /* ------------------------------------------------------------------ */

  function homeTotalPostings() {
    if (state.postings && state.postings.length) return state.postings.length;
    return state.loaded ? 0 : 865;
  }

  function homeCardRowHTML(o) {
    return '<button type="button" class="home-row" data-action="home-go" data-tab="' + esc(o.tab) + '"'
      + (o.hint ? ' data-hint="' + esc(o.hint) + '"' : '') + '>'
      + '<span class="home-row-ico" aria-hidden="true">' + o.icon + '</span>'
      + '<span class="home-row-text">'
      +   '<span class="home-row-title">' + esc(o.title) + '</span>'
      +   '<span class="home-row-sub">' + esc(o.sub) + '</span>'
      + '</span>'
      + '<span class="home-row-chev" aria-hidden="true">' + ICON.chevron + '</span>'
      + '</button>';
  }

  function renderHomeTab() {
    var total = homeTotalPostings();
    var html = '<div class="home" id="homeTab">'
      + '<div class="home-hero">'
      +   '<div class="home-hero-icon"><img src="./icon-192.png" alt="수업모아 로고" width="60" height="60"></div>'
      +   '<div class="home-hero-text">'
      +     '<h1 class="home-hero-title">방과후·강사 공고,<br>한 번에 관리</h1>'
      +     '<p class="home-hero-sub">수업 동선에 맞는 공고부터 시간표까지</p>'
      +   '</div>'
      + '</div>'
      + '<div class="home-card">'
      +   '<div class="home-card-kicker"><span aria-hidden="true">✨</span> 눌러서 바로 둘러보기</div>'
      +   homeCardRowHTML({ icon: '📍', title: '요일·시간 맞춤 공고 찾기', sub: '전국 학교 공고 ' + fmtNum(total) + '건', tab: 'postings' })
      +   homeCardRowHTML({ icon: '🗓️', title: '시간표 겹침 확인', sub: '지원 전에 바로 비교', tab: 'calendar' })
      +   homeCardRowHTML({ icon: '📌', title: '마감·지원 관리', sub: '저장해 두고 놓치지 않기', tab: 'scraps' })
      + '</div>';
    /* v4.5.8 · 홈 중간 초대 배지(#inviteHomeBadge) 완전 제거 — 어떤 경우에도 홈에는 초대 배지·표시가 나타나지 않는다 */
    /* v4.5.2 · 도도님 지시: 일반 브라우저든 설치된 앱(standalone)이든
       수업모아 바로가기 추가 버튼과 OS 안내는 항상 노출한다 */
    html += '<button type="button" class="home-install-btn" id="homeInstallBtn" data-action="home-install-add" aria-expanded="' + (installState.guideOpen ? 'true' : 'false') + '">'
      + '<span class="home-install-label">수업모아 홈 화면에 추가</span>'
      + '<span class="home-install-ic" aria-hidden="true"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4v14"/><path d="M6 13l6 6 6-6"/></svg></span>'
      + '</button>'
      + '<div class="home-install-guide" id="homeInstallGuide" role="status" aria-live="polite"' + (installState.guideOpen ? '' : ' hidden') + '>'
      +   '<span class="home-install-guide-text" id="homeInstallGuideText">' + esc(homeShortcutGuideText()) + '</span>'
      +   '<button type="button" class="home-install-guide-close" data-action="close-home-install-guide">닫기</button>'
      + '</div>'
      /* v4.5.8 · 레레 님 지시 — 홈 버튼 바로 아래 1줄 안내(로그인·설정 저장 안내) */
      + '<p class="home-add-note" id="homeAddNote">폰에 추가해 써야 로그인·설정이 그대로 저장돼요</p>'
      + '<div class="home-os-note" id="homeOsNote">'
      +   '<span class="home-os-line"><span class="home-os-emoji" aria-hidden="true">📱</span> <b>갤럭시</b> 메뉴(⋮ / ≡) → <b class="home-os-nw">홈 화면에 추가</b></span>'
      +   '<span class="home-os-line"><span class="home-os-emoji" aria-hidden="true">🍎</span> <b>아이폰</b> 공유(□↑) → <b class="home-os-nw">홈 화면에 추가</b></span>'
      + '</div>';
    html += '</div>';
    return html;
  }

  function renderScrapsTab() {
    if (state.postingsError) {
      return '<section class="section-head"><h1 class="page-title">저장</h1></section>'
        + emptyStateHTML(ICON.alert, '공고 데이터를 불러오지 못했어요',
          '인터넷 연결을 확인한 뒤 다시 시도해 주세요.<br>' + (state.postingsError ? '오류: ' + esc(state.postingsError) : ''),
          '<button type="button" class="btn btn-primary" data-action="reload-data">' + ICON.refresh + '다시 불러오기</button>');
    }

    /* v4.4 · 비로그인 상태에서는 탭 안에 안내 카드 + 카카오 로그인 버튼 1개를 보여 준다 */
    if (!isLoggedIn()) return renderScrapsGuestHTML();

    var resolved = state.scraps.map(function (s) { return { scrap: s, p: getPosting(s.id) }; })
      .filter(function (x) { return !!x.p; });
    var total = resolved.length;
    var done = resolved.filter(function (x) { return !!x.scrap.applied; }).length;
    var open = total - done;

    var html = '<section class="section-head"><h1 class="page-title">저장</h1><p class="page-sub">저장한 공고를 마감 빠른 순으로</p></section>'
      + summaryCardHTML('저장', '전체 <b class="snum">' + total + '</b>건 · 미지원 <b class="snum">' + open + '</b>건 · 지원완료 <b class="snum mint">' + done + '</b>건')
      + '<div class="scrap-tools">'
      +   '<button type="button" class="btn btn-ghost btn-sm" data-action="open-draft-helper">' + ICON.save + '초안 도우미</button>'
      +   '<button type="button" class="btn btn-ghost btn-sm" data-action="open-watchlinks">' + ICON.bookmark + '관심 게시판 링크</button>'
      + '</div>';

    if (!total) {
      html += emptyStateHTML(ICON.bookmark, '아직 저장한 공고가 없어요',
        '공고 카드 우측 상단의 북마크를 누르면<br>여기에 모아서 마감 빠른 순으로 볼 수 있어요.',
        '<button type="button" class="btn btn-primary" data-action="nav-tab" data-tab="postings">전체 공고 보기</button>'
        + '<button type="button" class="btn btn-ghost" data-action="nav-tab" data-tab="recommend">맞춤 추천 보기</button>');
      html += renderTodosSectionHTML('scraps');
      return html;
    }

    var filt = state.ui.scrapFilter;
    var items = resolved.filter(function (x) {
      if (filt === 'open') return !x.scrap.applied;
      if (filt === 'done') return !!x.scrap.applied;
      return true;
    });
    items.sort(function (a, b) { return SORTERS.deadline(a.p, b.p); });

    /* v4.6.9 · 마감된 저장 공고 수 — '마감 정리' 버튼용 */
    var nowScrap = new Date();
    var expiredCount = resolved.filter(function (x) { return deadlineInfo(x.p, nowScrap).status === 'closed'; }).length;

    html += '<div class="scrap-toolbar">'
      + '<div class="seg scrap-seg" role="tablist" aria-label="지원 완료 필터">'
      + '<button type="button" class="seg-btn' + (filt === 'all' ? ' is-active' : '') + '" data-action="scrap-filter" data-filter="all" role="tab" aria-selected="' + (filt === 'all') + '">전체 ' + total + '</button>'
      + '<button type="button" class="seg-btn' + (filt === 'open' ? ' is-active' : '') + '" data-action="scrap-filter" data-filter="open" role="tab" aria-selected="' + (filt === 'open') + '">미지원 ' + open + '</button>'
      + '<button type="button" class="seg-btn' + (filt === 'done' ? ' is-active' : '') + '" data-action="scrap-filter" data-filter="done" role="tab" aria-selected="' + (filt === 'done') + '">지원 완료 ' + done + '</button>'
      + '</div>'
      + '<span class="scrap-summary">' + done + '/' + total + ' 지원 완료</span>'
      + (expiredCount ? '<button type="button" class="btn btn-ghost btn-sm scrap-clean-btn" id="scrapCleanBtn" data-action="scrap-clean-closed">마감 정리 ' + expiredCount + '</button>' : '')
      + '</div>';

    if (!items.length) {
      html += emptyStateHTML(ICON.checkCircle, '해당하는 저장 공고가 없어요', '다른 버튼을 눌러 전체 저장 공고를 확인해 보세요.',
        '<button type="button" class="btn btn-ghost" data-action="scrap-filter" data-filter="all">전체 저장 공고 보기</button>');
      return html;
    }

    html += '<div class="result-bar"><span class="result-count">저장 <b>' + items.length + '</b>건</span><span class="result-hint">마감 빠른 순 · 지난 공고는 아래로</span></div>'
      + '<div class="card-list" id="scrapList">' + items.map(function (x) {
        return renderPostingCard(x.p, { now: new Date(), scrapView: true });
      }).join('') + '</div>';
    html += renderTodosSectionHTML('scraps');
    return html;
  }

  /* ------------------------------------------------------------------ */
  /* 탭 1: 맞춤 추천                                                      */
  /* ------------------------------------------------------------------ */

  function renderRecommend() {
    if (state.postingsError) {
      return '<section class="section-head"><h1 class="page-title">맞춤 추천</h1></section>'
        + emptyStateHTML(ICON.alert, '공고 데이터를 불러오지 못했어요',
          '인터넷 연결을 확인한 뒤 다시 시도해 주세요.<br>' + (state.postingsError ? '오류: ' + esc(state.postingsError) : ''),
          '<button type="button" class="btn btn-primary" data-action="reload-data">' + ICON.refresh + '다시 불러오기</button>');
    }

    var now = new Date();
    var recs = buildRecommendations(now);
    var d3 = recs.filter(function (r) { return r.deadline && (r.deadline.status === 'today' || r.deadline.status === 'soon'); }).length;
    /* v4.6.11 · 수업모아 단독 의뢰 — 일반 추천과 함께 상단 정렬 */
    var exAll = exclusiveItems();
    var exOnly = isExclusiveOnly() && exAll.length > 0;
    var exCardsHTML = exAll.map(renderExclusiveCard).join('');
    var s = state.settings;
    var prefParts = [];
    if (s.regions.length || s.subRegions.length) {
      var areaParts = [];
      s.regions.forEach(function (sd) {
        var subs = selectedSubsForSido(s.subRegions, sd);
        areaParts.push(subs.length ? (sd + ' ' + subs.join(', ')) : sd);
      });
      s.subRegions.forEach(function (k) {
        var ps = parseSubKey(k);
        if (ps && s.regions.indexOf(ps.sido) === -1) areaParts.push(ps.sido + ' ' + ps.sub);
      });
      if (areaParts.length) prefParts.push(areaParts.join(' / '));
    }
    if (s.days.length) prefParts.push('요일 ' + s.days.map(function (d) { return DAY_NAMES[d]; }).join('·'));
    if (s.subjects.length) prefParts.push(s.subjects.join('·'));
    if (s.levels.length) prefParts.push(s.levels.map(shortLevelLabel).join('·'));
    if (s.types.length) prefParts.push(s.types.join('·'));
    if (s.keywords.length) prefParts.push(s.keywords.join(', '));
    prefParts.push('이동 여유 ' + s.travelBuffer + '분');

    var html = '<section class="section-head">'
      + '<h1 class="page-title">맞춤 추천</h1>'
      + '<p class="page-sub">' + (hasPreferences() ? '내 조건에 맞는 공고' : '시간 겹침과 마감 순 추천') + '</p>'
      + '<div class="pref-summary"><span class="pref-text">' + esc(prefParts.join(' · ')) + '</span>'
      + '<button type="button" class="link-inline" data-action="nav-tab" data-tab="settings">조건 바꾸기</button></div>'
      + '</section>';

    /* v4.6.7 · 선호 지역·과목을 아직 고르지 않았으면 조건 설정으로 바로 가는 안내 배너 */
    if (!s.regions.length && !s.subRegions.length && !s.subjects.length) {
      html += '<button type="button" class="rec-setup-banner" id="recSetupBanner" data-action="nav-tab" data-tab="settings">'
        + '<span class="rsb-ico" aria-hidden="true">✨</span>'
        + '<span class="rsb-body"><b>지역·과목 2개만 골라 보세요</b><span>고르면 내 조건에 맞는 공고를 먼저 보여 드려요</span></span>'
        + '<span class="rsb-go" aria-hidden="true">조건 설정 ›</span>'
        + '</button>';
    }

    var summaryLine = '추천 <b class="snum">' + recs.length + '</b>건 · 3일 안에 마감 <b class="snum mint">' + d3 + '</b>건';
    if (exAll.length) summaryLine = '단독 의뢰 <b class="snum">' + exAll.length + '</b>건 · ' + summaryLine;
    html += summaryCardHTML('맞춤 추천', summaryLine);

    /* v4.6.11 · ‘단독 의뢰만’ 토글 켜짐 — 단독 의뢰만 보여 준다 */
    if (exOnly) {
      html += '<div class="result-bar rec-result-bar">'
        + '<span class="result-count">단독 의뢰 <b>' + exAll.length + '</b>건</span>'
        + exclusiveToggleChipHTML() + '</div>'
        + '<div class="card-list" id="recommendList">' + (exCardsHTML || exclusiveEmptyHTML()) + '</div>';
      return html;
    }

    if (!state.postings.length) {
      if (exAll.length) {
        html += '<div class="result-bar rec-result-bar">'
          + '<span class="result-count">추천 공고 <b>' + exAll.length + '</b>건</span>'
          + exclusiveToggleChipHTML() + '</div>'
          + '<div class="card-list" id="recommendList">' + exCardsHTML + '</div>';
      } else {
        html += emptyStateHTML(ICON.list, '아직 공고가 없어요', '공고가 모이면 여기에 맞춤 추천이 보여요.',
          '<button type="button" class="btn btn-primary" data-action="reload-data">' + ICON.refresh + '새로고침</button>');
      }
      return html;
    }

    if (!recs.length) {
      if (exAll.length) {
        html += '<div class="result-bar rec-result-bar">'
          + '<span class="result-count">추천 공고 <b>' + exAll.length + '</b>건</span>'
          + exclusiveToggleChipHTML() + '</div>'
          + '<div class="card-list" id="recommendList">' + exCardsHTML + '</div>';
      }
      html += emptyStateHTML(ICON.star, '조건에 맞는 진행 중 공고가 없어요',
        '선호 조건을 조금 넓히거나 전체 공고에서 직접 찾아보세요.',
        '<button type="button" class="btn btn-primary" data-action="nav-tab" data-tab="postings">전체 공고 보기</button>'
        + '<button type="button" class="btn btn-ghost" data-action="nav-tab" data-tab="settings">조건 바꾸기</button>');
      return html;
    }

    /* v4.4 · 상위 10장만 먼저 보여 주고 ‘더 보기 (N건)’ 버튼으로 펼침 */
    /* v4.5.0 · 비로그인·미초대(미리보기 제한)는 10건만 정상 노출 + 흐림 카드·잠금 안내 */
    /* v4.5.3 · 결과가 10건 이하면 흐림·잠금 카드를 붙이지 않고 모든 카드를 그대로 보여 준다 */
    var REC_LIMIT = INVITE_FREE_LIMIT;
    var restricted = isPreviewRestricted();
    var recLimited = restricted && recs.length > REC_LIMIT;
    var recShowAll = restricted ? !recLimited : !!state.ui.recShowAll;
    var shownRecs = recShowAll ? recs : recs.slice(0, REC_LIMIT);
    var recTail = recLimited ? invitePreviewTailHTML(recs.slice(REC_LIMIT, REC_LIMIT + INVITE_BLUR_COUNT).map(function (r) { return r.p; })) : '';
    html += '<div class="result-bar rec-result-bar">'
      + '<div class="result-main">'
      +   '<span class="result-count">추천 공고 <b>' + (recs.length + exAll.length) + '</b>건</span>'
      +   '<span class="result-hint">추천순 · 진행 중 공고만</span>'
      + '</div>'
      + exclusiveToggleChipHTML()
      + '</div>'
      + '<div class="card-list" id="recommendList">' + exCardsHTML + shownRecs.map(function (r) {
        return renderRecommendCard(r, now);
      }).join('') + recTail + '</div>';
    if (!restricted && recs.length > shownRecs.length) {
      var remain = recs.length - shownRecs.length;
      html += '<button type="button" class="btn btn-ghost btn-block more-recs-btn" data-action="recommend-show-more">더 보기 (' + remain + '건)</button>';
    } else if (!restricted && recShowAll && recs.length > REC_LIMIT) {
      html += '<p class="rec-end-note">추천 공고 ' + recs.length + '건을 모두 보여 주고 있어요.</p>';
    }

    return html;
  }

  /* v4.4 · 추천 카드용 과목 칩(고른 과목 일치 우선, 최대 3개) */
  function compactSubjectChipsHTML(p) {
    var a = analyzePosting(p);
    var highlights = activeSubjectHighlights();
    var parts = [], shown = {};
    highlights.forEach(function (sub) {
      var s = String(sub || '').trim();
      if (!s || shown[s] || parts.length >= 2) return;
      if (postingMatchesSubject(p, s)) {
        shown[s] = true;
        parts.push('<span class="subject-chip is-hit">✓ ' + esc(s) + '</span>');
      }
    });
    /* 고른 과목과 일치한 칸이 있으면 그 과목만, 없을 때만 공고 과목을 최대 2개 */
    if (!parts.length) {
      var plain = a.tokens.length ? a.tokens : a.derived;
      plain.forEach(function (t) {
        if (shown[t] || parts.length >= 2) return;
        shown[t] = true;
        parts.push('<span class="subject-chip">' + esc(t) + '</span>');
      });
    }
    if (!parts.length) parts.push('<span class="subject-chip is-none">과목 미기재</span>');
    return '<div class="subject-row rec-subjects">' + parts.join('') + '</div>';
  }

  /* v4.4 · 맞춤 추천 카드 간소화: 학교명 · 과목 · 요일/시간 · 강사료 · 마감일 중심 5줄 이내 */
  function renderRecommendCard(r, now) {
    var p = r.p;
    var dl = r.deadline || deadlineInfo(p, now);
    var payInfo = payTextInfo(p);
    var cs = postingConflictState(p);
    return '<article class="card posting-card rec-card" role="button" tabindex="0" data-action="open-detail" data-id="' + esc(p.id) + '" aria-label="' + esc(String(p.title || '')) + ' 상세 보기">'
      + '<div class="card-top"><div class="card-meta">' + esc(cardMetaText(p)) + '</div>'
      + '<div class="card-top-right">' + bookmarkBtnHTML(p) + '</div></div>'
      + '<h3 class="card-title">' + esc(p.title || '(제목 없음)') + '</h3>'
      + cardSchoolLineHTML(p) /* v4.5.9 · 전체 공고와 동일하게 전교생·방과후 참여율 표시 복구 */
      + '<div class="rec-facts">' + compactSubjectChipsHTML(p)
      +   '<span class="rec-sched">' + esc(cardSchedText(p)) + '</span>'
      + '</div>'
      + conflictCardLineHTML(cs)
      + '<div class="rec-foot"><span class="rec-pay">' + esc(payInfo.text) + '</span>'
      +   '<span class="rec-deadline">' + esc(deadlineFootText(p)) + (deadlineBadgeHTML(dl) ? ' ' + deadlineBadgeHTML(dl) : '') + '</span></div>'
      + '</article>';
  }

  /* ------------------------------------------------------------------ */
  /* 탭 2: 전체 공고                                                      */
  /* ------------------------------------------------------------------ */

  function subChipsHTML(sido, selectedSubs) {
    var subs = getAllSubRegions(sido);
    var selCount = selectedSubs.length;
    var allOn = selCount === 0;
    var html = '<div class="sub-region-panel" data-sido="' + esc(sido) + '">'
      + '<div class="sub-head"><span class="sub-title">' + esc(sido) + ' 구·시·군</span><span class="sub-count">' + (selCount ? selCount + '개 선택' : '전체') + '</span></div>'
      + '<div class="chip-row sub-chips">'
      + '<button type="button" class="chip small sub-all' + (allOn ? ' on' : '') + '" data-action="filter-sub-all" data-sido="' + esc(sido) + '" aria-pressed="' + allOn + '">전체</button>';
    subs.forEach(function (sub) {
      var key = subKey(sido, sub);
      var on = selectedSubs.indexOf(sub) !== -1;
      html += '<button type="button" class="chip small sub-chip' + (on ? ' on' : '') + '" data-action="filter-sub" data-value="' + esc(key) + '" aria-pressed="' + on + '">' + esc(sub) + '</button>';
    });
    html += '</div></div>';
    return html;
  }

  /* v4.6.7 · 전체 공고 첫 화면 — 필터 카드는 기본 접힘: 검색 + 지역·과목 핵심 2줄만 노출.
     '조건 더 보기'를 누르면 기존 세부 조건(과목 직접 입력·학교급·모집 유형·요일·마감/기간제 포함·적용)이 모두 나온다.
     정렬은 결과바(건수 옆)로 이동. 선택한 조건이 있으면 요약 칩 + '조건 초기화' 버튼을 보여 준다. */
  function filterChipRemoveBtn(kind, value, label) {
    return '<button type="button" class="filter-sum-chip" data-action="filter-chip-remove" data-kind="' + esc(kind) + '" data-value="' + esc(value) + '" aria-label="' + esc(label) + ' 조건 빼기">'
      + esc(label) + '<span class="fsc-x" aria-hidden="true">×</span></button>';
  }

  function filterSummaryChipsHTML(f) {
    var chips = [];
    if (f.q) chips.push(filterChipRemoveBtn('q', '', '검색어 ' + f.q));
    (f.regions || []).forEach(function (r) {
      var subs = selectedSubsForSido(f.sggs || [], r);
      if (subs.length) {
        subs.forEach(function (sub) { chips.push(filterChipRemoveBtn('sgg', subKey(r, sub), sub)); });
      } else {
        chips.push(filterChipRemoveBtn('region', r, r));
      }
    });
    (f.sggs || []).forEach(function (k) {
      var ps = parseSubKey(k);
      if (ps && (f.regions || []).indexOf(ps.sido) === -1) chips.push(filterChipRemoveBtn('sgg', k, ps.sub));
    });
    if (f.level) chips.push(filterChipRemoveBtn('level', '', '학교급 ' + f.level));
    if (f.type) chips.push(filterChipRemoveBtn('type', '', '유형 ' + f.type));
    (f.subjects || []).forEach(function (sub) { chips.push(filterChipRemoveBtn('subject', sub, '과목 ' + sub)); });
    (f.days || []).forEach(function (d) { chips.push(filterChipRemoveBtn('day', String(d), DAY_NAMES[d] + '요일')); });
    if (f.includeClosed) chips.push(filterChipRemoveBtn('closed', '', '마감 공고 포함'));
    if (f.includeHidden) chips.push(filterChipRemoveBtn('hidden', '', '기간제·시간강사 포함'));
    if (isExclusiveOnly() && hasExclusiveItems()) chips.push(filterChipRemoveBtn('exclusive', '', '단독 의뢰만')); /* v4.6.11 */
    return chips.join('');
  }

  function filterSummaryHTML(f) {
    var chips = filterSummaryChipsHTML(f);
    if (!chips) return '';
    return '<div class="filter-summary" id="filterSummary" role="group" aria-label="선택한 조건">'
      + '<div class="filter-sum-head"><span class="filter-sum-label">선택한 조건</span>'
      +   '<button type="button" class="btn btn-ghost btn-sm filter-reset-btn" data-action="reset-filters">조건 초기화</button></div>'
      + '<div class="filter-sum-chips">' + chips + '</div>'
      + '</div>';
  }

  function postingsExtraCount(f) {
    return (f.level ? 1 : 0) + (f.type ? 1 : 0) + (f.days.length ? 1 : 0) + (f.includeClosed ? 1 : 0) + (f.includeHidden ? 1 : 0);
  }

  function renderPostingsTab() {
    if (state.postingsError) {
      return '<section class="section-head postings-head"><h1 class="page-title">전체 공고</h1></section>'
        + emptyStateHTML(ICON.alert, '공고 데이터를 불러오지 못했어요',
          '인터넷 연결을 확인한 뒤 다시 시도해 주세요.<br>' + (state.postingsError ? '오류: ' + esc(state.postingsError) : ''),
          '<button type="button" class="btn btn-primary" data-action="reload-data">' + ICON.refresh + '다시 불러오기</button>');
    }

    var f = state.ui.filters;
    var types = getTypeOptions();
    var levelOptions = getLevelOptions();

    var regionChips = REGIONS.map(function (r) {
      var on = f.regions.indexOf(r) !== -1;
      return '<button type="button" class="chip small region-chip' + (on ? ' on' : '') + '" data-action="filter-region" data-value="' + esc(r) + '" aria-pressed="' + on + '">' + esc(r) + '</button>';
    }).join('');

    var subPanels = f.regions.map(function (sido) {
      return subChipsHTML(sido, selectedSubsForSido(f.sggs, sido));
    }).join('');

    var levelOpts = ['<option value="">전체</option>'].concat(levelOptions.map(function (l) {
      return '<option value="' + esc(l) + '"' + (f.level === l ? ' selected' : '') + '>' + esc(l) + '</option>';
    })).join('');

    var typeOpts = ['<option value="">전체</option>'].concat(types.map(function (t) {
      return '<option value="' + esc(t) + '"' + (f.type === t ? ' selected' : '') + '>' + esc(t) + '</option>';
    })).join('');

    var sortOpts = [
      ['deadline', '마감임박순'],
      ['score', '추천순'],
      ['latest', '최신순'],
      ['pay', '강사료 높은순']
    ].map(function (o) {
      return '<option value="' + o[0] + '"' + (f.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');

    var dayChips = [1, 2, 3, 4, 5, 6, 7].map(function (d) {
      var on = f.days.indexOf(d) !== -1;
      return '<button type="button" class="chip small day-chip' + (on ? ' on' : '') + '" data-action="filter-day" data-day="' + d + '" aria-pressed="' + on + '">' + DAY_NAMES[d] + '</button>';
    }).join('');

    var subjList = SUBJECT_OPTIONS.slice();
    f.subjects.forEach(function (sub) { if (subjList.indexOf(sub) === -1) subjList.push(sub); });
    /* v4.6.7 · 접힘 상태에서도 과목 칩은 한 줄 가로 스와이프로 모두 고를 수 있다 */
    var subjectChips = subjList.map(function (sub) {
      var on = f.subjects.indexOf(sub) !== -1;
      return '<button type="button" class="chip small subject-chip' + (on ? ' on' : '') + '" data-action="filter-subject" data-value="' + esc(sub) + '" aria-pressed="' + on + '">' + esc(sub) + '</button>';
    }).join('');

    var moreOpen = !!state.ui.filtersMoreOpen;
    var extraCount = postingsExtraCount(f);
    var moreBtnLabel = moreOpen ? '접기' : '조건 더 보기';

    return '<section class="section-head postings-head">'
      + '<div class="postings-head-row">'
      +   '<h1 class="page-title">전체 공고</h1>'
      +   '<button type="button" class="more-filters-btn' + (moreOpen ? ' is-open' : '') + '" id="moreFiltersBtn" data-action="toggle-more-filters" aria-expanded="' + (moreOpen ? 'true' : 'false') + '" aria-controls="filterMore">'
      +     '<span class="more-filters-label">' + moreBtnLabel + '</span>'
      +     '<span class="more-filters-count"' + (extraCount ? '' : ' hidden') + '>' + extraCount + '개 적용</span>'
      +     '<span class="more-filters-chev" aria-hidden="true">' + ICON.chevron + '</span>'
      +   '</button>'
      + '</div></section>'
      + (state.ui.postingsHint === 'appcheck'
          ? '<div class="postings-hint" id="postingsHintCard" role="note">' + ICON.info
            + '<div class="postings-hint-text"><b>지원서 학교명·오타 점검</b>은 지원할 공고를 눌러 연 상세 화면 아래 <b>지원서 점검</b>에서 할 수 있어요.</div>'
            + '<button type="button" class="postings-hint-close" data-action="close-postings-hint" aria-label="안내 닫기">' + ICON.x + '</button></div>'
          : '')
      + '<section class="filter-card filter-card-collapsed" aria-label="공고 검색·필터">'
      +   '<div class="search-row">'
      +     '<div class="search-box">' + ICON.search
      +       '<input type="search" id="qInput" value="' + esc(f.q) + '" placeholder="공고명·학교·과목·지역 검색" aria-label="공고 검색" autocomplete="off" enterkeyhint="search">'
      +       '<button type="button" class="search-clear' + (f.q ? ' show' : '') + '" id="searchClear" data-action="clear-search" aria-label="검색어 지우기">' + ICON.x + '</button>'
      +     '</div>'
      +     '<button type="button" class="btn btn-primary search-go" data-action="run-search">검색</button>'
      +   '</div>'
      +   '<div class="filter-core">'
      +     '<div class="core-row">'
      +       '<span class="core-label">지역</span>'
      +       '<div class="core-scroll" role="group" aria-label="지역 선택">' + regionChips + '</div>'
      +     '</div>'
      +     (subPanels ? '<div class="sub-panels">' + subPanels + '</div>' : '')
      +     '<div class="core-row">'
      +       '<span class="core-label">과목</span>'
      +       '<div class="core-scroll subject-chips" role="group" aria-label="과목 선택">' + subjectChips + '</div>'
      +     '</div>'
      +     (hasExclusiveItems()
          ? '<div class="core-row core-row-excl">'
            + '<span class="core-label">단독</span>'
            + '<div class="core-scroll" role="group" aria-label="단독 의뢰만 보기">' + exclusiveToggleChipHTML() + '</div>'
            + '</div>'
          : '')
      +   '</div>'
      +   '<div id="filterSummaryWrap">' + filterSummaryHTML(f) + '</div>'
      +   '<div class="filter-more" id="filterMore"' + (moreOpen ? '' : ' hidden') + '>'
      +     '<div class="filter-section">'
      +       '<div class="filter-label-row"><span class="field-label">과목·검색어 직접 입력</span></div>'
      +       '<div class="kw-add-row"><input type="text" class="input" id="filterKwInput" placeholder="과목·검색어 직접 입력" autocomplete="off"><button type="button" class="btn btn-ghost btn-sm" data-action="filter-kw-add">추가</button></div>'
      +     '</div>'
      +     '<div class="filter-grid two">'
      +       '<label class="field"><span class="field-label">학교급</span><select class="input" data-filter="level" aria-label="학교급 필터">' + levelOpts + '</select></label>'
      +       '<label class="field"><span class="field-label">모집 유형</span><select class="input" data-filter="type" aria-label="모집 유형 필터">' + typeOpts + '</select></label>'
      +     '</div>'
      +     '<div class="filter-section">'
      +       '<div class="filter-label-row"><span class="field-label">요일 (복수 선택 가능)</span></div>'
      +       '<div class="chip-row">' + dayChips + '</div>'
      +     '</div>'
      +     '<label class="switch-row"><input type="checkbox" class="switch-input" data-filter="includeClosed"' + (f.includeClosed ? ' checked' : '') + '>'
      +       '<span class="switch-ui" aria-hidden="true"></span><span>마감된 공고 포함</span></label>'
      +     '<label class="switch-row"><input type="checkbox" class="switch-input" data-filter="includeHidden"' + (f.includeHidden ? ' checked' : '') + '>'
      +       '<span class="switch-ui" aria-hidden="true"></span><span>기간제·기타 공고도 보기</span></label>'
      +     '<div class="filter-apply-spacer" aria-hidden="true"></div>'
      +     '<div class="filter-apply-row"><button type="button" class="btn btn-primary btn-block apply-btn" data-action="apply-filters">적용</button></div>'
      +   '</div>'
      + '</section>'
      + '<div class="result-bar" id="postingsResults">'
      +   '<div class="result-main">'
      +     '<span class="result-count" id="postingsCount"></span>'
      +     '<span class="result-hint" id="postingsHint"></span>'
      +   '</div>'
      +   '<select class="input sort-select" data-filter="sort" aria-label="정렬">' + sortOpts + '</select>'
      + '</div>'
      + '<div id="postingsList" class="card-list"></div>';
  }

  function postingsEmptyHTML(exclusiveOnly) {
    if (exclusiveOnly) return exclusiveEmptyHTML(); /* v4.6.11 · 단독 의뢰만 볼 때 조건에 맞는 단독 의뢰가 없음 */
    return emptyStateHTML(ICON.search, '조건에 맞는 공고가 없어요',
      '검색어를 줄이거나 조건을 ‘전체’로 바꿔 보세요.',
      '<button type="button" class="btn btn-ghost" data-action="reset-filters">조건 초기화</button>');
  }

  function updatePostingsResults() {
    var list = $('#postingsList');
    if (!list) return 0;
    var f = state.ui.filters;
    var now = new Date();
    /* v4.6.11 · 수업모아 단독 의뢰 — 일반 공고와 함께 최상단 정렬 */
    var exOnly = isExclusiveOnly() && hasExclusiveItems();
    var exMatched = exclusiveMatchedForPostings();
    var exHTML = exMatched.map(renderExclusiveCard).join('');
    var items = exOnly ? [] : filteredPostings();
    /* v4.5.0 · 비로그인·미초대(미리보기 제한)는 10건만 정상 카드 + 흐림 카드·잠금 안내 */
    /* v4.5.3 · 결과가 10건 이하면 흐림·잠금 카드를 붙이지 않고 모든 카드를 그대로 보여 준다 */
    var restricted = isPreviewRestricted();
    var limited = !exOnly && restricted && items.length > INVITE_FREE_LIMIT;
    var shownItems = limited ? items.slice(0, INVITE_FREE_LIMIT) : items;
    var regularHTML = items.length
      ? shownItems.map(function (p) { return renderPostingCard(p, { now: now }); }).join('')
        + (limited ? invitePreviewTailHTML(items.slice(INVITE_FREE_LIMIT, INVITE_FREE_LIMIT + INVITE_BLUR_COUNT)) : '')
      : '';
    list.innerHTML = (exHTML + regularHTML) || postingsEmptyHTML(exOnly);

    var totalHidden = state.postings.filter(function (p) { return p.hiddenByDefault; }).length;
    var closedHidden = 0;
    if (!f.includeClosed && !exOnly) closedHidden = Math.max(0, filteredPostings(true).length - items.length);
    var count = $('#postingsCount');
    var grandTotal = state.postings.length + exclusiveItems().length;
    if (count) count.innerHTML = '공고 <b>' + fmtNum(exMatched.length + items.length) + '</b>건 <span style="font-weight:600;color:var(--muted)">/ 전체 ' + fmtNum(grandTotal) + '건</span>';
    var hint = $('#postingsHint');
    if (hint) {
      var hintParts = [];
      if (exOnly) hintParts.push('단독 의뢰만 보는 중');
      else {
        if (f.includeClosed) hintParts.push('마감 공고 포함');
        else if (closedHidden) hintParts.push('마감 ' + fmtNum(closedHidden) + '건 제외');
        if (f.includeHidden) hintParts.push('기간제·시간강사 등 숨김 ' + fmtNum(totalHidden) + '건 포함');
        else if (totalHidden) hintParts.push('기간제·시간강사 등 숨김 ' + fmtNum(totalHidden) + '건 제외');
      }
      hint.textContent = hintParts.join(' · ');
    }
    var clearBtn = $('#searchClear');
    if (clearBtn) clearBtn.classList.toggle('show', !!f.q);
    /* v4.6.7 · 칩 토글처럼 화면을 다시 그리지 않는 변경도 요약 칩·적용 개수 배지를 갱신 */
    var sumWrap = $('#filterSummaryWrap');
    if (sumWrap) sumWrap.innerHTML = filterSummaryHTML(f);
    var moreBtn = $('#moreFiltersBtn');
    if (moreBtn) {
      var extraNow = postingsExtraCount(f);
      var cntEl = moreBtn.querySelector('.more-filters-count');
      if (cntEl) { cntEl.hidden = !extraNow; cntEl.textContent = extraNow + '개 적용'; }
    }
    return items.length;
  }

  var searchTimer = null;
  function onSearchInput(value) {
    state.ui.filters.q = value;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(updatePostingsResults, 110);
    var clearBtn = $('#searchClear');
    if (clearBtn) clearBtn.classList.toggle('show', !!value);
  }

  function activeFocusSelector() {
    var ae = document.activeElement;
    if (!ae || ae === document.body || !ae.getAttribute) return '';
    var action = ae.getAttribute('data-action');
    if (!action) return '';
    var attrs = ['data-value', 'data-day', 'data-id', 'data-tab', 'data-filter', 'data-kind', 'data-view', 'data-offset', 'data-sido'];
    var sel = '[data-action="' + String(action).replace(/"/g, '\\"') + '"]';
    attrs.forEach(function (a) {
      var v = ae.getAttribute(a);
      if (v !== null) sel += '[' + a + '="' + String(v).replace(/"/g, '\\"') + '"]';
    });
    return sel;
  }
  function restoreFocus(sel) {
    if (!sel) return;
    var el = null;
    try { el = document.querySelector(sel); } catch (e) { el = null; }
    if (el && el.focus) {
      try { el.focus({ preventScroll: true }); } catch (e2) { try { el.focus(); } catch (e3) {} }
    }
  }
  function refreshViewPreservingPosition(focusSel) {
    var y = (window.scrollY || window.pageYOffset || 0);
    var sel = focusSel || activeFocusSelector();
    renderView();
    try { window.scrollTo(0, y); } catch (e) {}
    restoreFocus(sel);
  }
  function refreshPostingsView(focusSel) {
    if (state.tab !== 'postings') return;
    refreshViewPreservingPosition(focusSel);
  }

  function toggleFilterRegion(sido) {
    var f = state.ui.filters;
    var i = f.regions.indexOf(sido);
    if (i === -1) f.regions.push(sido);
    else {
      f.regions.splice(i, 1);
      f.sggs = f.sggs.filter(function (k) { var ps = parseSubKey(k); return !ps || ps.sido !== sido; });
    }
    refreshPostingsView();
  }
  function toggleFilterSubAll(sido) {
    var f = state.ui.filters;
    if (f.regions.indexOf(sido) === -1) f.regions.push(sido);
    f.sggs = f.sggs.filter(function (k) { var ps = parseSubKey(k); return !ps || ps.sido !== sido; });
    refreshPostingsView();
  }
  function toggleFilterSub(key) {
    var f = state.ui.filters;
    var ps = parseSubKey(key);
    if (!ps) return;
    var i = f.sggs.indexOf(key);
    if (i === -1) {
      f.sggs.push(key);
      if (f.regions.indexOf(ps.sido) === -1) f.regions.push(ps.sido);
    } else {
      f.sggs.splice(i, 1);
    }
    refreshPostingsView();
  }
  function toggleFilterDay(d, btn) {
    var f = state.ui.filters;
    d = Number(d);
    var i = f.days.indexOf(d);
    if (i === -1) f.days.push(d); else f.days.splice(i, 1);
    f.days.sort(function (a, b) { return a - b; });
    if (btn) {
      var on = f.days.indexOf(d) !== -1;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      updatePostingsResults();
    } else {
      refreshPostingsView();
    }
  }
  function toggleFilterSubject(sub, btn) {
    var f = state.ui.filters;
    sub = String(sub || '').trim();
    if (!sub) return;
    var i = f.subjects.indexOf(sub);
    if (i === -1) f.subjects.push(sub); else f.subjects.splice(i, 1);
    if (btn) {
      var on = f.subjects.indexOf(sub) !== -1;
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      updatePostingsResults();
    } else {
      refreshPostingsView();
    }
  }
  function addFilterKeywordFromInput() {
    var input = $('#filterKwInput');
    if (!input) return;
    var parts = input.value.split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) { input.focus(); return; }
    parts.forEach(function (p) {
      if (state.ui.filters.subjects.indexOf(p) === -1) state.ui.filters.subjects.push(p);
    });
    input.value = '';
    refreshPostingsView('#filterKwInput');
    toast('과목 조건을 추가했어요');
  }

  function scrollToPostingsResults() {
    var bar = $('#postingsResults');
    if (!bar) return;
    try { bar.scrollIntoView({ behavior: 'smooth', block: 'start' }); }
    catch (e) { try { bar.scrollIntoView(); } catch (e2) {} }
  }
  function runPostingsSearch() {
    var input = $('#qInput');
    if (input) state.ui.filters.q = input.value;
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    var n = updatePostingsResults();
    scrollToPostingsResults();
    toast('공고 ' + fmtNum(n) + '건을 찾았어요', n ? 'ok' : 'warn');
  }
  function applyPostingsFilters() {
    if (searchTimer) { clearTimeout(searchTimer); searchTimer = null; }
    var n = updatePostingsResults();
    scrollToPostingsResults();
    toast('조건을 적용했어요 · 공고 ' + fmtNum(n) + '건', 'ok');
  }

  /* ------------------------------------------------------------------ */
  /* v4.3 · 내 캘린더 빈 상태 — '예시 · 모아의 스케줄' (메모리 전용 · 저장 안 함) */
  /*   - EXAMPLE_LESSONS 는 화면에 그릴 때만 쓰고 state.events / localStorage 에 절대 넣지 않는다. */
  /* ------------------------------------------------------------------ */

  var EXAMPLE_BADGE = '예시 · 모아의 스케줄';
  var EXAMPLE_HINT = '지원할 수업을 내 시간표에 미리 넣어 겹치는지 확인해 보세요';
  var EXAMPLE_WARN_TITLE = '겹치는 수업';

  /* v4.4 · 예시 스케줄 과목은 ‘미술·공예’ 두 과목으로 통일 (대한초=미술, 나라초=공예) */
  var EXAMPLE_LESSONS = [
    /* 정규(학기) 수업 — 오후 */
    { school: '대한초', subject: '미술', day: 1, start: '13:30', end: '14:30', tone: 'regular', tag: '정규' },
    { school: '대한초', subject: '미술', day: 3, start: '13:30', end: '14:30', tone: 'regular', tag: '정규' },
    { school: '나라초', subject: '공예', day: 2, start: '13:30', end: '14:30', tone: 'regular', tag: '정규' },
    { school: '나라초', subject: '공예', day: 4, start: '13:30', end: '14:30', tone: 'regular', tag: '정규' },
    /* 1월 방학 오전 수업 — 다른 색(tone: vacation)으로 구분 */
    { school: '대한초', subject: '미술 특강', day: 1, start: '09:30', end: '10:30', tone: 'vacation', tag: '방학', vacation: true },
    { school: '대한초', subject: '미술 특강', day: 3, start: '09:30', end: '10:30', tone: 'vacation', tag: '방학', vacation: true },
    { school: '나라초', subject: '공예', day: 2, start: '09:30', end: '10:30', tone: 'vacation', tag: '방학', vacation: true },
    { school: '나라초', subject: '공예', day: 4, start: '09:30', end: '10:30', tone: 'vacation', tag: '방학', vacation: true },
    /* 돌봄교실 수업 1개 — 공예(돌봄) */
    { school: '돌봄교실', subject: '공예', day: 5, start: '13:00', end: '14:30', tone: 'care', tag: '돌봄' },
    /* 겹치는지 미리 보기 — 점선 블록 */
    { school: '수업초', subject: '미술', day: 2, start: '14:00', end: '15:00', tone: 'preview', tag: '미리' },
    { school: '모아초', subject: '공예', day: 4, start: '09:00', end: '10:00', tone: 'preview', tag: '미리' },
    /* 면접·합격자 발표일 배지 (종일) */
    { school: '나라초', subject: '면접', day: 2, start: '', end: '', tone: 'interview', evType: 'interview' },
    { school: '대한초', subject: '최종 합격자 발표', day: 5, start: '', end: '', tone: 'announce', evType: 'announce' }
  ];

  /* 다가오는 1월의 첫 월요일이 있는 주(월~일) — 예시 시간표 전용 */
  function exampleWeekInfo() {
    var t = kstInfo(new Date());
    var y = t.m <= 1 ? t.y : t.y + 1;
    var jan1UTC = Date.UTC(y, 0, 1);
    var dowJan1 = new Date(jan1UTC).getUTCDay();
    var add = (8 - dowJan1) % 7;
    var mondayUTC = jan1UTC + add * 86400000;
    var dates = [], map = {};
    for (var d = 1; d <= 7; d++) {
      var dt = new Date(mondayUTC + (d - 1) * 86400000);
      var ymd = dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
      dates.push(ymd);
      map[d] = { m: dt.getUTCMonth() + 1, d: dt.getUTCDate(), ymd: ymd };
    }
    return { dates: dates, map: map, monday: dates[0], sunday: dates[6], todayDow: 0, todayYmd: t.ymd, offset: 0, example: true };
  }

  function exampleOccurrences() {
    var wk = exampleWeekInfo();
    return EXAMPLE_LESSONS.map(function (l, i) {
      return {
        example: true, idx: i, ev: null, id: 'ex' + i, ymd: wk.dates[l.day - 1], day: l.day,
        start: l.start, end: l.end, vacation: !!l.vacation,
        evType: l.evType || 'class', tone: l.tone, tag: l.tag || '',
        school: l.school, subject: l.subject, note: '', term: l.vacation ? 'vacation' : 'semester'
      };
    });
  }

  /* v4.4 · 예시 시간표 안에서 실제로 겹치는 수업 쌍과 겹침 분수(이동 여유 buffer 반영) */
  function exampleLessonLabel(l) {
    var tag = l.tag ? (' ' + l.tag) : '';
    return l.school + tag + ' (' + DAY_NAMES[l.day] + ' ' + l.start + '~' + l.end + ')';
  }
  function exampleOverlapPairs(buffer) {
    var out = [];
    var list = EXAMPLE_LESSONS.filter(function (l) { return l.start && l.end; });
    for (var i = 0; i < list.length; i++) {
      for (var j = i + 1; j < list.length; j++) {
        var a = list[i], b = list[j];
        if (a.day !== b.day) continue;
        var aS = parseTimeToMin(a.start), aE = parseTimeToMin(a.end);
        var bS = parseTimeToMin(b.start), bE = parseTimeToMin(b.end);
        if (aS === null || aE === null || bS === null || bE === null) continue;
        var overlap = Math.min(aE, bE) - Math.max(aS, bS);
        if (overlap > 0) out.push({ a: a, b: b, overlap: overlap, shortBy: 0 });
        else {
          var gap = Math.max(aS, bS) - Math.min(aE, bE);
          if (gap < buffer) out.push({ a: a, b: b, overlap: 0, shortBy: buffer - gap });
        }
      }
    }
    return out;
  }

  /* 실제 공고가 예시 시간표(이동 30분 포함)와 겹치는지 */
  function postingOverlapsExample(p) {
    var scheds = postingPreviewSchedules(p);
    if (!scheds.length) return true;
    var rules = [];
    EXAMPLE_LESSONS.forEach(function (l) {
      if (!l.start || !l.end) return;
      var s = parseTimeToMin(l.start), e = parseTimeToMin(l.end);
      if (s === null || e === null || e <= s) return;
      rules.push({ day: l.day, s: s, e: e });
    });
    var buf = 30;
    for (var i = 0; i < scheds.length; i++) {
      var sc = scheds[i];
      var ss = parseTimeToMin(sc.start), ee = parseTimeToMin(sc.end);
      if (ss === null || ee === null || ee <= ss) return true;
      for (var j = 0; j < rules.length; j++) {
        var r = rules[j];
        if (r.day !== sc.day) continue;
        if (ss < r.e + buf && r.s < ee + buf) return true;
      }
    }
    return false;
  }

  var exampleRecCache = { stamp: '', posting: null, found: false };

  /* v4.4 · 예시 스케줄(미술·공예)과 같은 과목 공고를 우선 추천, 없으면 전체에서 추천 */
  function isExampleArtCraftPosting(p) {
    return postingMatchesSubject(p, '미술') || postingMatchesSubject(p, '공예');
  }

  /* 실제 공고 데이터 중 예시 스케줄과 안 겹치고 가장 추천하는 공고 1개 */
  function pickExampleRecommendation(now) {
    now = now || new Date();
    var m = state.meta || {};
    var stamp = String(m.generatedAt || '') + '|' + state.postings.length + '|' + String(kstInfo(now).ymd);
    if (exampleRecCache.found && exampleRecCache.stamp === stamp) return exampleRecCache.posting;
    var picked = [], artPicked = [];
    (state.postings || []).forEach(function (p) {
      if (!p || p.hiddenByDefault) return;
      var dl = deadlineInfo(p, now);
      if (!dl || dl.status === 'closed' || dl.status === 'unknown') return;
      if (!Array.isArray(p.schedules) || !p.schedules.length) return;
      var an = analyzePosting(p);
      if (an.ambiguousSchedule || an.bundle) return;
      if (postingOverlapsExample(p)) return;
      var r = scorePosting(p, now);
      var item = { p: p, sc: r.score, dl: dl };
      picked.push(item);
      if (isExampleArtCraftPosting(p)) artPicked.push(item);
    });
    var pool = artPicked.length ? artPicked : picked; /* 미술·공예 공고가 없으면 기존 로직 폴백 */
    pool.sort(function (a, b) {
      if (b.sc !== a.sc) return b.sc - a.sc;
      var da = a.dl.date ? a.dl.date.getTime() : Infinity;
      var db = b.dl.date ? b.dl.date.getTime() : Infinity;
      if (da !== db) return da - db;
      return String(a.p.id).localeCompare(String(b.p.id));
    });
    exampleRecCache = { stamp: stamp, posting: pool.length ? pool[0].p : null, found: true };
    return exampleRecCache.posting;
  }

  function renderExampleListHTML(occs) {
    var classes = occs.filter(function (o) { return (o.evType || 'class') === 'class'; });
    var special = occs.filter(function (o) { return o.evType && o.evType !== 'class'; });
    var am = classes.filter(function (o) { return parseTimeToMin(o.start) < 720; });
    var pm = classes.filter(function (o) { return parseTimeToMin(o.start) >= 720; });
    function rows(list, kind) {
      if (!list.length) return '';
      return '<section class="ampm-section"><div class="ampm-head"><span class="ampm-label ' + kind + '"><span class="legend-dot ' + kind + '"></span>' + (kind === 'am' ? '오전 수업' : '오후 수업') + '</span><span class="ampm-desc">' + list.length + '개</span></div><div class="ev-list">'
        + list.map(function (o) {
            var toneBadge = o.tone === 'vacation' ? '<span class="vac-badge ex-vac-badge">방학</span>'
              : (o.tone === 'care' ? '<span class="vac-badge ex-care-badge">돌봄</span>' : '');
            var prev = o.tone === 'preview' ? '<span class="vac-badge virtual-badge">미리</span>' : '';
            return '<div class="ev-row ' + kind + ' ex-row' + (o.tone === 'preview' ? ' virtual' : '') + '">'
              + '<span class="day-pill">' + esc(DAY_NAMES[o.day]) + '</span>'
              + '<span class="ev-main"><span class="ev-school">' + toneBadge + prev + esc(o.school) + '</span><span class="ev-sub">' + esc(fmtYmdShort(o.ymd) + ' · ' + (o.subject || '')) + '</span></span>'
              + '<span class="ev-time">' + esc(o.start) + ' ~ ' + esc(o.end) + '<small>' + (o.start < '12:00' ? '오전' : '오후') + '</small></span>'
              + '</div>';
          }).join('') + '</div></section>';
    }
    var sp = '';
    if (special.length) {
      sp = '<section class="ampm-section"><div class="ampm-head"><span class="ampm-label special"><span class="ev-type-badge interview">면접</span><span class="ev-type-badge announce">발표</span>면접·합격자 발표일</span><span class="ampm-desc">' + special.length + '개</span></div><div class="ev-list">'
        + special.map(function (o) {
            return '<div class="ev-row ex-row special type-' + esc(o.evType) + '">'
              + '<span class="day-pill">' + esc(DAY_NAMES[o.day]) + '</span>'
              + '<span class="ev-main"><span class="ev-school"><span class="ev-type-badge ' + esc(o.evType) + '">' + (o.evType === 'interview' ? '면접' : '발표') + '</span>' + esc(o.school) + '</span>'
              + '<span class="ev-sub">' + esc(fmtYmdShort(o.ymd) + ' · ' + o.subject) + '</span></span>'
              + '<span class="ev-time">종일</span></div>';
          }).join('') + '</div></section>';
    }
    return rows(am, 'am') + rows(pm, 'pm') + sp;
  }

  function renderExampleScheduleHTML() {
    var wk = exampleWeekInfo();
    var occs = exampleOccurrences();
    var view = state.ui.calView === 'list' ? 'list' : 'grid';
    var rec = pickExampleRecommendation(new Date());
    var dateRange = wk.map[1].m + '.' + pad2(wk.map[1].d) + ' ~ ' + wk.map[5].m + '.' + pad2(wk.map[5].d);
    var html = '<div class="example-sheet" id="exampleSchedule">'
      + '<div class="example-head">'
      +   '<span class="example-badge">' + ICON.info + esc(EXAMPLE_BADGE) + '</span>'
      + '</div>'
      + '<p class="example-lead">' + esc(EXAMPLE_HINT) + '</p>'
      + '<div class="example-legend">'
      +   '<span class="legend-item"><span class="legend-dot pm"></span>정규 오후</span>'
      +   '<span class="legend-item"><span class="legend-dot ex-vac"></span>1월 방학 오전</span>'
      +   '<span class="legend-item"><span class="legend-dot ex-care"></span>돌봄</span>'
      +   '<span class="legend-item"><span class="legend-dot virtual"></span>겹치는지 미리 보기</span>'
      +   '<span class="legend-item"><span class="ev-type-badge interview">면접</span><span class="ev-type-badge announce">발표</span>면접·발표일</span>'
      + '</div>'
      + '<div class="example-month">' + esc(wk.map[1].m + '월 주간 시간표') + ' <small>' + esc(dateRange) + '</small></div>';

    if (view === 'list') html += renderExampleListHTML(occs);
    else html += renderTimetableHTML(occs, false, wk, { example: true });

    /* v4.4.2 · 겹침 경고 정리 — 제목 1줄(건수 연동) + 겹침 쌍마다 1줄 리스트, 중복 배지·장문 설명 제거 */
    var exPairs = exampleOverlapPairs(30);
    var exWarnHead = exPairs.length
      ? (EXAMPLE_WARN_TITLE + ' ' + exPairs.length + '건 (이동 30분 포함)')
      : (EXAMPLE_WARN_TITLE + ' 없음 (이동 30분 포함)');
    var exWarnRows = exPairs.slice(0, 4).map(function (c) {
      var tail = c.overlap > 0 ? (c.overlap + '분 겹침') : ('이동 ' + c.shortBy + '분 부족');
      return '<li>' + esc(DAY_NAMES[c.a.day]) + ' · ' + esc(c.a.school) + ' ' + esc(c.a.start)
        + ' ↔ ' + esc(c.b.school) + ' ' + esc(c.b.start) + ' (' + esc(tail) + ')</li>';
    }).join('');
    if (!exWarnRows) exWarnRows = '<li>겹치는 수업이 없어요.</li>';
    html += '<div class="example-warn" id="exampleWarn" role="note">' + ICON.alert + '<div>'
      + '<b>' + esc(exWarnHead) + '</b>'
      + '<ul class="ex-warn-list">' + exWarnRows + '</ul>'
      + '</div></div>';

    html += '<div class="example-pick" id="examplePick">'
      + '<div class="example-sub-head"><span class="example-sub-title">' + ICON.star + '안 겹치는 추천 공고 1건</span></div>';
    if (rec) {
      html += '<div class="card-list">' + renderPostingCard(rec, { now: new Date() }) + '</div>';
    } else {
      html += '<div class="fallback-box">겹치지 않는 진행 중 공고를 찾지 못했어요. 전체 공고에서 직접 찾아보세요.</div>';
    }
    html += '</div>';

    html += '<div class="example-cta-wrap">'
      + '<button type="button" class="btn btn-ghost btn-block ex-cta" data-action="nav-tab" data-tab="postings">전체 공고 보기</button>'
      + '</div>'
      + '</div>';
    return html;
  }

  /* ------------------------------------------------------------------ */
  /* v4.3 · 면접일 · 합격자 발표일 추출 + 내 캘린더에 추가                  */
  /* ------------------------------------------------------------------ */

  /* 문자열 안에서 날짜(2027. 1. 4. / '26. 12. 28. / 12. 29. / 12월 29일)를 모두 찾는다 */
  function findNoticeDateMatches(str, now) {
    var out = [];
    var re = /(?:(\d{4})\s*[년./-]\s*|['’](\d{2})\s*[./-]\s*)?(\d{1,2})\s*(?:월\s*|[./-])\s*(\d{1,2})\s*일?/g;
    var m, k = kstInfo(now || new Date());
    while ((m = re.exec(str)) !== null) {
      var yr = m[1] ? Number(m[1]) : (m[2] ? 2000 + Number(m[2]) : null);
      var r = resolveNoticeDate(yr, Number(m[3]), Number(m[4]), now || new Date());
      if (r) {
        var diffDays = (ymdToDayUTC(r.ymd) - k.dayUTC) / 86400000;
        if (diffDays >= -21 && diffDays <= 400) {
          out.push({ ymd: r.ymd, raw: m[0].replace(/\s+/g, ' ').trim(), index: m.index, end: m.index + m[0].length });
        }
      }
      if (m.index === re.lastIndex) re.lastIndex++;
    }
    return out;
  }

  /* 공고 텍스트(요약·제출서류·제목)에서 면접일 / 합격자 발표일 추출 — 로컬 정규식만 사용 */
  function extractPostingDates(p) {
    var out = { interview: [], announce: [] };
    if (!p) return out;
    var text = [p.descExcerpt || '', p.docs || '', p.title || ''].join(' ').replace(/\r/g, ' ').replace(/\s+/g, ' ');
    if (!text.trim()) return out;
    var now = new Date();
    var seen = {};
    function push(kind, label, prio, ymd, raw) {
      var key = kind + '|' + ymd;
      if (seen[key]) return;
      seen[key] = true;
      out[kind].push({ type: kind, label: label, prio: prio, ymd: ymd, raw: raw || '' });
    }
    function scan(re, kind) {
      re.lastIndex = 0;
      var m;
      while ((m = re.exec(text)) !== null) {
        var afterIdx = m.index + m[0].length;
        var win = text.substr(afterIdx, 44);
        var stop = win.search(/(?:합격자|면접\s*대상|면접심사|면접\s*일|전형\s*일정|접수\s*기간|공고기간|문의|제출\s*서류)/);
        if (stop > -1) win = win.substr(0, stop);
        var hits = findNoticeDateMatches(win, now);
        if (!hits.length) {
          /* 날짜가 키워드 앞에 짧게 붙은 경우(예: "2027. 1. 4.(월) 최종 합격자 발표") */
          var before = text.substr(Math.max(0, m.index - 24), Math.min(24, m.index));
          var bh = findNoticeDateMatches(before, now);
          if (bh.length) {
            var last = bh[bh.length - 1];
            if (m.index - (Math.max(0, m.index - 24) + last.end) <= 4) hits = [last];
          }
        }
        if (hits.length) {
          var label, prio;
          if (kind === 'announce') {
            var prefix = m[1] || '';
            label = prefix ? (prefix + ' 합격자 발표') : '합격자 발표';
            prio = prefix === '최종' ? 0 : (prefix ? 1 : 2);
          } else {
            label = '면접';
            var near = text.substr(afterIdx, 16);
            prio = /심사|평가|일시|일자|일정|면접\s*일/.test(near) ? 0 : (/대상자|통보|발표/.test(near) ? 2 : 1);
          }
          push(kind, label, prio, hits[0].ymd, (m[0] + ' ' + hits[0].raw).replace(/\s+/g, ' ').trim());
        }
        if (m.index === re.lastIndex) re.lastIndex++;
      }
    }
    scan(/(1차|2차|3차|최종)?\s*합격자\s*(?:발표|통보|공지|안내|결과|명단)/g, 'announce');
    scan(/면접/g, 'interview');
    ['interview', 'announce'].forEach(function (k) {
      out[k].sort(function (a, b) { return a.prio - b.prio || a.ymd.localeCompare(b.ymd); });
    });
    return out;
  }

  function resultDateRowsFor(p) {
    var ex = extractPostingDates(p);
    var rows = [];
    ex.interview.slice(0, 1).forEach(function (it) {
      rows.push({ type: 'interview', label: '면접일', ymd: it.ymd, auto: true, raw: it.raw });
    });
    if (!ex.interview.length) rows.push({ type: 'interview', label: '면접일', ymd: '', auto: false, raw: '' });
    ex.announce.slice(0, 2).forEach(function (it) {
      rows.push({ type: 'announce', label: it.label || '합격자 발표일', ymd: it.ymd, auto: true, raw: it.raw });
    });
    if (!ex.announce.length) rows.push({ type: 'announce', label: '합격자 발표일', ymd: '', auto: false, raw: '' });
    return rows;
  }

  function detailResultDatesRowHTML(p) {
    var ex = extractPostingDates(p);
    if (!ex.interview.length && !ex.announce.length) return '';
    var parts = [];
    ex.interview.slice(0, 1).forEach(function (it) { parts.push('면접 ' + esc(it.ymd)); });
    ex.announce.slice(0, 2).forEach(function (it) { parts.push(esc(it.label) + ' ' + esc(it.ymd)); });
    return '<div class="detail-result-row" id="detailResultRow">'
      + '<span class="detail-result-info">' + ICON.calendar + '공고에서 찾은 일정: ' + parts.join(' · ') + '</span>'
      + '<button type="button" class="btn btn-ghost btn-sm" data-action="open-result-dates" data-id="' + esc(p.id) + '">면접·발표일 캘린더에 추가</button>'
      + '</div>';
  }

  function openResultDatesModal(postingId) {
    var p = getPosting(postingId);
    if (!p) return;
    state.ui.resultDates = { postingId: p.id, rows: resultDateRowsFor(p) };
    renderModal();
  }

  function maybePromptResultDates(p) {
    if (!p) return;
    var already = (state.events || []).some(function (ev) {
      return ev && ev.postingId === p.id && (ev.evType === 'interview' || ev.evType === 'announce');
    });
    if (already) return;
    openResultDatesModal(p.id);
  }

  function renderResultDatesModal() {
    var rd = state.ui.resultDates;
    if (!rd) return '';
    var p = getPosting(rd.postingId);
    if (!p) return '';
    var rowsHTML = (rd.rows || []).map(function (r, i) {
      var tag = r.type === 'interview' ? 'interview' : 'announce';
      var badge = r.type === 'interview' ? '면접' : '발표';
      return '<div class="rd-row" data-rd-row="' + i + '">'
        + '<div class="rd-row-head"><span class="ev-type-badge ' + tag + '">' + badge + '</span>'
        + '<span class="rd-row-label">' + esc(r.label) + '</span>'
        + (r.auto ? '<span class="rd-auto-tag">공고문에서 찾음</span>' : '<span class="rd-auto-tag manual">직접 입력</span>')
        + '</div>'
        + '<input type="date" class="input rd-date" data-rd-idx="' + i + '" value="' + esc(r.ymd || '') + '" aria-label="' + esc(r.label) + ' 날짜">'
        + (r.raw ? '<span class="rd-raw">원문 표기: ' + esc(String(r.raw).slice(0, 60)) + '</span>' : '')
        + '</div>';
    }).join('');
    return '<div class="modal-backdrop" data-action="result-dates-skip"></div>'
      + '<div class="sheet rd-sheet" id="resultDatesModal" role="dialog" aria-modal="true" aria-labelledby="rdTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">지원 완료</span>'
      +   '<button type="button" class="icon-btn" data-action="result-dates-skip" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="rdTitle">발표일과 면접일을 내 캘린더에 추가할까요?</h2>'
      +   '<p class="add-target">' + esc(displaySchoolName(p) || '학교') + ' · ' + esc(p.title || '') + '</p>'
      +   '<div class="rd-list">' + rowsHTML + '</div>'
      +   '<p class="hint">공고문에서 찾은 날짜를 미리 채웠어요. 다르면 고쳐서 추가하세요. 비워 둔 칸은 추가하지 않아요.</p>'
      +   '<div class="form-error" id="rd-error" hidden></div>'
      + '</div>'
      + '<div class="sheet-foot rd-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="result-dates-skip">건너뛰기</button>'
      +   '<button type="button" class="btn btn-primary" data-action="result-dates-add">캘린더에 추가</button>'
      + '</div></div>';
  }

  function onResultDatesSkip() {
    state.ui.resultDates = null;
    renderModal();
  }

  function onResultDatesAdd() {
    var rd = state.ui.resultDates;
    if (!rd) return;
    var p = getPosting(rd.postingId);
    if (!p) { state.ui.resultDates = null; renderModal(); return; }
    var picks = [];
    $all('#resultDatesModal input.rd-date').forEach(function (inp) {
      var idx = Number(inp.getAttribute('data-rd-idx'));
      var row = (rd.rows || [])[idx];
      var ymd = String(inp.value || '').trim();
      if (!row || !ymd || !isValidYmd(ymd)) return;
      picks.push({ row: row, ymd: ymd });
    });
    if (!picks.length) {
      var err = document.getElementById('rd-error');
      if (err) { err.hidden = false; err.textContent = '추가할 날짜를 하나 이상 골라 주세요. 건너뛰려면 ‘건너뛰기’를 누르세요.'; }
      return;
    }
    var added = 0;
    picks.forEach(function (pk) {
      var row = pk.row;
      var dup = state.events.some(function (ev) {
        return ev && ev.postingId === p.id && ev.evType === row.type && ev.singleDate === pk.ymd;
      });
      if (dup) return;
      var subject = row.type === 'interview' ? '면접' : (row.label && row.label !== '합격자 발표일' ? row.label : '합격자 발표');
      state.events.push({
        id: newId('ev'), kind: 'single', evType: row.type, day: dowOfYmd(pk.ymd),
        start: '', end: '', singleDate: pk.ymd, startDate: '', endDate: '',
        skipDates: [], vacationPeriods: [], vacationSchedules: [], term: 'semester',
        school: displaySchoolName(p) || '', subject: subject, note: '',
        postingId: p.id, lat: isFiniteNum(p.lat) ? p.lat : null, lng: isFiniteNum(p.lng) ? p.lng : null,
        createdAt: new Date().toISOString()
      });
      added++;
    });
    state.ui.resultDates = null;
    if (added) {
      saveEvents();
      render();
      toast('면접·발표일 ' + added + '개를 내 캘린더에 추가했어요', 'ok');
    } else {
      renderModal();
      toast('이미 내 캘린더에 들어 있어요');
    }
  }

  /* ------------------------------------------------------------------ */
  /* 탭 3: 내 캘린더                                                      */
  /* ------------------------------------------------------------------ */

  function renderCalendarTab() {
    var wk = weekInfo(state.ui.calWeekOffset || 0);
    var realOccs = expandWeekOccurrences(state.events, wk);
    var virtOccs = previewOccurrencesForWeek(wk);
    var occs = realOccs.concat(virtOccs).sort(function (a, b) {
      return a.ymd.localeCompare(b.ymd) || parseTimeToMin(a.start) - parseTimeToMin(b.start) || String(a.school).localeCompare(String(b.school));
    });
    var view = state.ui.calView;
    var calMenuOpen = !!state.ui.calMenuOpen;
    var isEmptyCal = !state.events.length && !virtOccs.length;
    var showWeekend = state.settings.showWeekend || occs.some(function (e) { return e.day >= 6; });
    /* v4.3 · 면접·합격자 발표(evType)는 오전/오후 수업 개수에서 빼고 따로 센다 */
    var classReal = realOccs.filter(function (e) { return (e.evType || 'class') === 'class'; });
    var amCount = classReal.filter(function (e) { var s = parseTimeToMin(e.start); return s !== null && s < 720; }).length;
    var pmCount = classReal.length - amCount;
    var interviewCount = realOccs.filter(function (e) { return e.evType === 'interview'; }).length;
    var announceCount = realOccs.filter(function (e) { return e.evType === 'announce'; }).length;
    var vacCount = classReal.filter(function (e) { return !!e.vacation; }).length;
    var weekLabel = wk.offset === 0 ? '이번 주' : (fmtYmdShort(wk.monday) + '~' + fmtYmdShort(wk.sunday) + ' 주');
    var hasShare = (typeof navigator !== 'undefined' && typeof navigator.share === 'function');
    var matchSummary = previewMatchSummary();
    var pvList = matchSummary.list;
    var pvJumpOffset = null;
    if (pvList.length && !virtOccs.length) {
      pvList.forEach(function (p) {
        var o = previewTargetWeekOffset(p);
        if (o !== wk.offset && (pvJumpOffset === null || o < pvJumpOffset)) pvJumpOffset = o;
      });
    }

    var pageSub = isEmptyCal ? '주간 수업 시간표 예시' : '이번 주 수업 시간표';
    var html = '<section class="section-head"><h1 class="page-title">내 캘린더</h1>'
      + '<p class="page-sub">' + esc(pageSub) + '</p></section>'
      + (state.postingsError ? errorBannerHTML('공고 데이터를 불러오지 못했어요.', state.postingsError) : '');

    /* v4.1 · 겹치는지 미리 보기 배너 (메모리 전용) */
    if (pvList.length) {
      var cf = matchSummary.conflicts;
      var cfItems = cf.slice(0, 2).map(function (c) {
        return esc((c.posting.school || '공고')) + ' ↔ ' + esc(c.event ? (c.event.school || '내 수업') : (c.postingB ? (c.postingB.school || '미리 보기 공고') : '미리 보기 공고')) + (c.ymd ? ' (' + fmtYmdMdDow(c.ymd) + ')' : '');
      }).join('<br>');
      html += '<div class="preview-banner' + (cf.length ? ' has-conflict' : '') + '" id="previewBanner" role="status">'
        + '<div class="preview-banner-head">' + ICON.info + '<b>겹치는지 미리 보기 ' + pvList.length + '건</b>'
        + '<span class="preview-overlap ' + (cf.length ? 'conflict' : 'free') + '">' + (cf.length ? '겹침 ' + cf.length + '건' : '겹침 없음') + '</span></div>'
        + (cf.length ? '<div class="preview-conflict-list">' + cfItems + (cf.length > 2 ? ' 외 ' + (cf.length - 2) + '건' : '') + '<span class="preview-buffer-note">이동 시간 ' + esc(state.settings.travelBuffer) + '분 반영</span></div>' : '')
        + '<div class="preview-chips">' + pvList.map(function (p) {
            return '<span class="preview-chip">' + esc(displaySchoolName(p) || '학교') + (defaultSubject(p) ? ' · ' + esc(defaultSubject(p)) : '')
              + '<button type="button" data-action="preview-remove" data-id="' + esc(p.id) + '" aria-label="' + esc(displaySchoolName(p) || '공고') + ' 미리보기 제거">×</button></span>';
          }).join('') + '</div>'
        + '<div class="preview-banner-actions">'
        +   (pvJumpOffset !== null ? '<button type="button" class="btn btn-primary btn-sm preview-jump-btn" data-action="cal-week" data-offset="' + pvJumpOffset + '">시작 주 보기 (' + esc(fmtYmdShort(weekInfo(pvJumpOffset).monday)) + ' 주)</button>' : '')
        +   '<button type="button" class="btn ' + (pvJumpOffset !== null ? 'btn-ghost' : 'btn-primary') + ' btn-sm" data-action="preview-scrap-all">' + ICON.bookmark + '모두 저장</button>'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="preview-close">미리보기 닫기</button>'
        + '</div>'
        + '</div>';
    }

    html += summaryCardHTML('내 캘린더', isEmptyCal
      ? '아직 등록한 수업이 없어요'
      : (weekLabel + ' 수업 <b class="snum">' + classReal.length + '</b>개 · 오전 <b class="snum">' + amCount + '</b> · 오후 <b class="snum">' + pmCount + '</b>'
        + (interviewCount ? ' · 면접 <b class="snum">' + interviewCount + '</b>' : '')
        + (announceCount ? ' · 발표 <b class="snum">' + announceCount + '</b>' : '')
        + (virtOccs.length ? ' · 미리 보기 <b class="snum">' + virtOccs.length + '</b>' : '')))
      + (isEmptyCal ? '' : ('<div class="cal-weekbar">'
      +   '<button type="button" class="btn btn-ghost btn-sm cal-week-prev" data-action="cal-week" data-offset="' + (wk.offset - 1) + '" aria-label="이전 주">‹</button>'
      +   '<span class="cal-week-label">' + esc(wk.monday.slice(0, 4) + '.' + wk.monday.slice(5).replace('-', '.') + ' ~ ' + wk.sunday.slice(5).replace('-', '.')) + '</span>'
      +   '<button type="button" class="btn btn-ghost btn-sm cal-week-next" data-action="cal-week" data-offset="' + (wk.offset + 1) + '" aria-label="다음 주">›</button>'
      +   (wk.offset !== 0 ? '<button type="button" class="btn btn-ghost btn-sm cal-week-today" data-action="cal-week" data-offset="0">이번 주</button>' : '')
      + '</div>'))
      + '<div class="cal-toolbar">'
      +   '<div class="seg" role="tablist" aria-label="보기 방식">'
      +     '<button type="button" class="seg-btn' + (view === 'grid' ? ' is-active' : '') + '" data-action="cal-view" data-view="grid" role="tab" aria-selected="' + (view === 'grid') + '">' + ICON.calendar + '시간표</button>'
      +     '<button type="button" class="seg-btn' + (view === 'list' ? ' is-active' : '') + '" data-action="cal-view" data-view="list" role="tab" aria-selected="' + (view === 'list') + '">' + ICON.list + '목록</button>'
      +   '</div>'
      +   '<button type="button" class="btn btn-ghost btn-sm tt-wide-btn" data-action="open-timetable-wide">' + ICON.expand + '넓게 보기</button>'
      + '</div>'
      + '<div class="cal-actions">'
      +   '<button type="button" class="btn btn-primary cal-add-btn" data-action="add-event-open">' + ICON.plus + '일정 추가</button>'
      +   '<button type="button" class="btn btn-ghost cal-menu-btn' + (calMenuOpen ? ' is-open' : '') + '" data-action="toggle-cal-menu" aria-haspopup="true" aria-expanded="' + (calMenuOpen ? 'true' : 'false') + '" aria-controls="calMenu" aria-label="달력 메뉴 (가져오기·내보내기·토·일 포함)">' + ICON.more + '</button>'
      +   '<input type="file" id="icsFile" class="file-input-hidden" accept=".ics,.zip,text/calendar,application/zip,application/x-zip-compressed" aria-label="달력 파일 선택">'
      +   (calMenuOpen
            ? '<div class="cal-menu-backdrop" data-action="close-cal-menu"></div>'
              + '<div class="cal-menu" id="calMenu" role="menu" aria-label="달력 도구">'
              +   '<label class="switch-row cal-menu-switch"><input type="checkbox" class="switch-input" data-setting="showWeekend"' + (showWeekend ? ' checked' : '') + '><span class="switch-ui" aria-hidden="true"></span><span>토·일 포함</span></label>'
              +   '<button type="button" class="cal-menu-item" data-action="import-ics" role="menuitem" title="구글·삼성·아이폰 달력에서 일정을 가져와요">' + ICON.upload + '달력 가져오기</button>'
              +   '<button type="button" class="cal-menu-item export-ics-btn" data-action="export-share-ics" role="menuitem" title="달력 앱에 넣거나 다른 기기로 공유해요">' + ICON.download + '달력 내보내기·공유</button>'
              + '</div>'
            : '')
      + '</div>';

    if (isEmptyCal) {
      /* v4.3 · 등록한 수업 0개일 때: 실제 저장 없이 보여 주는 '예시 · 모아의 스케줄' */
      html += renderExampleScheduleHTML();
      html += renderTodosSectionHTML('calendar');
      return html;
    }

    html += '<div class="cal-legend">'
      + '<span class="legend-item"><span class="legend-dot am"></span>오전</span>'
      + '<span class="legend-item"><span class="legend-dot pm"></span>오후</span>'
      + (vacCount ? '<span class="legend-item"><span class="legend-dot vac"></span>방학 ' + vacCount + '개</span>' : '')
      + '<span class="legend-item legend-today">수업 ' + classReal.length + '개</span>'
      + (interviewCount ? '<span class="legend-item legend-special"><span class="ev-type-badge interview">면접</span>' + interviewCount + '</span>' : '')
      + (announceCount ? '<span class="legend-item legend-special"><span class="ev-type-badge announce">발표</span>' + announceCount + '</span>' : '')
      + (virtOccs.length ? '<span class="legend-item legend-virtual"><span class="legend-dot virtual"></span>미리 보기 ' + virtOccs.length + '개</span>' : '')
      + '</div>';

    if (!occs.length) {
      html += '<div class="fallback-box">' + (wk.offset === 0 ? '이번 주에는 표시할 수업이 없어요.' : '이 주에는 표시할 수업이 없어요.') + ' 다른 주를 보거나 일정을 추가해 보세요.</div>';
    } else if (view === 'grid') html += renderTimetableHTML(occs, showWeekend, wk);
    else html += renderCalendarListHTML(occs, wk);

    html += '<p class="tt-foot-note">블록을 눌러 수정·삭제 · 달력 앱에서 가져오기</p>';
    html += renderTodosSectionHTML('calendar');
    return html;
  }

  /* v4.4 · 시간표 ‘넓게 보기’ 모달 — 예시 스케줄·내 캘린더 모두에서 연다 */
  function renderWideTimetableModal() {
    var isExample = false;
    var curWk = weekInfo(state.ui.calWeekOffset || 0);
    var realOccs = expandWeekOccurrences(state.events, curWk);
    var virtOccs = previewOccurrencesForWeek(curWk);
    var wk, occs, showWeekend = false;
    if (!state.events.length && !virtOccs.length) {
      isExample = true;
      wk = exampleWeekInfo();
      occs = exampleOccurrences();
    } else {
      wk = curWk;
      occs = realOccs.concat(virtOccs).sort(function (a, b) {
        return a.ymd.localeCompare(b.ymd) || parseTimeToMin(a.start) - parseTimeToMin(b.start) || String(a.school).localeCompare(String(b.school));
      });
      showWeekend = state.settings.showWeekend || occs.some(function (e) { return e.day >= 6; });
    }
    var subTxt = isExample ? ('예시 · 모아의 스케줄' + ' · 옆으로 넘겨서 크게 확인하세요')
      : ((wk.offset === 0 ? '이번 주' : (fmtYmdShort(wk.monday) + '~' + fmtYmdShort(wk.sunday) + ' 주')) + ' · 옆으로 넘겨서 크게 확인하세요');
    return '<div class="modal-backdrop" data-action="close-timetable-wide"></div>'
      + '<div class="sheet tt-wide-sheet" id="timetableWideModal" role="dialog" aria-modal="true" aria-labelledby="ttWideTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">시간표</span>'
      +   '<button type="button" class="icon-btn" data-action="close-timetable-wide" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="ttWideTitle">주간 시간표 넓게 보기</h2>'
      +   '<p class="tt-wide-sub">' + esc(subTxt) + '</p>'
      +   renderTimetableHTML(occs, showWeekend, wk, { example: isExample, wide: true })
      + '</div></div>';
  }

  function shortSchool(name) {
    var s = String(name || '').trim();
    if (!s) return '학교';
    s = s.replace(/^(서울특별시|서울|인천광역시|인천|경기도|경기)\s*/, '');
    s = s.replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고').replace(/유치원$/, '유').replace(/학교$/, '교');
    return s || '학교';
  }

  /* v4.4.2 · 기본(컴팩트) 시간표용 시각 표기 — 앞자리 0을 빼고 시작 시각만 짧게(예: 09:30 → 9:30) */
  function compactHm(t) {
    var s = String(t || '').trim();
    var m = s.match(/^0?(\d{1,2}):(\d{2})$/);
    return m ? (m[1] + ':' + m[2]) : s;
  }

  /* 겹치는 시간표 블록을 열(column)로 나눠 배치 — 2열 이상 나란히 */
  function computeDayLayout(items) {
    var out = {};
    var sorted = items.slice().sort(function (a, b) { return a.s - b.s || a.en - b.en; });
    var cluster = [], colEnds = [], clusterEnd = -1;
    function flush() {
      var total = Math.max(1, colEnds.length);
      cluster.forEach(function (it) { out[it.idx] = { col: it.col, total: total }; });
      cluster = []; colEnds = []; clusterEnd = -1;
    }
    sorted.forEach(function (it) {
      if (cluster.length && it.s >= clusterEnd) flush();
      var col = -1;
      for (var i = 0; i < colEnds.length; i++) { if (colEnds[i] <= it.s) { col = i; break; } }
      if (col === -1) { col = colEnds.length; colEnds.push(it.en); }
      else colEnds[col] = it.en;
      cluster.push({ idx: it.idx, col: col });
      clusterEnd = Math.max(clusterEnd, it.en);
    });
    flush();
    return out;
  }

  /* v4.4.3 · 주간 시간표 — 왼쪽 시간 눈금 그리드를 없애고 5열 카드 스택형으로 교체
     - 요일 열 안에서 그날 수업(면접·발표 포함)을 시간순으로 위에서 아래로 촘촘히 쌓는다(빈 시간대 공간 0).
     - 카드에는 `시작-종료` 시간 범위(예: 9:30-10:30 · 13:30-14:30) + 학교명 + 과목만 표시.
     - 겹치는 수업 카드는 붉은 점·강조 테두리(.split)로 바로 눈에 띄게 표시한다.
     - 넓게 보기(.tt-wide)는 같은 카드 스택을 더 큰 글씨·여유 패딩·상세 태그로 보여 준다. */
  function renderTimetableHTML(occs, showWeekend, wk, opts) {
    opts = opts || {};
    var days = showWeekend ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
    var visibleAll = occs.filter(function (e) { return days.indexOf(e.day) !== -1; });

    /* 카드 1줄 시간 범위: 9:30-10:30 · 13:30-14:30 (시간이 없으면 '종일') */
    function evTimeTxt(e) {
      var s = parseTimeToMin(e.start), en = parseTimeToMin(e.end);
      if (s === null) return en !== null ? compactHm(e.end) : '';
      /* v4.6.7 · 예시 시간표는 글씨를 키워 좁은 칸에서 시간이 넘치면 '-' 뒤에서 줄바꿈될 수 있게 한다 */
      if (en !== null && en > s) return compactHm(e.start) + '-' + (e.example ? '\u200b' : '') + compactHm(e.end);
      return compactHm(e.start);
    }
    function evStackSortVal(e) {
      var s = parseTimeToMin(e.start);
      if (s !== null) return s;
      var en = parseTimeToMin(e.end);
      return en !== null ? en : -1;
    }
    function stackSort(a, b) {
      var av = evStackSortVal(a), bv = evStackSortVal(b);
      if (av !== bv) return av - bv; /* 종일(면접·발표) 먼저 → 시작 시각 순 */
      var ae = parseTimeToMin(a.end), be = parseTimeToMin(b.end);
      if (ae !== null && be !== null && ae !== be) return ae - be;
      return String(a.school || '').localeCompare(String(b.school || ''));
    }

    var head = '<div class="tt-head">' + days.map(function (d) {
      var isToday = wk.offset === 0 && wk.todayDow === d;
      return '<div class="tt-day' + (isToday ? ' is-today' : '') + '">' + DAY_NAMES[d] + '<span>' + wk.map[d].d + '</span></div>';
    }).join('') + '</div>';

    var cols = days.map(function (d) {
      var isToday = wk.offset === 0 && wk.todayDow === d;
      var dayEvents = visibleAll.filter(function (e) { return e.day === d; }).slice().sort(stackSort);
      /* 겹치는 수업: 같은 요일 안에서 실제 시간이 겹치는 카드 모두 표시(붉은 점 + 강조 테두리) */
      var timed = [];
      dayEvents.forEach(function (e) {
        var s = parseTimeToMin(e.start), en = parseTimeToMin(e.end);
        if (s !== null && en !== null && en > s) timed.push({ e: e, s: s, en: en });
      });
      var overlap = [];
      timed.forEach(function (a) {
        var hit = timed.some(function (b) { return b !== a && a.s < b.en && b.s < a.en; });
        if (hit) overlap.push(a.e);
      });

      var cards = dayEvents.map(function (e) {
        var timeTxt = evTimeTxt(e);
        var hasTime = !!timeTxt;
        var s = parseTimeToMin(e.start);
        var am = hasTime ? (s !== null ? s < 720 : false) : true;
        var evType = (e.evType && e.evType !== 'class') ? e.evType : 'class';
        var cls = 'tt-ev ' + (hasTime ? (am ? 'am' : 'pm') : 'allday') + (e.virtual ? ' virtual' : '');
        cls += (evType !== 'class' ? ' type-' + evType : '')
          + (e.vacation && evType === 'class' && !e.example ? ' vac' : '')
          + (overlap.indexOf(e) !== -1 ? ' split' : '')
          + (e.example ? ' ex-ev ex-' + esc(e.tone || 'regular') : '');
        var tagHTML = '';
        if (evType !== 'class') tagHTML = '<span class="tt-ev-type-badge ' + evType + '">' + (evType === 'interview' ? '면접' : '발표') + '</span>';
        if (e.example) tagHTML += '<span class="tt-ev-tag ex-' + esc(e.tone || 'regular') + '">' + esc(e.tag || '') + '</span>';
        else if (e.virtual) tagHTML += '<span class="tt-ev-vtag">미리</span>';
        else if (e.vacation) tagHTML += '<span class="tt-ev-term" title="방학 수업" aria-label="방학 수업">방</span>';
        /* v4.4 · 2열 분할 칸에서도 ‘초’를 빼지 않고 풀네임(나라초·모아초·수업초)을 보여 준다 */
        var schoolLabel = shortSchool(e.school);
        var inner = '<span class="tt-ev-time">' + esc(hasTime ? timeTxt : '종일') + '</span>'
          + '<span class="tt-ev-school">' + tagHTML + '<span class="tt-ev-sname">' + esc(schoolLabel) + '</span></span>'
          + (e.subject ? '<span class="tt-ev-subject">' + esc(e.subject) + '</span>' : '')
          + (e.vacNote ? '<span class="tt-ev-vac">' + esc(e.vacNote) + '</span>' : '');
        var ampm = am ? '오전' : '오후';
        if (e.example) {
          var exAria = (e.tag ? e.tag + ' ' : '') + fmtYmdMdDow(e.ymd) + ' '
            + (hasTime ? (ampm + ' ' + (e.start && e.end ? (e.start + '부터 ' + e.end + '까지') : timeTxt)) : '종일')
            + ', ' + (e.school || '수업') + (e.subject ? ', ' + e.subject : '') + ' (예시)';
          return '<div class="' + cls + '" role="img" aria-label="' + esc(exAria) + '" title="' + esc(exAria) + '">' + inner + '</div>';
        }
        var virtTxt = e.virtual ? '미리 보기 공고 ' : '';
        var vacTxt = e.vacation ? '방학 ' : '';
        var aria = (e.virtual ? '미리 보기 ' : '') + fmtYmdMdDow(e.ymd) + ' '
          + (hasTime ? ((e.start && e.end ? (ampm + ' ' + e.start + '부터 ' + e.end + '까지') : timeTxt)) : '종일')
          + ', ' + virtTxt + vacTxt + (e.school || '수업') + (e.subject ? ', ' + e.subject : '')
          + (e.vacNote ? ', ' + e.vacNote : '') + (e.ev && e.ev.kind === 'single' ? ', 단발' : '');
        var action = e.virtual ? 'open-detail' : 'edit-event';
        var dataId = e.virtual ? e.postingId : e.id;
        return '<button type="button" class="' + cls + '" data-action="' + action + '" data-id="' + esc(dataId) + '" data-ymd="' + esc(e.ymd) + '" aria-label="' + esc(aria) + '" title="' + esc(aria) + '">' + inner + '</button>';
      }).join('');
      return '<div class="tt-col' + (isToday ? ' is-today' : '') + '" data-day="' + d + '">' + cards + '</div>';
    }).join('');

    /* v4.4.3 · 기본 5요일은 390px 한 화면에 다 들어가고(가로 스크롤 없음), 7일·넓게 보기만 가로 스크롤 */
    var canScrollX = !!opts.wide || days.length === 7;
    return '<div class="tt-scroll"' + (canScrollX ? ' tabindex="0" role="group" aria-label="시간표 옆으로 넘겨 보기"' : ' role="group" aria-label="주간 시간표"') + '>'
      + '<div class="tt tt-stack' + (days.length === 7 ? ' tt-7day' : '') + (opts.example ? ' tt-example' : '') + (opts.wide ? ' tt-wide' : '') + '" style="--days:' + days.length + '">'
      + head
      + '<div class="tt-stack-body">' + cols + '</div>'
      + '</div>'
      + '</div>';
  }

  function renderCalendarListHTML(occs) {
    var classOccs = occs.filter(function (e) { return !e.evType || e.evType === 'class'; });
    var special = occs.filter(function (e) { return e.evType && e.evType !== 'class'; });
    var am = classOccs.filter(function (e) { return parseTimeToMin(e.start) !== null && parseTimeToMin(e.start) < 720; });
    var pm = classOccs.filter(function (e) { return parseTimeToMin(e.start) === null || parseTimeToMin(e.start) >= 720; });

    function section(list, kind) {
      if (!list.length) return '';
      var label = kind === 'am' ? '오전 수업' : '오후 수업';
      var desc = kind === 'am' ? '12시 전 · ' + list.length + '개' : '12시 이후 · ' + list.length + '개';
      return '<section class="ampm-section" aria-label="' + label + '">'
        + '<div class="ampm-head"><span class="ampm-label ' + kind + '"><span class="legend-dot ' + kind + '"></span>' + label + '</span><span class="ampm-desc">' + desc + '</span></div>'
        + '<div class="ev-list">' + list.map(function (e) {
          var ampm = ampmLabel(e.start);
          var sub = [e.subject, e.note].filter(Boolean).join(' · ');
          var action = e.virtual ? 'open-detail' : 'edit-event';
          var dataId = e.virtual ? e.postingId : e.id;
          return '<button type="button" class="ev-row ' + kind + (e.virtual ? ' virtual' : '') + '" data-action="' + action + '" data-id="' + esc(dataId) + '">'
            + '<span class="day-pill">' + esc(DAY_NAMES[e.day] || '?') + '</span>'
            + '<span class="ev-main"><span class="ev-school">'
            + (e.virtual ? '<span class="vac-badge virtual-badge">미리</span>' : '')
            + (e.vacation ? '<span class="vac-badge vac-real">방학</span>' : '')
            + esc(e.school || '학교 미입력') + '</span><span class="ev-sub">' + esc(fmtYmdShort(e.ymd) + ' · ' + (sub || '과목 미입력')) + '</span></span>'
            + '<span class="ev-time">' + esc(e.start) + ' ~ ' + esc(e.end) + '<small>' + ampm + '</small></span>'
            + '</button>';
        }).join('') + '</div>'
        + '</section>';
    }

    function specialSection(list) {
      if (!list.length) return '';
      return '<section class="ampm-section" aria-label="면접·합격자 발표일">'
        + '<div class="ampm-head"><span class="ampm-label special"><span class="ev-type-badge interview">면접</span><span class="ev-type-badge announce">발표</span>면접·합격자 발표일</span><span class="ampm-desc">' + list.length + '개</span></div>'
        + '<div class="ev-list">' + list.map(function (e) {
          var action = e.virtual ? 'open-detail' : 'edit-event';
          var dataId = e.virtual ? e.postingId : e.id;
          var hasTime = parseTimeToMin(e.start) !== null && parseTimeToMin(e.end) !== null;
          var timeTxt = hasTime ? (e.start + ' ~ ' + e.end) : '종일';
          return '<button type="button" class="ev-row special type-' + esc(e.evType) + (e.virtual ? ' virtual' : '') + '" data-action="' + action + '" data-id="' + esc(dataId) + '">'
            + '<span class="day-pill">' + esc(DAY_NAMES[e.day] || '?') + '</span>'
            + '<span class="ev-main"><span class="ev-school"><span class="ev-type-badge ' + esc(e.evType) + '">' + (e.evType === 'interview' ? '면접' : '발표') + '</span>' + esc(e.school || '학교 미입력') + '</span>'
            + '<span class="ev-sub">' + esc(fmtYmdShort(e.ymd) + ' · ' + (e.subject || (e.evType === 'interview' ? '면접' : '합격자 발표'))) + '</span></span>'
            + '<span class="ev-time">' + esc(timeTxt) + '</span>'
            + '</button>';
        }).join('') + '</div>'
        + '</section>';
    }

    return section(am, 'am') + section(pm, 'pm') + specialSection(special);
  }

  /* ------------------------------------------------------------------ */
  /* 탭 4: 설정                                                          */
  /* ------------------------------------------------------------------ */

  function chipBtn(kind, value, active) {
    return '<button type="button" class="chip' + (active ? ' on' : '') + '" data-action="toggle-pref" data-kind="' + kind + '" data-value="' + esc(value) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(value) + '</button>';
  }

  function settingsSubPanelHTML(sido) {
    var subs = getAllSubRegions(sido);
    var sel = selectedSubsForSido(state.settings.subRegions, sido);
    var allOn = sel.length === 0;
    return '<div class="sub-region-panel settings-sub-panel" data-sido="' + esc(sido) + '">'
      + '<div class="sub-head"><span class="sub-title">' + esc(sido) + ' 구·시·군</span><span class="sub-count">' + (sel.length ? sel.length + '개 선택' : '전체') + '</span></div>'
      + '<div class="chip-row compact sub-chips">'
      + '<button type="button" class="chip small sub-all' + (allOn ? ' on' : '') + '" data-action="toggle-pref-all" data-kind="subRegions" data-sido="' + esc(sido) + '" aria-pressed="' + allOn + '">전체</button>'
      + subs.map(function (sub) {
        var key = subKey(sido, sub);
        var on = sel.indexOf(sub) !== -1;
        return '<button type="button" class="chip small sub-chip' + (on ? ' on' : '') + '" data-action="toggle-pref" data-kind="subRegions" data-value="' + esc(key) + '" aria-pressed="' + on + '">' + esc(sub) + '</button>';
      }).join('')
      + '</div></div>';
  }

  function baseModeBtn(mode, label) {
    var on = (state.ui.baseMode === mode) || (mode === 'school' && state.ui.baseMode === 'address');
    return '<button type="button" class="seg-btn' + (on ? ' is-active' : '') + '" data-action="base-mode" data-mode="' + mode + '" role="tab" aria-selected="' + on + '">' + esc(label) + '</button>';
  }

  function sggOptionsHTML(sido, selected) {
    var subs = getAllSubRegions(sido);
    return '<option value="">구·시·군 선택</option>' + subs.map(function (sub) {
      return '<option value="' + esc(sub) + '"' + (selected === sub ? ' selected' : '') + '>' + esc(sub) + '</option>';
    }).join('');
  }

  function renderBaseModePanelHTML(mode) {
    if (mode === 'sgg') {
      var sido = state.ui.baseSido || '서울';
      var selSgg = state.ui.baseSido === sido ? (state.ui.baseSgg || '') : '';
      return '<div class="base-panel-hint">구·시·군에 속한 학교들의 중심 좌표로 거리를 계산해요.</div>'
        + '<div class="base-select-row">'
        + '<label class="field"><span class="field-label">시·도</span><select class="input" id="baseSido">' + REGIONS.map(function (r) { return '<option value="' + esc(r) + '"' + (r === sido ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('') + '</select></label>'
        + '<label class="field"><span class="field-label">구·시·군</span><select class="input" id="baseSgg">' + sggOptionsHTML(sido, selSgg) + '</select></label>'
        + '</div>'
        + '<button type="button" class="btn btn-ghost btn-sm btn-block" data-action="apply-base-sgg">이 구·시·군을 기준으로</button>';
    }
    if (mode === 'dong') {
      return '<div class="base-panel-hint">동 이름을 입력하거나 후보에서 고르면, 주소·학교명에서 찾은 해당 동 학교들의 중심 좌표를 기준으로 써요.</div>'
        + '<div class="search-box">' + ICON.search
        + '<input type="text" id="dongSearch" value="' + esc(state.ui.dongQuery || '') + '" placeholder="동 이름 검색 (예: 연희동)" autocomplete="off"></div>'
        + '<div class="school-results" id="dongResults"></div>'
        + '<button type="button" class="btn btn-ghost btn-sm btn-block" style="margin-top:6px" data-action="apply-dong-query">동 이름으로 기준 정하기</button>';
    }
    return '<div class="base-panel-hint">학교 목록에서 학교를 검색하거나 주소를 입력하세요. 주소가 정확히 일치하지 않으면 같은 주소·동의 학교 좌표로 근사해요.</div>'
      + '<div class="search-box">' + ICON.search
      + '<input type="text" id="schoolSearch" value="' + esc(state.ui.schoolQuery) + '" placeholder="학교 이름·지역 검색 (예: 연희초, 마포구)" autocomplete="off"></div>'
      + '<div class="school-results" id="schoolResults"></div>'
      + '<div class="kw-add-row"><input type="text" class="input" id="addressSearch" value="' + esc(state.ui.addressQuery) + '" placeholder="주소로 찾기 (예: 서대문구 연희로 136)" autocomplete="off"><button type="button" class="btn btn-ghost btn-sm" data-action="apply-address">주소로 찾기</button></div>';
  }

  function renderSettingsTab() {
    var s = state.settings;
    var types = getTypeOptions();
    var levelOptions = getLevelOptions();
    /* v4.3 · 로그인한 사용자가 관리자(app_admins 또는 window.SUUPMOA_ADMIN_IDS)인지 확인 */
    if (currentAuthUid()) checkAdminStatus(currentAuthUid());

    var html = '<section class="section-head"><h1 class="page-title">설정</h1>'
      + '<p class="page-sub">맞춤 추천 조건</p></section>'
      + (state.postingsError ? errorBannerHTML('공고 데이터를 불러오지 못했어요.', state.postingsError) : '');

    /* v4.5.0 · 설정 탭 상단 — 내 초대권 (로그인 정회원에게만) */
    html += inviteCardHTML();

    /* v4.4.6 · 첫 방문은 홈 탭에서 시작 — 설정 조건을 아직 안 골랐으면 설정 안내 */
    if (!isSetupDone()) {
      html += '<div class="setup-guide" id="setupGuide">' + ICON.info + '<div>처음이시면 선호 지역·과목을 골라 보세요. 고르는 대로 맞춤 추천에 <b>바로 반영·자동 저장</b>돼요. 다 골랐으면 아래 <b>맞춤 추천 보기</b>를 누르세요.</div></div>';
    }

    /* v4.3 · 설정 상단의 큰 로그인 카드 제거 — 계정/로그아웃은 맨 하단에 1줄로만 */
    /* v4.3.1 · ‘첫 화면 선택’ 카드 삭제 — 재방문 첫 화면은 항상 ‘맞춤 추천’ */
    /* 맞춤 추천 설정 */
    html += '<section class="settings-card" aria-labelledby="setPrefs">'
      + '<h2 class="set-title" id="setPrefs">' + ICON.sliders + '맞춤 추천 설정</h2>'
      + '<p class="set-desc">고른 조건은 맞춤 추천에 바로 반영되고 자동 저장돼요. 아래 버튼은 설정을 마치고 맞춤 추천으로 이동해요.</p>'

      + '<div class="set-block"><span class="field-label">선호 지역 <small class="label-sub">복수 선택 가능</small></span>'
      +   '<div class="chip-row">' + REGIONS.map(function (r) { return chipBtn('regions', r, s.regions.indexOf(r) !== -1); }).join('') + '</div>'
      +   (s.regions.length ? s.regions.map(function (sido) { return settingsSubPanelHTML(sido); }).join('') : '')
      + '</div>'

      + '<div class="set-block"><span class="field-label">선호 요일 <small class="label-sub">복수 선택 가능</small></span>'
      +   '<div class="chip-row compact">' + [1, 2, 3, 4, 5, 6, 7].map(function (d) {
            var on = s.days.indexOf(d) !== -1;
            return '<button type="button" class="chip small' + (on ? ' on' : '') + '" data-action="toggle-pref" data-kind="days" data-value="' + d + '" aria-pressed="' + on + '">' + DAY_NAMES[d] + '</button>';
          }).join('') + '</div>'
      + '</div>'

      + '<div class="set-block"><span class="field-label">선호 학교급</span><div class="chip-row">'
      + levelOptions.map(function (l) { return chipBtn('levels', l, s.levels.indexOf(l) !== -1); }).join('')
      + '</div></div>'

      + '<div class="set-block"><span class="field-label">선호 모집 유형</span><div class="chip-row">'
      + types.map(function (t) { return chipBtn('types', t, s.types.indexOf(t) !== -1); }).join('')
      + '</div></div>'

      + '<div class="set-block"><span class="field-label">관심 방과후 과목 <small class="label-sub">복수 선택 가능</small></span>'
      +   '<div class="chip-row compact">'
      +   SUBJECT_OPTIONS.map(function (sub) { return chipBtn('subjects', sub, s.subjects.indexOf(sub) !== -1); }).join('')
      +   '</div></div>'

      + '<div class="set-block"><label class="field-label" for="kwInput">관심 과목·키워드 직접 추가</label>'
      +   '<div class="kw-add-row"><input type="text" class="input" id="kwInput" placeholder="예: 수학, 영어, 돌봄, 피아노" autocomplete="off">'
      +   '<button type="button" class="btn btn-ghost btn-sm" data-action="kw-add">추가</button></div>'
      +   '<div class="kw-chips" id="kwChips">' + kwChipsHTML() + '</div>'
      + '</div>'

      + '<div class="set-block"><label class="field" for="travelBuffer"><span class="field-label">이동 시간 여유 (분)</span><input type="number" class="input" id="travelBuffer" data-setting="travelBuffer" inputmode="numeric" min="0" max="180" step="5" value="' + esc(s.travelBuffer) + '"></label></div>'
      + '</section>';

    /* v4.3 · 설정은 필요한 것만 단순하게: 오류 제보 + 개인정보 1줄 고지 + (관리자만) 운영 통계 */
    html += '<section class="settings-card feedback-card" id="feedbackCard" aria-label="오류 제보">'
      + '<button type="button" class="btn btn-ghost btn-block" data-action="open-error-report">' + ICON.alert + '오류 제보하기</button>'
      + '</section>';
    if (isAdminNow()) {
      html += '<section class="settings-card admin-entry" id="adminStatsEntry" aria-labelledby="setAdmin">'
        + '<h2 class="set-title" id="setAdmin">' + ICON.shield + '운영 통계<span class="set-tag">관리자</span></h2>'
        + '<button type="button" class="btn btn-primary btn-block" data-action="open-admin-stats">운영 통계 보기 (관리자)</button>'
        + '</section>';
    }
    html += '<p class="privacy-note settings-privacy" id="privacyNote">서비스 개선을 위해 개인정보 없는 익명 이용 통계만 수집합니다.</p>';
    /* v4.6.4 · QA P2 — 홈 화면 설치 통계(pwa_install_events)의 익명 기기 식별자 안내 1줄 */
    html += '<p class="privacy-note settings-privacy" id="installPrivacyNote">홈 화면 설치 통계 수집을 위해 익명 기기 식별자(UUID)가 저장됩니다.</p>';

    /* v4.4 · sticky ‘맞춤 추천 보기’ 바가 맨 아래 입력칸(이동 시간 여유)을 가리지 않도록 하단 여백 확보 */
    html += '<div class="settings-apply-spacer" aria-hidden="true"></div>';
    html += '<div class="settings-apply-bar"><button type="button" class="btn btn-primary btn-block apply-settings-btn" data-action="apply-settings-go">맞춤 추천 보기</button></div>';
    html += '<p class="onboard-reopen-row"><button type="button" class="link-inline onboard-reopen-btn" data-action="onboarding-reopen">사용법 다시 보기</button></p>';
    if (isLoggedIn()) {
      html += '<p class="settings-account" id="settingsAccount">'
        + '<span class="sa-name">' + esc(authNickname()) + ' · ' + esc(authPlanText()) + '</span>'
        + '<button type="button" class="link-inline sa-logout" data-action="auth-logout">로그아웃</button>'
        + '</p>';
    }
    html += '<p class="settings-foot"><b>수업모아</b> · 매일 일당백하자! v' + esc(APP_VERSION) + '</p>';
    return html;
  }

  function kwChipsHTML() {
    var kws = state.settings.keywords;
    if (!kws.length) return '<span class="hint" style="margin:0">아직 추가한 키워드가 없어요.</span>';
    return kws.map(function (k) {
      return '<span class="kw-chip">' + esc(k) + '<button type="button" data-action="kw-remove" data-kw="' + esc(k) + '" aria-label="' + esc(k) + ' 키워드 삭제">×</button></span>';
    }).join('');
  }

  function baseLocBoxHTML() {
    var b = state.settings.baseLocation;
    if (!b) {
      return '<div class="base-empty">기준 위치를 정하면 공고마다 기준 출처와 직선거리(km)를 표시해요. 정하지 않으면 같은 요일 내 수업 중 가장 가까운 곳을 기준으로 계산해요.</div>';
    }
    var modeLabel = { sgg: '구·시·군', dong: '동', school: '특정 주소지·학교', address: '특정 주소지·학교' }[b.mode] || '기준 위치';
    return '<div class="base-current">'
      + ICON.pin
      + '<span class="base-mode-badge">' + esc(modeLabel) + '</span>'
      + '<span class="base-name">' + esc(b.label) + '</span>'
      + '<button type="button" class="btn btn-ghost btn-sm" data-action="clear-base">해제</button>'
      + '<span class="base-addr">' + esc(b.address || '') + '</span>'
      + '<span class="base-ref">표시: ' + esc(b.ref || (b.label + ' 기준')) + '</span>'
      + '</div>';
  }

  function renderSchoolResults() {
    var box = $('#schoolResults');
    if (!box) return;
    var q = (state.ui.schoolQuery || '').trim().toLowerCase();
    if (!q) { box.innerHTML = ''; return; }
    if (!state.schools.length) {
      box.innerHTML = '<div class="fallback-box">학교 목록을 불러오지 못해 검색할 수 없어요. 아래 고급의 ‘위도·경도 직접 입력’을 이용해 주세요.</div>';
      return;
    }
    var tokens = q.split(/\s+/);
    var hits = state.schools.filter(function (sc) {
      var hay = [sc.name, sc.sgg, sc.sido, sc.address, sc.level].filter(Boolean).join(' ').toLowerCase();
      return tokens.every(function (tok) { return hay.indexOf(tok) !== -1; });
    }).slice(0, 8);
    if (!hits.length) {
      box.innerHTML = '<div class="school-hit"><span class="no-hit">검색 결과가 없어요. 다른 이름이나 지역으로 찾아보세요.</span></div>';
      return;
    }
    box.innerHTML = hits.map(function (sc) {
      return '<button type="button" class="school-hit" data-action="pick-school" data-id="' + esc(sc.id) + '">'
        + '<b>' + esc(sc.name) + '</b>'
        + '<span>' + esc([sc.level, sc.sido, sc.sgg].filter(Boolean).join(' · ')) + (sc.address ? ' · ' + esc(sc.address) : '') + '</span>'
        + '</button>';
    }).join('');
  }

  function renderDongResults() {
    var box = $('#dongResults');
    if (!box) return;
    var q = (state.ui.dongQuery || '').trim();
    if (!q) {
      box.innerHTML = '<div class="hint" style="margin:4px 0 0">동 이름을 입력하면 주소·학교명에서 찾은 동 후보를 보여줘요. (예: 연희동)</div>';
      return;
    }
    var key = normDongBase(q);
    if (!key) { box.innerHTML = ''; return; }
    var idx = getDongIndex();
    var hits = idx.filter(function (e) { return e.dong.indexOf(key) !== -1; });
    hits.sort(function (a, b) {
      var ap = a.dong.indexOf(key) === 0 ? 0 : 1, bp = b.dong.indexOf(key) === 0 ? 0 : 1;
      if (ap !== bp) return ap - bp;
      if (b.count !== a.count) return b.count - a.count;
      return a.dong.localeCompare(b.dong, 'ko');
    });
    hits = hits.slice(0, 20);
    if (!hits.length) {
      box.innerHTML = '<div class="school-hit"><span class="no-hit">후보가 없어요. 검색을 누르면 학교 주소·이름에서 직접 찾아요.</span></div>';
      return;
    }
    box.innerHTML = hits.map(function (e) {
      return '<button type="button" class="school-hit" data-action="pick-dong" data-sido="' + esc(e.sido) + '" data-sgg="' + esc(e.sgg) + '" data-dong="' + esc(e.dong) + '">'
        + '<b>' + esc(e.dong) + '</b>'
        + '<span>' + esc([e.sido, e.sgg].filter(Boolean).join(' · ')) + ' · 학교 ' + e.count + '곳</span>'
        + '</button>';
    }).join('');
  }

  function renderDataStatusHTML() {
    var m = state.meta;
    if (!m) {
      return '<div class="fallback-box">데이터 현황 정보를 불러오지 못했어요.<br>공고·캘린더 기능은 그대로 사용할 수 있습니다.</div>';
    }
    var byRegion = (m.byRegion && typeof m.byRegion === 'object') ? m.byRegion : null;
    var regionParts = [];
    if (byRegion) {
      var keys = REGIONS.filter(function (r) { return Object.prototype.hasOwnProperty.call(byRegion, r); });
      Object.keys(byRegion).forEach(function (k) { if (keys.indexOf(k) === -1) keys.push(k); });
      keys.forEach(function (k) { regionParts.push(esc(k) + ' ' + esc(fmtNum(Number(byRegion[k]) || 0))); });
    }
    if (!regionParts.length) {
      var cnt = {};
      state.postings.forEach(function (p) { if (p && p.sido) cnt[p.sido] = (cnt[p.sido] || 0) + 1; });
      regionParts = REGIONS.filter(function (r) { return cnt[r]; }).map(function (r) { return esc(r) + ' ' + esc(fmtNum(cnt[r])); });
    }
    var upd = '—';
    var d = toDate(m.generatedAt);
    if (d) {
      var k = kstInfo(d);
      upd = k.y + '-' + pad2(k.m) + '-' + pad2(k.d) + ' ' + pad2(k.hh) + ':' + pad2(k.mm);
    }
    return '<div class="data-summary">'
      + '<div class="data-line"><span class="data-key">수집 지역:</span> <span class="data-val">' + (regionParts.join(' · ') || '—') + '</span></div>'
      + '<div class="data-line"><span class="data-key">최종 업데이트:</span> <span class="data-val">' + esc(upd) + '</span></div>'
      + '</div>';
  }
  /* ------------------------------------------------------------------ */
  /* 상세 시트 (포스팅 상세 + 내 캘린더에 추가)                            */
  /* ------------------------------------------------------------------ */

  function conflictBannerHTML(cs) {
    var buf = state.settings.travelBuffer;
    if (cs.state === 'conflict') {
      var items = cs.conflicts.slice(0, 2).map(function (c) {
        /* v4.3 · 실제로 겹친 회차의 시간(방학 시간표면 방학 10:00~11:20)을 표시 */
        var aOcc = c.aOcc || null, bOcc = c.bOcc || null;
        var pTime = (aOcc && aOcc.start && aOcc.end) ? (aOcc.start + '~' + aOcc.end) : (c.schedule.start + '~' + c.schedule.end);
        var eTime = (bOcc && bOcc.start && bOcc.end) ? (bOcc.start + '~' + bOcc.end) : (c.event.start + '~' + c.event.end);
        var vacTxt = (bOcc && bOcc.vacation) ? '방학 ' : '';
        var whenTxt = c.ymd ? (fmtYmdMdDow(c.ymd) + ' ') : '';
        return whenTxt + esc(DAY_NAMES[c.schedule.day]) + '요일 ' + esc(pTime)
          + ' ↔ ' + esc(c.event.school || '내 수업') + ' (' + esc(DAY_NAMES[c.event.day]) + ' ' + esc(vacTxt + eTime) + ')';
      }).join('<br>');
      var more = cs.conflicts.length > 2 ? '<span class="b-sub">외 ' + (cs.conflicts.length - 2) + '건 더 겹쳐요</span>' : '';
      return '<div class="detail-banner conflict">' + ICON.alert + '<div><strong>시간 겹침 — 내 캘린더와 ' + cs.conflicts.length + '건 겹쳐요</strong>'
        + items + more + '<span class="b-sub">이동 시간 ' + esc(buf) + '분을 넣어 실제 날짜로 비교했어요.</span></div></div>';
    }
    if (cs.state === 'free') {
      return '<div class="detail-banner free">' + ICON.checkCircle + '<div><strong>내 캘린더와 시간 겹침 없음</strong>'
        + '<span class="b-sub">이동 시간 ' + esc(buf) + '분을 넣어 실제 날짜로 비교했어요.</span></div></div>';
    }
    return '<div class="detail-banner unknown">' + ICON.alert + '<div><strong>시간 직접 확인 필요</strong>'
      + '<span class="b-sub">공고에 요일·시간 정보가 없어 겹침을 확인하지 못했어요. 원문에서 시간표를 확인해 주세요.</span></div></div>';
  }

  /* v4.4 · 상세 첫 화면 상단 경고(시간 겹침·복합 공고)를 1줄 요약 접힘으로 정리 */
  function detailNoticesHTML(p, cs) {
    var parts = [];
    var tone = 'ok';
    var rank = { ok: 0, info: 1, warn: 2, danger: 3 };
    function add(t, txt) {
      parts.push({ tone: t, text: txt });
      if (rank[t] > rank[tone]) tone = t;
    }
    if (cs && cs.state === 'conflict') add('danger', '시간 겹침 ' + cs.conflicts.length + '건');
    else if (cs && cs.state === 'free') add('ok', '시간 겹침 없음');
    else add('warn', '시간 직접 확인 필요');
    var a = analyzePosting(p);
    if (a.bundle) add('warn', '복합 공고 · 원문 요일 확인');
    /* v4.4.3 · ‘비슷한 과목’ 배너/요약줄 제거 */
    var detail = bundleNoticeHTML(p) + conflictBannerHTML(cs);
    if (!parts.length) return '';
    var icon = tone === 'ok' ? ICON.checkCircle : (tone === 'info' ? ICON.star : ICON.alert);
    var open = !!state.ui.detailNoticeOpen;
    var sumText = parts.map(function (x) { return x.text; }).join(' · ');
    return '<div class="detail-notice" id="detailNotice">'
      + '<button type="button" class="detail-notice-sum tone-' + tone + (open ? ' is-open' : '') + '" data-action="detail-notice-toggle" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="detailNoticeBody">'
      +   '<span class="dn-ico">' + icon + '</span>'
      +   '<span class="dn-text">' + esc(sumText) + '</span>'
      +   '<span class="dn-more">' + (open ? '접기' : '자세히') + '</span>'
      +   '<span class="dn-chev" aria-hidden="true">' + ICON.chevron + '</span>'
      + '</button>'
      + '<div class="detail-notice-body" id="detailNoticeBody"' + (open ? '' : ' hidden') + '>' + detail + '</div>'
      + '</div>';
  }

  function detailAppliedRowHTML(p) {
    var sc = getScrap(p.id);
    var applied = !!(sc && sc.applied);
    return '<div class="detail-applied-row scrap-ui">'
      + '<label class="applied-check' + (applied ? ' is-on' : '') + '"><input type="checkbox" data-scrap-applied="' + esc(p.id) + '"' + (applied ? ' checked' : '') + '><span class="applied-box" aria-hidden="true">' + ICON.check + '</span><span class="applied-label">지원 완료</span></label>'
      + '<span class="detail-scrap-hint">' + (sc ? '저장됨' : '저장 전') + '</span>'
      + '</div>';
  }

  var EMAIL_PATTERN = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/;

  function findEmailInText(text) {
    var m = EMAIL_PATTERN.exec(String(text || ''));
    if (!m) return '';
    return String(m[0]).replace(/^[.,;:]+|[.,;:]+$/g, '');
  }

  /* v4.2.3 · 이메일 칸(email/applyEmail)이 비어 있거나 형식이 조금 달라도
     공고 요약·원문 발췌(docs)에서 주소를 찾아낸다. */
  function extractPostingEmail(p) {
    if (!p) return '';
    var directFields = [p.email, p.applyEmail, p.apply_email, p.contactEmail];
    for (var i = 0; i < directFields.length; i++) {
      var v = directFields[i];
      if (typeof v === 'string') {
        var found = findEmailInText(v);
        if (found) return found;
      }
    }
    var hay = [p.docs, p.descExcerpt, p.detailText, p.content, p.title, p.address].filter(Boolean).join(' ');
    return findEmailInText(hay);
  }

  function docFitItems(docsText) {
    var text = String(docsText || '').toLowerCase();
    var out = [];
    if (!text.trim()) return out;
    DOC_ITEMS.forEach(function (item) {
      var matched = item.keys.some(function (k) { return text.indexOf(String(k).toLowerCase()) !== -1; });
      if (matched) out.push(item);
    });
    return out;
  }

  /* v4.2.2 · 제출서류 요약도 자동 점검과 같은 목록·같은 기준(신청 단계 서류만, 합격 후 서류는 참고)을 쓴다. */
  function postingDocFitHTML(p) {
    var docsText = p && p.docs ? String(p.docs) : '';
    var items = appCheckRequiredDocs(p);
    var extraItems = appCheckExtraDocs(p);
    var countTxt = items.length ? (items.length + '종' + (extraItems.length ? ' (+최종 합격 후 ' + extraItems.length + '종)' : '')) : '';
    var head = '<div class="block" id="docFitBlock"><h3 class="block-title"><span class="grow">제출서류 요약</span>'
      + (countTxt ? '<span class="doc-fit-count">' + countTxt + '</span>' : '')
      + '</h3>';
    if (!docsText.trim() && !items.length && !extraItems.length) {
      return head + '<div class="fallback-box">공고에 제출서류 정보가 없어요. 원문 공고에서 확인해 주세요.</div></div>';
    }
    var body = '';
    if (items.length) {
      body += '<div class="doc-fit-list">' + items.map(function (it, i) {
        return '<div class="doc-fit-item">'
          + '<span class="doc-fit-badge">' + (i + 1) + '</span>'
          + '<span class="doc-fit-name">' + esc(it.label) + '</span>'
          + '</div>';
      }).join('') + '</div>';
      if (extraItems.length) {
        body += '<p class="doc-fit-note doc-fit-extra"><b>최종 합격 후 제출(참고):</b> ' + esc(extraItems.map(function (x) { return x.label; }).join(', ')) + '</p>';
      }
    }
    if (docsText.trim()) {
      body += '<div class="docs-box"' + (items.length ? ' style="margin-top:8px"' : '') + '>' + textWithBreaks(docsText) + '</div>';
    }
    body += '<div class="doc-fit-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="detail-doc-todos">' + ICON.check + '제출서류·마감 할 일로 담기</button></div>';
    body += '<p class="doc-fit-note">공고에 적힌 제출서류를 정리했어요. 할 일로 담으면 저장·내 캘린더 아래에서 체크할 수 있어요.</p>';
    return head + body + '</div>';
  }

  /* v4.2.3 · 인앱 브라우저(카톡·크롬 커스텀탭)에서 mailto가 막혀도 지원할 수 있게
     이메일 지원 버튼은 (1) 메일 앱 열기 시도와 동시에 (2) 주소를 복사해 두고 안내한다. */
  /* v4.3 · 지원서 자동 점검에서 고른 내 서류 File 객체(메모리 전용)를 메일 앱으로 바로 넘길 수 있는지 */
  function shareableAppCheckFile() {
    var ac = state.ui.appCheck;
    if (!ac || !ac.file) return null;
    try {
      if (typeof File !== 'undefined' && !(ac.file instanceof File)) return null;
      if (typeof navigator === 'undefined' || typeof navigator.canShare !== 'function' || typeof navigator.share !== 'function') return null;
      if (!navigator.canShare({ files: [ac.file] })) return null;
      return ac.file;
    } catch (e) { return null; }
  }

  function mailApplyNoteText() {
    var file = shareableAppCheckFile();
    if (file) {
      return '누르면 메일 앱에 받는 사람·제목·인사말이 자동으로 채워져요. 아래 ‘내 서류 파일 공유하기’로 고른 서류 파일을 메일 앱에 바로 넘길 수 있어요.';
    }
    return '누르면 메일 앱에 받는 사람·제목·인사말이 자동으로 채워져요. 메일 앱이 안 열리면 ‘이메일 주소 복사’를 눌러 메일 앱에 붙여넣어 보내세요. 첨부서류는 메일 앱에서 직접 첨부해 주세요.';
  }

  function mailShareBtnHTML() {
    var file = shareableAppCheckFile();
    if (!file) return '';
    return '<button type="button" class="btn btn-ghost btn-sm btn-block mail-share-btn" data-action="mail-share-file">' + ICON.upload + '내 서류 파일 공유하기</button>'
      + '<p class="doc-fit-note mail-share-note">' + esc(String(file.name || '내 서류')) + ' 파일을 Gmail·네이버메일 같은 메일 앱으로 바로 넘겨요.</p>';
  }

  function updateMailShareUI() {
    var slot = document.getElementById('mailShareSlot');
    if (slot) slot.innerHTML = mailShareBtnHTML();
    var note = document.getElementById('mailApplyNote');
    if (note) note.textContent = mailApplyNoteText();
  }

  function mailApplyPayload(p, email) {
    var school = displaySchoolName(p) || '학교';
    var subjRaw = defaultSubject(p) || p.title || '방과후 강사';
    var subject = '[지원] ' + school + ' - ' + subjRaw;
    var body = '안녕하세요.\n' + school + ' ' + subjRaw + ' 강사 모집 공고를 보고 연락드립니다.\n\n'
      + '지원서와 관련 서류를 첨부하여 보내드립니다.\n확인 부탁드립니다. 감사합니다.';
    return { school: school, subject: subject, body: body };
  }

  function onMailShareFile() {
    var p = getPosting(state.ui.detailId);
    var file = state.ui.appCheck ? state.ui.appCheck.file : null;
    if (!p || !file) { toast('먼저 지원서 자동 점검에서 내 서류 파일을 골라 주세요', 'warn', 3200); return; }
    var email = extractPostingEmail(p);
    var info = mailApplyPayload(p, email);
    var shareText = (email ? ('받는 사람: ' + email + '\n') : '') + info.body;
    try {
      if (!shareableAppCheckFile()) {
        toast('이 기기에서는 파일을 바로 공유할 수 없어요 · 메일 앱에서 직접 첨부해 주세요', 'warn', 3400);
        return;
      }
      Promise.resolve(navigator.share({ title: info.subject, text: shareText, files: [file] })).then(function () {
        toast('메일 앱으로 넘겼어요 — 받는 사람·제목을 확인하고 보내 주세요', 'ok', 3600);
      }).catch(function (err) {
        if (err && err.name === 'AbortError') return;
        toast('파일을 공유하지 못했어요 · 메일 앱에서 직접 첨부해 주세요', 'warn', 3400);
      });
    } catch (e) {
      toast('이 기기에서는 파일을 바로 공유할 수 없어요 · 메일 앱에서 직접 첨부해 주세요', 'warn', 3400);
    }
  }

  function mailApplyBlockHTML(p, email) {
    if (!email) return '';
    var info = mailApplyPayload(p, email);
    var href = 'mailto:' + email + '?subject=' + encodeURIComponent(info.subject) + '&body=' + encodeURIComponent(info.body);
    return '<div class="block" id="mailApplyBlock"><h3 class="block-title">이메일 지원</h3>'
      + '<div class="mail-apply-card">'
      + '<div class="mail-apply-to"><span class="mail-apply-label">받는 사람</span><b id="mailApplyAddr">' + esc(email) + '</b>'
      + '<span class="mail-apply-label">제목</span><span class="mail-apply-subject">' + esc(info.subject) + '</span></div>'
      + '<a class="link-btn btn-block mail-apply-btn" id="mailApplyBtn" href="' + esc(href) + '">' + ICON.mail + '이메일 지원 바로 열기</a>'
      + '<button type="button" class="btn btn-ghost btn-sm btn-block mail-copy-btn" data-action="mail-copy-addr" data-email="' + esc(email) + '">이메일 주소 복사</button>'
      + '<div id="mailShareSlot">' + mailShareBtnHTML() + '</div>'
      + '<p class="doc-fit-note" id="mailApplyNote">' + esc(mailApplyNoteText()) + '</p>'
      + '</div></div>';
  }

  function copyPlainText(text, cb) {
    var finished = false;
    function done(ok) { if (finished) return; finished = true; if (cb) cb(!!ok); }
    var syncOk = false;
    try { syncOk = copyTextFallback(text); } catch (e) { syncOk = false; }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { done(true); }).catch(function () { done(syncOk); });
        if (syncOk) done(true);
        return;
      }
    } catch (e) {}
    done(syncOk);
  }

  function onMailApplyTap(link) {
    var href = link && link.getAttribute ? (link.getAttribute('href') || '') : '';
    var m = /^mailto:([^?]+)/i.exec(href);
    var addr = m ? m[1] : '';
    try { addr = decodeURIComponent(addr); } catch (e) {}
    if (!addr) return;
    copyPlainText(addr, function (ok) {
      if (ok) toast('이메일 주소를 복사해 두었어요 · 메일 앱이 안 열리면 붙여넣어 보내세요', 'ok', 4000);
      else toast('메일 앱을 여는 중이에요 · 안 열리면 받는 사람 주소를 길게 눌러 복사해 주세요', 'warn', 4000);
    });
  }

  function onMailCopyAddr(el) {
    var email = el && el.getAttribute ? (el.getAttribute('data-email') || '') : '';
    if (!email) return;
    copyPlainText(email, function (ok) {
      toast(ok ? '이메일 주소를 복사했어요: ' + email : '복사하지 못했어요 — 받는 사람 주소를 길게 눌러 복사해 주세요', ok ? 'ok' : 'error', 3400);
    });
  }

  function bundleNoticeHTML(p) {
    var a = analyzePosting(p);
    if (!a.bundle) return '';
    return '<div class="detail-banner bundle" id="bundleNotice">' + ICON.alert + '<div><strong>복합 공고 · 원문 요일 확인 필요</strong>'
      + '<span class="b-sub">' + esc('한 공고에 여러 과목이 묶여 있어 요일·강사료가 다를 수 있어요. 원문 표를 확인하세요.') + '</span></div></div>';
  }

  function detailSubjectValueHTML(p) {
    var a = analyzePosting(p);
    var raw = (p.subject !== null && p.subject !== undefined) ? String(p.subject).trim() : '';
    if (raw && raw !== '-') {
      return esc(raw)
        + (p.subjectGroupName ? '<span class="sub">과목군: ' + esc(p.subjectGroupName) + '</span>' : '')
        + (a.bundle ? '<span class="sub">복합 공고 — 과목별 요일·강사료는 원문 표에서 확인하세요</span>' : '');
    }
    if (a.derived.length) {
      var list = a.derived.slice(0, 6).join(', ') + (a.derived.length > 6 ? ' 외 ' + (a.derived.length - 6) + '개' : '');
      return '<span class="subject-derived">원문 키워드: ' + esc(list) + '</span>'
        + '<span class="sub">과목 칸이 비어 있어 공고 원문 키워드에서 추출했어요 · 과목별 요일·강사료는 원문 표 확인</span>';
    }
    return (p.subjectGroupName ? esc(p.subjectGroupName) : '미기재');
  }

  /* ================================================================== */
  /* v4.6.11 · 수업모아 단독 의뢰(직결 구인)                              */
  /*   · 공개 전용 필드만 다룬다 — 실제 학교명은 코드·화면·라벨 어디에도 없다.   */
  /*   · 도도 님 측 최종 API 스펙이 오면 EXCLUSIVE_CONFIG 한 곳만 고친다.      */
  /* ================================================================== */

  var EXCLUSIVE_DAYS = [1, 2, 3, 4, 5];

  var EXCLUSIVE_CONFIG = {
    listUrl: '/api/exclusive-postings',
    applyUrl: '/api/exclusive-apply',
    profileUrl: '/api/exclusive-profile',
    badgeLabel: '수업모아 단독',
    timeLabelDefault: '시간 협의',
    classInfoLabelDefault: '수강 인원 기준 · 신규 강사 가능',
    applyDoneText: '접수되었습니다. 담당자 확인 후 개별 연락드리겠습니다.',
    /* GET 응답 형태 → 공개 항목 배열 */
    pickList: function (data) {
      if (Array.isArray(data)) return data;
      if (data && Array.isArray(data.postings)) return data.postings;
      if (data && Array.isArray(data.items)) return data.items;
      if (data && Array.isArray(data.exclusive_postings)) return data.exclusive_postings;
      if (data && Array.isArray(data.data)) return data.data;
      return [];
    },
    /* 공개 항목 1건 → 공개 표시 모델 (공개 전용 필드만 꺼내 쓴다 · 내부 학교명 필드는 읽지 않는다) */
    pickItem: function (raw, idx) {
      raw = raw || {};
      var sido = String(raw.sido || '').trim();
      var sigungu = String(raw.sigungu || raw.sgg || raw.district || '').trim();
      var neighborhood = String(raw.neighborhood || raw.dong || raw.town || '').trim();
      var areaLabel = String(raw.areaLabel || raw.area_label || raw.area || raw.regionLabel || raw.region_label || raw.locationLabel || raw.location || '').trim();
      if (!areaLabel) areaLabel = [sido, sigungu, neighborhood].filter(Boolean).join(' ').trim();
      if (!sido && areaLabel) {
        var first = areaLabel.split(/\s+/)[0];
        if (REGIONS.indexOf(first) !== -1 || STANDARD_SIDO.indexOf(first) !== -1) sido = first;
      }
      if (!sigungu && areaLabel && sido) {
        var rest = areaLabel.slice(sido.length).trim().split(/\s+/);
        if (rest[0]) sigungu = rest[0];
      }
      var dayLabel = String(raw.dayOfWeek || raw.day_of_week || raw.dayLabel || raw.day_label || raw.weekdayLabel || '').trim();
      var day = Number(raw.day || raw.weekday || 0);
      if (!(day >= 1 && day <= 7)) {
        day = 0;
        for (var d = 1; d <= 7; d++) { if (dayLabel && dayLabel.indexOf(DAY_NAMES[d]) !== -1) { day = d; break; } }
      }
      if (!(day >= 1 && day <= 7)) day = 1;
      if (!dayLabel) dayLabel = DAY_FULL[day] || '요일 협의';
      var subject = String(raw.subject || raw.subjectLabel || raw.subject_label || '').trim() || '방과후';
      var title = String(raw.publicTitle || raw.public_title || raw.title || '').trim();
      if (!title) title = subject + ' 강사 모십니다';
      var timeLabel = String(raw.timeLabel || raw.time_label || raw.time || '').trim() || EXCLUSIVE_CONFIG.timeLabelDefault;
      var classInfoLabel = String(raw.classInfoLabel || raw.class_info_label || raw.classInfo || raw.class_info || '').trim() || EXCLUSIVE_CONFIG.classInfoLabelDefault;
      var id = String(raw.id || raw.posting_id || raw.postingId || ('ex-' + (idx + 1))).trim();
      /* 경기 구·시·군 필터는 기존 공고와 같이 첫 단어(예: 용인시)로 맞춘다 */
      var sggNorm = sido === '경기' ? String(sigungu || '').split(/\s+/)[0] : sigungu;
      return {
        id: id,
        exclusive: true,
        title: title,
        areaLabel: areaLabel || [sido, sigungu, neighborhood].filter(Boolean).join(' ') || '지역 협의',
        sido: sido,
        sigungu: sigungu,
        sgg: sggNorm,
        neighborhood: neighborhood,
        day: day,
        dayLabel: dayLabel,
        subject: subject,
        timeLabel: timeLabel,
        classInfoLabel: classInfoLabel,
        status: String(raw.status || 'open').trim(),
        postedAt: String(raw.postedAt || raw.posted_at || ''),
        deadline: raw.deadline || null,
        applied: raw.applied === true || raw.already_applied === true || raw.alreadyApplied === true
      };
    },
    /* 지원 제출 본문 — 확정 계약(2026-12-29): postingId · availableDays(문자열) · saveProfile:true */
    buildApplyBody: function (item, form) {
      return {
        postingId: item.id,
        name: form.name,
        phone: form.phone,
        area: form.area,
        availableDays: formatAvailableDays(form.availableDays),
        careerSummary: form.careerSummary,
        saveProfile: true
      };
    },
    buildProfileBody: function (form) {
      return {
        name: form.name,
        phone: form.phone,
        area: form.area,
        availableDays: formatAvailableDays(form.availableDays),
        careerSummary: form.careerSummary
      };
    }
  };

  /* API 미연결·실패 시 폴백 — 확정 시범 6건(고정 UUID · 공개 필드만 · 실제 학교명 없음)
     v4.6.11.2 · postedAt 은 2026-12-30 ~ 2027-01-04 매일 09:00 KST 순차 오픈(백엔드 03_exclusive_postings.sql 과 동일)
     · 폴백 사용 시 postedAt <= 지금 시각 인 항목만 노출한다 */
  var EXCLUSIVE_FALLBACK = [
    { id: 'e0000000-0000-4000-8000-000000000001', sido: '서울', sigungu: '강북구', neighborhood: '인수동 인근', dayOfWeek: '월요일', subject: '요리', timeLabel: '1시~5시 사이 3시간', classInfoLabel: '수강 인원 기준 · 신규 강사 가능', postedAt: '2026-12-30T09:00:00+09:00' },
    { id: 'e0000000-0000-4000-8000-000000000002', sido: '서울', sigungu: '중랑구', neighborhood: '묵동 인근', dayOfWeek: '수요일', subject: '요리', timeLabel: '1시~5시 사이 3시간', classInfoLabel: '수강 인원 기준 · 신규 강사 가능', postedAt: '2026-12-31T09:00:00+09:00' },
    { id: 'e0000000-0000-4000-8000-000000000003', sido: '서울', sigungu: '영등포구', neighborhood: '신길동 인근', dayOfWeek: '수요일', subject: '요리', timeLabel: '1시~5시 사이 3시간', classInfoLabel: '수강 인원 기준 · 신규 강사 가능', postedAt: '2027-01-01T09:00:00+09:00' },
    { id: 'e0000000-0000-4000-8000-000000000004', sido: '서울', sigungu: '동작구', neighborhood: '노량진동 인근', dayOfWeek: '월요일', subject: '요리', timeLabel: '1시~5시 사이 3시간', classInfoLabel: '수강 인원 기준 · 신규 강사 가능', postedAt: '2027-01-02T09:00:00+09:00' },
    { id: 'e0000000-0000-4000-8000-000000000005', sido: '경기', sigungu: '용인시 처인구', neighborhood: '유방동 인근', dayOfWeek: '월요일', subject: '베이킹', timeLabel: '1시~5시 사이 3시간', classInfoLabel: '수강 인원 기준 · 신규 강사 가능', postedAt: '2027-01-03T09:00:00+09:00' },
    { id: 'e0000000-0000-4000-8000-000000000006', sido: '경기', sigungu: '용인시 처인구', neighborhood: '유방동 인근', dayOfWeek: '목요일', subject: '요리(통합)', timeLabel: '1시~5시 사이 3시간', classInfoLabel: '수강 인원 기준 · 신규 강사 가능', postedAt: '2027-01-04T09:00:00+09:00' }
  ];

  function parseAvailableDays(v) {
    if (Array.isArray(v)) {
      var outArr = [];
      v.forEach(function (x) { var n = Number(x); if (n >= 1 && n <= 5 && outArr.indexOf(n) === -1) outArr.push(n); });
      return outArr.sort(function (a, b) { return a - b; });
    }
    var s = String(v || '');
    var out = [];
    for (var d = 1; d <= 5; d++) { if (s.indexOf(DAY_NAMES[d]) !== -1) out.push(d); }
    return out;
  }
  function formatAvailableDays(days) {
    return parseAvailableDays(days).map(function (d) { return DAY_NAMES[d]; }).join('·');
  }

  function exclusiveItems() {
    return (state.exclusive && Array.isArray(state.exclusive.items)) ? state.exclusive.items : [];
  }
  function getExclusiveById(id) {
    var list = exclusiveItems();
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].id) === String(id)) return list[i];
    }
    return null;
  }
  function getExclusiveAppliedMap() {
    try {
      var raw = localStorage.getItem(LS_EXCLUSIVE_APPLIED);
      var obj = raw ? JSON.parse(raw) : {};
      return (obj && typeof obj === 'object' && !Array.isArray(obj)) ? obj : {};
    } catch (e) { return {}; }
  }
  function saveExclusiveAppliedMap(map) {
    try { localStorage.setItem(LS_EXCLUSIVE_APPLIED, JSON.stringify(map || {})); return true; } catch (e) { return false; }
  }
  function markExclusiveApplied(id) {
    var map = getExclusiveAppliedMap();
    map[String(id)] = { at: new Date().toISOString() };
    saveExclusiveAppliedMap(map);
  }
  function isExclusiveApplied(it) {
    if (!it) return false;
    if (it.applied) return true;
    return !!getExclusiveAppliedMap()[String(it.id)];
  }
  function getExclusiveProfile() {
    try {
      var raw = localStorage.getItem(LS_EXCLUSIVE_PROFILE);
      var p = raw ? JSON.parse(raw) : null;
      if (!p || typeof p !== 'object') return null;
      return {
        name: String(p.name || ''),
        phone: String(p.phone || ''),
        area: String(p.area || ''),
        availableDays: parseAvailableDays(p.availableDays),
        careerSummary: String(p.careerSummary || '')
      };
    } catch (e) { return null; }
  }
  function saveExclusiveProfile(form) {
    try {
      localStorage.setItem(LS_EXCLUSIVE_PROFILE, JSON.stringify({
        name: form.name, phone: form.phone, area: form.area,
        availableDays: parseAvailableDays(form.availableDays),
        availableDaysText: formatAvailableDays(form.availableDays),
        careerSummary: form.careerSummary,
        savedAt: new Date().toISOString()
      }));
    } catch (e) {}
  }
  /* 로그인 상태에서만 GET /api/exclusive-profile · 401·404는 조용히 무시 */
  function loadExclusiveProfileFromServer() {
    if (!isLoggedIn()) return;
    var token = exclusiveAccessToken();
    if (!token) return;
    try {
      fetch(EXCLUSIVE_CONFIG.profileUrl, {
        method: 'GET',
        headers: { 'Accept': 'application/json', 'Authorization': 'Bearer ' + token },
        credentials: 'same-origin', cache: 'no-store'
      }).then(function (res) {
        if (!res || !res.ok) return null;
        return res.json();
      }).then(function (data) {
        if (!data || data.ok === false || !data.profile) return;
        var p = data.profile;
        var prof = {
          name: String(p.name || ''),
          phone: String(p.phone || ''),
          area: String(p.area || ''),
          availableDays: parseAvailableDays(p.availableDays),
          careerSummary: String(p.careerSummary || '')
        };
        if (!prof.name && !prof.phone && !prof.area && !prof.careerSummary && !prof.availableDays.length) return;
        saveExclusiveProfile(prof);
        /* 지원 모달이 열려 있으면 그대로 두고, 다음에 열 때 자동 입력된다 */
      }).catch(function () {});
    } catch (e) {}
  }

  /* v4.6.11.2 · 폴백 postedAt 필터 — postedAt 이 지금(KST 포함 ISO)보다 늦으면 아직 안 연 공고로 보고 숨긴다.
     API 응답은 서버가 posted_at <= now() 로 걸러 내려주므로 프론트에서 다시 거르지 않고 그대로 신뢰한다. */
  function exclusivePostedAtMs(it) {
    var raw = it && it.postedAt ? String(it.postedAt).trim() : '';
    if (!raw) return NaN;
    var t = Date.parse(raw);
    return isNaN(t) ? NaN : t;
  }
  function exclusiveIsOpenNow(it, nowMs) {
    var t = exclusivePostedAtMs(it);
    if (isNaN(t)) return true; /* postedAt 이 없거나 해석 불가한 폴백은 그대로 노출 */
    return t <= (typeof nowMs === 'number' ? nowMs : Date.now());
  }
  function hasExclusiveItems() { return exclusiveItems().length > 0; }

  /* GET /api/exclusive-postings 우선 · 실패(404·오류·형식 불일치) 시 공개용 6건 폴백
     · API 가 ok:true 로 빈 목록을 내려주면 그 응답을 그대로 신뢰한다(폴백으로 덮지 않음)
     · 폴백은 postedAt <= Date.now() 인 항목만 노출(0건이어도 그대로 빈 목록으로 완료) */
  function loadExclusivePostings() {
    if (!state.exclusive) state.exclusive = { loading: false, loaded: false, source: '', items: [] };
    state.exclusive.loading = true;
    var req;
    try {
      req = fetch(EXCLUSIVE_CONFIG.listUrl, { method: 'GET', headers: { 'Accept': 'application/json' }, credentials: 'same-origin', cache: 'no-store' });
    } catch (e) {
      req = Promise.reject(e);
    }
    return req.then(function (res) {
      if (!res || !res.ok) throw new Error('HTTP ' + (res ? res.status : 0));
      return res.json();
    }).then(function (data) {
      if (data && data.ok === false) throw new Error('not_ok');
      var hasList = Array.isArray(data) || !!(data && (Array.isArray(data.postings) || Array.isArray(data.items) || Array.isArray(data.exclusive_postings) || Array.isArray(data.data)));
      if (!hasList) throw new Error('empty');
      var rawList = EXCLUSIVE_CONFIG.pickList(data);
      var list = rawList.map(function (raw, i) { return EXCLUSIVE_CONFIG.pickItem(raw, i); }).filter(function (x) { return !!x && !!x.id; });
      state.exclusive.items = list;
      state.exclusive.source = 'api';
    }).catch(function () {
      var nowMs = Date.now();
      state.exclusive.items = EXCLUSIVE_FALLBACK.map(function (raw, i) { return EXCLUSIVE_CONFIG.pickItem(raw, i); })
        .filter(function (it) { return exclusiveIsOpenNow(it, nowMs); });
      state.exclusive.source = 'fallback';
    }).then(function () {
      state.exclusive.loading = false;
      state.exclusive.loaded = true;
      return state.exclusive.items;
    });
  }

  function isExclusiveOnly() { return !!(state.ui && state.ui.exclusiveOnly); }

  function exclusiveMatchesSearch(it, q) {
    if (!q) return true;
    var hay = [it.title, it.areaLabel, it.subject, it.dayLabel, it.timeLabel, it.classInfoLabel, it.sido, it.sgg].join(' ').toLowerCase();
    return hay.indexOf(String(q).toLowerCase()) !== -1;
  }

  function exclusiveMatchesFilters(it, f) {
    f = f || {};
    if (!exclusiveMatchesSearch(it, String(f.q || '').trim())) return false;
    if (f.regions && f.regions.length) {
      if (f.regions.indexOf(it.sido) === -1) return false;
    }
    if (f.sggs && f.sggs.length) {
      var subs = selectedSubsForSido(f.sggs, it.sido);
      if (subs.length) {
        if (subs.indexOf(it.sgg || '') === -1) return false;
      }
    }
    if (f.level) return false;
    if (f.type) return false;
    if (f.days && f.days.length) {
      if (f.days.map(Number).indexOf(Number(it.day)) === -1) return false;
    }
    if (f.subjects && f.subjects.length) {
      var pseudo = { id: it.id, title: it.title, subject: it.subject, sgg: it.areaLabel };
      var hit = f.subjects.some(function (sub) {
        return postingMatchesSubject(pseudo, sub) || String(it.subject).toLowerCase().indexOf(String(sub).toLowerCase()) !== -1;
      });
      if (!hit) return false;
    }
    return true;
  }

  function exclusiveMatchedForPostings() {
    var f = state.ui.filters || {};
    return exclusiveItems().filter(function (it) { return exclusiveMatchesFilters(it, f); });
  }

  function exclusiveToggleChipHTML() {
    /* v4.6.11.2 · 단독 의뢰가 하나도 없으면 토글을 숨긴다(0건 상태에서 빈 필터가 어색하지 않게) */
    if (!hasExclusiveItems()) return '';
    var on = isExclusiveOnly();
    return '<button type="button" class="chip small excl-filter-chip' + (on ? ' on' : '') + '" data-action="toggle-exclusive-only" aria-pressed="' + (on ? 'true' : 'false') + '">단독 의뢰만</button>';
  }

  function exclusiveEmptyHTML() {
    return emptyStateHTML(ICON.search, '조건에 맞는 단독 의뢰가 없어요',
      '조건을 줄이거나 ‘단독 의뢰만’을 꺼 보세요.',
      '<button type="button" class="btn btn-ghost" data-action="reset-filters">조건 초기화</button>');
  }

  function exclusiveApplyBtnHTML(it, extraClass) {
    var applied = isExclusiveApplied(it);
    var cls = 'btn ' + (applied ? 'btn-ghost' : 'btn-primary') + ' btn-sm excl-apply-btn' + (applied ? ' is-done' : '') + (extraClass ? ' ' + extraClass : '');
    if (applied) {
      return '<button type="button" class="' + cls + '" disabled aria-disabled="true" data-applied-id="' + esc(it.id) + '">지원 완료</button>';
    }
    return '<button type="button" class="' + cls + '" data-action="exclusive-apply-open" data-id="' + esc(it.id) + '">바로 지원</button>';
  }

  /* 공개 카드 — 3줄 컴팩트: ① [수업모아 단독] 배지 + 제목 + 바로 지원 ② 지역 · 요일 · 시간 ③ 과목 칩 · 인원/반 구성 (학교명 없음) */
  function renderExclusiveCard(it) {
    var applied = isExclusiveApplied(it);
    var aria = [EXCLUSIVE_CONFIG.badgeLabel, it.areaLabel, it.dayLabel, it.subject, it.timeLabel, it.classInfoLabel].join(' · ') + ' 상세 보기';
    return '<article class="card posting-card rec-card excl-card' + (applied ? ' is-applied' : '') + '" role="button" tabindex="0" data-action="open-exclusive-detail" data-id="' + esc(it.id) + '" aria-label="' + esc(aria) + '">'
      + '<div class="excl-head"><span class="excl-badge">[' + esc(EXCLUSIVE_CONFIG.badgeLabel) + ']</span>'
      +   '<h3 class="card-title excl-title">' + esc(it.title) + '</h3>'
      +   '<div class="excl-cta">' + exclusiveApplyBtnHTML(it, 'excl-card-btn') + '</div></div>'
      + '<div class="excl-row2"><span class="excl-loc">' + ICON.pin + '<span>' + esc(it.areaLabel) + '</span></span>'
      +   '<span class="excl-dot">·</span>'
      +   '<span class="rec-sched excl-sched">' + esc(it.dayLabel) + ' · ' + esc(it.timeLabel) + '</span></div>'
      + '<div class="rec-facts excl-facts excl-row3">'
      +   '<span class="subject-chip excl-subject">' + esc(it.subject) + '</span>'
      +   '<span class="excl-class-line"><span class="excl-class-label">인원/반 구성</span> ' + esc(it.classInfoLabel) + '</span>'
      + '</div>'
      + '</article>';
  }

  function renderExclusiveDetailModal() {
    var it = getExclusiveById(state.ui.exclusiveDetailId);
    if (!it) return '';
    var applied = isExclusiveApplied(it);
    return '<div class="modal-backdrop" data-action="close-modal"></div>'
      + '<div class="sheet excl-sheet" id="exclusiveDetailModal" role="dialog" aria-modal="true" aria-labelledby="exclusiveDetailTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">' + esc(EXCLUSIVE_CONFIG.badgeLabel) + ' 의뢰</span>'
      +   '<button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<div class="detail-kicker"><span class="excl-badge">[' + esc(EXCLUSIVE_CONFIG.badgeLabel) + ']</span>'
      +     (applied ? '<span class="excl-done-pill">지원 완료</span>' : '') + '</div>'
      +   '<h2 class="detail-title" id="exclusiveDetailTitle">' + esc(it.title) + '</h2>'
      +   '<div class="excl-detail-note">' + ICON.info + '<span>학교명은 비공개로 운영돼요. 지원하시면 담당자 확인 후 개별 연락드립니다.</span></div>'
      +   '<div class="info-grid">'
      +     '<div class="info-row"><span class="info-label">지역</span><span class="info-value strong">' + esc(it.areaLabel) + '</span></div>'
      +     '<div class="info-row"><span class="info-label">요일</span><span class="info-value strong">' + esc(it.dayLabel) + '</span></div>'
      +     '<div class="info-row"><span class="info-label">과목</span><span class="info-value">' + esc(it.subject) + '</span></div>'
      +     '<div class="info-row"><span class="info-label">수업 시간</span><span class="info-value">' + esc(it.timeLabel) + '</span></div>'
      +     '<div class="info-row"><span class="info-label">인원/반 구성</span><span class="info-value">' + esc(it.classInfoLabel) + '</span></div>'
      +   '</div>'
      + '</div>'
      + '<div class="sheet-foot detail-foot">'
      +   exclusiveApplyBtnHTML(it, 'excl-detail-apply')
      + '</div>'
      + '</div>';
  }

  function newExclusiveApplyState(id) {
    var prof = getExclusiveProfile();
    return {
      postingId: String(id),
      name: prof ? prof.name : '',
      phone: prof ? prof.phone : '',
      area: prof ? prof.area : '',
      availableDays: prof ? prof.availableDays.slice() : [],
      careerSummary: prof ? prof.careerSummary : '',
      sending: false,
      error: '',
      done: false,
      duplicate: false,
      applicationId: ''
    };
  }

  function renderExclusiveApplyModal() {
    var st = state.ui.exclusiveApply;
    if (!st) return '';
    var it = getExclusiveById(st.postingId) || { id: st.postingId, title: '', areaLabel: '', dayLabel: '', timeLabel: '', classInfoLabel: '' };
    if (st.done) {
      return '<div class="modal-backdrop" data-action="close-modal"></div>'
        + '<div class="sheet excl-sheet" id="exclusiveApplyModal" role="dialog" aria-modal="true" aria-labelledby="exclApplyTitle">'
        + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">' + esc(EXCLUSIVE_CONFIG.badgeLabel) + ' · 지원 완료</span>'
        +   '<button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
        + '<div class="sheet-body excl-done-body">'
        +   '<div class="excl-done-icon" aria-hidden="true">' + ICON.checkCircle + '</div>'
        +   '<h2 class="sheet-title excl-done-title" id="exclApplyTitle">' + esc(EXCLUSIVE_CONFIG.applyDoneText) + '</h2>'
        +   '<p class="excl-done-sub">' + esc(it.title) + ' · ' + esc(it.areaLabel) + '</p>'
        +   (st.duplicate ? '<p class="excl-dup-note">이미 접수된 공고예요.</p>' : '')
        + '</div>'
        + '<div class="sheet-foot"><button type="button" class="btn btn-primary" data-action="close-modal">확인</button></div>'
        + '</div>';
    }
    var dayChips = EXCLUSIVE_DAYS.map(function (d) {
      var on = st.availableDays.indexOf(d) !== -1;
      return '<button type="button" class="chip small excl-day-chip' + (on ? ' on' : '') + '" data-action="exclusive-day-toggle" data-day="' + d + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + DAY_NAMES[d] + '요일</button>';
    }).join('');
    return '<div class="modal-backdrop" data-action="close-modal"></div>'
      + '<div class="sheet excl-sheet" id="exclusiveApplyModal" role="dialog" aria-modal="true" aria-labelledby="exclApplyTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">' + esc(EXCLUSIVE_CONFIG.badgeLabel) + ' · 바로 지원</span>'
      +   '<button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="exclApplyTitle">' + esc(it.title) + '</h2>'
      +   '<p class="excl-apply-sub">' + esc([it.areaLabel, it.dayLabel, it.timeLabel].filter(Boolean).join(' · ')) + (it.classInfoLabel ? '<br>' + esc(it.classInfoLabel) : '') + '</p>'
      +   '<p class="excl-apply-guide">파일 첨부 없이 간단히 지원해요. <b>5칸만</b> 적어 주세요.</p>'
      +   '<div class="excl-field"><label class="field-label" for="exclName">이름 <span class="req">*</span></label>'
      +     '<input type="text" class="input" id="exclName" name="name" maxlength="40" autocomplete="name" placeholder="예: 홍길동" value="' + esc(st.name) + '"></div>'
      +   '<div class="excl-field"><label class="field-label" for="exclPhone">연락처 <span class="req">*</span></label>'
      +     '<input type="tel" class="input" id="exclPhone" name="phone" maxlength="20" inputmode="tel" autocomplete="tel" placeholder="예: 010-1234-5678" value="' + esc(st.phone) + '"></div>'
      +   '<div class="excl-field"><label class="field-label" for="exclArea">거주 동네 <span class="req">*</span></label>'
      +     '<input type="text" class="input" id="exclArea" name="area" maxlength="60" autocomplete="address-level3" placeholder="예: 서울 강북구 수유동" value="' + esc(st.area) + '"></div>'
      +   '<div class="excl-field"><span class="field-label">출강 가능 요일 <span class="req">*</span></span>'
      +     '<div class="chip-row excl-day-row" role="group" aria-label="출강 가능 요일">' + dayChips + '</div></div>'
      +   '<div class="excl-field"><label class="field-label" for="exclCareer">경력 요약 <span class="req">*</span></label>'
      +     '<textarea class="input excl-textarea" id="exclCareer" name="careerSummary" rows="3" maxlength="500" placeholder="2~3줄로 적어 주세요. 예: 초등 방과후 요리 강사 3년 · 2025년 늘봄 교실 운영">' + esc(st.careerSummary) + '</textarea></div>'
      +   '<div class="form-error" id="exclApplyError" role="alert"' + (st.error ? '' : ' hidden') + '>' + esc(st.error) + '</div>'
      + '</div>'
      + '<div class="sheet-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="close-modal">취소</button>'
      +   '<button type="button" class="btn btn-primary excl-submit-btn" id="exclApplySubmit" data-action="exclusive-apply-submit"' + (st.sending ? ' disabled' : '') + '>' + (st.sending ? '지원 중…' : '지원하기') + '</button>'
      + '</div>'
      + '</div>';
  }

  function openExclusiveDetail(id) {
    if (!getExclusiveById(id)) return;
    state.ui.exclusiveApply = null;
    state.ui.exclusiveDetailId = String(id);
    renderModal();
  }
  function openExclusiveApply(id) {
    if (!getExclusiveById(id)) return;
    state.ui.exclusiveDetailId = null;
    state.ui.exclusiveApply = newExclusiveApplyState(id);
    renderModal();
  }
  function readExclusiveApplyDom() {
    var st = state.ui.exclusiveApply;
    if (!st) return null;
    var n = document.getElementById('exclName');
    var p = document.getElementById('exclPhone');
    var a = document.getElementById('exclArea');
    var c = document.getElementById('exclCareer');
    if (n) st.name = n.value.trim();
    if (p) st.phone = p.value.trim();
    if (a) st.area = a.value.trim();
    if (c) st.careerSummary = c.value.trim();
    return st;
  }
  function toggleExclusiveDay(el) {
    var st = state.ui.exclusiveApply;
    if (!st || st.sending) return;
    readExclusiveApplyDom();
    var d = Number(el.getAttribute('data-day'));
    if (!(d >= 1 && d <= 5)) return;
    var i = st.availableDays.indexOf(d);
    if (i === -1) st.availableDays.push(d); else st.availableDays.splice(i, 1);
    st.availableDays.sort(function (a, b) { return a - b; });
    var on = st.availableDays.indexOf(d) !== -1;
    el.classList.toggle('on', on);
    el.setAttribute('aria-pressed', on ? 'true' : 'false');
    if (st.error) {
      st.error = '';
      var errEl = document.getElementById('exclApplyError');
      if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
    }
  }
  function isValidPhoneLoose(v) {
    var digits = String(v || '').replace(/[^0-9]/g, '');
    return digits.length >= 9 && digits.length <= 15;
  }
  /* 확정 계약 글자 수 검증: name 1~40 · phone 숫자 9~15 · area 1~60 · availableDays 1~200 · careerSummary 1~500 */
  function exclusiveApplyValidation(st) {
    if (!st.name) return '이름을 입력해 주세요.';
    if (st.name.length > 40) return '이름은 40자까지 입력할 수 있어요.';
    if (!st.phone) return '연락처를 입력해 주세요.';
    if (!isValidPhoneLoose(st.phone)) return '연락처 형식을 확인해 주세요. (숫자 9~15자리)';
    if (!st.area) return '거주 동네를 입력해 주세요.';
    if (st.area.length > 60) return '거주 동네는 60자까지 입력할 수 있어요.';
    if (!st.availableDays || !st.availableDays.length) return '출강 가능 요일을 하나 이상 선택해 주세요.';
    if (formatAvailableDays(st.availableDays).length > 200) return '출강 가능 요일을 다시 선택해 주세요.';
    if (!st.careerSummary) return '경력 요약을 입력해 주세요.';
    if (st.careerSummary.length > 500) return '경력 요약은 500자까지 입력할 수 있어요.';
    return '';
  }

  /* 확정 계약 에러 코드 → 쉬운 한국어 안내 */
  var EXCLUSIVE_APPLY_ERROR_TEXT = {
    posting_closed: '마감된 공고예요.',
    posting_not_found: '삭제되었거나 없는 공고예요.',
    rate_limited: '잠시 후 다시 시도해 주세요.',
    invalid_name: '이름을 1~40자로 입력해 주세요.',
    invalid_phone: '연락처를 숫자 9~15자리로 입력해 주세요.',
    invalid_area: '거주 동네를 1~60자로 입력해 주세요.',
    invalid_available_days: '출강 가능 요일을 다시 선택해 주세요.',
    invalid_career_summary: '경력 요약을 1~500자로 입력해 주세요.',
    invalid_posting_id: '공고 정보를 찾을 수 없어요.',
    invalid_body: '입력 내용을 확인해 주세요.',
    invalid_json: '입력 내용을 확인해 주세요.',
    body_too_large: '입력 내용이 너무 길어요.'
  };
  function exclusiveApplyErrorText(e) {
    var code = (e && e.code) ? String(e.code) : '';
    if (code && EXCLUSIVE_APPLY_ERROR_TEXT[code]) return EXCLUSIVE_APPLY_ERROR_TEXT[code];
    if (e && e.status === 404) return '지원 접수가 아직 준비 중이에요. 잠시 후 다시 시도해 주세요.';
    if (e && e.status === 429) return '잠시 후 다시 시도해 주세요.';
    if (e && e.status === 409) return '마감된 공고예요.';
    return '접수하지 못했어요. 인터넷 연결을 확인한 뒤 다시 시도해 주세요.';
  }
  function exclusiveAccessToken() {
    try {
      if (authState && authState.session && authState.session.access_token) return String(authState.session.access_token);
    } catch (e) {}
    try { if (typeof pwaStoredAccessToken === 'function') return pwaStoredAccessToken() || ''; } catch (e2) {}
    return '';
  }
  /* 로그인 상태일 때만 프로필 연동 훅(POST /api/exclusive-profile) — 404·미구현은 조용히 무시 */
  function syncExclusiveProfile(form) {
    if (!isLoggedIn()) return;
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    var token = exclusiveAccessToken();
    if (!token) return;
    headers['Authorization'] = 'Bearer ' + token;
    try {
      fetch(EXCLUSIVE_CONFIG.profileUrl, {
        method: 'POST', headers: headers, credentials: 'same-origin', cache: 'no-store',
        body: JSON.stringify(EXCLUSIVE_CONFIG.buildProfileBody(form))
      }).then(function () {}, function () {});
    } catch (e) {}
  }
  function submitExclusiveApply() {
    var st = readExclusiveApplyDom();
    if (!st || st.sending) return;
    var it = getExclusiveById(st.postingId);
    if (!it) return;
    if (isExclusiveApplied(it)) { st.done = true; st.error = ''; renderModal(); return; }
    var err = exclusiveApplyValidation(st);
    if (err) {
      st.error = err;
      renderModal();
      return;
    }
    st.error = '';
    st.sending = true;
    /* 내 기기 프로필 저장 — 다른 단독 의뢰 지원 때 자동 입력 */
    saveExclusiveProfile(st);
    renderModal();
    var headers = { 'Content-Type': 'application/json', 'Accept': 'application/json' };
    var token = exclusiveAccessToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    var payload = EXCLUSIVE_CONFIG.buildApplyBody(it, st);
    fetch(EXCLUSIVE_CONFIG.applyUrl, {
      method: 'POST', headers: headers, credentials: 'same-origin', cache: 'no-store', body: JSON.stringify(payload)
    }).then(function (res) {
      return res.text().then(function (txt) {
        var data = null;
        if (txt) { try { data = JSON.parse(txt); } catch (e) { data = null; } }
        if (!res.ok || (data && data.ok === false)) {
          var e2 = new Error('HTTP ' + res.status);
          e2.status = res.status;
          e2.code = (data && typeof data.error === 'string') ? data.error : '';
          throw e2;
        }
        return data || {};
      });
    }).then(function (data) {
      var live = state.ui.exclusiveApply === st;
      st.sending = false;
      st.done = true;
      st.error = '';
      st.duplicate = !!(data && data.duplicate); /* 200 + duplicate:true → 이미 접수된 공고 */
      st.applicationId = (data && data.applicationId) ? String(data.applicationId) : '';
      markExclusiveApplied(it.id);
      it.applied = true;
      state.ui.exclusiveAppliedDirty = true;
      if (live) { renderModal(); state.ui.exclusiveAppliedDirty = false; }
      else refreshViewPreservingPosition();
      /* 로그인 상태면 프로필 연동 훅(POST /api/exclusive-profile) — 적용 응답 뒤 조용히 */
      if (isLoggedIn()) syncExclusiveProfile(st);
    }).catch(function (e) {
      var live = state.ui.exclusiveApply === st;
      st.sending = false;
      st.error = exclusiveApplyErrorText(e);
      if (live) renderModal();
    });
  }
  function closeExclusiveApply() {
    var st = state.ui.exclusiveApply;
    state.ui.exclusiveApply = null;
    state.ui.exclusiveDetailId = null;
    renderModal();
    if ((st && st.done) || state.ui.exclusiveAppliedDirty) {
      state.ui.exclusiveAppliedDirty = false;
      refreshViewPreservingPosition();
    }
  }

  function renderDetailInfo(p) {
    var now = new Date();
    var dl = deadlineInfo(p, now);
    var cs = postingConflictState(p);
    var analysis = analyzePosting(p);
    var scheds = displaySchedulesFor(p);
    var urlOk = safeHttpUrl(p.url);
    var phoneRaw = (p.phone === null || p.phone === undefined) ? '' : String(p.phone).trim();
    var phoneDigits = phoneRaw.replace(/[^\d+]/g, '');
    var phoneHref = (/^[0-9+\-().\s]+$/.test(phoneRaw) && phoneDigits.replace(/\D/g, '').length >= 7) ? 'tel:' + phoneDigits : '';
    var emailAddr = extractPostingEmail(p);
    var emailOk = !!emailAddr;

    var html = '<div class="detail-kicker"><div class="tag-row">' + tagRowHTML(p) + '</div>'
      + '<span class="ddl ddl-' + dl.status + '">' + esc(deadlineBadgeText(dl) || dl.short) + '</span></div>'
      + '<h2 class="detail-title" id="detailTitle">' + esc(p.title || '(제목 없음)') + '</h2>'
      + '<div class="detail-school-line">' + ICON.school + '<span>' + esc(displaySchoolName(p) || '학교명 미상') + '</span>'
      + (p.headcount ? '<span class="tag">모집 ' + esc(p.headcount) + '명</span>' : '')
      + (p.detailParsed === false ? '<span class="tag" style="background:var(--warn-soft);border-color:var(--warn-line);color:var(--warn)">상세 정보 없음</span>' : '')
      + '</div>';

    html += detailAppliedRowHTML(p);
    html += detailResultDatesRowHTML(p); /* v4.3 · 공고에서 찾은 면접·발표일 + 캘린더에 추가 버튼 */
    html += detailNoticesHTML(p, cs); /* v4.4 · 상단 경고 2단 → 1줄 요약 접힘 */

    /* 핵심 정보 */
    var workPeriod = (p.workStart || p.workEnd)
      ? (esc(p.workStart || '?') + ' ~ ' + esc(p.workEnd || '?'))
      : '미기재';
    var kakaoUrl = buildKakaoRouteUrl(p);
    var kakaoLink = kakaoUrl
      ? '<a class="kakao-route-link" href="' + esc(kakaoUrl) + '" target="_blank" rel="noopener noreferrer">' + ICON.external + '카카오 길찾기</a>'
      : '';

    html += '<div class="info-grid">'
      + '<div class="info-row"><span class="info-label">마감</span><span class="info-value strong">' + esc(deadlineFullText(p)) + '</span></div>'
      + '<div class="info-row"><span class="info-label">강사료</span><span class="info-value strong">' + esc(payTextInfo(p).text)
      + (payTextInfo(p).paragraph ? '<span class="sub">강사료 칸에 공고문 문단이 들어 있어 표시하지 않았어요 · 원문 표에서 확인하세요</span>' : '')
      + (analysis.bundle ? '<span class="sub">복합 공고 대표값 · 과목별 강사료는 원문 표에서 확인하세요</span>' : '') + '</span></div>'
      + '<div class="info-row"><span class="info-label">근무기간</span><span class="info-value">' + workPeriod + '</span></div>'
      + '<div class="info-row"><span class="info-label">모집분야</span><span class="info-value">' + esc(p.jobField || '미기재') + '</span></div>'
      + '<div class="info-row"><span class="info-label">과목</span><span class="info-value">' + detailSubjectValueHTML(p) + '</span></div>'
      + '<div class="info-row"><span class="info-label">지역</span><span class="info-value">' + esc([p.sido, p.sgg].filter(Boolean).join(' ') || '미기재') + '</span></div>'
      + '<div class="info-row"><span class="info-label">주소</span><span class="info-value">' + esc(p.address || '미기재') + '</span></div>'
      + (kakaoLink ? '<div class="info-row"><span class="info-label">길찾기</span><span class="info-value">' + kakaoLink + '</span></div>' : '')
      + '<div class="info-row"><span class="info-label">접수 시작</span><span class="info-value">' + esc(fmtDateTime(p.receiptStart) || '미기재') + '</span></div>'
      + '</div>';

    /* 시간표 */
    var schedHTML = '';
    if (scheds.length) {
      schedHTML = (analysis.ambiguousSchedule
        ? '<div class="schedule-guard">' + ICON.alert + '<div><b>복합 공고 · 원문 요일 확인 필요</b><span>한 공고에 여러 과목이 묶여 있어 자동으로 읽은 요일·시간이 지원 과목과 다를 수 있어요. 중복된 시간만 묶어 표시했으니 원문에서 과목별 요일·시간을 확인하세요.</span></div></div>'
        : '')
        + '<div class="sched-list">' + scheds.map(function (s) {
        if (!s) return '';
        var dayKnown = schedHasDay(s);
        var timeKnown = schedHasTime(s);
        var ampm = timeKnown ? ampmOf(s.start) : null;
        var cls = timeKnown ? ampm : 'unknown';
        var dayTxt = dayKnown ? DAY_NAMES[Number(s.day)] + '요일' : '요일 확인 필요';
        var timeTxt = timeKnown ? (s.start + ' ~ ' + s.end) : '시간 확인 필요';
        var vacTxt = schedVacationText(s);
        return '<div class="sched-item ' + cls + '">'
          + '<span class="s-day">' + esc(dayTxt) + '</span>'
          + '<span class="s-time' + (timeKnown ? '' : ' is-unknown') + '">' + esc(timeTxt) + '</span>'
          + (timeKnown ? '<span class="ampm-badge ' + ampm + '">' + (ampm === 'am' ? '오전' : '오후') + '</span>' : '')
          + (vacTxt ? '<span class="s-vac">' + esc(vacTxt) + '</span>' : '')
          + (s.note ? '<span class="s-note">' + esc(s.note) + '</span>' : '')
          + '</div>';
      }).join('') + '</div>';
    } else {
      schedHTML = (analysis.ambiguousSchedule ? '<div class="schedule-guard">' + ICON.alert + '<div><b>복합 공고 · 원문 요일 확인 필요</b><span>한 공고에 여러 과목이 묶여 자동 시간표를 쓸 수 없어요. 원문에서 과목별 요일·시간을 확인해 주세요.</span></div></div>' : '')
        + '<div class="sched-empty">공고에 시간표 정보가 없어요. 원문 공고에서 수업 시간을 확인해 주세요.</div>';
    }

    var confKey = p.scheduleConfidence || 'none';
    var confText = (confKey === 'none' || !CONF_LABEL[confKey]) ? '원문에서 확인' : ('신뢰도 ' + CONF_LABEL[confKey]);
    html += '<div class="block"><h3 class="block-title"><span class="grow">수업 시간표</span>'
      + '<span class="conf-badge conf-' + esc(confKey) + '">' + esc(confText) + '</span></h3>'
      + schedHTML + '</div>';

    /* 제출서류 요약 + v4.4 지원서 점검(자동 점검 + 빈칸 점검 통합 1개 카드) */
    html += postingDocFitHTML(p);
    html += renderAppCheckCardHTML(p);
    /* v4.4.1 · 초안 도우미 진입은 공고 상세에서 제거(저장 탭 ‘초안 도우미’에서만 노출) */

    /* 공고 요약 */
    if (p.descExcerpt) {
      html += '<div class="block"><h3 class="block-title">공고 요약</h3><div class="desc-box">' + esc(p.descExcerpt) + '</div></div>';
    }

    /* 연락처 */
    if (phoneHref || emailOk) {
      html += '<div class="block"><h3 class="block-title">문의</h3><div class="contact-row">'
        + (phoneHref ? '<a class="contact-link" href="' + esc(phoneHref) + '">' + ICON.phone + esc(p.phone) + '</a>' : '')
        + (emailOk ? '<a class="contact-link" href="mailto:' + esc(emailAddr) + '">' + ICON.mail + esc(emailAddr) + '</a>' : '')
        + '</div></div>';
    } else {
      html += '<div class="block" id="contactEmpty"><h3 class="block-title">문의·지원 방법</h3><div class="fallback-box">공고에 전화번호나 이메일이 없어요. 아래 ‘원문 공고에서 확인하기’에서 지원 방법을 확인해 주세요.</div></div>';
    }
    html += mailApplyBlockHTML(p, emailAddr);

    /* 원문 링크 */
    html += '<div class="block">'
      + (urlOk
        ? '<a class="link-btn btn-block" href="' + esc(urlOk) + '" target="_blank" rel="noopener noreferrer">' + ICON.external + '원문 공고에서 확인하기</a>'
        : '<div class="fallback-box">원문 공고 주소가 없어요.</div>')
      + '</div>';

    /* 학교알리미 지표 (schools.json 9개 필드) */
    html += renderSchoolMetricsCard(p);

    /* v4.6.9 · 상세 맨 아래 1줄 — 잘못된 공고·오류 제보 링크 */
    html += '<div class="detail-report-row"><button type="button" class="link-inline detail-report-link" data-action="open-posting-report" data-id="' + esc(p.id) + '">잘못된 공고·오류 제보</button></div>';

    return html;
  }

  function renderSchoolMetricsCard(p) {
    var info = schoolMetrics(p);
    var sc = info.school;
    var sampleTag = (state.meta && state.meta.sample) ? ' · 샘플 데이터' : '';
    var schoolLabel = esc(displaySchoolName(p) || '학교');

    if (!info.hasMetrics) {
      /* v4.6.4 · QA P2 — 지표 필드가 없는 학교(유치원·특수학교 등)는 빈칸 대신 '지표 없음'으로 명확히 구분 */
      return '<div class="block"><div class="school-info-card" id="schoolMetricsCard">'
        + '<div class="school-info-head"><span class="school-info-name">학교알리미 지표</span>'
        + '<span class="school-info-id is-none" id="schoolMetricsNone">지표 없음</span></div>'
        + '<div class="school-info-slot is-none">' + ICON.info + '지표 없음</div>'
        + '<div class="school-info-sub">' + schoolLabel + ' — 학교알리미에 전교생·방과후 참여율 지표가 없어요.</div>'
        + '</div></div>';
    }

    var caption = (info.year !== null ? esc(info.year) + '년 공시' : '공시연도 미상') + sampleTag;
    var hasOver = false;
    var grid = info.items.map(function (it) {
      if (it.over) hasOver = true;
      return '<div class="metric' + (it.hl ? ' hl' : '') + (it.over ? ' is-over' : '') + '">'
        + '<span class="metric-label">' + esc(it.label) + '</span>'
        + '<span class="metric-value">' + esc(it.display) + '<small>' + esc(it.unit) + '</small></span>'
        + (it.over ? '<span class="metric-extra">중복 수강 포함</span>' : '')
        + '</div>';
    }).join('');

    return '<div class="block"><div class="school-info-card" id="schoolMetricsCard">'
      + '<div class="school-info-head"><span class="school-info-name">학교알리미 지표</span>'
      + '<span class="school-info-id">' + caption + '</span></div>'
      + '<div class="metric-grid">' + grid + '</div>'
      + (hasOver ? '<p class="school-info-rate-note" id="schoolRateOverNote">방과후 참여율이 100%를 넘으면 같은 학생이 여러 강좌를 듣는 중복 수강을 포함한 값이에요.</p>' : '')
      + '<div class="school-info-sub">출처: 학교알리미 공시자료' + (sc && sc.name ? ' · ' + esc(sc.name) : '') + '</div>'
      + '</div></div>';
  }

  function detailDraftFromPosting(p, idx) {
    var scheds = displaySchedulesFor(p);
    var pick = -1;
    if (scheds.length) {
      if (idx !== undefined && idx !== null && scheds[idx]) pick = idx;
      else {
        for (var i = 0; i < scheds.length; i++) {
          if (scheds[i] && scheds[i].day !== null && scheds[i].day !== undefined) { pick = i; break; }
        }
        if (pick === -1) pick = 0;
      }
    }
    var s = pick >= 0 ? scheds[pick] : null;
    return {
      preset: pick,
      day: (s && s.day !== null && s.day !== undefined) ? String(s.day) : '',
      start: (s && s.start) ? s.start : '09:00',
      end: (s && s.end) ? s.end : '10:00',
      school: displaySchoolName(p) || '',
      subject: defaultSubject(p),
      note: ''
    };
  }

  function eventFormFieldsHTML(prefix, d) {
    var dayOpts = '<option value="">요일 선택</option>' + [1, 2, 3, 4, 5, 6, 7].map(function (x) {
      return '<option value="' + x + '"' + (String(d.day) === String(x) ? ' selected' : '') + '>' + DAY_NAMES[x] + '요일' + (x >= 6 ? ' (주말)' : '') + '</option>';
    }).join('');
    return '<div class="form-grid">'
      + '<label class="field"><span class="field-label">요일</span><select class="input" id="' + prefix + '-day">' + dayOpts + '</select></label>'
      + '<label class="field"><span class="field-label">시작</span><input type="time" class="input" id="' + prefix + '-start" value="' + esc(d.start) + '" step="300"></label>'
      + '<label class="field"><span class="field-label">종료</span><input type="time" class="input" id="' + prefix + '-end" value="' + esc(d.end) + '" step="300"></label>'
      + '</div>'
      + '<div class="ampm-preview none" id="' + prefix + '-ampm">요일과 시간을 입력해 주세요</div>'
      + '<label class="field"><span class="field-label">학교명</span><input type="text" class="input" id="' + prefix + '-school" value="' + esc(d.school || '') + '" placeholder="예: 서울연희초등학교" autocomplete="off"></label>'
      + '<label class="field"><span class="field-label">과목·프로그램</span><input type="text" class="input" id="' + prefix + '-subject" value="' + esc(d.subject || '') + '" placeholder="예: 수학, 방과후" autocomplete="off"></label>'
      + '<label class="field"><span class="field-label">메모 (선택)</span><input type="text" class="input" id="' + prefix + '-note" value="' + esc(d.note || '') + '" placeholder="예: 3층 교무실, 준비물" autocomplete="off"></label>'
      + '<div class="form-error" id="' + prefix + '-error" hidden></div>'
      + '<div class="overlap-warn" id="' + prefix + '-overlap" hidden></div>';
  }

  function renderDetailAddForm(p) {
    var d = state.ui.detailDraft || detailDraftFromPosting(p, 0);
    var scheds = displaySchedulesFor(p);
    var presetHTML = '';
    if (scheds.length) {
      presetHTML = '<div class="preset-block"><span class="field-label" style="display:block;margin-bottom:2px">공고에 나온 시간표에서 선택</span>'
        + '<div class="preset-list">' + scheds.map(function (s, i) {
          if (!s) return '';
          var dayKnown = schedHasDay(s);
          var timeKnown = schedHasTime(s);
          var label = (dayKnown ? DAY_NAMES[Number(s.day)] + '요일' : '요일 확인 필요')
            + ' · ' + (timeKnown ? (s.start + '~' + s.end) : '시간 확인 필요');
          var vacChip = schedVacationText(s);
          if (vacChip) label += ' (' + vacChip + ')';
          return '<button type="button" class="chip small' + (i === d.preset ? ' on' : '') + '" data-action="detail-preset" data-idx="' + i + '">' + esc(label) + '</button>';
        }).join('') + '</div></div>';
    }
    return '<div class="add-form">'
      + '<h2 class="sheet-title" id="detailAddTitle">내 캘린더에 추가</h2>'
      + '<p class="add-target">' + esc(displaySchoolName(p) || '학교') + ' · ' + esc(p.title || '') + '</p>'
      + '<div id="detailAddForm">'
      + presetHTML
      + eventFormFieldsHTML('df', d)
      + '</div>'
      + '<div class="form-actions">'
      +   '<button type="button" class="btn btn-ghost" data-action="detail-add-cancel">취소</button>'
      +   '<button type="button" class="btn btn-primary" data-action="detail-add-save">캘린더에 추가</button>'
      + '</div>'
      + '<p class="hint">추가한 수업은 ‘내 캘린더’ 탭에서 수정·삭제할 수 있어요. 요일이 비어 있으면 ‘요일 확인 필요’로 표시돼요.</p>'
      + '</div>';
  }

  function renderDetailModal() {
    var p = getPosting(state.ui.detailId);
    if (!p) return '';

    if (state.ui.detailAdd) {
      return '<div class="modal-backdrop" data-action="close-modal"></div>'
        + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="detailAddTitle">'
        + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">내 캘린더에 추가</span><button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
        + '<div class="sheet-body">' + renderDetailAddForm(p) + '</div>'
        + '</div>';
    }

    return '<div class="modal-backdrop" data-action="close-modal"></div>'
      + '<div class="sheet" id="detailModal" role="dialog" aria-modal="true" aria-labelledby="detailTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">공고 상세</span>'
      +   '<div class="sheet-head-actions">' + bookmarkBtnHTML(p, 'detail-bookmark') + '<button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
      + '</div>'
      + '<div class="sheet-body">' + renderDetailInfo(p) + '</div>'
      + '<div class="sheet-foot detail-foot">'
      +   '<button type="button" class="btn btn-ghost detail-preview-btn" data-action="preview-posting" data-id="' + esc(p.id) + '">' + ICON.calendar + '겹치는지 미리 보기</button>'
      +   '<button type="button" class="btn btn-primary detail-add-btn" data-action="detail-add-open">' + ICON.plus + '내 캘린더에 추가</button>'
      + '</div>'
      + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 일정 추가/수정 시트                                                   */
  /* ------------------------------------------------------------------ */

  /* v4.2.2 · 빈 날짜 칸에도 어떤 날짜를 넣는지 보이게 안내 문구를 겹쳐 둔다 */
  function dateFieldHTML(label, inputId, value, hint, extraAttrs) {
    var v = String(value || '');
    return '<label class="field"><span class="field-label">' + label + '</span>'
      + '<span class="date-input-wrap' + (v ? ' has-value' : '') + '">'
      +   '<input type="date" class="input' + (v ? '' : ' is-empty') + '" id="' + inputId + '" value="' + esc(v) + '"' + (extraAttrs || '') + '>'
      +   '<span class="date-hint" aria-hidden="true">' + esc(hint) + '</span>'
      + '</span></label>';
  }

  function vacDateInputHTML(attr, label, value, hint) {
    var v = String(value || '');
    return '<span class="date-input-wrap' + (v ? ' has-value' : '') + '">'
      + '<input type="date" class="input vac-date' + (v ? '' : ' is-empty') + '" ' + attr + ' aria-label="' + esc(label) + '" value="' + esc(v) + '">'
      + '<span class="date-hint" aria-hidden="true">' + esc(hint) + '</span></span>';
  }

  function efFieldsHTML(f, editing) {
    var days = Array.isArray(f.days) ? f.days : [];
    var kind = f.kind === 'single' ? 'single' : 'recurring';
    var startMin = parseTimeToMin(f.start);
    var am = startMin !== null ? startMin < 720 : true;
    var term = f.term === 'vacation' ? 'vacation' : 'semester';
    var vps = Array.isArray(f.vacationPeriods) ? f.vacationPeriods : [];
    var vss = Array.isArray(f.vacationSchedules) ? f.vacationSchedules : [];
    /* v4.3 · 일정 종류: 수업 / 면접 / 합격자 발표 */
    var evType = (f.evType === 'interview' || f.evType === 'announce') ? f.evType : 'class';
    var isSpecial = evType !== 'class';
    /* v4.4.3 · '세부 설정 더 보기' 펼침 상태(다시 그려도 유지) */
    var moreOpen = !!state.ui.efMoreOpen;

    /* --- 세부 설정(접이식) 안으로 옮긴 선택 항목 --- */
    var typeSeg = '<div class="field"><span class="field-label">일정 종류</span>'
      + '<div class="seg seg-full seg-evtype" role="group" aria-label="일정 종류 선택">'
      +   '<button type="button" class="seg-btn' + (evType === 'class' ? ' is-active' : '') + '" data-action="ef-evtype" data-evtype="class" aria-pressed="' + (evType === 'class') + '">수업</button>'
      +   '<button type="button" class="seg-btn' + (evType === 'interview' ? ' is-active' : '') + '" data-action="ef-evtype" data-evtype="interview" aria-pressed="' + (evType === 'interview') + '">면접</button>'
      +   '<button type="button" class="seg-btn' + (evType === 'announce' ? ' is-active' : '') + '" data-action="ef-evtype" data-evtype="announce" aria-pressed="' + (evType === 'announce') + '">합격자 발표</button>'
      + '</div></div>';

    var kindSeg = '<div class="field"><span class="field-label">수업 구분</span>'
      + '<div class="seg seg-full seg-ekind" role="group" aria-label="정기 단발 선택">'
      +   '<button type="button" class="seg-btn' + (kind === 'recurring' ? ' is-active' : '') + '" data-action="ef-kind" data-kind="recurring" aria-pressed="' + (kind === 'recurring') + '">정기 수업</button>'
      +   '<button type="button" class="seg-btn' + (kind === 'single' ? ' is-active' : '') + '" data-action="ef-kind" data-kind="single" aria-pressed="' + (kind === 'single') + '">단발 일정</button>'
      + '</div></div>';

    /* v4.4.3 · 첫 화면엔 필수 항목만: 학교명 · 과목 · 요일(단발은 날짜) · 시작·종료 시간 · 학기·방학 구분 */
    var schoolField = '<label class="field"><span class="field-label">학교명</span><input type="text" class="input" id="ef-school" value="' + esc(f.school || '') + '" placeholder="예: 서울연희초등학교" autocomplete="off"></label>';
    var subjectField = '<label class="field"><span class="field-label">과목·프로그램</span><input type="text" class="input" id="ef-subject" value="' + esc(f.subject || '') + '" placeholder="예: 코딩, 방과후" autocomplete="off"></label>';
    var timeGrid = '<div class="form-grid two ef-time-grid">'
      +   '<label class="field"><span class="field-label">시작</span><input type="time" class="input" id="ef-start" value="' + esc(f.start) + '" step="300"></label>'
      +   '<label class="field"><span class="field-label">종료</span><input type="time" class="input" id="ef-end" value="' + esc(f.end) + '" step="300"></label>'
      + '</div>';
    var termSeg = '<div class="field ef-term-field"><span class="field-label">학기·방학 구분</span>'
      + '<div class="seg seg-full seg-term" role="group" aria-label="학기 구분 선택">'
      +   '<button type="button" class="seg-btn' + (term === 'semester' ? ' is-active' : '') + '" data-action="ef-term" data-term="semester" aria-pressed="' + (term === 'semester') + '">학기중</button>'
      +   '<button type="button" class="seg-btn' + (term === 'vacation' ? ' is-active' : '') + '" data-action="ef-term" data-term="vacation" aria-pressed="' + (term === 'vacation') + '">방학중</button>'
      + '</div></div>';

    var ampmToggle = '<div class="toggle-field"><span class="field-label">오전 / 오후</span><div class="seg seg-ampm" role="group" aria-label="오전 오후 선택">'
      +   '<button type="button" class="seg-btn' + (am ? ' is-active' : '') + '" data-action="ef-ampm" data-ampm="am" aria-pressed="' + am + '">오전</button>'
      +   '<button type="button" class="seg-btn' + (!am ? ' is-active' : '') + '" data-action="ef-ampm" data-ampm="pm" aria-pressed="' + (!am) + '">오후</button>'
      + '</div></div>';

    var autoBlock = editing ? '' : autoParseBlockHTML(f);

    /* 방학·휴강: '세부 설정 더 보기' 안 섹션 (기존 입력 100% 그대로) */
    var vacBlock = '';
    if (kind === 'recurring') {
      vacBlock = '<div class="ef-subblock-title">방학 기간·시간 따로 입력</div>'
        + '<div class="vac-block"><span class="field-label">1) 방학 기간 <small class="label-sub">예: 겨울방학 시작일 ~ 종료일</small></span>'
        +   '<div class="vac-rows" id="ef-vacation-periods">' + vps.map(function (p, i) {
              return '<div class="vac-row ef-vp-row" data-idx="' + i + '">'
                + vacDateInputHTML('data-vp="start"', '방학 시작일', p.start || '', '시작일')
                + '<span class="vac-tilde">~</span>'
                + vacDateInputHTML('data-vp="end"', '방학 종료일', p.end || '', '종료일')
                + '<button type="button" class="icon-btn vac-del" data-action="ef-vac-remove" data-kind="period" data-idx="' + i + '" aria-label="방학 기간 삭제">' + ICON.x + '</button>'
                + '</div>';
            }).join('') + '</div>'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="ef-vac-add" data-kind="period">' + ICON.plus + '방학 기간 추가</button>'
        + '</div>'
        + '<div class="vac-block"><span class="field-label">2) 방학 중 수업 시간 <small class="label-sub">위 기간에는 이 요일·시간으로</small></span>'
        +   '<div class="vac-rows" id="ef-vacation-schedules">' + vss.map(function (v, i) {
              var dayOpts = '<option value="">요일</option>' + [1, 2, 3, 4, 5, 6, 7].map(function (d) {
                return '<option value="' + d + '"' + (String(v.day) === String(d) ? ' selected' : '') + '>' + DAY_NAMES[d] + '</option>';
              }).join('');
              return '<div class="vac-row ef-vs-row" data-idx="' + i + '">'
                + '<select class="input vac-day" data-vs="day" aria-label="방학 수업 요일">' + dayOpts + '</select>'
                + '<input type="time" class="input vac-time" data-vs="start" aria-label="방학 시작 시간" value="' + esc(v.start || '') + '" step="300">'
                + '<span class="vac-tilde">~</span>'
                + '<input type="time" class="input vac-time" data-vs="end" aria-label="방학 종료 시간" value="' + esc(v.end || '') + '" step="300">'
                + '<button type="button" class="icon-btn vac-del" data-action="ef-vac-remove" data-kind="schedule" data-idx="' + i + '" aria-label="방학 수업 삭제">' + ICON.x + '</button>'
                + '</div>';
            }).join('') + '</div>'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="ef-vac-add" data-kind="schedule">' + ICON.plus + '방학 수업 시간 추가</button>'
        + '</div>'
        + '<label class="field"><span class="field-label">휴강일 (선택) <small class="label-sub">쉼표로 여러 날</small></span>'
        +   '<input type="text" class="input" id="ef-skipDates" value="' + esc(f.skipDatesText || '') + '" placeholder="예: 2026-12-25, 2027-01-01" autocomplete="off"></label>';
    }

    if (isSpecial) {
      var spDateLabel = evType === 'interview' ? '면접 날짜' : '합격자 발표 날짜';
      var spSubject = evType === 'interview' ? '면접' : '합격자 발표';
      var spNote = '<label class="field"><span class="field-label">메모 (선택)</span><input type="text" class="input" id="ef-note" value="' + esc(f.note || '') + '" placeholder="예: 2층 면접실, 신분증 지참" autocomplete="off"></label>';
      return dateFieldHTML(spDateLabel, 'ef-singleDate', f.singleDate || '', evType === 'interview' ? '면접 보는 날' : '발표 나는 날')
        + '<div class="form-grid two ef-time-grid">'
        +   '<label class="field"><span class="field-label">시작 <small class="label-sub">선택</small></span><input type="time" class="input" id="ef-start" value="' + esc(f.start) + '" step="300"></label>'
        +   '<label class="field"><span class="field-label">종료 <small class="label-sub">선택</small></span><input type="time" class="input" id="ef-end" value="' + esc(f.end) + '" step="300"></label>'
        + '</div>'
        + '<p class="hint ef-special-hint">시간을 비워 두면 하루 종일 배지로 표시돼요.</p>'
        + '<input type="hidden" id="ef-subject" value="' + esc(spSubject) + '">'
        + schoolField
        + '<details class="ef-more ef-advanced" id="efMore"' + (moreOpen ? ' open' : '') + '>'
        +   '<summary class="ef-more-sum">세부 설정 더 보기</summary>'
        +   '<div class="ef-more-body">' + autoBlock + typeSeg + spNote + '</div>'
        + '</details>'
        + '<div class="form-error" id="ef-error" hidden></div>';
    }

    /* --- 세부 설정 더 보기 (기본 접힘) --- */
    var dateRangeBlock = '';
    if (kind === 'recurring') {
      dateRangeBlock = '<div class="form-grid two ef-daterange">'
        +   dateFieldHTML('시작일 (선택)', 'ef-startDate', f.startDate || '', '예: 2027-03-02')
        +   dateFieldHTML('종료일 (선택)', 'ef-endDate', f.endDate || '', '예: 2027-12-31')
        + '</div>';
    }
    var noteField = '<label class="field"><span class="field-label">메모 (선택)</span><input type="text" class="input" id="ef-note" value="' + esc(f.note || '') + '" placeholder="예: 3층 교무실, 준비물" autocomplete="off"></label>';
    var moreDetails = '<details class="ef-more ef-advanced" id="efMore"' + (moreOpen ? ' open' : '') + '>'
      + '<summary class="ef-more-sum">세부 설정 더 보기</summary>'
      + '<div class="ef-more-body">'
      +   autoBlock
      +   typeSeg + kindSeg
      +   dateRangeBlock
      +   '<div class="ef-toggles">' + ampmToggle + '</div>'
      +   '<div class="ampm-preview none" id="ef-ampm">요일과 시간을 입력해 주세요</div>'
      +   vacBlock
      +   noteField
      + '</div></details>';

    /* --- 첫 화면 필수 항목 --- */
    var requiredBlock;
    if (kind === 'single') {
      var extra = Array.isArray(f.extraDates) ? f.extraDates : [];
      requiredBlock = subjectField
        + dateFieldHTML('단발 날짜', 'ef-singleDate', f.singleDate || '', '예: 2027-01-08')
        + (extra.length ? '<p class="hint ef-extra-dates">같이 추가할 날짜: ' + esc(extra.map(fmtYmdMdDow).join(', ')) + '</p>' : '');
      requiredBlock = schoolField + requiredBlock + timeGrid + termSeg;
    } else {
      requiredBlock = schoolField + subjectField
        + '<div class="field"><span class="field-label">요일 ' + (editing ? '' : '<small class="label-sub">여러 개 선택 가능</small>') + '</span>'
        + '<div class="chip-row compact" role="group" aria-label="요일 선택">' + [1, 2, 3, 4, 5, 6, 7].map(function (d) {
            var on = days.indexOf(d) !== -1;
            return '<button type="button" class="chip small day-chip' + (on ? ' on' : '') + '" data-action="ef-day" data-day="' + d + '" aria-pressed="' + on + '">' + DAY_NAMES[d] + '</button>';
          }).join('') + '</div></div>'
        + timeGrid + termSeg;
    }

    return requiredBlock
      + moreDetails
      + '<div class="form-error" id="ef-error" hidden></div>'
      + '<div class="overlap-warn" id="ef-overlap" hidden></div>';
  }

  function autoParseBlockHTML(f) {
    return '<div class="auto-parse-card">'
      + '<label class="field-label auto-parse-title" for="ef-auto">텍스트로 자동 채우기</label>'
      + '<textarea class="input auto-textarea" id="ef-auto" rows="2" placeholder="예) 1/8 목 오전 10:00~11:30 도현초 코딩">' + esc(f.autoText || '') + '</textarea>'
      + '<div class="auto-parse-actions">'
      +   '<button type="button" class="btn btn-primary btn-sm" data-action="ef-auto-parse">자동 채우기</button>'
      + '</div>'
      + (f.parseNote ? '<div class="parse-result" id="ef-parse-result">' + esc(f.parseNote) + '</div>' : '')
      + '</div>';
  }

  /* v4.1 · 텍스트 속 날짜 추출 (2027-01-08 · 1/8 · 1월 8일) → 단발 일정 */
  function extractClassDates(text, now) {
    var out = [], seen = {};
    function add(y, mo, d) {
      var r = resolveNoticeDate(y, mo, d, now || new Date());
      if (r && !seen[r.ymd]) { seen[r.ymd] = true; out.push(r.ymd); }
    }
    var re1 = /(?:^|[^\d])(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?/g;
    var m;
    while ((m = re1.exec(text)) !== null) add(Number(m[1]), Number(m[2]), Number(m[3]));
    var re2 = /(?:^|[^\d])(\d{1,2})\s*(?:월\s*(\d{1,2})\s*일|[/]\s*(\d{1,2}))(?!\d)/g;
    while ((m = re2.exec(text)) !== null) {
      var dd = m[2] !== undefined ? Number(m[2]) : Number(m[3]);
      add(null, Number(m[1]), dd);
    }
    out.sort();
    return out;
  }

  /* 무료 프론트 정규식 파서: 안내문·카톡 텍스트에서 요일/시간/오전오후/학기/날짜/학교/과목 자동 추출 */
  function parseClassText(raw) {
    var text = String(raw || '').replace(/\r/g, ' ').replace(/\n/g, ' ').trim();
    var out = { days: [], start: null, end: null, term: 'semester', school: '', subject: '', dates: [], date: null };
    if (!text) return out;

    out.dates = extractClassDates(text, new Date());
    out.date = out.dates[0] || null;

    if (/(겨울|여름|봄|가을)?\s*방학|방학\s*(중|특강|기간|프로그램)/.test(text)) out.term = 'vacation';
    else if (/학기\s*중|학기중/.test(text)) out.term = 'semester';

    var dayMap = { '월': 1, '화': 2, '수': 3, '목': 4, '금': 5, '토': 6, '일': 7 };
    var daySet = {};
    var tokens = text.split(/[\s,，·\/|()\[\]{}"']+/);
    tokens.forEach(function (tok) {
      var t = tok.replace(/[.。:;]/g, '');
      if (!t) return;
      if (/^[월화수목금토일]$/.test(t)) { daySet[dayMap[t]] = true; return; }
      var m = /^([월화수목금토일])요일$/.exec(t);
      if (m) { daySet[dayMap[m[1]]] = true; return; }
      if (/^[월화수목금토일]{2,7}$/.test(t)) {
        t.split('').forEach(function (ch) { if (dayMap[ch]) daySet[dayMap[ch]] = true; });
      }
    });
    if (!Object.keys(daySet).length) {
      var dm = /(?:매주|매)\s*([월화수목금토일](?:\s*[,·\/]\s*[월화수목금토일])*)/.exec(text);
      if (dm) dm[1].split(/[^\uC6D4\uD654\uC218\uBAA9\uAE08\uD1A0\uC77C]+/).forEach(function (ch) { if (dayMap[ch]) daySet[dayMap[ch]] = true; });
    }
    out.days = uniqueSortedNums(Object.keys(daySet).map(Number));

    var tm = /(오전|오후|아침|점심|낮|저녁|밤)?\s*(\d{1,2})\s*(?::|시)\s*(\d{1,2})?\s*(?:분)?\s*(?:~|～|-|–|—|부터)\s*(오전|오후|아침|점심|낮|저녁|밤)?\s*(\d{1,2})\s*(?::|시)\s*(\d{1,2})?\s*(?:분)?/.exec(text);
    if (tm) {
      var smarker = tm[1] || '';
      var emarker = tm[4] || '';
      var sh = parseInt(tm[2], 10);
      var smin = tm[3] !== undefined ? parseInt(tm[3], 10) : 0;
      var eh = parseInt(tm[5], 10);
      var emin = tm[6] !== undefined ? parseInt(tm[6], 10) : 0;
      var applyMarker = function (h, marks) {
        if (!marks) return h;
        if (/오전|아침/.test(marks)) return h === 12 ? 0 : h;
        if (/오후|점심|낮|저녁|밤/.test(marks)) return h < 12 ? h + 12 : h;
        return h;
      };
      sh = applyMarker(sh, smarker);
      eh = applyMarker(eh, emarker || smarker);
      if (sh <= 23 && eh <= 24) {
        var sStr = pad2(sh) + ':' + pad2(Math.min(59, smin));
        var eStr = pad2(Math.min(23, eh)) + ':' + pad2(Math.min(59, emin));
        if (parseTimeToMin(eStr) > parseTimeToMin(sStr)) { out.start = sStr; out.end = eStr; }
      }
    }

    var bestSchool = null;
    for (var i = 0; i < state.schools.length; i++) {
      var sc = state.schools[i];
      if (!sc || !sc.name) continue;
      var nm = String(sc.name).trim();
      var aliases = [nm];
      var short1 = nm.replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고').replace(/유치원$/, '유');
      if (short1 !== nm) aliases.push(short1);
      for (var a = 0; a < aliases.length; a++) {
        var al = aliases[a];
        if (al.length >= 3 && text.indexOf(al) !== -1) {
          if (!bestSchool || al.length > bestSchool.token.length) bestSchool = { token: al, name: nm };
        }
      }
    }
    if (bestSchool) out.school = bestSchool.token;
    else {
      var sm = /([가-힣A-Za-z]{2,12}(?:초등학교|중학교|고등학교|유치원|초|중|고))(?=\s|$|[, .\/])/.exec(text);
      if (sm) out.school = sm[1];
    }
    var restText = out.school ? text.split(out.school).join(' ') : text;

    var bestSubj = null;
    var hayLower = text.toLowerCase();
    SUBJECT_OPTIONS.forEach(function (subj) {
      var list = SUBJECT_ALIASES[subj] || [subj];
      list.forEach(function (al) {
        var kw = String(al).toLowerCase();
        if (!kw) return;
        if (koreanTermHit(hayLower, kw)) {
          if (!bestSubj || kw.length > bestSubj.len) bestSubj = { subj: subj, len: kw.length };
        }
      });
    });
    if (bestSubj) out.subject = bestSubj.subj;
    else {
      var stop = /^(매주|매|특강|수업|강사|모집|공고|오전|오후|학기중|학기|방학중|방학|겨울방학|여름방학|겨울|여름|봄|가을|및|외|그리고|부터|까지)$/;
      var leftovers = restText.split(/\s+/).map(function (t) { return t.replace(/^[^\w가-힣]+|[^\w가-힣]+$/g, ''); })
        .filter(function (t) {
          return t && t.length >= 1 && t.length <= 12 && !stop.test(t) && !/^\d+$/.test(t) &&
            !/[:~]/.test(t) && !/요일$/.test(t) && !/^[월화수목금토일]$/.test(t) && t !== out.school;
        });
      if (leftovers.length) out.subject = leftovers[leftovers.length - 1];
    }
    return out;
  }

  function renderEventFormModal() {
    var f = state.ui.eventForm;
    if (!f) return '';
    var editing = !!f.id;
    return '<div class="modal-backdrop" data-action="close-modal"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="efTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">' + (editing ? '수업 수정' : '수업 추가') + '</span><button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="efTitle">' + (editing ? '수업 수정' : '새 수업 추가') + '</h2>'
      +   '<div id="eventFormBody">' + efFieldsHTML(f, editing) + '</div>'
      +   '<div class="form-actions">'
      +     (editing ? '<button type="button" class="btn btn-danger" data-action="event-delete">' + ICON.trash + '삭제</button>' : '')
      +     '<button type="button" class="btn btn-ghost" data-action="close-modal">취소</button>'
      +     '<button type="button" class="btn btn-primary" data-action="event-save">' + (editing ? '저장' : '추가') + '</button>'
      +   '</div>'
      + '</div>'
      + '</div>';
  }

  /* v4.1 · 첫 방문 앱 소개(온보딩) 1장 모달 — localStorage 플래그로 1회만 */
  function hasOnboarded() {
    try { return localStorage.getItem(LS_ONBOARD) === '1'; } catch (e) { return false; }
  }
  function saveOnboarded() {
    try { localStorage.setItem(LS_ONBOARD, '1'); } catch (e) {}
  }
  function dismissOnboarding(jumpIfEmpty) {
    saveOnboarded();
    state.ui.onboarding = false;
    if (jumpIfEmpty) {
      /* v4.4.6 · 바로 보기 → 항상 홈 탭 */
      switchTab('home');
      return;
    }
    renderModal();
  }
  function startWithAddLesson() {
    if (!isLoggedIn()) { openLoginPrompt(); return; } /* v4.3 · 개인 일정 추가는 로그인 후 */
    saveOnboarded();
    state.ui.onboarding = false;
    switchTab('calendar');
    openEventFormForAdd();
  }
  function renderOnboardingModal() {
    var features = [
      { n: '1', title: '가상 매칭', desc: '지원할 수업을 내 시간표에 미리 넣어 보고, 기존 수업이랑 겹치는지·이동 시간은 괜찮은지 확인해요.' },
      { n: '2', title: '지원서 점검', desc: '지원서를 올리면 빠진 서류나 잘못 적은 학교명·날짜가 없는지 미리 확인해요.' },
      { n: '3', title: '일정 한눈에 보기', desc: '방학 오전 수업부터 지원한 학교의 발표일·면접일까지 내 캘린더에서 한 번에 챙겨요.' }
    ];
    return '<div class="modal-backdrop" data-action="onboarding-close"></div>'
      + '<div class="sheet onboard-sheet" id="onboardingModal" role="dialog" aria-modal="true" aria-labelledby="onboardTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">수업모아 안내</span><button type="button" class="icon-btn" data-action="onboarding-close" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body onboard-body">'
      +   '<div class="onboard-brand"><img class="onboard-logo" src="./icon.svg" alt="" width="52" height="52"><h2 class="onboard-title" id="onboardTitle">수업모아</h2></div>'
      +   '<p class="onboard-sub">제가 쓰려고 만들고 친한 선생님들끼리만 공유했는데,<br>쓰기 좋다고 해서 여기에도 함께 공유해요.</p>'
      +   '<div class="onboard-features">' + features.map(function (f) {
            return '<div class="onboard-feature"><span class="onboard-num">' + f.n + '</span><div class="onboard-ftext"><b>' + esc(f.title) + '</b><span>' + esc(f.desc) + '</span></div></div>';
          }).join('') + '</div>'
      + '</div>'
      + '<div class="sheet-foot onboard-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="onboarding-add-lesson">내 수업 먼저 넣기</button>'
      +   '<button type="button" class="btn btn-primary" data-action="onboarding-start">바로 보기</button>'
      + '</div></div>';
  }

  function renderConfirmModal() {
    var c = state.ui.confirm;
    if (!c) return '';
    return '<div class="modal-backdrop" data-action="confirm-no"></div>'
      + '<div class="confirm-sheet" role="alertdialog" aria-modal="true" aria-labelledby="confirmTitle">'
      + '<h2 class="confirm-title" id="confirmTitle">' + esc(c.title) + '</h2>'
      + '<p class="confirm-msg">' + esc(c.message) + '</p>'
      + '<div class="confirm-actions">'
      + '<button type="button" class="btn btn-ghost" data-action="confirm-no">취소</button>'
      + '<button type="button" class="btn ' + (c.tone === 'danger' ? 'btn-danger' : 'btn-primary') + '" data-action="confirm-yes">' + esc(c.confirmLabel || '확인') + '</button>'
      + '</div></div>';
  }

  function isAnyModalOpen() {
    return !!(state.ui.onboarding || state.ui.confirm || state.ui.eventForm || state.ui.watchlinksOpen || state.ui.draftHelper || state.ui.icsPreview || state.ui.icsGuide || state.ui.detailId || state.ui.exclusiveDetailId || state.ui.exclusiveApply || state.ui.errorReport || state.ui.postingReport || state.ui.resultDates || state.ui.loginPrompt || state.ui.inviteHelp || state.ui.timetableWide || state.ui.inviteLock || state.ui.rewardPopup || state.ui.inviteBenefit || state.ui.homeAddPrompt || (state.board && (state.board.compose || state.board.detailId)));
  }

  var modalHistoryActive = false;
  var suppressPopClose = false;

  /* v4.1.2 · 모달 열림 = 히스토리 1단계. 모바일 뒤로 가기로 앱을 나가지 않고 모달을 닫는다. */
  function syncModalHistory(open) {
    if (open && !modalHistoryActive) {
      modalHistoryActive = true;
      try { history.pushState({ suupmoaModal: true }, ''); } catch (e) { modalHistoryActive = false; }
    } else if (!open && modalHistoryActive) {
      modalHistoryActive = false;
      suppressPopClose = true;
      try { history.back(); } catch (e) { suppressPopClose = false; }
      setTimeout(function () { suppressPopClose = false; }, 600);
    }
  }

  window.addEventListener('popstate', function () {
    if (suppressPopClose) { suppressPopClose = false; return; }
    if (!isAnyModalOpen()) { modalHistoryActive = false; return; }
    modalHistoryActive = false;
    var wasOnboarding = state.ui.onboarding;
    var wasRewardPopup = state.ui.rewardPopup;
    var wasInviteBenefit = state.ui.inviteBenefit;
    var wasHomeAddPrompt = state.ui.homeAddPrompt;
    var wasExclusiveApply = state.ui.exclusiveApply; /* v4.6.11 */
    var wasExclusiveDirty = !!state.ui.exclusiveAppliedDirty;
    state.ui.onboarding = false;
    state.ui.confirm = null;
    state.ui.eventForm = null;
    state.ui.watchlinksOpen = false;
    state.ui.draftHelper = null;
    state.ui.icsPreview = null;
    state.ui.icsGuide = false;
    state.ui.errorReport = null;
    state.ui.postingReport = null;
    state.ui.resultDates = null;
    state.ui.loginPrompt = null;
    state.ui.inviteHelp = false;
    state.ui.inviteLock = null;
    state.ui.timetableWide = false;
    state.ui.exclusiveDetailId = null; /* v4.6.11 */
    state.ui.exclusiveApply = null;
    state.ui.detailId = null;
    state.ui.detailAdd = false;
    state.ui.detailDraft = null;
    state.ui.appCheck = null;
    state.ui.rewardPopup = null;
    state.ui.inviteBenefit = false;
    state.ui.homeAddPrompt = null;
    /* v4.6.5 · 소통 게시판 시트 */
    if (state.board) {
      state.board.compose = null;
      state.board.detailId = null;
      state.board.detailPost = null;
      state.board.detailComments = [];
      state.board.detailLoaded = false;
      state.board.detailLoading = false;
      state.board.detailError = '';
      state.board.commentError = '';
      state.board.commentText = '';
      state.board.commentSending = false;
      state.board.deleteBusy = '';
      state.board.deleteError = '';
    }
    if (wasRewardPopup) markRewardPopupSeen();
    if (wasInviteBenefit) markInviteBenefitSeen();
    if (wasHomeAddPrompt) markHomeAddPromptSessionDismissed();
    if (wasOnboarding) saveOnboarded();
    renderModal();
    if ((wasExclusiveApply && wasExclusiveApply.done) || wasExclusiveDirty) {
      state.ui.exclusiveAppliedDirty = false;
      refreshViewPreservingPosition();
    }
    if (state.ui.scrapsDirty) {
      state.ui.scrapsDirty = false;
      if (state.tab === 'scraps') refreshViewPreservingPosition();
    }
    /* v4.6.8 · 뒤로 가기로 공유왕 팝업을 닫았으면 친구 초대 혜택 안내 팝업이 이어서 (겹치지 않음) */
    if (wasRewardPopup) setTimeout(function () { maybeShowInviteBenefit(); }, 350);
    /* v4.6.10 · 뒤로 가기로 안내 팝업을 닫았을 때 이어서 열지 않고, 다른 팝업이 닫혔으면 홈 화면 추가 안내를 확인 */
    if (wasRewardPopup || wasInviteBenefit) setTimeout(function () { maybeShowHomeAddPrompt(); }, 420);
  });

  /* v4.6.4 · QA P2 — 같은 내용이면 모달 DOM을 다시 만들지 않는다.
     (loadData의 두 번의 render()가 ?invite 첫 진입 환영 시트를 다시 그려 슬라이드가 반복되던 문제) */
  var modalRenderedHTML = null;
  function renderModal() {
    var root = $('#modalRoot');
    if (!root) return;
    var html = '';
    if (state.ui.errorReport) html = renderErrorReportModal();
    else if (state.ui.postingReport) html = renderPostingReportModal();
    else if (state.ui.resultDates) html = renderResultDatesModal();
    else if (state.ui.inviteHelp) html = renderInviteHelpModal();
    else if (state.ui.loginPrompt) html = renderLoginPromptModal();
    else if (state.ui.inviteLock) html = renderInviteLockModal();
    else if (state.ui.onboarding) html = renderOnboardingModal();
    else if (state.ui.confirm) html = renderConfirmModal();
    else if (state.ui.eventForm) html = renderEventFormModal();
    else if (state.ui.watchlinksOpen) html = renderWatchlinksModal();
    else if (state.ui.draftHelper) html = renderDraftHelperModal();
    else if (state.ui.icsPreview) html = renderIcsPreviewModal();
    else if (state.ui.icsGuide) html = renderIcsGuideModal();
    else if (state.ui.timetableWide) html = renderWideTimetableModal();
    /* v4.6.11 · 수업모아 단독 의뢰 — 바로 지원 · 상세 모달 */
    else if (state.ui.exclusiveApply) html = renderExclusiveApplyModal();
    else if (state.ui.exclusiveDetailId) html = renderExclusiveDetailModal();
    else if (state.ui.detailId) html = renderDetailModal();
    else if (state.ui.rewardPopup) html = renderRewardPopupModal();
    else if (state.ui.inviteBenefit) html = renderInviteBenefitModal(); /* v4.6.8 · 친구 초대 혜택 안내 팝업 */
    else if (state.ui.homeAddPrompt) html = renderHomeAddPromptModal(); /* v4.6.10 · 홈 화면 추가 안내 팝업 */
    /* v4.6.5 · 소통 게시판 시트(글쓰기 · 상세/댓글) */
    else if (state.board.compose) html = renderBoardComposeModal();
    else if (state.board.detailId) html = renderBoardDetailModal();
    if (modalRenderedHTML !== null && html === modalRenderedHTML) return;
    modalRenderedHTML = html;
    root.innerHTML = html;
    /* v4.6.5 · 소통 게시판 시트: 첫 마운트 뒤 다시 그릴 때는 슬라이드·페이드 애니메이션을 재생하지 않는다 */
    if (state.board) {
      if (state.board.detailId) { state.board.detailMounted = true; state.board.detailAdminShown = isAdminNow(); } else { state.board.detailMounted = false; }
      if (state.board.compose) { state.board.composeMounted = true; state.board.composeAdminShown = isAdminNow(); } else { state.board.composeMounted = false; }
    }
    if (state.ui.eventForm) syncDateInputHints(root);
    var open = !!html;
    root.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('modal-open', open);
    syncModalHistory(open);
  }

  /* ------------------------------------------------------------------ */
  /* 전체 렌더                                                            */
  /* ------------------------------------------------------------------ */

  function renderAppbar() {
    /* v4.5.8 · 홈 외 5개 탭 오른쪽 작은 알약(🎟️ 초대 N / 로그인) — 세션 확인 전에는 빈 자리(폭 고정) */
    renderAppbarAuth();
    var stamp = $('#dataStamp');
    if (!stamp) return;
    if (state.loading) { stamp.textContent = '데이터 불러오는 중…'; return; }
    if (state.postingsError) { stamp.textContent = '데이터를 불러오지 못했어요'; return; }
    if (state.meta && state.meta.generatedAt) {
      var k = kstInfo(toDate(state.meta.generatedAt) || new Date());
      stamp.textContent = (state.meta.sample ? '샘플 데이터 · ' : '업데이트 ') + pad2(k.m) + '/' + pad2(k.d) + ' ' + pad2(k.hh) + ':' + pad2(k.mm);
      return;
    }
    stamp.textContent = fmtNum(state.postings.length) + '건 불러옴';
  }

  function renderTabbar() {
    var root = $('#tabbar');
    if (!root) return;
    root.innerHTML = TABS.map(function (t) {
      var active = state.tab === t.id;
      var badge = '';
      if (t.id === 'scraps' && state.scraps.length) badge = '<span class="tab-badge">' + state.scraps.length + '</span>';
      if (t.id === 'calendar' && state.events.length) badge = '<span class="tab-badge">' + state.events.length + '</span>';
      return '<button type="button" class="tab' + (active ? ' is-active' : '') + '" data-action="nav-tab" data-tab="' + t.id + '"' + (active ? ' aria-current="page"' : '') + '>'
        + '<span class="tab-ico" aria-hidden="true">' + t.icon + '</span>' + badge + '<span class="tab-label">' + t.label + '</span></button>';
    }).join('');
  }

  function renderView() {
    var view = $('#view');
    if (!view) return;

    /* v4.4.6 · 홈 탭은 데이터 로딩 중에도 바로 그린다 (건수는 865건 기본값 → 로드 후 실제 건수) */
    if (state.tab === 'home') {
      view.innerHTML = renderHomeTab();
      return;
    }

    if (state.loading && !state.loaded && !state.postings.length && !state.postingsError && state.tab !== 'board') {
      view.innerHTML = '<div class="boot"><div class="sk sk-title"></div><div class="sk sk-card"></div><div class="sk sk-card"></div></div>';
      return;
    }

    if (state.tab === 'board') view.innerHTML = renderBoardTab();
    else if (state.tab === 'scraps') view.innerHTML = renderScrapsTab();
    else if (state.tab === 'recommend') view.innerHTML = renderRecommend();
    else if (state.tab === 'postings') {
      view.innerHTML = renderPostingsTab();
      if (!state.postingsError) updatePostingsResults();
    }
    else if (state.tab === 'calendar') view.innerHTML = renderCalendarTab();
    else {
      /* v4.3 · 관리자 전용 1장 통계 화면(설정 탭 안에서 전환) */
      if (state.ui.statsOpen && state.tab === 'settings' && isAdminNow()) view.innerHTML = renderAdminStatsView();
      else view.innerHTML = renderSettingsTab();
      renderSchoolResults();
      renderDongResults();
    }
  }

  function render() {
    /* v4.4.6 · 홈 탭에서는 상단 앱바를 숨기고 홈 배경(연블루→화이트)을 쓴다 */
    if (document.body) document.body.classList.toggle('tab-home', state.tab === 'home');
    renderAppbar();
    renderView();
    renderTabbar();
    renderModal();
  }

  function switchTab(tab) {
    if (['home', 'scraps', 'recommend', 'postings', 'calendar', 'board', 'settings'].indexOf(tab) === -1) return;
    var prevTabForUsage = state.tab;
    state.tab = tab;
    if (prevTabForUsage !== tab) {
      try { usageOnTabChange(prevTabForUsage); } catch (e) {}
    }
    state.ui.detailId = null;
    state.ui.detailAdd = false;
    state.ui.detailDraft = null;
    state.ui.eventForm = null;
    state.ui.confirm = null;
    state.ui.draftHelper = null;
    state.ui.watchlinksOpen = false;
    state.ui.icsGuide = false;
    state.ui.icsPreview = null;
    state.ui.statsOpen = false;
    state.ui.errorReport = null;
    state.ui.postingReport = null;
    state.ui.resultDates = null;
    state.ui.loginPrompt = null;
    state.ui.inviteHelp = false;
    state.ui.inviteLock = null;
    state.ui.rewardPopup = null;
    state.ui.inviteBenefit = false;
    state.ui.homeAddPrompt = null;
    state.ui.calMenuOpen = false;
    state.ui.timetableWide = false;
    state.ui.recShowAll = false;
    state.ui.postingsHint = null;
    state.ui.exclusiveDetailId = null; /* v4.6.11 */
    state.ui.exclusiveApply = null;
    /* v4.6.5 · 소통 탭을 벗어나면 게시판 시트를 닫는다(필터는 유지) */
    if (state.board) {
      state.board.compose = null;
      state.board.detailId = null;
      state.board.detailPost = null;
      state.board.detailComments = [];
      state.board.detailLoaded = false;
      state.board.detailLoading = false;
      state.board.detailError = '';
      state.board.commentText = '';
      state.board.commentError = '';
      state.board.commentSending = false;
      state.board.deleteBusy = '';
      state.board.deleteError = '';
    }
    installState.guideOpen = false;
    render();
    try { window.scrollTo(0, 0); } catch (e) {}
    /* v4.6.10 · '저장'·'내 캘린더' 탭 진입 시 홈 화면 추가 안내 팝업 (다른 모달과 겹치지 않게) */
    if (tab === 'scraps' || tab === 'calendar') {
      homeAddPromptTries = 0;
      maybeShowHomeAddPrompt();
    } else {
      clearHomeAddPromptTimer();
    }
    if (tab === 'board') onBoardEnter();
  }

  /* ------------------------------------------------------------------ */
  /* 일정 폼 동기화 / 검증                                                 */
  /* ------------------------------------------------------------------ */

  function readEventFormDom(prefix) {
    var g = function (name) {
      var el = document.getElementById(prefix + '-' + name);
      return el ? el.value : '';
    };
    return {
      day: g('day'),
      start: g('start'),
      end: g('end'),
      school: g('school'),
      subject: g('subject'),
      note: g('note'),
      singleDate: g('singleDate'),
      startDate: g('startDate'),
      endDate: g('endDate'),
      skipDatesText: g('skipDates')
    };
  }

  function applyEfDomToForm(f, d) {
    if (!f || !d) return;
    f.start = d.start; f.end = d.end; f.school = d.school; f.subject = d.subject; f.note = d.note;
    f.singleDate = d.singleDate || '';
    f.startDate = d.startDate || '';
    f.endDate = d.endDate || '';
    f.skipDatesText = d.skipDatesText || '';
    f.vacationPeriods = (d.vacationPeriods || []).map(function (p) { return { start: p.start || '', end: p.end || '' }; });
    f.vacationSchedules = (d.vacationSchedules || []).map(function (s) { return { day: String(s.day || ''), start: s.start || '', end: s.end || '' }; });
  }

  function afterEfRender(f) {
    if (!f) return;
    syncEfSegUI(f);
    syncEfDayChips(f);
    updateAmpmPreview('ef', f, f.term);
    updateOverlapWarn('ef', f, f.id);
  }

  function validateEventDraft(d) {
    if (!d.day) return '요일을 선택해 주세요.';
    if (parseTimeToMin(d.start) === null || parseTimeToMin(d.end) === null) return '시작·종료 시간을 입력해 주세요.';
    if (parseTimeToMin(d.end) <= parseTimeToMin(d.start)) return '종료 시간은 시작 시간보다 늦어야 해요.';
    if (!String(d.school || '').trim()) return '학교명을 입력해 주세요.';
    return null;
  }

  function updateAmpmPreview(prefix, d, term) {
    var box = document.getElementById(prefix + '-ampm');
    if (!box) return;
    var s = parseTimeToMin(d.start), e = parseTimeToMin(d.end);
    if (s === null || e === null || e <= s) {
      box.className = 'ampm-preview none';
      box.textContent = '시간을 올바르게 입력해 주세요';
      return;
    }
    var am = s < 720;
    box.className = 'ampm-preview ' + (am ? 'am' : 'pm');
    var termTxt = term ? (' · ' + (term === 'vacation' ? '방학중' : '학기중')) : '';
    box.textContent = (am ? '오전 수업' : '오후 수업') + ' · ' + d.start + ' ~ ' + d.end + (am && e > 720 ? ' (12시 이후 종료)' : '') + termTxt;
  }

  function updateOverlapWarn(prefix, d, excludeId) {
    var box = document.getElementById(prefix + '-overlap');
    if (!box) return;
    if (!d || parseTimeToMin(d.start) === null || parseTimeToMin(d.end) === null || parseTimeToMin(d.end) <= parseTimeToMin(d.start)) {
      box.hidden = true;
      return;
    }
    var kind = d.kind === 'single' ? 'single' : 'recurring';
    var rules = [];
    if (kind === 'single') {
      if (!isValidYmd(d.singleDate)) { box.hidden = true; return; }
      rules.push({ kind: 'single', day: dowOfYmd(d.singleDate), singleDate: d.singleDate, start: d.start, end: d.end, school: d.school || '', term: d.term || 'semester' });
    } else {
      var dayList = Array.isArray(d.days) && d.days.length ? d.days : (d.day ? [Number(d.day)] : []);
      dayList.forEach(function (day) {
        if (!(day >= 1 && day <= 7)) return;
        rules.push({
          kind: 'recurring', day: day, start: d.start, end: d.end, school: d.school || '', term: d.term || 'semester',
          startDate: d.startDate || '', endDate: d.endDate || '', skipDates: d.skipDates || [],
          vacationPeriods: d.vacationPeriods || [], vacationSchedules: d.vacationSchedules || []
        });
      });
    }
    if (!rules.length) { box.hidden = true; return; }
    var buf = state.settings.travelBuffer;
    var hits = findConflicts(rules, state.events, buf, excludeId);
    if (!hits.length) { box.hidden = true; return; }
    var h = hits[0];
    var ev = h.event;
    var extra = hits.length > 1 ? ' 외 ' + (hits.length - 1) + '건' : '';
    var when = h.ymd ? fmtYmdMdDow(h.ymd) : (DAY_NAMES[ev.day] + '요일');
    var evTime = h.bOcc ? (h.bOcc.start + '~' + h.bOcc.end) : (ev.start + '~' + ev.end);
    var bufTxt = h.sameSchool ? '같은 학교 수업 · 이동 0분' : ('이동 ' + buf + '분 포함');
    box.hidden = false;
    box.innerHTML = ICON.alert + '<span>시간 겹침: ' + esc(when) + ' ' + esc(evTime)
      + ' <b>' + esc(ev.school || '내 수업') + '</b>' + extra + ' 수업과 실제 시간이 겹쳐요. (' + esc(bufTxt) + ')</span>';
  }

  function syncEfSegUI(f) {
    if (!f) return;
    var s = parseTimeToMin(f.start);
    var am = s === null ? true : s < 720;
    $all('[data-action="ef-ampm"]').forEach(function (b) {
      var on = (b.getAttribute('data-ampm') === 'am') === am;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var term = f.term === 'vacation' ? 'vacation' : 'semester';
    $all('[data-action="ef-term"]').forEach(function (b) {
      var on = b.getAttribute('data-term') === term;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var kind = f.kind === 'single' ? 'single' : 'recurring';
    $all('[data-action="ef-kind"]').forEach(function (b) {
      var on = b.getAttribute('data-kind') === kind;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function syncEfDayChips(f) {
    if (!f) return;
    var days = Array.isArray(f.days) ? f.days : [];
    $all('[data-action="ef-day"]').forEach(function (b) {
      var d = Number(b.getAttribute('data-day'));
      var on = days.indexOf(d) !== -1;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function readEfDom() {
    var d = readEventFormDom('ef');
    d.vacationPeriods = [];
    $all('#ef-vacation-periods .ef-vp-row').forEach(function (row) {
      var s = row.querySelector('[data-vp="start"]'), e = row.querySelector('[data-vp="end"]');
      d.vacationPeriods.push({ start: s ? s.value : '', end: e ? e.value : '' });
    });
    d.vacationSchedules = [];
    $all('#ef-vacation-schedules .ef-vs-row').forEach(function (row) {
      var dayEl = row.querySelector('[data-vs="day"]'), sEl = row.querySelector('[data-vs="start"]'), eEl = row.querySelector('[data-vs="end"]');
      d.vacationSchedules.push({ day: dayEl ? dayEl.value : '', start: sEl ? sEl.value : '', end: eEl ? eEl.value : '' });
    });
    return d;
  }

  function applyEfAmpm(want) {
    var f = state.ui.eventForm;
    if (!f) return;
    var s = parseTimeToMin(f.start), e = parseTimeToMin(f.end);
    if (s === null || e === null || e <= s) {
      f.start = want === 'am' ? '09:00' : '13:00';
      f.end = want === 'am' ? '10:00' : '14:00';
    } else {
      var curAm = s < 720;
      var targetAm = want === 'am';
      if (curAm !== targetAm) {
        var delta = targetAm ? -720 : 720;
        var ns = s + delta, ne = e + delta;
        if (ns >= 0 && ns <= 1439) {
          if (ne > 1439) ne = 1439;
          if (ne <= ns) ne = Math.min(1439, ns + 60);
          f.start = minToHHMM(ns);
          f.end = minToHHMM(ne);
        }
      }
    }
    var st = document.getElementById('ef-start'), en = document.getElementById('ef-end');
    if (st) st.value = f.start;
    if (en) en.value = f.end;
    syncEfSegUI(f);
    updateAmpmPreview('ef', f, f.term);
    updateOverlapWarn('ef', f, f.id);
  }

  function syncDateInputHints(root) {
    $all('.date-input-wrap', root || document).forEach(function (wrap) {
      var inp = wrap.querySelector('input[type="date"]');
      if (!inp) return;
      var has = !!inp.value;
      wrap.classList.toggle('has-value', has);
      inp.classList.toggle('is-empty', !has);
    });
  }

  function syncFormStateFromDom(prefix) {
    if (prefix === 'ef' && state.ui.eventForm) {
      var f = state.ui.eventForm;
      applyEfDomToForm(f, readEfDom());
      syncEfSegUI(f);
      updateAmpmPreview('ef', f, f.term);
      updateOverlapWarn('ef', f, f.id);
      syncDateInputHints();
      return;
    }
    var d = readEventFormDom(prefix);
    if (prefix === 'df' && state.ui.detailDraft) {
      state.ui.detailDraft.day = d.day;
      state.ui.detailDraft.start = d.start;
      state.ui.detailDraft.end = d.end;
      state.ui.detailDraft.school = d.school;
      state.ui.detailDraft.subject = d.subject;
      state.ui.detailDraft.note = d.note;
    }
    updateAmpmPreview(prefix, d);
    updateOverlapWarn(prefix, d, null);
  }

  /* ------------------------------------------------------------------ */
  /* 동작: 상세 / 캘린더                                                   */
  /* ------------------------------------------------------------------ */

  function openDetail(id) {
    if (!getPosting(id)) return;
    if (state.ui.postingsHint) { state.ui.postingsHint = null; if (state.tab === 'postings') renderView(); }
    state.ui.detailId = id;
    state.ui.detailAdd = false;
    state.ui.detailDraft = null;
    state.ui.detailNoticeOpen = false;
    state.ui.appCheck = newAppCheckState(id);
    state.ui.confirm = null;
    state.ui.eventForm = null;
    renderModal();
  }

  function openDetailAdd() {
    var p = getPosting(state.ui.detailId);
    if (!p) return;
    state.ui.detailDraft = detailDraftFromPosting(p, 0);
    state.ui.detailAdd = true;
    renderModal();
    var d = state.ui.detailDraft;
    updateAmpmPreview('df', d);
    updateOverlapWarn('df', d, null);
  }

  function onDetailPreset(idx) {
    var p = getPosting(state.ui.detailId);
    if (!p) return;
    var d = readEventFormDom('df');
    state.ui.detailDraft = {
      preset: idx,
      day: d.day, start: d.start, end: d.end, school: d.school, subject: d.subject, note: d.note
    };
    var scheds = displaySchedulesFor(p);
    var s = scheds[idx];
    if (s) {
      state.ui.detailDraft.day = (s.day !== null && s.day !== undefined) ? String(s.day) : '';
      state.ui.detailDraft.start = s.start || '09:00';
      state.ui.detailDraft.end = s.end || '10:00';
    }
    renderModal();
    updateAmpmPreview('df', state.ui.detailDraft);
    updateOverlapWarn('df', state.ui.detailDraft, null);
  }

  function onDetailAddSave() {
    var p = getPosting(state.ui.detailId);
    if (!p) return;
    var d = readEventFormDom('df');
    var err = validateEventDraft(d);
    var errBox = $('#df-error');
    if (err) {
      if (errBox) { errBox.hidden = false; errBox.textContent = err; }
      return;
    }
    var day = Number(d.day);
    var ev = {
      id: newId('ev'),
      kind: 'recurring',
      day: day,
      start: d.start,
      end: d.end,
      singleDate: '',
      startDate: isValidYmd(p.workStart) ? p.workStart : '',
      endDate: isValidYmd(p.workEnd) ? p.workEnd : '',
      skipDates: [],
      vacationPeriods: [],
      vacationSchedules: [],
      school: d.school.trim(),
      subject: d.subject.trim(),
      note: d.note.trim(),
      postingId: p.id,
      lat: isFiniteNum(p.lat) ? p.lat : null,
      lng: isFiniteNum(p.lng) ? p.lng : null,
      term: 'semester',
      createdAt: new Date().toISOString()
    };
    var hits = findConflicts([ev], state.events, state.settings.travelBuffer, null);
    state.events.push(ev);
    saveEvents();
    state.ui.detailAdd = false;
    state.ui.detailDraft = null;
    renderView();
    renderTabbar();
    renderModal();
    toast(hits.length ? '내 캘린더에 추가했어요 — 시간 겹침이 있어요' : '내 캘린더에 추가했어요', hits.length ? 'warn' : 'ok');
  }

  function openEventFormForAdd() {
    state.ui.detailId = null;
    state.ui.detailAdd = false;
    state.ui.efMoreOpen = false; /* v4.4.3 · 새 수업 추가 화면은 항상 필수 항목만(세부 설정 접힘) */
    state.ui.eventForm = {
      id: null, postingId: null, kind: 'recurring', evType: 'class', days: [], day: '', start: '09:00', end: '10:00', term: 'semester',
      singleDate: '', startDate: '', endDate: '', skipDatesText: '', vacationPeriods: [], vacationSchedules: [], extraDates: [],
      school: '', subject: '', note: '', lat: null, lng: null, autoText: '', parseNote: ''
    };
    renderModal();
    afterEfRender(state.ui.eventForm);
  }

  function openEventFormForEdit(id) {
    var ev = getEvent(id);
    if (!ev) return;
    state.ui.detailId = null;
    state.ui.efMoreOpen = false; /* v4.4.3 · 수업 수정 화면도 필수 항목만(세부 설정 접힘)으로 시작 */
    var kind = eventKind(ev);
    state.ui.eventForm = {
      id: ev.id, postingId: ev.postingId || null, kind: kind,
      evType: (ev.evType === 'interview' || ev.evType === 'announce') ? ev.evType : 'class',
      days: kind === 'single' ? [] : [ev.day], day: String(ev.day), start: ev.start, end: ev.end,
      term: ev.term === 'vacation' ? 'vacation' : 'semester',
      singleDate: ev.singleDate || '',
      startDate: ev.startDate || '', endDate: ev.endDate || '',
      skipDatesText: (ev.skipDates || []).join(', '),
      vacationPeriods: (ev.vacationPeriods || []).map(function (p) { return { start: p.start, end: p.end }; }),
      vacationSchedules: (ev.vacationSchedules || []).map(function (s) { return { day: String(s.day), start: s.start, end: s.end }; }),
      extraDates: [],
      school: ev.school, subject: ev.subject, note: ev.note, lat: ev.lat, lng: ev.lng, autoText: '', parseNote: ''
    };
    renderModal();
    afterEfRender(state.ui.eventForm);
  }

  /* v4.3 · 일정 종류(수업/면접/합격자 발표) 전환 */
  function onEfEvType(type) {
    var f = state.ui.eventForm;
    if (!f) return;
    var next = (type === 'interview' || type === 'announce') ? type : 'class';
    var cur = (f.evType === 'interview' || f.evType === 'announce') ? f.evType : 'class';
    if (next === cur) return;
    applyEfDomToForm(f, readEfDom());
    f.evType = next;
    if (next !== 'class') {
      f.kind = 'single';
      f.start = ''; f.end = '';
      var defSub = next === 'interview' ? '면접' : '합격자 발표';
      if (!String(f.subject || '').trim() || f.subject === '면접' || f.subject === '합격자 발표') f.subject = defSub;
      if (!isValidYmd(f.singleDate)) f.singleDate = '';
    } else {
      if (!String(f.start || '').trim()) f.start = '09:00';
      if (!String(f.end || '').trim()) f.end = '10:00';
      if (f.subject === '면접' || f.subject === '합격자 발표') f.subject = '';
      f.kind = 'recurring';
    }
    renderModal();
    afterEfRender(f);
  }

  function parseSkipDatesText(text) {
    var parts = String(text || '').split(/[\s,，;；]+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var out = [], bad = [];
    parts.forEach(function (p) {
      var norm = p.replace(/[./]/g, '-');
      var m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(norm);
      if (m) norm = m[1] + '-' + pad2(Number(m[2])) + '-' + pad2(Number(m[3]));
      if (isValidYmd(norm)) { if (out.indexOf(norm) === -1) out.push(norm); }
      else bad.push(p);
    });
    out.sort();
    return { dates: out, bad: bad };
  }

  function onEventSave() {
    var f = state.ui.eventForm;
    if (!f) return;
    applyEfDomToForm(f, readEfDom());
    var errBox = $('#ef-error');
    var evType = (f.evType === 'interview' || f.evType === 'announce') ? f.evType : 'class';
    var kind = evType !== 'class' ? 'single' : (f.kind === 'single' ? 'single' : 'recurring');
    var days = Array.isArray(f.days) ? f.days.slice() : [];
    if (!days.length && f.day) days = [Number(f.day)];
    var daysClean = uniqueSortedNums(days);
    var err = null;
    var singleDates = [];
    var startDate = f.startDate || '', endDate = f.endDate || '';
    var skipDates = [], vperiods = [], vscheds = [];
    var timeEmpty = !String(f.start || '').trim() && !String(f.end || '').trim();

    if (evType !== 'class' && timeEmpty) {
      if (!String(f.school || '').trim()) err = '학교명을 입력해 주세요.';
    } else if (parseTimeToMin(f.start) === null || parseTimeToMin(f.end) === null) err = '시작·종료 시간을 입력해 주세요.';
    else if (parseTimeToMin(f.end) <= parseTimeToMin(f.start)) err = '종료 시간은 시작 시간보다 늦어야 해요.';
    else if (!String(f.school || '').trim()) err = '학교명을 입력해 주세요.';

    if (!err && kind === 'single') {
      var datesRaw = [f.singleDate].concat(Array.isArray(f.extraDates) ? f.extraDates : []);
      datesRaw.forEach(function (y) { if (isValidYmd(y) && singleDates.indexOf(y) === -1) singleDates.push(y); });
      singleDates.sort();
      if (!singleDates.length) err = evType === 'interview' ? '면접 날짜를 선택해 주세요.' : (evType === 'announce' ? '합격자 발표 날짜를 선택해 주세요.' : '단발 날짜를 선택해 주세요.');
    }
    if (!err && kind === 'recurring') {
      if (!daysClean.length) err = '요일을 하나 이상 선택해 주세요.';
      else if (startDate && !isValidYmd(startDate)) err = '시작일을 날짜로 선택해 주세요.';
      else if (endDate && !isValidYmd(endDate)) err = '종료일을 날짜로 선택해 주세요.';
      else if (startDate && endDate && endDate < startDate) err = '종료일은 시작일보다 늦어야 해요.';
      if (!err) {
        var sp = parseSkipDatesText(f.skipDatesText);
        if (sp.bad.length) err = '휴강일은 2026-12-25 형식으로 입력해 주세요. (' + sp.bad[0] + ')';
        skipDates = sp.dates;
      }
      if (!err) {
        for (var i = 0; i < (f.vacationPeriods || []).length; i++) {
          var p = f.vacationPeriods[i];
          if (!p.start && !p.end) continue;
          if (!isValidYmd(p.start) || !isValidYmd(p.end)) { err = '방학 기간의 시작일·종료일을 모두 선택해 주세요.'; break; }
          if (p.end < p.start) { err = '방학 기간의 종료일은 시작일보다 늦어야 해요.'; break; }
          vperiods.push({ start: p.start, end: p.end });
        }
      }
      if (!err) {
        for (var j = 0; j < (f.vacationSchedules || []).length; j++) {
          var v = f.vacationSchedules[j];
          if (!v.day && !v.start && !v.end) continue;
          var vd = Number(v.day);
          if (!(vd >= 1 && vd <= 7)) { err = '방학 중 수업의 요일을 선택해 주세요.'; break; }
          if (parseTimeToMin(v.start) === null || parseTimeToMin(v.end) === null || parseTimeToMin(v.end) <= parseTimeToMin(v.start)) { err = '방학 중 수업의 시간을 올바르게 입력해 주세요.'; break; }
          vscheds.push({ day: vd, start: v.start, end: v.end });
        }
      }
    }
    if (err) {
      if (errBox) { errBox.hidden = false; errBox.textContent = err; }
      return;
    }

    var term = f.term === 'vacation' ? 'vacation' : 'semester';
    var conflictDays = [];

    function makeEvent(id, day, ymd) {
      var subjectVal = String(f.subject || '').trim();
      if (!subjectVal && evType === 'interview') subjectVal = '면접';
      if (!subjectVal && evType === 'announce') subjectVal = '합격자 발표';
      var allDaySpecial = evType !== 'class' && timeEmpty;
      return {
        id: id, kind: kind, evType: evType, day: day,
        start: allDaySpecial ? '' : f.start, end: allDaySpecial ? '' : f.end,
        singleDate: kind === 'single' ? ymd : '',
        startDate: kind === 'recurring' ? (startDate || '') : '',
        endDate: kind === 'recurring' ? (endDate || '') : '',
        skipDates: kind === 'recurring' ? skipDates.slice() : [],
        vacationPeriods: kind === 'recurring' ? vperiods.map(function (p) { return { start: p.start, end: p.end }; }) : [],
        vacationSchedules: kind === 'recurring' ? vscheds.map(function (s) { return { day: s.day, start: s.start, end: s.end }; }) : [],
        term: term,
        school: f.school.trim(), subject: subjectVal, note: f.note.trim(),
        postingId: f.postingId || null, lat: f.lat, lng: f.lng, createdAt: new Date().toISOString()
      };
    }

    if (f.id) {
      var prev = getEvent(f.id);
      if (prev) {
        var updated = kind === 'single'
          ? makeEvent(prev.id, dowOfYmd(singleDates[0]), singleDates[0])
          : makeEvent(prev.id, daysClean[0], '');
        updated.createdAt = prev.createdAt;
        var hits0 = findConflicts([updated], state.events, state.settings.travelBuffer, f.id);
        if (hits0.length) conflictDays.push(updated.day);
        Object.keys(updated).forEach(function (k) { prev[k] = updated[k]; });
      }
      toast(conflictDays.length ? '수업을 수정했어요 — 시간 겹침이 있어요' : '수업을 수정했어요', conflictDays.length ? 'warn' : 'ok');
    } else {
      var added = 0;
      if (kind === 'single') {
        singleDates.forEach(function (ymd) {
          var ev = makeEvent(newId('ev'), dowOfYmd(ymd), ymd);
          var hits = findConflicts([ev], state.events, state.settings.travelBuffer, null);
          if (hits.length) conflictDays.push(dowOfYmd(ymd));
          state.events.push(ev);
          added++;
        });
      } else {
        daysClean.forEach(function (day) {
          var ev = makeEvent(newId('ev'), day, '');
          var hits = findConflicts([ev], state.events, state.settings.travelBuffer, null);
          if (hits.length) conflictDays.push(day);
          state.events.push(ev);
          added++;
        });
      }
      var baseMsg;
      if (kind === 'single') {
        baseMsg = added === 1 ? ('단발 일정을 추가했어요 (' + fmtYmdMdDow(singleDates[0]) + ')')
          : ('단발 일정 ' + added + '개를 추가했어요 (' + singleDates.map(fmtYmdMdDow).join(', ') + ')');
      } else {
        baseMsg = added === 1 ? '수업을 추가했어요'
          : (added + '개 수업을 추가했어요 (' + daysClean.map(function (x) { return DAY_NAMES[x]; }).join('·') + ')');
      }
      toast(conflictDays.length ? baseMsg + ' — 시간 겹침이 있어요' : baseMsg, conflictDays.length ? 'warn' : 'ok');
    }
    saveEvents();
    state.ui.eventForm = null;
    renderView();
    renderTabbar();
    renderModal();
  }

  function onEventDelete() {
    var f = state.ui.eventForm;
    if (!f || !f.id) return;
    var ev = getEvent(f.id);
    if (!ev) { state.ui.eventForm = null; renderModal(); return; }
    var whenTxt = ev.kind === 'single' ? (fmtYmdMdDow(ev.singleDate) + ' 단발') : (DAY_NAMES[ev.day] + '요일 ' + ev.start + '~' + ev.end);
    state.ui.confirm = {
      title: '수업 삭제',
      message: whenTxt + ' ' + (ev.school || '수업') + ' 일정을 삭제할까요?\n삭제한 일정은 되돌릴 수 없어요.',
      confirmLabel: '삭제',
      tone: 'danger',
      onConfirm: function () {
        state.events = state.events.filter(function (e) { return e.id !== ev.id; });
        saveEvents();
        state.ui.eventForm = null;
        toast('수업을 삭제했어요');
      }
    };
    renderModal();
  }

  function closeModal() {
    state.ui.confirm = null;
    state.ui.eventForm = null;
    /* v4.6.11 · 수업모아 단독 의뢰 모달 먼저 닫기 */
    if (state.ui.exclusiveApply) { closeExclusiveApply(); return; }
    if (state.ui.exclusiveDetailId) { state.ui.exclusiveDetailId = null; renderModal(); return; }
    if (state.ui.icsPreview) { state.ui.icsPreview = null; renderModal(); return; }
    if (state.ui.icsGuide) { state.ui.icsGuide = false; renderModal(); return; }
    if (state.ui.detailAdd) { state.ui.detailAdd = false; state.ui.detailDraft = null; renderModal(); return; }
    state.ui.detailId = null;
    state.ui.detailDraft = null;
    state.ui.appCheck = null;
    renderModal();
    if (state.ui.scrapsDirty) {
      state.ui.scrapsDirty = false;
      if (state.tab === 'scraps') refreshViewPreservingPosition();
    }
  }

  /* ------------------------------------------------------------------ */
  /* .ics (RFC 5545) 생성                                                 */
  /* ------------------------------------------------------------------ */

  function icsEscape(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  /* RFC 5545 75옥텟 줄바꿈(폴딩) — UTF-8 바이트 기준, 이어지는 줄은 공백으로 시작 */
  function icsFold(line) {
    var s = String(line);
    var bytes = 0;
    for (var i = 0; i < s.length; i++) {
      var code = s.charCodeAt(i);
      if (code < 128) bytes += 1;
      else if (code < 2048) bytes += 2;
      else if (code >= 0xD800 && code <= 0xDBFF) { bytes += 4; i++; }
      else bytes += 3;
    }
    if (bytes <= 75) return s;

    var out = [];
    var cur = '';
    var curBytes = 0;
    var limit = 75;
    for (var j = 0; j < s.length; j++) {
      var ch = s.charAt(j);
      var c = s.charCodeAt(j);
      var chBytes;
      if (c < 128) chBytes = 1;
      else if (c < 2048) chBytes = 2;
      else if (c >= 0xD800 && c <= 0xDBFF) { chBytes = 4; ch = s.substr(j, 2); j++; }
      else chBytes = 3;
      if (curBytes + chBytes > limit) {
        out.push(cur);
        cur = ' ' + ch;
        curBytes = 1 + chBytes;
      } else {
        cur += ch;
        curBytes += chBytes;
      }
    }
    if (cur) out.push(cur);
    return out.join('\r\n');
  }

  function nextOccurrenceYmdFrom(day, fromYmd) {
    var base = isValidYmd(fromYmd) ? fromYmd : kstInfo(new Date()).ymd;
    var baseDow = dowOfYmd(base);
    if (!baseDow || !(day >= 1 && day <= 7)) return null;
    var delta = (Number(day) - baseDow + 7) % 7;
    var ymd = addDaysYmd(base, delta);
    var d = ymd.split('-');
    return { y: Number(d[0]), m: Number(d[1]), d: Number(d[2]), ymd: ymd };
  }

  function buildIcs() {
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Afterschool PWA//Class Schedule//KO',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape('내 수업 시간표'),
      'X-WR-TIMEZONE:Asia/Seoul',
      'BEGIN:VTIMEZONE',
      'TZID:Asia/Seoul',
      'BEGIN:STANDARD',
      'DTSTART:19700101T000000',
      'TZOFFSETFROM:+0900',
      'TZOFFSETTO:+0900',
      'TZNAME:KST',
      'END:STANDARD',
      'END:VTIMEZONE'
    ];
    var todayYmd = kstInfo(new Date()).ymd;

    sortedEvents().forEach(function (ev) {
      var kind = eventKind(ev);
      var evType = (ev.evType === 'interview' || ev.evType === 'announce') ? ev.evType : 'class';
      var allDaySpecial = evType !== 'class' && (parseTimeToMin(ev.start) === null || parseTimeToMin(ev.end) === null);
      var ampm = allDaySpecial ? '종일' : (ampmOf(ev.start) === 'am' ? '오전' : '오후');
      var vacFlag = ev.term === 'vacation' && evType === 'class';
      var summary = evType === 'class'
        ? ('[' + ampm + (vacFlag ? '·방학' : '') + '] ' + (ev.school || '수업') + (ev.subject ? ' - ' + ev.subject : ''))
        : ('[' + (evType === 'interview' ? '면접' : '합격자 발표') + '] ' + (ev.school || '학교'));
      var desc = [];
      if (evType !== 'class') desc.push('종류: ' + (evType === 'interview' ? '면접' : '합격자 발표'));
      if (kind === 'single') desc.push('일정: 단발');
      if (vacFlag) desc.push('학기: 방학중');
      if (ev.subject) desc.push('과목: ' + ev.subject);
      if (ev.note) desc.push('메모: ' + ev.note);
      desc.push('등록: 수업모아');

      if (kind === 'single') {
        if (!isValidYmd(ev.singleDate)) return;
        var ymdC = compactYmd(ev.singleDate);
        lines.push('BEGIN:VEVENT');
        lines.push('UID:' + ev.id + '@afterschool-pwa');
        lines.push(evType !== 'class' ? ('X-AFTERSCHOOL-EVTYPE:' + evType.toUpperCase()) : 'X-AFTERSCHOOL-KIND:SINGLE');
        lines.push('DTSTAMP:' + stamp);
        if (allDaySpecial) {
          lines.push('DTSTART;VALUE=DATE:' + ymdC);
          lines.push('DTEND;VALUE=DATE:' + compactYmd(addDaysYmd(ev.singleDate, 1)));
        } else {
          lines.push('DTSTART;TZID=Asia/Seoul:' + ymdC + 'T' + String(ev.start).replace(':', '') + '00');
          lines.push('DTEND;TZID=Asia/Seoul:' + ymdC + 'T' + String(ev.end).replace(':', '') + '00');
        }
        lines.push('SUMMARY:' + icsEscape(summary));
        if (ev.school) lines.push('LOCATION:' + icsEscape(ev.school));
        lines.push('DESCRIPTION:' + icsEscape(desc.join('\n')));
        lines.push('END:VEVENT');
        return;
      }

      if (ev.endDate && ev.endDate < todayYmd) return;
      var fromYmd = (ev.startDate && ev.startDate > todayYmd) ? ev.startDate : todayYmd;
      var occ = nextOccurrenceYmdFrom(ev.day, fromYmd);
      if (!occ) return;
      if (ev.endDate && occ.ymd > ev.endDate) return;
      var ymdR = compactYmd(occ.ymd);
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + ev.id + '@afterschool-pwa');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;TZID=Asia/Seoul:' + ymdR + 'T' + String(ev.start).replace(':', '') + '00');
      lines.push('DTEND;TZID=Asia/Seoul:' + ymdR + 'T' + String(ev.end).replace(':', '') + '00');
      var rrule = 'RRULE:FREQ=WEEKLY;BYDAY=' + BYDAY[ev.day];
      if (ev.endDate) rrule += ';UNTIL=' + compactYmd(ev.endDate) + 'T235959Z';
      lines.push(rrule);
      var skips = (ev.skipDates || []).filter(function (d) { return isValidYmd(d); }).slice().sort();
      if (skips.length) lines.push('EXDATE;VALUE=DATE:' + skips.map(compactYmd).join(','));
      lines.push('SUMMARY:' + icsEscape(summary));
      if (ev.school) lines.push('LOCATION:' + icsEscape(ev.school));
      lines.push('DESCRIPTION:' + icsEscape(desc.join('\n')));
      lines.push('END:VEVENT');
    });

    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  function onExportIcs() {
    if (!state.events.length) { toast('내보낼 일정이 없어요. 먼저 수업을 추가해 주세요.', 'error'); return; }
    var ics = buildIcs();
    downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), 'my-schedule.ics');
    // 웹앱은 OS 홈화면 위젯을 직접 띄울 수 없으므로, 받은 .ics를 캘린더 앱에 추가하면 위젯으로 보인다는 1줄 안내만 띄운다.
    toast('삼성·아이폰·구글 달력에 넣으면 홈화면 달력 위젯으로 바로 보여요', 'ok', 4200);
  }

  /* v4.1 · navigator.share 지원 기기에서 .ics 파일 공유하기 (미지원 시 파일 다운로드 폴백) */
  function onShareIcs() {
    if (!state.events.length) { toast('공유할 일정이 없어요. 먼저 수업을 추가해 주세요.', 'error'); return; }
    var ics = buildIcs();
    var filename = 'my-schedule.ics';
    var fallback = function () {
      downloadBlob(new Blob([ics], { type: 'text/calendar;charset=utf-8' }), filename);
      toast('공유를 지원하지 않는 기기라 파일로 내려받았어요', 'ok', 3200);
    };
    try {
      if (typeof navigator === 'undefined' || typeof navigator.share !== 'function') { fallback(); return; }
      var file = null;
      try { file = new File([ics], filename, { type: 'text/calendar' }); } catch (e) { file = null; }
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        navigator.share({ files: [file], title: '내 수업 시간표' }).then(function () {
          toast('일정을 공유했어요', 'ok');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          fallback();
        });
      } else {
        navigator.share({ title: '내 수업 시간표', text: ics }).then(function () {
          toast('일정 내용을 공유했어요', 'ok');
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          fallback();
        });
      }
    } catch (e) { fallback(); }
  }

  /* ------------------------------------------------------------------ */
  /* .ics 불러오기 (순수 프론트 파서 · v4.1 개편)                            */
  /* ------------------------------------------------------------------ */

  function unfoldIcsLines(text) {
    var raw = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
    var lines = raw.split('\n');
    var out = [];
    lines.forEach(function (line) {
      if (/^[ \t]/.test(line) && out.length) out[out.length - 1] += line.slice(1);
      else out.push(line);
    });
    return out;
  }

  function unescapeIcsText(v) {
    return String(v === null || v === undefined ? '' : v)
      .replace(/\\n/gi, '\n')
      .replace(/\\,/g, ',')
      .replace(/\\;/g, ';')
      .replace(/\\\\/g, '\\');
  }

  function parseIcsDateValue(val, params) {
    var s = String(val || '').trim();
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/.exec(s);
    if (!m) return null;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    var hh = m[4] !== undefined ? Number(m[4]) : null;
    var mi = m[5] !== undefined ? Number(m[5]) : 0;
    var isUtc = !!m[7];
    var ymd = m[1] + '-' + m[2] + '-' + m[3];
    if (hh === null) {
      if (!isValidYmd(ymd)) return null;
      return { allDay: true, ymd: ymd, dow: dowOfYmd(ymd), start: null };
    }
    if (isUtc) {
      var dt = new Date(Date.UTC(y, mo - 1, d, hh, mi, 0));
      var k = kstInfo(dt);
      return { allDay: false, ymd: k.ymd, dow: k.dow, start: pad2(k.hh) + ':' + pad2(k.mm) };
    }
    if (!isValidYmd(ymd)) return null;
    var dow = dowOfYmd(ymd);
    return { allDay: false, ymd: ymd, dow: dow, start: pad2(hh) + ':' + pad2(mi) };
  }

  /* 학교명·장소 정제: '도현초등학교 가사실 (4층)' → school '도현초등학교', place '가사실 (4층)' */
  function splitSchoolAndPlace(raw) {
    var s = String(raw || '').replace(/\s+/g, ' ').trim();
    if (!s) return { school: '', place: '' };
    var m = /([가-힣A-Za-z0-9]+(?:초등학교|중학교|고등학교|유치원|특수학교|초교))/.exec(s);
    if (!m) {
      var m2 = /^([가-힣A-Za-z0-9]{2,12}(?:초|중|고))(?=$|[\s,·/|(\-])/.exec(s);
      if (m2) m = m2;
    }
    if (!m) return { school: '', place: s };
    var school = m[1];
    var rest = (s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length)).trim();
    rest = rest.replace(/^[\s,·/|:\-]+|[\s,·/|:\-]+$/g, '').replace(/\(\s*\)/g, '').trim();
    return { school: school, place: rest };
  }

  function parseRRuleValue(v) {
    var out = {};
    String(v || '').split(';').forEach(function (part) {
      var i = part.indexOf('=');
      if (i < 0) return;
      out[part.slice(0, i).trim().toUpperCase()] = part.slice(i + 1).trim();
    });
    return out;
  }
  function icsUntilToYmd(v) {
    var m = /^(\d{4})(\d{2})(\d{2})/.exec(String(v || '').trim());
    if (!m) return '';
    var ymd = m[1] + '-' + m[2] + '-' + m[3];
    return isValidYmd(ymd) ? ymd : '';
  }
  function icsExdateToYmd(v) {
    var s = String(v || '').trim();
    var m = /^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?)?(Z)?$/.exec(s);
    if (!m) return '';
    if (m[4] !== undefined) {
      if (m[7]) {
        var dt = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]), Number(m[4]), Number(m[5]), 0));
        return kstInfo(dt).ymd;
      }
      return m[1] + '-' + m[2] + '-' + m[3];
    }
    var ymd = m[1] + '-' + m[2] + '-' + m[3];
    return isValidYmd(ymd) ? ymd : '';
  }
  function computeCountEndDate(startYmd, days, count) {
    if (!(count > 0) || !isValidYmd(startYmd) || !days.length) return '';
    var seen = 0;
    var cur = startYmd;
    for (var i = 0; i < 3660; i++) {
      if (days.indexOf(dowOfYmd(cur)) !== -1) {
        seen++;
        if (seen >= count) return cur;
      }
      cur = addDaysYmd(cur, 1);
    }
    return '';
  }

  function parseIcsEvents(text) {
    var lines = unfoldIcsLines(text);
    var rawEvents = [];
    var cur = null;
    lines.forEach(function (line) {
      var up = line.trim().toUpperCase();
      if (up === 'BEGIN:VEVENT') { cur = { EXDATE: [] }; return; }
      if (up === 'END:VEVENT') { if (cur) rawEvents.push(cur); cur = null; return; }
      if (!cur) return;
      var idx = line.indexOf(':');
      if (idx < 0) return;
      var left = line.slice(0, idx);
      var value = line.slice(idx + 1);
      var name = left.split(';')[0].toUpperCase();
      if (name === 'EXDATE') { cur.EXDATE.push({ value: value, params: left }); return; }
      if (!cur[name]) cur[name] = { value: value, params: left };
    });
    var timed = [];
    var allDay = [];
    rawEvents.forEach(function (ev) {
      var dts = ev.DTSTART ? parseIcsDateValue(ev.DTSTART.value, ev.DTSTART.params) : null;
      if (!dts) return;
      var summaryRaw = unescapeIcsText(ev.SUMMARY ? ev.SUMMARY.value : '');
      var locationRaw = unescapeIcsText(ev.LOCATION ? ev.LOCATION.value : '').trim();
      var description = unescapeIcsText(ev.DESCRIPTION ? ev.DESCRIPTION.value : '');
      var summary = summaryRaw.replace(/^\s*(?:\[[^\]]*\]\s*)+/, '').trim();

      /* 종일 일정(DTSTART;VALUE=DATE) → 방학·휴강·행사 후보로 보존 */
      if (dts.allDay) {
        allDay.push({
          ymd: dts.ymd, summary: summary || summaryRaw || '(제목 없음)', rawSummary: summaryRaw,
          location: locationRaw, description: description
        });
        return;
      }
      if (!dts.start) return;
      var dte = ev.DTEND ? parseIcsDateValue(ev.DTEND.value, ev.DTEND.params) : null;
      var start = dts.start;
      var end = (dte && !dte.allDay && dte.start && parseTimeToMin(dte.start) > parseTimeToMin(start))
        ? dte.start : minToHHMM(parseTimeToMin(start) + 60);

      var rrule = ev.RRULE ? parseRRuleValue(ev.RRULE.value) : null;
      var days = [];
      var kind = 'single';
      var startDate = '', endDate = '', skipDates = [];
      if (rrule) {
        kind = 'recurring';
        if (rrule.BYDAY) {
          rrule.BYDAY.split(',').forEach(function (code) {
            var c = code.trim().toUpperCase().replace(/[^A-Z]/g, '').slice(-2);
            if (BYDAY_TO_DAY[c]) days.push(BYDAY_TO_DAY[c]);
          });
        }
        if (!days.length && dts.dow) days = [dts.dow];
        days = uniqueSortedNums(days);
        if (!days.length) return;
        startDate = dts.ymd;
        if (rrule.UNTIL) endDate = icsUntilToYmd(rrule.UNTIL);
        else if (rrule.COUNT) {
          var cnt = parseInt(rrule.COUNT, 10);
          if (cnt > 0) endDate = computeCountEndDate(startDate, days, cnt);
        }
        (ev.EXDATE || []).forEach(function (ex) {
          String(ex.value || '').split(',').forEach(function (tok) {
            var ymd = icsExdateToYmd(tok);
            if (ymd && skipDates.indexOf(ymd) === -1) skipDates.push(ymd);
          });
        });
        skipDates.sort();
      } else {
        days = dts.dow ? [dts.dow] : [];
        if (!days.length) return;
      }
      if (endDate && startDate && endDate < startDate) endDate = startDate;

      var term = /방학/.test(summaryRaw + ' ' + description) ? 'vacation' : 'semester';
      var locSplit = splitSchoolAndPlace(locationRaw);
      var school = locSplit.school;
      var placeNote = locSplit.school ? locSplit.place : '';
      var subject = '';
      var summaryParts = summary.split(/\s+-\s+/);
      if (!school) {
        var sumSplit = splitSchoolAndPlace(summaryParts[0] || summary);
        if (sumSplit.school) {
          school = sumSplit.school;
          if (sumSplit.place && !placeNote) placeNote = sumSplit.place;
        }
        if (!school) school = summaryParts[0] || '';
        if (summaryParts.length > 1) subject = summaryParts.slice(1).join(' - ').trim();
      } else {
        if (summaryParts.length > 1) subject = summaryParts.slice(1).join(' - ').trim();
        else if (summary && summary !== locSplit.school) subject = summary;
      }
      var mSub = /^과목:\s*(.+)$/m.exec(description);
      if (!subject && mSub) subject = mSub[1].trim();
      var notes = [];
      if (placeNote) notes.push('장소: ' + placeNote);
      var mNote = /^메모:\s*(.+)$/m.exec(description);
      if (mNote) notes.push(mNote[1].trim());
      else if (description.trim()) {
        var cleanDesc = description.replace(/^장소:.*$/mg, '').replace(/\s+/g, ' ').trim();
        if (cleanDesc) notes.push(cleanDesc.slice(0, 120));
      }
      if (!school) school = '불러온 수업';
      timed.push({
        kind: kind, day: days[0], days: days, start: start, end: end,
        singleDate: kind === 'single' ? dts.ymd : '',
        startDate: startDate, endDate: endDate, skipDates: skipDates,
        vacationPeriods: [], vacationSchedules: [],
        school: school, subject: subject, note: notes.join(' · '), term: term
      });
    });
    return { timed: timed, allDay: allDay };
  }

  /* 중복 키 — 단발은 날짜별, 정기 수업은 요일/시간/학교 + 기간 고려 */
  function eventDupKey(ev) {
    var sk = normSchoolKey(ev.school) || String(ev.school || '').trim().toLowerCase();
    if (eventKind(ev) === 'single') return ['S', ev.singleDate || '', ev.start, ev.end, sk].join('|');
    return ['R', Number(ev.day), ev.start, ev.end, sk, ev.startDate || '', ev.endDate || ''].join('|');
  }

  function icsTimedToEvent(it, id) {
    return {
      id: id || newId('ev'), kind: it.kind === 'single' ? 'single' : 'recurring',
      day: it.kind === 'single' ? dowOfYmd(it.singleDate) : Number(it.day),
      start: it.start, end: it.end,
      singleDate: it.kind === 'single' ? it.singleDate : '',
      startDate: it.kind === 'recurring' ? (it.startDate || '') : '',
      endDate: it.kind === 'recurring' ? (it.endDate || '') : '',
      skipDates: it.kind === 'recurring' ? (it.skipDates || []).slice() : [],
      vacationPeriods: [], vacationSchedules: [],
      school: it.school, subject: it.subject, note: it.note, term: it.term || 'semester',
      postingId: null, lat: null, lng: null, createdAt: new Date().toISOString()
    };
  }

  function allDayCategory(summary) {
    var s = String(summary || '');
    if (/방학/.test(s)) return 'vacation';
    if (/휴강|휴교|휴원|재량|공휴일|임시공휴일|대체공휴일|휴업/.test(s)) return 'skip';
    return 'todo';
  }

  function buildIcsPreview(parsed) {
    var keys = {};
    state.events.forEach(function (e) { keys[eventDupKey(e)] = true; });
    var timed = parsed.timed.map(function (it) {
      var ev = icsTimedToEvent(it);
      var key = eventDupKey(ev);
      return { item: it, ev: ev, key: key, dup: !!keys[key], checked: !keys[key] };
    });
    var items = (parsed.allDay || []).map(function (a) { return { raw: a, cat: allDayCategory(a.summary) }; });
    var used = {};
    var allday = [];
    items.forEach(function (it, i) {
      if (it.cat !== 'vacation') return;
      if (!/시작|start/i.test(it.raw.summary)) return;
      var labelKey = it.raw.summary.replace(/(시작|종료|끝|날짜|일|start|end)/gi, '').replace(/\s+/g, '');
      for (var j = i + 1; j < items.length; j++) {
        if (used[j] || items[j].cat !== 'vacation') continue;
        if (!/종료|끝|end/i.test(items[j].raw.summary)) continue;
        var k2 = items[j].raw.summary.replace(/(시작|종료|끝|날짜|일|start|end)/gi, '').replace(/\s+/g, '');
        if (labelKey && k2 && labelKey !== k2) continue;
        var st = it.raw.ymd, en = items[j].raw.ymd;
        if (en < st) { var t = st; st = en; en = t; }
        var sp = splitSchoolAndPlace(it.raw.location || '');
        if (!sp.school) sp = splitSchoolAndPlace(it.raw.summary);
        used[i] = true; used[j] = true;
        allday.push({
          cat: 'vacation',
          label: it.raw.summary.replace(/\s*(시작|종료|끝).*$/, '').trim() || it.raw.summary,
          ymd: st, start: st, end: en, school: sp.school, checked: true
        });
        break;
      }
    });
    items.forEach(function (it, i) {
      if (used[i]) return;
      var sp = splitSchoolAndPlace(it.raw.location || '');
      if (!sp.school) sp = splitSchoolAndPlace(it.raw.summary);
      if (it.cat === 'vacation') {
        allday.push({ cat: 'vacation', label: it.raw.summary, ymd: it.raw.ymd, start: it.raw.ymd, end: it.raw.ymd, school: sp.school, checked: true });
      } else if (it.cat === 'skip') {
        allday.push({ cat: 'skip', label: it.raw.summary, ymd: it.raw.ymd, school: sp.school, checked: true });
      } else {
        allday.push({ cat: 'todo', label: it.raw.summary, ymd: it.raw.ymd, school: sp.school, checked: true });
      }
    });
    allday.sort(function (a, b) { return String(a.ymd).localeCompare(String(b.ymd)); });
    return { timed: timed, allDay: allday };
  }

  /* .zip 안의 .ics 추출 — 브라우저 내장 DecompressionStream('deflate-raw') 사용 */
  function readZipEntryText(bytes, method) {
    if (method === 0) return Promise.resolve(new TextDecoder('utf-8').decode(bytes));
    if (method !== 8) return Promise.reject(new Error('unsupported method'));
    if (typeof DecompressionStream === 'undefined') return Promise.reject(new Error('no DecompressionStream'));
    try {
      var ds = new DecompressionStream('deflate-raw');
      var stream = new Blob([bytes]).stream().pipeThrough(ds);
      return new Response(stream).arrayBuffer().then(function (buf) { return new TextDecoder('utf-8').decode(new Uint8Array(buf)); });
    } catch (e) { return Promise.reject(e); }
  }

  function extractIcsFromZip(arrayBuffer) {
    try {
      var u8 = new Uint8Array(arrayBuffer);
      var dv = new DataView(arrayBuffer);
      var eocd = -1;
      for (var i = u8.length - 22; i >= Math.max(0, u8.length - 22 - 65535); i--) {
        if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
      }
      if (eocd < 0) return Promise.reject(new Error('zip eocd not found'));
      var count = dv.getUint16(eocd + 10, true);
      var cdOffset = dv.getUint32(eocd + 16, true);
      var p = cdOffset;
      var entries = [];
      for (var n = 0; n < count; n++) {
        if (dv.getUint32(p, true) !== 0x02014b50) break;
        var method = dv.getUint16(p + 10, true);
        var compSize = dv.getUint32(p + 20, true);
        var nameLen = dv.getUint16(p + 28, true);
        var extraLen = dv.getUint16(p + 30, true);
        var commentLen = dv.getUint16(p + 32, true);
        var localOff = dv.getUint32(p + 42, true);
        var name = '';
        try { name = new TextDecoder('utf-8').decode(u8.slice(p + 46, p + 46 + nameLen)); } catch (e) { name = ''; }
        if (/\.ics$/i.test(name)) {
          var lNameLen = dv.getUint16(localOff + 26, true);
          var lExtraLen = dv.getUint16(localOff + 28, true);
          var dataStart = localOff + 30 + lNameLen + lExtraLen;
          entries.push({ name: name, method: method, data: u8.slice(dataStart, dataStart + compSize) });
        }
        p += 46 + nameLen + extraLen + commentLen;
      }
      if (!entries.length) return Promise.resolve([]);
      return Promise.all(entries.map(function (en) {
        return readZipEntryText(en.data, en.method).catch(function () { return null; });
      })).then(function (texts) { return texts.filter(function (t) { return typeof t === 'string' && t.trim(); }); });
    } catch (e) { return Promise.reject(e); }
  }

  function openIcsPreviewFromTexts(texts) {
    try {
      var timed = [], allDay = [];
      texts.forEach(function (t) {
        var parsed = parseIcsEvents(t);
        timed = timed.concat(parsed.timed);
        allDay = allDay.concat(parsed.allDay);
      });
      if (!timed.length && !allDay.length) {
        toast('달력 파일에서 일정을 찾지 못했어요.', 'error');
        return;
      }
      state.ui.icsGuide = false;
      state.ui.icsPreview = buildIcsPreview({ timed: timed, allDay: allDay });
      renderModal();
      var pv = state.ui.icsPreview;
      var fresh = pv.timed.filter(function (x) { return !x.dup; }).length;
      var dup = pv.timed.length - fresh;
      toast('미리보기: 새 수업 ' + fresh + '개' + (dup ? ' · 이미 있는 수업 ' + dup + '개' : '') + ' · 종일 후보 ' + pv.allDay.length + '개', 'ok', 3200);
    } catch (e) {
      toast('캘린더 파일을 읽지 못했어요: ' + (e && e.message ? e.message : '형식 오류'), 'error');
    }
  }

  function onImportIcsFile(file) {
    if (!file) return;
    var name = String(file.name || '');
    var isZip = /\.zip$/i.test(name) || /zip/i.test(file.type || '');
    if (isZip) {
      var zr = new FileReader();
      zr.onload = function () {
        extractIcsFromZip(zr.result).then(function (texts) {
          if (!texts.length) {
            toast('압축 파일 안에 달력 파일이 없어요. 압축을 풀고 다시 골라 주세요', 'error', 4200);
          } else {
            openIcsPreviewFromTexts(texts);
          }
          var fiZ = $('#icsFile'); if (fiZ) fiZ.value = '';
        }).catch(function () {
          toast('압축 파일을 이 기기에서 풀지 못했어요. PC에서 압축을 풀고 다시 골라 주세요', 'error', 4200);
          var fiZ2 = $('#icsFile'); if (fiZ2) fiZ2.value = '';
        });
      };
      zr.onerror = function () { toast('파일을 읽지 못했어요', 'error'); };
      zr.readAsArrayBuffer(file);
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      openIcsPreviewFromTexts([String(reader.result || '')]);
      var fi = $('#icsFile'); if (fi) fi.value = '';
    };
    reader.onerror = function () { toast('파일을 읽지 못했어요', 'error'); };
    reader.readAsText(file);
  }

  function icsApplyPreview() {
    var p = state.ui.icsPreview;
    if (!p) return;
    var added = 0;
    $all('[data-ics-timed]').forEach(function (el) {
      var i = Number(el.getAttribute('data-ics-timed'));
      var x = p.timed[i];
      if (!x || x.dup) return;
      if (!el.checked) return;
      state.events.push(icsTimedToEvent(x.item));
      added++;
    });
    var existingDup = p.timed.filter(function (x) { return x.dup; }).length;

    var appliedVac = 0, appliedSkip = 0, appliedTodo = 0;
    var recurring = state.events.filter(function (e) { return eventKind(e) === 'recurring'; });
    $all('[data-ics-allday]').forEach(function (el) {
      if (!el.checked) return;
      var i = Number(el.getAttribute('data-ics-allday'));
      var a = p.allDay[i];
      if (!a) return;
      var sel = document.querySelector('[data-ics-allday-cat="' + i + '"]');
      var cat = sel ? sel.value : a.cat;
      var target = recurring;
      if (a.school) {
        var matched = recurring.filter(function (e) { return sameSchool(e.school, a.school); });
        if (matched.length) target = matched;
      }
      if (cat === 'vacation') {
        var did = 0;
        target.forEach(function (e) {
          var has = (e.vacationPeriods || []).some(function (vp) { return vp.start === a.start && vp.end === a.end; });
          if (!has) { e.vacationPeriods.push({ start: a.start, end: a.end }); did++; }
        });
        if (did) appliedVac++;
      } else if (cat === 'skip') {
        var didSkip = 0;
        target.forEach(function (e) {
          if (e.skipDates.indexOf(a.ymd) === -1) { e.skipDates.push(a.ymd); e.skipDates.sort(); didSkip++; }
        });
        if (didSkip) appliedSkip++;
      } else {
        addTodoItems([{ label: a.label, due: a.ymd, school: a.school || '' }], null, 'notice');
        appliedTodo++;
      }
    });
    if (added || appliedVac || appliedSkip) saveEvents();
    state.ui.icsPreview = null;
    renderView();
    renderTabbar();
    renderModal();
    var parts = [];
    parts.push(added ? ('수업 ' + added + '개를 불러왔어요') : '새로 추가한 수업이 없어요');
    if (existingDup) parts.push('이미 있는 수업 ' + existingDup + '개 제외');
    if (appliedVac) parts.push('방학 기간 ' + appliedVac + '개 반영');
    if (appliedSkip) parts.push('휴강 ' + appliedSkip + '개 반영');
    if (appliedTodo) parts.push('행사·할 일 ' + appliedTodo + '개 담음');
    toast(parts.join(' · '), (added || appliedVac || appliedSkip || appliedTodo) ? 'ok' : 'warn', 4200);
  }

  function renderIcsPreviewModal() {
    var p = state.ui.icsPreview;
    if (!p) return '';
    var newCnt = p.timed.filter(function (x) { return !x.dup; }).length;
    var dupCnt = p.timed.length - newCnt;
    var timedRows = p.timed.map(function (x, i) {
      var it = x.item;
      var when = it.kind === 'single'
        ? fmtYmdMdDow(it.singleDate)
        : (DAY_NAMES[it.day] + '요일' + ((it.startDate || it.endDate) ? ' ' + (it.startDate || '?') + '~' + (it.endDate || '계속') : ''));
      var tag = it.kind === 'single' ? '<span class="ics-tag single">단발</span>' : '<span class="ics-tag recur">정기</span>';
      return '<label class="ics-row' + (x.dup ? ' is-dup' : '') + '">'
        + '<input type="checkbox" data-ics-timed="' + i + '"' + (x.checked && !x.dup ? ' checked' : '') + (x.dup ? ' disabled' : '') + '>'
        + '<span class="ics-row-main">' + tag + '<b>' + esc(it.school) + '</b>' + (it.subject ? ' · ' + esc(it.subject) : '')
        + '<small>' + esc(when + ' ' + it.start + '~' + it.end) + '</small>'
        + (x.dup ? '<span class="ics-dup">이미 있음</span>' : '')
        + '</span></label>';
    }).join('');
    var alldayRows = p.allDay.map(function (a, i) {
      var catLabel = a.cat === 'vacation' ? '방학' : (a.cat === 'skip' ? '휴강' : '행사·할 일');
      var when = a.cat === 'vacation' && a.end && a.end !== a.start
        ? (fmtYmdShort(a.start) + '~' + fmtYmdShort(a.end))
        : fmtYmdMdDow(a.ymd);
      return '<div class="ics-row ics-allday-item" data-cat="' + a.cat + '">'
        + '<label class="ics-check"><input type="checkbox" data-ics-allday="' + i + '"' + (a.checked ? ' checked' : '') + '>'
        + '<span class="ics-row-main"><span class="ics-tag ' + a.cat + '">' + catLabel + '</span><b>' + esc(a.label) + '</b>'
        + '<small>' + esc(when) + (a.school ? ' · ' + esc(a.school) : '') + '</small></span></label>'
        + '<select class="input ics-cat-select" data-ics-allday-cat="' + i + '" aria-label="반영 방식">'
        +   '<option value="vacation"' + (a.cat === 'vacation' ? ' selected' : '') + '>방학 기간</option>'
        +   '<option value="skip"' + (a.cat === 'skip' ? ' selected' : '') + '>휴강일</option>'
        +   '<option value="todo"' + (a.cat === 'todo' ? ' selected' : '') + '>할 일로 담기</option>'
        + '</select></div>';
    }).join('');

    return '<div class="modal-backdrop" data-action="close-ics-preview"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="icsPreviewTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">캘린더 불러오기 미리보기</span><button type="button" class="icon-btn" data-action="close-ics-preview" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body" id="icsPreview">'
      +   '<h2 class="sheet-title" id="icsPreviewTitle">불러올 일정을 확인해 주세요</h2>'
      +   '<div class="ics-preview-counts">새 수업 <b>' + newCnt + '</b>개 · 이미 있는 수업 <b>' + dupCnt + '</b>개 · 종일 후보 <b>' + p.allDay.length + '</b>개</div>'
      +   (p.timed.length ? '<div class="ics-section-title">수업 일정</div><div class="ics-list">' + timedRows + '</div>' : '')
      +   (p.allDay.length ? '<div class="ics-section-title">종일 일정 (방학·휴강·행사 후보)</div><p class="ics-allday-note">날짜만 있는 일정이에요. 방학 기간·휴강일은 해당 학교 정기 수업에 반영하고, 행사는 할 일로 담아요.</p><div class="ics-list">' + alldayRows + '</div>' : '')
      + '</div>'
      + '<div class="sheet-foot ics-preview-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="close-ics-preview">취소</button>'
      +   '<button type="button" class="btn btn-primary" data-action="ics-apply">선택 반영</button>'
      + '</div></div>';
  }

  function renderIcsGuideModal() {
    return '<div class="modal-backdrop" data-action="close-ics-guide"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="icsGuideTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">달력 가져오기</span><button type="button" class="icon-btn" data-action="close-ics-guide" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body" id="icsGuide">'
      +   '<h2 class="sheet-title" id="icsGuideTitle">달력 가져오기</h2>'
      +   '<div class="ics-guide">'
      +     '<div class="ics-guide-head">' + ICON.info + '<div><b>PC 구글 캘린더에서 내보내기</b><span>휴대폰 앱에서는 내보낼 수 없어요</span></div></div>'
      +     '<ol class="ics-guide-steps">'
      +       '<li>PC에서 <b>calendar.google.com</b>을 엽니다.</li>'
      +       '<li>오른쪽 위 <b>⚙ 설정</b> → <b>가져오기/내보내기</b> → <b>내보내기</b>를 눌러 받은 파일을 내려받습니다.</li>'
      +       '<li>받은 파일을 그대로 고르거나, 압축을 풀고 달력 파일을 고르세요.</li>'
      +     '</ol>'
      +   '</div>'
      +   '<p class="hint">구글 캘린더(PC) · 삼성·아이폰 달력 · 압축 파일 · 반복 수업·휴강·종일 일정까지 읽어요.</p>'
      + '</div>'
      + '<div class="sheet-foot ics-guide-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="close-ics-guide">취소</button>'
      +   '<button type="button" class="btn btn-primary" data-action="ics-pick-file">' + ICON.upload + '달력 파일 고르기</button>'
      + '</div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* 백업 / 복원                                                          */
  /* ------------------------------------------------------------------ */

  function onExportJson() {
    var now = new Date();
    var k = kstInfo(now);
    var payload = {
      app: 'afterschool-pwa',
      version: 3,
      exportedAt: now.toISOString(),
      settings: state.settings,
      events: state.events,
      scraps: state.scraps,
      docs: state.docs,
      todos: state.todos,
      watchlinks: state.watchlinks
    };
    var filename = 'afterschool-backup-' + k.ymd.replace(/-/g, '') + '-' + pad2(k.hh) + pad2(k.mm) + '.json';
    downloadBlob(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), filename);
    toast('백업 파일(' + filename + ')을 내려받았어요');
  }

  function handleImportFile(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        if (!data || typeof data !== 'object' || !Array.isArray(data.events)) {
          throw new Error('events 배열이 없어요');
        }
        var events = sanitizeEvents(data.events);
        var settings = (data.settings && typeof data.settings === 'object') ? data.settings : null;
        var scraps = Array.isArray(data.scraps) ? normalizeScraps(data.scraps) : null;
        var docs = Array.isArray(data.docs) ? normalizeDocs(data.docs) : null;
        var todos = Array.isArray(data.todos) ? normalizeTodos(data.todos) : null;
        var watchlinks = Array.isArray(data.watchlinks) ? normalizeWatchlinks(data.watchlinks) : null;
        state.ui.confirm = {
          title: '백업 가져오기',
          message: '가져온 데이터로 내 캘린더 일정 ' + events.length + '개' + (scraps ? ', 저장 ' + scraps.length + '개' : '') + (docs ? ', 보유 서류 ' + docs.length + '개' : '') + (todos ? ', 할 일 ' + todos.length + '개' : '') + (watchlinks ? ', 관심 링크 ' + watchlinks.length + '개' : '') + (settings ? '와 설정' : '') + '를 덮어쓸까요?',
          confirmLabel: '가져오기',
          tone: 'primary',
          onConfirm: function () {
            state.events = events;
            saveEvents();
            if (scraps) {
              state.scraps = scraps;
              saveScraps();
            }
            if (docs) {
              state.docs = docs;
              saveDocs();
            }
            if (todos) {
              state.todos = todos;
              saveTodos();
            }
            if (watchlinks) {
              state.watchlinks = watchlinks;
              saveWatchlinks();
            }
            if (settings) {
              state.settings = normalizeSettings(settings);
              saveSettings();
            }
            toast('백업을 가져왔어요 (일정 ' + events.length + '개' + (scraps ? ', 저장 ' + scraps.length + '개' : '') + ')');
          }
        };
        renderModal();
      } catch (e) {
        toast('백업 파일을 읽지 못했어요: ' + (e && e.message ? e.message : '형식 오류'), 'error');
      }
      var fi = $('#importFile');
      if (fi) fi.value = '';
    };
    reader.onerror = function () {
      toast('파일을 읽지 못했어요', 'error');
    };
    reader.readAsText(file);
  }

  function onResetEvents() {
    if (!state.events.length) { toast('삭제할 일정이 없어요'); return; }
    state.ui.confirm = {
      title: '일정 초기화',
      message: '내 캘린더의 일정 ' + state.events.length + '개를 모두 삭제할까요?\n삭제한 일정은 되돌릴 수 없어요.',
      confirmLabel: '모두 삭제',
      tone: 'danger',
      onConfirm: function () {
        state.events = [];
        saveEvents();
        toast('일정을 초기화했어요');
      }
    };
    renderModal();
  }

  function onResetSettings() {
    state.ui.confirm = {
      title: '설정 기본값으로',
      message: '추천 조건·첫 화면 설정을 처음 상태로 되돌릴까요?\n내 캘린더 일정은 그대로 남아요.',
      confirmLabel: '되돌리기',
      tone: 'danger',
      onConfirm: function () {
        state.settings = normalizeSettings(null);
        markSetupDone(false);
        state.tab = initialTab();
        state.ui.baseMode = 'sgg';
        state.ui.baseSido = '서울';
        state.ui.baseSgg = '';
        state.ui.dongQuery = '';
        state.ui.addressQuery = '';
        saveSettings();
        toast('설정을 기본값으로 되돌렸어요');
      }
    };
    renderModal();
  }

  /* ------------------------------------------------------------------ */
  /* 설정 동작                                                            */
  /* ------------------------------------------------------------------ */

  function onTogglePref(el) {
    var kind = el.getAttribute('data-kind');
    var value = el.getAttribute('data-value');
    if (kind === 'regions') {
      var i = state.settings.regions.indexOf(value);
      if (i === -1) state.settings.regions.push(value);
      else {
        state.settings.regions.splice(i, 1);
        state.settings.subRegions = state.settings.subRegions.filter(function (k) {
          var ps = parseSubKey(k);
          return !ps || ps.sido !== value;
        });
      }
    } else if (kind === 'subRegions') {
      var ps = parseSubKey(value);
      if (!ps) return;
      var j = state.settings.subRegions.indexOf(value);
      if (j === -1) {
        state.settings.subRegions.push(value);
        if (state.settings.regions.indexOf(ps.sido) === -1) state.settings.regions.push(ps.sido);
      } else {
        state.settings.subRegions.splice(j, 1);
      }
    } else if (kind === 'days') {
      var d = Number(value);
      var k2 = state.settings.days.indexOf(d);
      if (k2 === -1) state.settings.days.push(d); else state.settings.days.splice(k2, 1);
      state.settings.days.sort(function (a, b) { return a - b; });
    } else if (['levels', 'types', 'subjects'].indexOf(kind) !== -1) {
      var arr = state.settings[kind];
      var k3 = arr.indexOf(value);
      if (k3 === -1) arr.push(value); else arr.splice(k3, 1);
    } else {
      return;
    }
    saveSettings();
    var y = (window.scrollY || 0);
    renderView();
    try { window.scrollTo(0, y); } catch (e) {}
  }

  function onTogglePrefAll(el) {
    var side = el.getAttribute('data-sido');
    if (!side) return;
    state.settings.subRegions = state.settings.subRegions.filter(function (k) {
      var ps = parseSubKey(k);
      return !ps || ps.sido !== side;
    });
    if (state.settings.regions.indexOf(side) === -1) state.settings.regions.push(side);
    saveSettings();
    var y = (window.scrollY || 0);
    renderView();
    try { window.scrollTo(0, y); } catch (e) {}
  }

  function applySettingsGo() {
    saveSettings();
    /* v4.2.3 · 조건은 고를 때 바로 반영·저장되고, 이 버튼은 설정 마침을 기록하고 맞춤 추천으로 이동한다 */
    markSetupDone(true);
    toast('맞춤 추천으로 이동했어요', 'ok');
    switchTab('recommend');
  }

  function renderKwChips() {
    var box = $('#kwChips');
    if (box) box.innerHTML = kwChipsHTML();
  }

  function addKeywordsFromInput() {
    var input = $('#kwInput');
    if (!input) return;
    var parts = input.value.split(/[,\n]/).map(function (s) { return s.trim(); }).filter(Boolean);
    if (!parts.length) { input.focus(); return; }
    var seen = {};
    state.settings.keywords.forEach(function (k) { seen[k.toLowerCase()] = true; });
    parts.forEach(function (k) {
      if (!seen[k.toLowerCase()]) {
        state.settings.keywords.push(k);
        seen[k.toLowerCase()] = true;
      }
    });
    input.value = '';
    saveSettings();
    renderKwChips();
    toast('관심 키워드를 추가했어요');
  }

  function removeKeyword(kw) {
    state.settings.keywords = state.settings.keywords.filter(function (k) { return k !== kw; });
    saveSettings();
    renderKwChips();
  }

  function pickSchool(id) {
    var sc = null;
    for (var i = 0; i < state.schools.length; i++) {
      if (state.schools[i].id === id) { sc = state.schools[i]; break; }
    }
    if (!sc || !isFiniteNum(sc.lat) || !isFiniteNum(sc.lng)) { toast('학교 좌표가 없어 기준 위치로 정할 수 없어요', 'error'); return; }
    state.settings.baseLocation = {
      mode: 'school',
      label: sc.name,
      lat: Number(sc.lat),
      lng: Number(sc.lng),
      address: sc.address || '',
      ref: shortSchoolName(sc.name) + ' 기준'
    };
    state.ui.baseMode = 'school';
    state.ui.schoolQuery = '';
    saveSettings();
    var input = $('#schoolSearch');
    if (input) input.value = '';
    renderSchoolResults();
    refreshBaseBox();
    var manName = $('#baseManName'); if (manName) manName.value = sc.name;
    var manLat = $('#baseManLat'); if (manLat) manLat.value = sc.lat;
    var manLng = $('#baseManLng'); if (manLng) manLng.value = sc.lng;
    toast('기준 위치를 ' + sc.name + '(으)로 정했어요');
  }

  function refreshBaseBox() {
    var box = $('#baseLocBox');
    if (box) box.innerHTML = baseLocBoxHTML();
  }

  function clearBaseLocation() {
    state.settings.baseLocation = null;
    saveSettings();
    refreshBaseBox();
    toast('기준 위치를 해제했어요');
  }

  function saveManualBase() {
    var nameEl = $('#baseManName'), latEl = $('#baseManLat'), lngEl = $('#baseManLng');
    var name = (nameEl && nameEl.value.trim()) || '기준 위치';
    var lat = parseFloat(latEl ? latEl.value : '');
    var lng = parseFloat(lngEl ? lngEl.value : '');
    if (!isFiniteNum(lat) || !isFiniteNum(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      toast('위도·경도를 숫자로 입력해 주세요. (예: 37.5665 / 126.9780)', 'error');
      return;
    }
    state.settings.baseLocation = { mode: 'school', label: name, lat: lat, lng: lng, address: '직접 입력한 좌표', ref: name + ' 기준' };
    state.ui.baseMode = 'school';
    saveSettings();
    refreshBaseBox();
    toast('기준 위치를 저장했어요');
  }

  function syncBaseModeSegUI() {
    $all('[data-action="base-mode"]').forEach(function (b) {
      var m = b.getAttribute('data-mode');
      var on = state.ui.baseMode === m || (m === 'school' && state.ui.baseMode === 'address');
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
  }

  function updateBaseModeUI() {
    syncBaseModeSegUI();
    var panel = $('#baseModePanel');
    if (panel) panel.innerHTML = renderBaseModePanelHTML(state.ui.baseMode);
    renderSchoolResults();
    renderDongResults();
  }

  function applyBaseSgg() {
    var sidoEl = $('#baseSido'), sggEl = $('#baseSgg');
    var sido = sidoEl ? sidoEl.value : state.ui.baseSido;
    var sgg = sggEl ? sggEl.value : state.ui.baseSgg;
    if (!sido || !sgg) { toast('시·도와 구·시·군을 선택해 주세요', 'error'); return; }
    var schools = state.schools.filter(function (sc) { return sc && sc.sido === sido && baseSggName(sc) === sgg; });
    var c = centroidOf(schools);
    var ps = state.postings.filter(function (p) { return p && p.sido === sido && baseSggName(p) === sgg; });
    if (!c) c = centroidOf(ps);
    if (!c) { toast('이 지역의 학교 좌표를 찾지 못했어요', 'error'); return; }
    var label = sido + ' ' + sgg;
    state.settings.baseLocation = {
      mode: 'sgg', sido: sido, sgg: sgg, label: label, ref: sgg + ' 기준',
      lat: c.lat, lng: c.lng,
      address: schools.length ? ('학교 ' + schools.length + '곳 중심 좌표') : ('공고 ' + ps.length + '건 중심 좌표')
    };
    state.ui.baseMode = 'sgg';
    state.ui.baseSido = sido;
    state.ui.baseSgg = sgg;
    saveSettings();
    refreshBaseBox();
    toast('기준 위치를 ' + label + '(으)로 정했어요');
  }

  function setBaseFromDongEntry(entry, matches) {
    var pts = (matches || []).filter(function (sc) { return sc && isFiniteNum(sc.lat) && isFiniteNum(sc.lng); });
    var c = centroidOf(pts);
    if (!c) { toast('‘' + entry.dong + '’에 해당하는 학교 좌표를 찾지 못했어요', 'error'); return; }
    state.settings.baseLocation = {
      mode: 'dong', sido: entry.sido || '', sgg: entry.sgg || '', dong: entry.dong,
      label: entry.dong, ref: entry.dong + ' 기준', lat: c.lat, lng: c.lng,
      address: [entry.sido, entry.sgg].filter(Boolean).join(' ') + (entry.sido || entry.sgg ? ' · ' : '') + '학교 ' + c.count + '곳 중심 좌표'
    };
    state.ui.baseMode = 'dong';
    saveSettings();
    refreshBaseBox();
    toast('기준 위치를 ' + entry.dong + '(으)로 정했어요 (학교 ' + c.count + '곳 중심)');
  }

  function pickDong(sido, sgg, dong) {
    var entry = { sido: sido, sgg: sgg, dong: dong };
    var matches = filterDongSchools(entry);
    setBaseFromDongEntry(entry, matches);
    state.ui.dongQuery = dong;
    var inp = $('#dongSearch');
    if (inp) inp.value = dong;
    renderDongResults();
  }

  function applyDongQuery() {
    var inp = $('#dongSearch');
    var q = (inp ? inp.value : (state.ui.dongQuery || '')).trim();
    if (!q) { toast('동 이름을 입력해 주세요 (예: 연희동)', 'error'); return; }
    state.ui.dongQuery = q;
    var dong = /동$/.test(q) ? q : (q + '동');
    var idx = getDongIndex();
    var exacts = idx.filter(function (e) { return e.dong === dong; });
    if (exacts.length) {
      exacts.sort(function (a, b) { return b.count - a.count; });
      var chosen = exacts[0];
      var matches = filterDongSchools(chosen);
      setBaseFromDongEntry(chosen, matches);
      state.ui.dongQuery = chosen.dong;
      if (inp) inp.value = chosen.dong;
      renderDongResults();
      return;
    }
    var base = normDongBase(dong);
    var matches2 = state.schools.filter(function (sc) {
      return sc && (String(sc.address || '').replace(/\s+/g, '').indexOf(base) !== -1 || String(sc.name || '').indexOf(base) !== -1);
    });
    if (!matches2.length) {
      toast('‘' + dong + '’에 해당하는 학교를 찾지 못했어요. 다른 동 이름으로 검색해 보세요.', 'error');
      return;
    }
    var countBySgg = {};
    matches2.forEach(function (sc) { var k = (sc.sido || '') + '|' + (sc.sgg || ''); countBySgg[k] = (countBySgg[k] || 0) + 1; });
    var bestKey = null;
    Object.keys(countBySgg).forEach(function (k) { if (!bestKey || countBySgg[k] > countBySgg[bestKey]) bestKey = k; });
    var entry2 = { sido: '', sgg: '', dong: dong };
    if (bestKey) { var bp = bestKey.split('|'); entry2.sido = bp[0]; entry2.sgg = bp[1]; }
    setBaseFromDongEntry(entry2, matches2);
    if (state.settings.baseLocation) {
      state.settings.baseLocation.address = [entry2.sido, entry2.sgg].filter(Boolean).join(' ') + (entry2.sido || entry2.sgg ? ' · ' : '') + '학교 ' + matches2.length + '곳 중심 좌표';
      saveSettings();
      refreshBaseBox();
    }
  }

  function applyAddressQuery() {
    var inp = $('#addressSearch');
    var q = (inp ? inp.value : (state.ui.addressQuery || '')).trim();
    if (!q) { toast('주소를 입력해 주세요 (예: 서대문구 연희로 136)', 'error'); return; }
    state.ui.addressQuery = q;
    var toks = q.split(/\s+/).filter(Boolean);
    var hits = state.schools.filter(function (sc) {
      if (!sc) return false;
      var hay = (sc.address || '') + ' ' + (sc.name || '');
      return toks.every(function (t) { return hay.indexOf(t) !== -1; });
    });
    var exact = hits.some(function (sc) { return String(sc.address || '').trim() === q; });
    var approxKind = exact ? 'exact' : (hits.length ? 'near' : null);
    if (!hits.length) {
      var base = q.replace(/동$/, '').replace(/\s+/g, '');
      if (base.length >= 2) {
        hits = state.schools.filter(function (sc) {
          return sc && (String(sc.address || '').replace(/\s+/g, '').indexOf(base) !== -1 || String(sc.name || '').indexOf(base) !== -1);
        });
        if (hits.length) approxKind = 'dong';
      }
    }
    var pts = (hits || []).filter(function (sc) { return isFiniteNum(sc.lat) && isFiniteNum(sc.lng); });
    var c = centroidOf(pts);
    if (!c) { toast('주소와 일치하는 학교를 찾지 못했어요. 도로명·학교명을 확인해 보세요.', 'error'); return; }
    var one = hits.length === 1;
    var label = one ? hits[0].name : q;
    var ref = (one ? shortSchoolName(hits[0].name) : q) + ' 기준';
    var addr;
    if (exact) addr = hits[0].address + ' · 동일 주소 학교 좌표';
    else if (approxKind === 'dong') addr = hits[0].address + (hits.length > 1 ? ' 외 ' + (hits.length - 1) + '곳' : '') + ' · 동 이름 기준 근사';
    else if (one) addr = hits[0].address + ' · 유사 주소 학교 좌표';
    else addr = hits[0].address + ' 외 ' + (hits.length - 1) + '곳 · 유사 주소 학교 ' + hits.length + '곳 좌표 근사';
    state.settings.baseLocation = {
      mode: 'address', query: q, label: label, ref: ref, lat: c.lat, lng: c.lng, address: addr
    };
    state.ui.baseMode = 'school';
    saveSettings();
    refreshBaseBox();
    toast(exact ? ('동일 주소 학교(' + hits[0].name + ')를 기준 위치로 정했어요')
      : (one ? ('주소와 가장 가까운 학교(' + hits[0].name + ')를 기준 위치로 정했어요')
        : ('주소와 일치하는 단일 학교가 없어 유사 주소 학교 ' + hits.length + '곳 좌표로 근사했어요')));
  }

  /* ------------------------------------------------------------------ */
  /* 저장 동작                                                            */
  /* ------------------------------------------------------------------ */

  function refreshScrapUI() {
    refreshViewPreservingPosition();
    renderTabbar();
    if (state.ui.detailId || state.ui.eventForm || state.ui.confirm) renderModal();
  }

  function syncBookmarkButtons(id) {
    var on = isScrapped(id);
    var sel = '[data-action="toggle-scrap"][data-id="' + String(id).replace(/"/g, '\\"') + '"]';
    $all(sel).forEach(function (b) {
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.setAttribute('aria-label', on ? '저장 해제' : '저장하기');
      b.setAttribute('title', on ? '저장 해제' : '저장하기');
      b.innerHTML = on ? ICON.bookmarkFill : ICON.bookmark;
    });
  }

  function toggleScrapAction(id) {
    var p = getPosting(id);
    if (!p) return;
    var was = isScrapped(id);
    if (was) {
      state.scraps = state.scraps.filter(function (s) { return s.id !== id; });
      saveScraps();
      toast('저장을 해제했어요');
    } else {
      state.scraps.push({ id: id, applied: false, status: 'interest', savedAt: new Date().toISOString() });
      saveScraps();
      toast('저장했어요', 'ok');
    }
    renderTabbar();
    if (state.tab === 'scraps' && !state.ui.detailId) {
      refreshViewPreservingPosition();
      return;
    }
    if (state.tab === 'scraps' && state.ui.detailId) state.ui.scrapsDirty = true;
    syncBookmarkButtons(id);
  }

  function setScrapApplied(id, on) {
    var sc = getScrap(id);
    var was = !!(sc && sc.applied);
    if (!sc) {
      if (on) state.scraps.push({ id: id, applied: true, status: 'applied', savedAt: new Date().toISOString() });
    } else {
      sc.applied = !!on;
      sc.status = on ? 'applied' : 'interest';
    }
    saveScraps();
    refreshScrapUI();
    toast(on ? '지원 완료로 표시했어요' : '지원 완료를 해제했어요');
    /* v4.3 · 지원 완료를 새로 누르면 "발표일과 면접일을 내 캘린더에 추가할까요?" 팝업 */
    if (on && !was) maybePromptResultDates(getPosting(id));
  }

  /* v4.6.9 · 저장 카드의 지원 상태 알약 — 관심 → 지원 예정 → 지원 완료 → 결과 대기 순환, localStorage 저장 */
  function cycleScrapStatus(id) {
    if (!requireLogin()) return;
    var sc = getScrap(id);
    if (!sc) return;
    var cur = scrapStatusOf(sc);
    var idx = SCRAP_STATUS_ORDER.indexOf(cur);
    var next = SCRAP_STATUS_ORDER[(idx + 1) % SCRAP_STATUS_ORDER.length];
    var wasApplied = !!sc.applied;
    sc.status = next;
    sc.applied = (next === 'applied' || next === 'result');
    saveScraps();
    refreshScrapUI();
    if (next === 'applied' && !wasApplied) maybePromptResultDates(getPosting(id));
  }

  /* v4.6.9 · 저장 탭 '마감 정리' — 마감된 저장 공고를 확인 후 삭제 */
  function onScrapCleanClosed() {
    if (!requireLogin()) return;
    var now = new Date();
    var closedIds = state.scraps.filter(function (s) {
      var p = getPosting(s.id);
      return p && deadlineInfo(p, now).status === 'closed';
    }).map(function (s) { return s.id; });
    if (!closedIds.length) { toast('마감된 저장 공고가 없어요'); return; }
    state.ui.confirm = {
      title: '마감 정리',
      message: '마감된 저장 공고 ' + closedIds.length + '건을 저장에서 지울까요?',
      confirmLabel: '마감 정리',
      tone: 'danger',
      onConfirm: function () {
        state.scraps = state.scraps.filter(function (s) { return closedIds.indexOf(s.id) === -1; });
        saveScraps();
        toast('마감된 공고 ' + closedIds.length + '건을 정리했어요');
      }
    };
    renderModal();
  }

  function parseAndFillEf() {
    var f = state.ui.eventForm;
    if (!f) return;
    var ta = document.getElementById('ef-auto');
    var text = ta ? ta.value : (f.autoText || '');
    f.autoText = text;
    if (!String(text).trim()) { toast('안내문 텍스트를 붙여넣어 주세요', 'error'); return; }
    var r = parseClassText(text);
    var bits = [];
    if (r.dates && r.dates.length) {
      /* v4.1 · 날짜를 읽으면 단발 일정으로 자동 채움 (날짜 유실 방지) */
      f.kind = 'single';
      f.singleDate = r.dates[0];
      f.extraDates = r.dates.slice(1);
      f.day = String(dowOfYmd(r.dates[0]));
      if (r.days.length) f.days = r.days.slice(); else f.days = [dowOfYmd(r.dates[0])];
      bits.push('단발 ' + r.dates.map(fmtYmdMdDow).join(', '));
    } else if (r.days.length) {
      f.kind = 'recurring';
      f.days = r.days.slice();
      f.extraDates = [];
      f.singleDate = '';
      bits.push(r.days.map(function (d) { return DAY_NAMES[d] + '요일'; }).join('·'));
    }
    if (r.start && r.end) { f.start = r.start; f.end = r.end; bits.push(r.start + '~' + r.end); }
    if (r.start) bits.push(parseTimeToMin(r.start) < 720 ? '오전' : '오후');
    f.term = r.term === 'vacation' ? 'vacation' : 'semester';
    if (r.term === 'vacation') bits.push('방학중');
    if (r.school) { f.school = r.school; bits.push(r.school); }
    if (r.subject) { f.subject = r.subject; bits.push(r.subject); }

    /* v4 · 안내문에서 제출서류·마감을 분리 추출 → todos(D-day 할 일)에 저장 */
    var noticeItems = extractNoticeTodos(text, new Date());
    var addedTodos = noticeItems.length ? addTodoItems(noticeItems, f.postingId || null, 'notice', f.school || '') : [];
    if (addedTodos.length) {
      bits.push('할 일 ' + addedTodos.map(function (t) { return t.label + (t.due ? '(' + t.due.slice(5).replace('-', '/') + ')' : ''); }).join(', '));
    }

    if (!bits.length) {
      f.parseNote = '자동으로 읽을 수 있는 내용을 찾지 못했어요. 아래에서 직접 입력해 주세요.';
      renderModal();
      afterEfRender(f);
      toast('자동으로 읽은 내용이 없어요', 'warn');
      return;
    }
    f.parseNote = '자동 입력: ' + bits.join(' · ');
    renderView();
    renderModal();
    afterEfRender(f);
    if (addedTodos.length) toast('안내문에서 ' + bits.length + '가지 + 서류·기한 할 일 ' + addedTodos.length + '개를 추가했어요', 'ok');
    else toast('안내문에서 ' + bits.length + '가지를 채웠어요', 'ok');
  }

  /* ------------------------------------------------------------------ */
  /* v4 · 유사 과목 그룹 (로컬 기본 매핑 + ./data/subject-groups.json 연동)      */
  /* ------------------------------------------------------------------ */

  function normalizeSubjectGroups(raw) {
    if (!raw || typeof raw !== 'object' || !Array.isArray(raw.groups)) return null;
    var groups = [], seen = {};
    raw.groups.forEach(function (g) {
      if (!g || typeof g !== 'object') return;
      var canonical = String(g.canonical || g.label || '').trim();
      var label = String(g.label || canonical).trim();
      var id = String(g.id || canonical).trim();
      if (!id && !canonical) return;
      if (!id) id = canonical;
      if (!label) label = id;
      if (seen[id]) return;
      seen[id] = true;
      var members = uniqueStrings(Array.isArray(g.members) ? g.members : [], 80);
      if (!members.length && canonical) members = [canonical];
      var keywords = uniqueStrings(Array.isArray(g.keywords) ? g.keywords : [], 80);
      var related = uniqueStrings(Array.isArray(g.relatedGroups) ? g.relatedGroups : [], 20);
      groups.push({ id: id, label: label, canonical: canonical || label, members: members, keywords: keywords, relatedGroups: related });
    });
    return { version: raw.version || 1, groups: groups };
  }

  function activeSubjectGroups() {
    if (!state.subjectGroups || !state.subjectGroups.groups || !state.subjectGroups.groups.length) {
      state.subjectGroups = normalizeSubjectGroups(DEFAULT_SUBJECT_GROUPS);
    }
    return state.subjectGroups.groups;
  }

  function findGroupForSubject(sub) {
    var needle = String(sub || '').trim().toLowerCase();
    if (!needle) return null;
    var groups = activeSubjectGroups();
    var i, j;
    for (i = 0; i < groups.length; i++) {
      if (String(groups[i].canonical).toLowerCase() === needle || String(groups[i].id).toLowerCase() === needle) return groups[i];
    }
    for (i = 0; i < groups.length; i++) {
      var m = groups[i].members || [];
      for (j = 0; j < m.length; j++) {
        if (String(m[j]).toLowerCase() === needle) return groups[i];
      }
    }
    return null;
  }

  function termInHaystack(hay, term) {
    var t = String(term || '').trim().toLowerCase();
    if (!t || !hay) return false;
    if (/^[a-z0-9+#.]+$/.test(t)) {
      var et = t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      try { return new RegExp('(^|[^a-z0-9])' + et + '($|[^a-z0-9])').test(hay); } catch (e) { return hay.indexOf(t) !== -1; }
    }
    return koreanTermHit(hay, t);
  }

  /* 관심 과목이 직접 일치하지 않을 때 같은 그룹(또는 관련 그룹)의 비슷한 과목을 찾는다 */
  function similarSubjectMatch(p, subject) {
    var g = findGroupForSubject(subject);
    if (!g || !p) return null;
    var hay = postingHaystack(p, String(subject || '').trim() === '수학');
    if (!hay) return null;
    var directAliases = (SUBJECT_ALIASES[subject] || [subject]).map(function (x) { return String(x).toLowerCase(); });
    directAliases.push(String(subject).toLowerCase());
    var allowed = function (term) {
      var low = String(term || '').trim().toLowerCase();
      if (!low) return false;
      return directAliases.indexOf(low) === -1;
    };
    var pick = function (list, related) {
      var best = null;
      (list || []).forEach(function (term) {
        if (!allowed(term) || !termInHaystack(hay, term)) return;
        var low = String(term).toLowerCase();
        if (!best || low.length > best.lower.length) best = { term: String(term).trim(), lower: low, related: !!related };
      });
      return best;
    };
    var hit = pick(g.members, false) || pick(g.keywords, false);
    if (hit) return hit;
    var rel = g.relatedGroups || [];
    var groups = activeSubjectGroups();
    for (var i = 0; i < rel.length; i++) {
      for (var k = 0; k < groups.length; k++) {
        var rg = groups[k];
        if (String(rg.id) === String(rel[i]) || String(rg.canonical) === String(rel[i])) {
          hit = pick(rg.members, true) || pick(rg.keywords, true);
          if (hit) return hit;
        }
      }
    }
    return null;
  }

  /* v4.4.3 · 유사 과목 추천 배너 제거 — 정확 일치(✓ 요리 등)만 표시한다 */
  function similarSubjectNoteHTML(p) {
    return '';
  }

  /* 선택 파일(./data/subject-groups.json)을 Worker에서 조용히 확인:
     없거나 404면 콘솔 에러·경고 없이 내장 사전을 그대로 쓴다. */
  function requestSubjectGroupsOverride() {
    if (typeof Worker === 'undefined' || typeof Blob === 'undefined' || !window.URL || !window.URL.createObjectURL) return;
    var abs;
    try { abs = new URL(SUBJECT_GROUPS_URL, window.location.href).href; } catch (e) { return; }
    var workerSrc = 'onmessage=function(ev){fetch(ev.data,{cache:"no-store"}).then(function(r){if(!r.ok){return r.text().then(function(){postMessage({ok:false,status:r.status});},function(){postMessage({ok:false,status:r.status});});}return r.text().then(function(t){postMessage({ok:true,text:t});});}).catch(function(e){postMessage({ok:false});});};';
    var w, blobUrl;
    try {
      blobUrl = window.URL.createObjectURL(new Blob([workerSrc], { type: 'text/javascript' }));
      w = new Worker(blobUrl);
    } catch (e) { return; }
    var finished = false;
    var cleanup = function () {
      if (finished) return;
      finished = true;
      try { w.terminate(); } catch (e) {}
      try { window.URL.revokeObjectURL(blobUrl); } catch (e) {}
    };
    var timer = setTimeout(cleanup, 8000);
    w.onmessage = function (ev) {
      clearTimeout(timer);
      var d = ev.data || {};
      if (d.ok && typeof d.text === 'string') {
        try {
          var parsed = JSON.parse(d.text);
          var g = normalizeSubjectGroups(parsed);
          if (g && g.groups.length) {
            state.subjectGroups = g;
            state.subjectGroupsSource = 'remote';
            refreshAfterSubjectGroups();
          }
        } catch (e) {}
      }
      cleanup();
    };
    w.onerror = function () { clearTimeout(timer); cleanup(); };
    try { w.postMessage(abs); } catch (e) { clearTimeout(timer); cleanup(); }
  }

  function refreshAfterSubjectGroups() {
    if (state.ui.eventForm || state.ui.confirm || state.ui.draftHelper || state.ui.watchlinksOpen) return;
    if (state.tab === 'recommend' || state.ui.detailId) render();
  }

  /* ------------------------------------------------------------------ */
  /* v4 · 서류·기한 할 일 (afterschool.todos.v1)                              */
  /* ------------------------------------------------------------------ */

  function isValidYmd(v) {
    if (typeof v !== 'string') return false;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
    if (!m) return false;
    var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
    if (y < 2000 || y > 2100) return false;
    var dt = new Date(Date.UTC(y, mo - 1, d));
    return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
  }
  function ymdToDayUTC(ymd) {
    if (!isValidYmd(ymd)) return null;
    return Date.UTC(Number(ymd.slice(0, 4)), Number(ymd.slice(5, 7)) - 1, Number(ymd.slice(8, 10)));
  }

  function normalizeTodos(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [], seen = {};
    raw.forEach(function (t) {
      if (!t || typeof t !== 'object') return;
      var label = String(t.label || t.text || '').trim().slice(0, 120);
      if (!label) return;
      var id = (typeof t.id === 'string' && t.id) ? t.id : newId('td');
      if (seen[id]) id = newId('td');
      seen[id] = true;
      out.push({
        id: id,
        label: label,
        due: isValidYmd(t.due) ? t.due : null,
        postingId: (typeof t.postingId === 'string' && t.postingId) ? t.postingId : null,
        school: (typeof t.school === 'string') ? t.school.trim().slice(0, 80) : '',
        docId: (typeof t.docId === 'string' && t.docId) ? t.docId : null,
        source: (t.source === 'posting' || t.source === 'manual' || t.source === 'notice') ? t.source : 'notice',
        done: !!t.done,
        createdAt: (typeof t.createdAt === 'string') ? t.createdAt : new Date().toISOString()
      });
    });
    return out;
  }

  function loadTodos() {
    try {
      var raw = localStorage.getItem(LS_TODOS);
      if (raw) return normalizeTodos(JSON.parse(raw));
    } catch (e) {}
    return [];
  }

  function saveTodos() {
    try {
      localStorage.setItem(LS_TODOS, JSON.stringify(state.todos));
      return true;
    } catch (e) {
      toast('할 일을 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  function todoDday(t, now) {
    if (!t || !t.due) return { cls: 'ddl-unknown', short: '기한 미기재', days: null };
    var dayUTC = ymdToDayUTC(t.due);
    if (dayUTC === null) return { cls: 'ddl-unknown', short: '기한 미기재', days: null };
    var k = kstInfo(now || new Date());
    var diff = Math.round((dayUTC - k.dayUTC) / 86400000);
    if (t.done) return { cls: 'ddl-closed', short: '완료', days: diff };
    if (diff < 0) return { cls: 'ddl-closed', short: 'D+' + (-diff) + ' 지남', days: diff };
    if (diff === 0) return { cls: 'ddl-today', short: 'D-DAY', days: 0 };
    if (diff <= 3) return { cls: 'ddl-soon', short: 'D-' + diff + ' · 임박', days: diff };
    return { cls: 'ddl-open', short: 'D-' + diff, days: diff };
  }

  function fmtTodoDue(ymd) {
    var dayUTC = ymdToDayUTC(ymd);
    if (dayUTC === null) return '기한 미기재';
    var m = Number(ymd.slice(5, 7)), d = Number(ymd.slice(8, 10));
    var dow = new Date(dayUTC).getUTCDay();
    var idx = ((dow + 6) % 7) + 1;
    return ymd.slice(0, 4) + '.' + pad2(m) + '.' + pad2(d) + ' (' + DAY_NAMES[idx] + ')';
  }

  function sortedTodos() {
    return state.todos.slice().sort(function (a, b) {
      if (!!a.done !== !!b.done) return a.done ? 1 : -1;
      var da = a.due ? ymdToDayUTC(a.due) : Infinity;
      var db = b.due ? ymdToDayUTC(b.due) : Infinity;
      if (da !== db) return da - db;
      return String(a.createdAt).localeCompare(String(b.createdAt));
    });
  }

  /* v4.2.3 · 할 일마다 어느 학교(공고) 것인지 보이게 — school이 비어 있으면 postingId로 공고를 찾아 채운다 */
  function todoSchoolName(t) {
    if (!t) return '';
    if (t.school) return t.school;
    if (t.postingId) {
      var p = getPosting(t.postingId);
      if (p) return displaySchoolName(p) || '';
    }
    return '';
  }

  function hydrateTodoSchools() {
    var changed = false;
    (state.todos || []).forEach(function (t) {
      if (t.school) return;
      var nm = todoSchoolName(t);
      if (nm) { t.school = nm; changed = true; }
    });
    if (changed) saveTodos();
  }

  function addTodoItems(items, postingId, source, fallbackSchool) {
    var added = [];
    var post = (typeof postingId === 'string' && postingId) ? getPosting(postingId) : null;
    var baseSchool = String(fallbackSchool || (post ? (displaySchoolName(post) || '') : '') || '').trim().slice(0, 80);
    (items || []).forEach(function (it) {
      if (!it) return;
      var label = String(it.label || '').trim().slice(0, 120);
      if (!label) return;
      var due = isValidYmd(it.due) ? it.due : null;
      var pid = (typeof postingId === 'string' && postingId) ? postingId : (it.postingId || null);
      var pidNorm = pid || null;
      var schoolName = String(it.school || baseSchool || '').trim().slice(0, 80);
      // 같은 이름·같은 공고의 할 일이 이미 있으면: 기한이 비어 있던 항목에 기한을 채워 넣는다
      var exact = null, loose = null;
      state.todos.forEach(function (t) {
        if (t.label !== label) return;
        if ((t.postingId || null) !== pidNorm) return;
        if ((t.due || null) === due) exact = exact || t;
        else if (!loose) loose = t;
      });
      if (exact) {
        if (!exact.school && schoolName) { exact.school = schoolName; saveTodos(); }
        return;
      }
      if (loose) {
        var touched = false;
        if (!loose.school && schoolName) { loose.school = schoolName; touched = true; }
        if (!loose.due && due) { loose.due = due; touched = true; }
        if (touched) { saveTodos(); if (added.indexOf(loose) === -1) added.push(loose); }
        return;
      }
      var t = {
        id: newId('td'), label: label, due: due, postingId: pidNorm, school: schoolName, docId: it.docId || null,
        source: source || 'manual', done: false, createdAt: new Date().toISOString()
      };
      state.todos.push(t);
      added.push(t);
    });
    if (added.length) saveTodos();
    return added;
  }

  function renderTodosSectionHTML(ctx) {
    if (!state.todos.length) return '';
    var list = sortedTodos();
    var total = list.length;
    var done = list.filter(function (t) { return t.done; }).length;
    var rows = list.map(function (t) {
      var dd = todoDday(t);
      var scName = todoSchoolName(t);
      var postOk = !!(t.postingId && getPosting(t.postingId));
      var scHTML = scName
        ? (postOk
            ? '<button type="button" class="todo-school is-link" data-action="open-detail" data-id="' + esc(t.postingId) + '" aria-label="' + esc(scName) + ' 공고 상세 보기">' + ICON.school + esc(scName) + '</button>'
            : '<span class="todo-school">' + ICON.school + esc(scName) + '</span>')
        : '<span class="todo-school is-unknown">' + ICON.school + '공고 확인</span>';
      return '<div class="todo-row' + (t.done ? ' is-done' : '') + '" data-todo-id="' + esc(t.id) + '">'
        + '<label class="applied-check todo-check' + (t.done ? ' is-on' : '') + '">'
        +   '<input type="checkbox" data-todo-check="' + esc(t.id) + '"' + (t.done ? ' checked' : '') + '>'
        +   '<span class="applied-box" aria-hidden="true">' + ICON.check + '</span>'
        +   '<span class="todo-label">' + esc(t.label) + '</span>'
        + '</label>'
        + '<div class="todo-school-row">' + scHTML + '</div>'
        + '<span class="ddl todo-dday ' + dd.cls + '">' + esc(dd.short) + '</span>'
        + (t.due ? '<span class="todo-due">' + esc(fmtTodoDue(t.due)) + '</span>' : '')
        + '<button type="button" class="todo-del" data-action="todo-delete" data-id="' + esc(t.id) + '" aria-label="' + esc(t.label) + ' 할 일 삭제">' + ICON.x + '</button>'
        + '</div>';
    }).join('');
    return '<section class="card todo-section" id="todoSection-' + esc(ctx) + '" aria-labelledby="todoTitle-' + esc(ctx) + '">'
      + '<div class="todo-head"><h2 class="todo-title" id="todoTitle-' + esc(ctx) + '">' + ICON.checkCircle + '서류·기한 할 일<span class="todo-count">' + done + '/' + total + ' 완료</span></h2>'
      + (done ? '<button type="button" class="link-inline todo-clear" data-action="todo-clear-done">완료 지우기</button>' : '')
      + '</div>'
      + '<p class="todo-desc">공고에서 뽑은 제출서류·마감이에요 · 체크하면 완료 저장</p>'
      + '<div class="todo-list">' + rows + '</div>'
      + '</section>';
  }

  function onToggleTodo(id, on) {
    var t = null;
    state.todos.forEach(function (x) { if (x.id === id) t = x; });
    if (!t) return;
    t.done = !!on;
    saveTodos();
    renderView();
  }

  function onTodoDelete(id) {
    var before = state.todos.length;
    state.todos = state.todos.filter(function (x) { return x.id !== id; });
    if (state.todos.length === before) return;
    saveTodos();
    renderView();
    toast('할 일을 삭제했어요');
  }

  function onTodoClearDone() {
    var done = state.todos.filter(function (x) { return x.done; }).length;
    if (!done) return;
    state.todos = state.todos.filter(function (x) { return !x.done; });
    saveTodos();
    renderView();
    toast('완료한 할 일 ' + done + '개를 지웠어요');
  }

  function onDetailDocTodos() {
    var p = getPosting(state.ui.detailId);
    if (!p) return;
    var docs = docFitItems(p.docs);
    if (!docs.length) { toast('공고에 제출서류 정보가 없어 담을 서류가 없어요', 'warn'); return; }
    var dl = resolveDeadline(p);
    var due = dl ? kstInfo(dl).ymd : null;
    var items = docs.map(function (it) { return { label: it.label + ' 제출', due: due, docId: it.id }; });
    var added = addTodoItems(items, p.id, 'posting', displaySchoolName(p) || '');
    if (!added.length) { toast('이미 할 일로 담겨 있어요'); return; }
    renderView();
    renderModal();
    toast('제출서류 ' + added.length + '개를 할 일로 담았어요' + (due ? ' (마감 ' + due.slice(5).replace('-', '/') + ')' : '') + ' — 저장·내 캘린더 하단에서 체크해요', 'ok');
  }

  /* 안내문에서 날짜·서류 추출 */
  function resolveNoticeDate(year, mo, d, now) {
    if (!(mo >= 1 && mo <= 12) || !(d >= 1 && d <= 31)) return null;
    var k = kstInfo(now || new Date());
    var y = year || k.y;
    if (y < 2000 || y > 2100) return null;
    var dayUTC = Date.UTC(y, mo - 1, d);
    var chk = new Date(dayUTC);
    if (chk.getUTCMonth() !== mo - 1 || chk.getUTCDate() !== d) return null;
    if (!year && dayUTC < k.dayUTC - 45 * 86400000) {
      y += 1;
      dayUTC = Date.UTC(y, mo - 1, d);
    }
    return { ymd: y + '-' + pad2(mo) + '-' + pad2(d) };
  }

  function findNoticeDates(text, now) {
    var out = [];
    var re = /(?:(\d{4})\s*[년./-]\s*)?(\d{1,2})\s*(?:월\s*|[./])\s*(\d{1,2})\s*일?/g;
    var m;
    while ((m = re.exec(text)) !== null) {
      var before = m.index > 0 ? text.charAt(m.index - 1) : '';
      var after = text.charAt(m.index + m[0].length);
      if (/\d/.test(before) || /\d/.test(after)) { if (m.index === re.lastIndex) re.lastIndex++; continue; }
      var resolved = resolveNoticeDate(m[1] ? Number(m[1]) : null, Number(m[2]), Number(m[3]), now);
      if (resolved) out.push({ raw: m[0], ymd: resolved.ymd });
      if (m.index === re.lastIndex) re.lastIndex++;
    }
    return out;
  }

  var NOTICE_DOC_EXTRA = ['지원서', '응시원서', '졸업증명서', '최종학력증명서', '포트폴리오', '어학성적표', '추천서', '개인정보 동의서'];
  var NOTICE_DOC_PREF = {
    resume: ['이력서'],
    cover: ['자기소개서', '자소서'],
    plan: ['수업계획서', '수업 계획서', '운영계획서', '운영 계획서', '프로그램 운영계획서', '지도안', '제안서'],
    career: ['경력증명서', '경력 증명서', '재직증명서'],
    cert: ['자격증 사본', '자격증', '면허증'],
    sexoffense: ['성범죄·아동학대 전력조회 동의서', '성범죄 전력조회', '성범죄', '아동학대', '전력조회'],
    health: ['채용신체검사서', '건강진단서', '건강검진', '신체검사'],
    tb: ['잠복결핵확인서', '잠복결핵', '결핵'],
    resident: ['주민등록등본', '주민등록초본', '등본', '초본', '주민등록'],
    bank: ['통장사본', '통장 사본', '통장', '계좌'],
    idcard: ['신분증 사본', '신분증']
  };

  function findDocTermsInChunk(chunk) {
    var low = String(chunk || '').toLowerCase();
    var found = [], seen = {};
    DOC_ITEMS.forEach(function (it) {
      var keys = NOTICE_DOC_PREF[it.id] || it.keys || [];
      var bestTerm = '';
      keys.forEach(function (k) {
        var kk = String(k || '').toLowerCase();
        if (!kk) return;
        if (low.indexOf(kk) !== -1 && String(k).length > bestTerm.length) bestTerm = String(k);
      });
      if (bestTerm && !seen[it.id]) { seen[it.id] = true; found.push({ id: it.id, term: bestTerm }); }
    });
    NOTICE_DOC_EXTRA.forEach(function (term) {
      var kk = String(term).toLowerCase();
      if (low.indexOf(kk) !== -1 && !seen['x:' + kk]) { seen['x:' + kk] = true; found.push({ id: null, term: term }); }
    });
    return found;
  }

  function guessNoticeLabel(chunk, dt) {
    var cleaned = String(chunk || '');
    if (dt && dt.raw) cleaned = cleaned.split(dt.raw).join(' ');
    cleaned = cleaned.replace(/\([월화수목금토일]\)/g, ' ');
    var stop = /^(까지|까지는|마감|마감일|제출|제출일|기한|이내|날짜|서류|및|또는|그리고|반드시|구비|첨부|준비|전까지|오전|오후|원본|사본|안에|까지\s*제출)$/;
    var words = cleaned.split(/[\s,·\/|]+/).map(function (w) { return w.replace(/^[^\w가-힣]+|[^\w가-힣]+$/g, ''); }).filter(function (w) {
      if (!w) return false;
      if (stop.test(w)) return false;
      if (/^\d+(부|명|시|분|차|주|일)$/.test(w)) return false;
      if (/^[월화수목금토일]$/.test(w)) return false;
      if (/^(은|는|를|을|에|까지|부터|및)$/.test(w)) return false;
      return w.length >= 2 && w.length <= 20;
    });
    if (!words.length) return /서류/.test(chunk) ? '서류 제출' : '';
    var label = words.slice(-2).join(' ');
    if (!/(제출|마감)/.test(label)) label += ' 제출';
    return label;
  }

  /* 안내문/공고문 텍스트 → [{ label, due, docId }] (무료 로컬 정규식 추출) */
  function extractNoticeTodos(raw, now) {
    now = now || new Date();
    var text = String(raw || '').replace(/\r/g, '\n');
    if (!text.trim()) return [];
    var chunks = text.replace(/([.!?。])\s+/g, '$1\n').split(/\n+/).map(function (s) { return s.trim(); }).filter(Boolean);
    var pieces = [];
    chunks.forEach(function (c) { c.split(/[;；]/).forEach(function (p) { if (p.trim()) pieces.push(p.trim()); }); });
    var items = [], seen = {};
    var push = function (label, due, docId) {
      label = String(label || '').trim().replace(/\s+/g, ' ').slice(0, 60);
      if (!label) return;
      var key = label.toLowerCase() + '|' + (due || '');
      if (seen[key]) return;
      seen[key] = true;
      items.push({ label: label, due: due || null, docId: docId || null });
    };
    pieces.forEach(function (chunk) {
      var docs = findDocTermsInChunk(chunk);
      var dates = findNoticeDates(chunk, now);
      var hasDueWord = /(까지|마감|제출|기한|마감일)/.test(chunk);
      var isDocList = /(제출\s*서류|제출서류|구비\s*서류|구비서류|첨부\s*서류|준비\s*서류)/.test(chunk);
      if (dates.length) {
        dates.forEach(function (dt) {
          if (docs.length) {
            docs.forEach(function (d) { push(d.term + ' 제출', dt.ymd, d.id); });
          } else if (hasDueWord) {
            var label = guessNoticeLabel(chunk, dt);
            if (label) push(label, dt.ymd, null);
          }
        });
      } else if (docs.length && (isDocList || /(제출|준비|첨부|구비)/.test(chunk))) {
        docs.forEach(function (d) { push(d.term + ' 제출', null, d.id); });
      }
    });
    return items;
  }

  /* ------------------------------------------------------------------ */
  /* v4 · 지원서류 빈칸 점검 (기기 전용 · 서버 미전송)                          */
  /* ------------------------------------------------------------------ */

  var BLANK_SAMPLE_TEXT = '이력서\n성명: [성명]\n생년월일: 1987-08-27\n연락처:\n주소: 서울시 [구]\n지원 분야: 방과후 코딩 강사\n경력사항: OOO초등학교 방과후 강사 (2023~2024)\n\n자기소개서\n성장 과정: ____\n지원 동기: 미기재\n\n(서명)';

  function analyzeBlankText(text) {
    var src = String(text || '');
    var out = { hits: [], filled: [], lineCount: 0, charCount: src.length };
    if (!src.trim()) return out;
    var lines = src.replace(/\r\n?/g, '\n').split('\n');
    out.lineCount = lines.length;
    var patterns = [
      { name: '대괄호 자리표시자', re: /\[[^\]\n]{1,24}\]/g },
      { name: '괄호 서명·성명 자리', re: /\((?:성명|이름|서명|인|날짜|연락처|생년월일|직위|소속)[^)\n]{0,12}\)/g },
      { name: '밑줄 빈칸', re: /_{2,}/g },
      { name: 'O·○ 자리표시자', re: /O{3,}|○{2,}|◯{2,}|□{2,}|△{2,}/g },
      { name: '미기재·빈칸 표기', re: /미기재|미작성|빈칸|작성\s*요망|기재\s*요망|입력\s*요망|추후\s*기재/g },
      { name: '값 없는 항목', re: /(?:^|[\s(\[·])(성명|이름|연락처|생년월일|이메일|주소|서명|날짜|직위|소속|학교명|과목|경력)\s*[:：]\s*(?=$|[|｜\/])/g, display: function (m) { return m[1] + ':'; } }
    ];
    var filledRe = /(성명|이름|연락처|생년월일|이메일|주소|서명|날짜|직위|소속|학교명|과목)\s*[:：]\s*([^\s|｜\/][^|｜\/]{0,40})$/;
    var seenHit = {};
    lines.forEach(function (line, i) {
      var trimmed = line.trim();
      if (!trimmed) return;
      patterns.forEach(function (pt) {
        pt.re.lastIndex = 0;
        var m;
        while ((m = pt.re.exec(line)) !== null) {
          if (out.hits.length >= 200) break;
          var matched = pt.display ? pt.display(m) : String(m[0]).trim();
          if (matched) {
            var key = (i + 1) + '|' + matched.toLowerCase();
            if (!seenHit[key]) {
              seenHit[key] = true;
              out.hits.push({ line: i + 1, pattern: pt.name, match: matched, sample: trimmed.length > 64 ? trimmed.slice(0, 62) + '…' : trimmed });
            }
          }
          if (m.index === pt.re.lastIndex) pt.re.lastIndex++;
        }
      });
      var fm = filledRe.exec(trimmed);
      if (fm) {
        var fval = String(fm[2]).trim();
        if (fval && !/(미기재|미작성|빈칸|_{2,}|O{3,}|\[[^\]]+\])/.test(fval)) {
          out.filled.push({ line: i + 1, label: fm[1], value: fval });
        }
      }
    });
    return out;
  }

  /* ------------------------------------------------------------------ */
  /* v4.2 · 지원서 자동 점검 (무료 · 기기 내 처리)                            */
  /*   - 파일(.txt/.md/.pdf/.docx) 또는 붙여넣기 텍스트를 기기 안에서만 파싱해        */
  /*     선택한 공고(학교명·과목·제출서류·연도·강사료·요일)와 대조한다.               */
  /*   - 파일 내용은 서버·localStorage 어디에도 저장/전송하지 않는다(메모리 전용).   */
  /* ------------------------------------------------------------------ */

  var APPCHECK_PDFJS_SRC = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.min.js';
  var APPCHECK_PDFJS_WORKER = 'https://cdn.jsdelivr.net/npm/pdfjs-dist@3.11.174/build/pdf.worker.min.js';
  var APPCHECK_JSZIP_SRC = 'https://cdn.jsdelivr.net/npm/jszip@3.10.1/dist/jszip.min.js';
  var APPCHECK_MAX_TEXT = 300000;
  var APPCHECK_MAX_FILE = 15 * 1024 * 1024;
  var appCheckScriptPromises = {};

  /* v4.2.2 · 제출서류 목록 — 상세 ‘제출서류 요약’과 ‘지원서 자동 점검’이 같은 목록·같은 기준을 쓴다.
     · 신청(접수) 단계에 내는 서류만 필수 점검 대상으로 삼는다.
     · ‘최종 합격자 추가 제출서류’ 같은 합격 후 서류는 참고(info)로만 보여 주고 경고로 세지 않는다. */
  var APPCHECK_DOC_ITEMS = [
    { id: 'application', label: '응시원서/이력서', keys: ['응시원서', '지원서', '이력서'] },
    { id: 'cover', label: '자기소개서', keys: ['자기소개서', '자소서'] },
    { id: 'plan', label: '수업계획서/운영계획서', keys: ['수업계획서', '수업 계획서', '운영계획서', '운영 계획서', '프로그램 계획서', '프로그램 연간 운영 계획서', '연간 운영 계획서', '지도계획서', '지도 계획서', '지도안', '제안서'] },
    { id: 'cert', label: '자격증/면허증', keys: ['자격증', '면허증', '면허'] },
    { id: 'career', label: '경력증명서', keys: ['경력증명서', '경력 증명서', '경력 증명', '재직증명서'] },
    { id: 'sexoffense', label: '성범죄·아동학대 전력조회 동의서', keys: ['성범죄', '아동학대', '아동 학대', '전력조회'] },
    { id: 'health', label: '채용신체검사서/건강진단서', keys: ['신체검사', '건강진단서', '건강검진', '건강검진결과서', '건강검진대체통보서'] },
    { id: 'tb', label: '잠복결핵확인서', keys: ['결핵'] },
    { id: 'resident', label: '주민등록등본/초본', keys: ['주민등록', '등본', '초본'] },
    { id: 'bank', label: '통장사본', keys: ['통장', '계좌'] },
    { id: 'idcard', label: '신분증 사본', keys: ['신분증'] },
    { id: 'privacy', label: '개인정보 수집·이용 동의서', keys: ['개인정보'] },
    { id: 'admininfo', label: '행정정보 공동이용 사전동의서', keys: ['행정정보', '공동이용', '행정정보공동이용'] },
    { id: 'edu', label: '최종학력증명서/졸업증명서', keys: ['학력증명', '학력 증명', '졸업증명', '졸업 증명', '졸업장', '졸업예정증명'] }
  ];

  var APPCHECK_SCHOOL_WORD_BLACKLIST = {
    '학기초': 1, '학기중': 1, '학기말': 1, '초중고': 1, '기초': 1, '최초': 1, '최고': 1, '중고': 1,
    '예초': 1, '매초': 1, '오전중': 1, '오후중': 1, '과정중': 1, '수업중': 1, '작업중': 1, '검토중': 1,
    '진행중': 1, '준비중': 1, '작성중': 1, '이용중': 1, '운영중': 1, '모집중': 1, '접수중': 1
  };

  function newAppCheckState(postingId) {
    return {
      postingId: postingId || null,
      open: false,
      tab: 'file',
      text: '',
      fileName: '',
      file: null, /* v4.3 · 방금 고른 File 객체(메모리 보관 · localStorage 저장 안 함) */
      note: '',
      error: '',
      result: null,
      busy: false
    };
  }

  function ensureAppCheck() {
    if (!state.ui.appCheck || state.ui.appCheck.postingId !== state.ui.detailId) {
      state.ui.appCheck = newAppCheckState(state.ui.detailId);
    }
    return state.ui.appCheck;
  }

  function loadScriptOnce(key, src) {
    if (!appCheckScriptPromises[key]) {
      appCheckScriptPromises[key] = new Promise(function (resolve, reject) {
        var s = document.createElement('script');
        s.src = src;
        s.async = true;
        s.onload = function () { resolve(true); };
        s.onerror = function () { appCheckScriptPromises[key] = null; reject(new Error('script-load-failed')); };
        document.head.appendChild(s);
      });
    }
    return appCheckScriptPromises[key];
  }

  function readFileArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      try {
        var fr = new FileReader();
        fr.onload = function () { resolve(fr.result); };
        fr.onerror = function () { reject(new Error('read-failed')); };
        fr.readAsArrayBuffer(file);
      } catch (e) { reject(e); }
    });
  }

  function decodeTextBuffer(buf) {
    var u8 = new Uint8Array(buf);
    var utf8 = '';
    try { utf8 = new TextDecoder('utf-8').decode(u8); } catch (e) { utf8 = ''; }
    var bad = (utf8.match(/\uFFFD/g) || []).length;
    if (bad > 0 && bad >= Math.max(2, utf8.length * 0.005)) {
      try {
        var euckr = new TextDecoder('euc-kr').decode(u8);
        if (euckr && (euckr.match(/\uFFFD/g) || []).length < bad) return euckr.replace(/^\uFEFF/, '');
      } catch (e2) {}
    }
    return utf8.replace(/^\uFEFF/, '');
  }

  function ensurePdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return loadScriptOnce('pdfjs', APPCHECK_PDFJS_SRC).then(function () {
      if (!window.pdfjsLib) throw new Error('pdfjs-unavailable');
      try { window.pdfjsLib.GlobalWorkerOptions.workerSrc = APPCHECK_PDFJS_WORKER; } catch (e) {}
      return window.pdfjsLib;
    });
  }

  function extractPdfText(buf) {
    return ensurePdfJs().then(function (pdfjsLib) {
      return pdfjsLib.getDocument({ data: new Uint8Array(buf) }).promise;
    }).then(function (pdf) {
      var maxPages = Math.min(pdf.numPages || 0, 40);
      var chain = Promise.resolve();
      var pages = [];
      for (var i = 1; i <= maxPages; i++) {
        (function (no) {
          chain = chain.then(function () {
            return pdf.getPage(no).then(function (page) {
              return page.getTextContent().then(function (tc) {
                var out = '';
                (tc.items || []).forEach(function (it) {
                  out += String(it.str || '') + (it.hasEOL ? '\n' : ' ');
                });
                pages.push(out.trim());
              });
            });
          });
        })(i);
      }
      return chain.then(function () {
        return { text: pages.join('\n\n'), numPages: pdf.numPages || 0, truncated: (pdf.numPages || 0) > maxPages };
      });
    });
  }

  /* DOCX: ZIP 중앙 디렉터리에서 word/document.xml만 꺼내 브라우저 DecompressionStream으로 압축 해제 */
  function readZipEntry(buf, targetName) {
    var u8 = new Uint8Array(buf);
    var dv = new DataView(buf);
    var eocd = -1;
    var minPos = Math.max(0, u8.length - 22 - 65535);
    for (var i = u8.length - 22; i >= minPos; i--) {
      if (u8[i] === 0x50 && u8[i + 1] === 0x4b && u8[i + 2] === 0x05 && u8[i + 3] === 0x06) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('not-zip');
    var totalEntries = dv.getUint16(eocd + 10, true);
    var cdOffset = dv.getUint32(eocd + 16, true);
    var p = cdOffset;
    for (var n = 0; n < totalEntries && p + 46 <= u8.length; n++) {
      if (dv.getUint32(p, true) !== 0x02014b50) break;
      var method = dv.getUint16(p + 10, true);
      var compSize = dv.getUint32(p + 20, true);
      var nameLen = dv.getUint16(p + 28, true);
      var extraLen = dv.getUint16(p + 30, true);
      var commentLen = dv.getUint16(p + 32, true);
      var localOffset = dv.getUint32(p + 42, true);
      var name = new TextDecoder('utf-8').decode(u8.subarray(p + 46, p + 46 + nameLen));
      if (name === targetName) {
        if (localOffset + 30 > u8.length || dv.getUint32(localOffset, true) !== 0x04034b50) throw new Error('bad-local-header');
        var lnameLen = dv.getUint16(localOffset + 26, true);
        var lextraLen = dv.getUint16(localOffset + 28, true);
        var dataStart = localOffset + 30 + lnameLen + lextraLen;
        return { method: method, data: u8.slice(dataStart, dataStart + compSize) };
      }
      p += 46 + nameLen + extraLen + commentLen;
    }
    return null;
  }

  function inflateRawBytes(u8) {
    var ds = new DecompressionStream('deflate-raw');
    var stream = new Blob([u8]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  function extractDocxXmlText(xml) {
    var s = String(xml || '');
    s = s.replace(/<w:instrText\b[^>]*>[\s\S]*?<\/w:instrText>/g, '');
    s = s.replace(/<w:tab\b[^>]*\/?>/g, '\t');
    s = s.replace(/<w:br\b[^>]*\/?>/g, '\n');
    s = s.replace(/<\/w:p>/g, '\n');
    s = s.replace(/<[^>]+>/g, '');
    s = s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, '&');
    return s.replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  }

  function extractDocxText(buf) {
    var entry = readZipEntry(buf, 'word/document.xml');
    if (!entry) throw new Error('docx-empty');
    var getXml;
    if (entry.method === 0) {
      getXml = Promise.resolve(new TextDecoder('utf-8').decode(entry.data));
    } else if (entry.method === 8) {
      if (typeof DecompressionStream !== 'undefined') {
        getXml = inflateRawBytes(entry.data).then(function (u8) { return new TextDecoder('utf-8').decode(u8); });
      } else {
        getXml = loadScriptOnce('jszip', APPCHECK_JSZIP_SRC).then(function () {
          if (!window.JSZip) throw new Error('jszip-unavailable');
          return window.JSZip.loadAsync(buf).then(function (zip) {
            var f = zip.file('word/document.xml');
            if (!f) throw new Error('docx-empty');
            return f.async('string');
          });
        });
      }
    } else {
      throw new Error('docx-unsupported-compression');
    }
    return getXml.then(function (xml) { return { text: extractDocxXmlText(xml) }; });
  }

  function appCheckCompact(s) {
    return String(s || '').replace(/\s+/g, '').toLowerCase();
  }

  /* v4.2.1 · HWP→PDF 등에서 글자마다 공백이 끼워진 텍스트를 점검용으로 정규화한다.
     - 정상 띄어쓰기 문장은 그대로 두고, 낱글자(1글자) 토큰이 2개 이상 연달아 있는 구간만 붙인다.
       예: '빛 가 온 초 등 학 교' → '빛가온초등학교', '0 1 0 - 1 2 3 4 - 5 6 7 8' → '010-1234-5678',
           'h o n g @ e x a m p l e . c o m' → 'hong@example.com', '2 0 2 7 학 년 도' → '2027학년도'
     - 줄바꿈은 유지해 줄 번호 샘플이 원문 위치를 그대로 가리키게 한다.
     - 원문(text)은 건드리지 않고 analyzeApplication 안에서만 점검용 복사본에 적용한다. */
  function normalizeTextForCheck(text) {
    var src = String(text || '').replace(/\r\n?/g, '\n');
    return src.split('\n').map(function (line) {
      var s = line.replace(/\t/g, ' ').trim();
      if (!s) return '';
      var tokens = s.split(/ +/).filter(function (t) { return t !== ''; });
      var out = [];
      var i = 0;
      while (i < tokens.length) {
        if (tokens[i].length === 1) {
          var j = i + 1;
          while (j < tokens.length && tokens[j].length === 1) j++;
          if (j - i >= 2) out.push(tokens.slice(i, j).join(''));
          else out.push(tokens[i]);
          i = j;
        } else {
          out.push(tokens[i]);
          i++;
        }
      }
      var joined = out.join(' ');
      /* 이메일 주변 공백 보정: 'a @ b . c o m'이 일부만 붙은 경우에도 주소로 인식되게 */
      if (joined.indexOf('@') !== -1) {
        joined = joined.replace(/\s*@\s*/g, '@');
        for (var k = 0; k < 3; k++) {
          joined = joined.replace(/([A-Za-z0-9])\s*\.\s*([A-Za-z])/g, '$1.$2');
        }
      }
      /* v4.2.2 · 경력 번호 같은 앞 숫자가 학교명에 붙지 않게 떼어 둔다: '0 2 연 희 고 등 학 교' → '02 연희고등학교' */
      joined = joined.replace(/(\d{1,4})(?=[가-힣A-Za-z○●◎_]{2,12}(?:초등학교|중학교|고등학교|유치원|특수학교))/g, '$1 ');
      return joined;
    }).join('\n');
  }

  function appCheckSchoolAliases(name) {
    var n = String(name || '').trim();
    if (!n) return [];
    var out = [n];
    var shortN = n.replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고').replace(/유치원$/, '유').replace(/특수학교$/, '특수');
    if (shortN !== n) out.push(shortN);
    return out;
  }

  function findSchoolMentionsInText(text) {
    var found = [], seen = {};
    var src = String(text || '');
    var m;
    var reFull = /([가-힣A-Za-z0-9]{2,12}(?:초등학교|중학교|고등학교|유치원|특수학교))/g;
    while ((m = reFull.exec(src)) !== null) {
      /* 앞에 붙은 경력 번호·기호(‘02’, ‘○’ 등)는 학교명으로 보지 않는다 */
      var nm = m[1].replace(/^[^가-힣A-Za-z]+/, '').replace(/^\d+(?=[가-힣A-Za-z])/, '');
      if (nm.length < 4) continue;
      if (!seen[nm]) { seen[nm] = true; found.push(nm); }
    }
    var reShort = /([가-힣]{2,7}[초중고])(?=[\s,.\/()\[\]~:;·]|에서|에는|에도|으로|로|의|에|는|은|와|과|도|만|부터|까지|$)/g;
    while ((m = reShort.exec(src)) !== null) {
      var s = m[1];
      if (s.length < 3) continue;
      if (APPCHECK_SCHOOL_WORD_BLACKLIST[s]) continue;
      if (/(?:초등학교|중학교|고등학교)$/.test(s)) continue;
      if (!seen[s]) { seen[s] = true; found.push(s); }
    }
    return found;
  }

  /* v4.2.2 · 과목 대조는 ‘공고에 적힌 과목(정확 일치)’과 ‘같은 분야의 유사 과목’을 나눠서 본다.
     · 예전에는 음악 계열 전체(피아노·바이올린·국악…)를 한 묶음으로 허용해 국악 공고에 ‘피아노’ 지원서가 통과했다.
     · 국악 ↔ 가야금·판소리·사물놀이는 같은 분야 유사로 보고 확인(주의)을 띄운다.
     · 피아노처럼 다른 악기·전공은 불일치 가능으로 경고한다. */
  var APPCHECK_FOREIGN_SKIP = {
    '정보': 1, '유아': 1, '특수': 1, '보건': 1, '상담': 1, '인성': 1, '진로': 1, '미디어': 1, '영화': 1, '연극': 1,
    '독서': 1, '논술': 1, '역사': 1, '도덕': 1, '사회': 1, '국어': 1, '음악': 1, '미술': 1, '체육': 1, '과학': 1,
    '영어': 1, '수학': 1, '한자': 1, '한문': 1, '가정': 1, '정보컴퓨터': 1, '보드게임': 1, '체스': 1, '바둑': 1
  };

  function appCheckSimilarForToken(tok) {
    var t = String(tok || '').toLowerCase().trim();
    if (!t) return [];
    var aliasKeys = Object.keys(SUBJECT_ALIASES);
    for (var i = 0; i < aliasKeys.length; i++) {
      if (aliasKeys[i].toLowerCase() === t) return (SUBJECT_ALIASES[aliasKeys[i]] || []).slice();
    }
    var best = null;
    aliasKeys.forEach(function (ak) {
      var list = SUBJECT_ALIASES[ak] || [];
      for (var j = 0; j < list.length; j++) {
        if (String(list[j]).toLowerCase() === t) {
          if (!best || list.length < best.length) best = list;
          break;
        }
      }
    });
    if (best) return best.slice();
    var bestCat = null, bestLen = 0;
    Object.keys(SUBJECT_DETECT).forEach(function (cat) {
      (SUBJECT_DETECT[cat] || []).forEach(function (kw) {
        var k = String(kw).toLowerCase();
        if (k.length < 2) return;
        if (t.indexOf(k) !== -1 || k.indexOf(t) !== -1) {
          if (k.length > bestLen) { bestLen = k.length; bestCat = cat; }
        }
      });
    });
    return bestCat ? (SUBJECT_DETECT[bestCat] || []).slice() : [];
  }

  function appCheckSubjectProfile(p) {
    var exact = [], seen = {};
    function addExact(kw) {
      kw = String(kw || '').trim();
      if (!kw) return;
      var key = kw.toLowerCase();
      if (seen[key]) return;
      seen[key] = true;
      exact.push(kw);
    }
    cleanSubjectTokens(p).forEach(addExact);
    var jf = String(p.jobField || '').trim();
    if (jf && !/^(초중등시간강사|기간제교원|시간강사|방과후|돌봄|기타|강사|교원)$/.test(jf)) {
      jf.split(/[,，·ㆍ\/]+/).forEach(function (t) { if (t.trim()) addExact(t.trim()); });
    }
    if (!exact.length) {
      (analyzePosting(p).hits || []).forEach(function (h) { addExact(h.label); });
      if (!exact.length && p.subjectGroupName) addExact(p.subjectGroupName);
    }

    var similar = [], seenSim = {};
    function addSimilar(kw) {
      kw = String(kw || '').trim();
      if (!kw) return;
      var key = kw.toLowerCase();
      if (seen[key] || seenSim[key]) return;
      seenSim[key] = true;
      similar.push(kw);
    }
    exact.forEach(function (tok) {
      appCheckSimilarForToken(tok).forEach(addSimilar);
    });

    var foreign = [], seenF = {};
    function addForeign(kw) {
      kw = String(kw || '').trim();
      if (!kw || kw.length < 2) return;
      var key = kw.toLowerCase();
      if (seen[key] || seenSim[key] || seenF[key] || APPCHECK_FOREIGN_SKIP[kw]) return;
      seenF[key] = true;
      foreign.push(kw);
    }
    SUBJECT_TOKEN_HINTS.forEach(addForeign);
    Object.keys(SUBJECT_DETECT).forEach(function (cat) {
      (SUBJECT_DETECT[cat] || []).forEach(addForeign);
    });
    Object.keys(SUBJECT_ALIASES).forEach(function (ak) {
      (SUBJECT_ALIASES[ak] || []).forEach(addForeign);
    });

    return { exact: exact, similar: similar, foreign: foreign };
  }

  /* v4.2.2 · 공고문에서 ‘신청 단계 제출서류’와 ‘최종 합격자·추가 제출서류’를 분리한다.
     · 예: ‘※ 최종 합격자 추가 제출서류 - 주민등록등본, 채용신체검사서, 잠복결핵확인서, 통장사본…’은
       신청 단계 필수서류가 아니므로 참고로만 보여 주고 경고로 세지 않는다.
     · 괄호 안 설명글(예: ‘* 기타 필요한 서류는 채용 확정 후 제출’)은 마커로 보지 않는다. */
  var APPCHECK_EXTRA_DOC_MARKER = /(?:(?:최종\s*합격자|최종합격자)\s*(?:추가\s*)?(?:제출|준비|서류|구비|임용|추가)|합격자\s*추가\s*제출|추가\s*제출\s*서류|합격\s*후\s*제출|임용\s*서류\s*제출|계약\s*시\s*제출|채용\s*확정\s*후\s*제출)/;

  function splitPostingDocText(p) {
    var mainParts = [], extraParts = [];
    ['docs', 'descExcerpt'].forEach(function (fld) {
      var raw = p && p[fld] ? String(p[fld]) : '';
      if (!raw.trim()) return;
      var inExtra = false;
      raw.replace(/\r\n?/g, '\n').split('\n').forEach(function (line) {
        var probe = line.replace(/\([^)]*\)/g, '').replace(/\s+/g, ' ').trim();
        if (APPCHECK_EXTRA_DOC_MARKER.test(probe)) {
          inExtra = true;
          extraParts.push(line);
          return;
        }
        if (inExtra && /^\s*\d{1,2}\s*\.\s*\S/.test(line)) inExtra = false;
        if (inExtra) extraParts.push(line); else mainParts.push(line);
      });
    });
    return {
      mainText: [p && p.title ? String(p.title) : ''].concat(mainParts).join('\n'),
      extraText: extraParts.join('\n')
    };
  }

  function appCheckDocsInText(text) {
    var hay = String(text || '').toLowerCase();
    var out = [];
    if (!hay.trim()) return out;
    APPCHECK_DOC_ITEMS.forEach(function (it) {
      var found = it.keys.some(function (k) { return hay.indexOf(String(k).toLowerCase()) !== -1; });
      if (found) out.push(it);
    });
    return out;
  }

  function appCheckRequiredDocs(p) {
    return appCheckDocsInText(splitPostingDocText(p).mainText);
  }

  function appCheckExtraDocs(p) {
    var split = splitPostingDocText(p);
    var mainIds = appCheckDocsInText(split.mainText).map(function (it) { return it.id; });
    return appCheckDocsInText(split.extraText).filter(function (it) { return mainIds.indexOf(it.id) === -1; });
  }

  function appCheckTargetYear(p) {
    var hay = [p.title, p.descExcerpt].filter(Boolean).join(' ');
    var m = hay.match(/(20\d{2})\s*학년도/);
    if (m) return Number(m[1]);
    if (p.workStart) {
      var y = Number(String(p.workStart).slice(0, 4));
      if (y >= 2000) return y;
    }
    return null;
  }

  function findValidPhones(text) {
    var out = [], seen = {};
    var re = /(?:^|[^\d])(0\d{1,2})\s*[-.]?\s*(\d{3,4})\s*[-.]?\s*(\d{4})(?![0-9])/g, m;
    while ((m = re.exec(text)) !== null) {
      var g2 = m[2], g3 = m[3];
      if (/^0+$/.test(g2) || /^0+$/.test(g3)) continue;
      var digits = (m[1] + g2 + g3).replace(/\D/g, '');
      if (digits.length < 9) continue;
      if (!seen[digits]) { seen[digits] = true; out.push(digits); }
    }
    return out;
  }

  function maskPhoneDigits(d) {
    var s = String(d || '');
    if (s.length >= 10) return s.slice(0, 3) + '-****-' + s.slice(-4);
    return s;
  }

  function maskEmailAddr(e) {
    var parts = String(e || '').split('@');
    if (parts.length !== 2) return e;
    var local = parts[0];
    return (local.length <= 2 ? local : local.slice(0, 2) + '***') + '@' + parts[1];
  }

  function analyzeApplication(text, p) {
    var rawSrc = String(text || '').replace(/\r\n?/g, '\n');
    var src = normalizeTextForCheck(rawSrc);
    var lines = src.split('\n');
    var checks = [];
    function push(section, status, label, detail, sample) {
      checks.push({ section: section, status: status, label: label, detail: detail || '', sample: sample || '' });
    }

    if (p) {
      /* ①-1 학교명 */
      var schoolName = displaySchoolName(p) || '';
      var aliases = appCheckSchoolAliases(schoolName);
      var compactHay = appCheckCompact(src);
      var targetMatched = false;
      aliases.forEach(function (a) {
        var c = appCheckCompact(a);
        if (c && compactHay.indexOf(c) !== -1) targetMatched = true;
      });
      if (!schoolName) {
        push('req', 'info', '학교명 확인 불가', '공고에 학교명이 없어 학교명 대조를 건너뜁니다.');
      } else if (targetMatched) {
        push('req', 'ok', '학교명 일치', '지원 공고 학교명(' + schoolName + ')이 지원서에 포함되어 있어요.');
      } else {
        var mentions = findSchoolMentionsInText(src);
        var other = mentions.filter(function (mm) {
          for (var k = 0; k < aliases.length; k++) {
            if (mm === aliases[k] || mm.indexOf(aliases[k]) !== -1 || aliases[k].indexOf(mm) !== -1) return false;
          }
          return true;
        });
        if (other.length) {
          push('req', 'fail', '다른 학교명', '지원 공고는 ‘' + schoolName + '’인데 지원서에서 ‘' + other[0] + '’이(가) 보여요. 이전 지원서를 그대로 쓰지 않았는지 확인하세요.');
        } else {
          push('req', 'warn', '학교명 미기재', '지원서에서 지원 학교명(‘' + schoolName + '’)이 보이지 않아요.');
        }
      }

      /* ①-2 과목·모집분야 — 정확 일치 / 같은 분야 유사 / 다른 과목 불일치를 구분 */
      var prof = appCheckSubjectProfile(p);
      var exactKws = prof.exact, similarKws = prof.similar, foreignKws = prof.foreign;
      if (!exactKws.length && !similarKws.length) {
        push('req', 'info', '과목·분야 정보 없음', '공고에 과목·모집분야 정보가 없어 이 항목은 건너뜁니다.');
      } else {
        var matchedExact = exactKws.filter(function (kw) { var k = appCheckCompact(kw); return k && compactHay.indexOf(k) !== -1; });
        var matchedSimilar = similarKws.filter(function (kw) { var k = appCheckCompact(kw); return k && compactHay.indexOf(k) !== -1; });
        var matchedForeign = [];
        if (!matchedExact.length && !matchedSimilar.length) {
          foreignKws.forEach(function (kw) {
            var k = appCheckCompact(kw);
            if (k && compactHay.indexOf(k) !== -1 && matchedForeign.indexOf(kw) === -1) matchedForeign.push(kw);
          });
        }
        var exactList = exactKws.slice(0, 4).join(', ') + (exactKws.length > 4 ? ' 외 ' + (exactKws.length - 4) + '개' : '');
        if (matchedExact.length) {
          push('req', 'ok', '과목·분야 키워드 포함', '공고 과목·분야와 맞는 키워드가 있어요: ' + matchedExact.slice(0, 5).join(', ') + (exactKws.length > 1 ? ' (공고 과목: ' + exactList + ')' : ''));
        } else if (matchedSimilar.length) {
          push('req', 'warn', '과목·분야 유사 키워드 확인', '공고 과목은 ‘' + exactList + '’인데 지원서에는 같은 분야의 유사 과목(‘' + matchedSimilar.slice(0, 4).join(', ') + '’)만 보여요. 공고 과목명과 함께 적었는지 확인하세요.');
        } else if (matchedForeign.length) {
          push('req', 'warn', '과목 불일치 가능', '공고 과목은 ‘' + exactList + '’인데 지원서에는 다른 과목 키워드(‘' + matchedForeign.slice(0, 4).join(', ') + '’)가 보여요. 다른 공고용 지원서를 그대로 쓰지 않았는지 확인하세요.');
        } else {
          var kwAll = exactKws.concat(similarKws);
          var sampleKw = kwAll.slice(0, 5).join(', ') + (kwAll.length > 5 ? ' 외 ' + (kwAll.length - 5) + '개' : '');
          push('req', 'warn', '과목·분야 키워드 누락', '공고 과목·분야 키워드가 지원서에서 보이지 않아요: ' + sampleKw);
        }
      }

      /* ①-3 제출서류 키워드 — 신청 단계 서류만 점검하고, 합격 후 추가 서류는 참고로 분리 */
      var reqDocs = appCheckRequiredDocs(p);
      var extraDocs = appCheckExtraDocs(p);
      if (!reqDocs.length && !extraDocs.length) {
        push('req', 'info', '제출서류 정보 없음', '공고에 제출서류 목록이 없어 제출서류 점검은 건너뜁니다. 원문 공고를 확인해 주세요.');
      } else {
        var docsIncluded = [], docsMissing = [];
        reqDocs.forEach(function (it) {
          var has = it.keys.some(function (k) { return compactHay.indexOf(appCheckCompact(k)) !== -1; });
          if (has) docsIncluded.push(it); else docsMissing.push(it);
        });
        if (docsIncluded.length) {
          push('req', 'ok', '제출서류: ' + docsIncluded[0].label + (docsIncluded.length > 1 ? ' 외 ' + (docsIncluded.length - 1) + '종' : ''),
            '지원서 파일에서 확인된 제출서류 ' + docsIncluded.length + '종: ' + docsIncluded.map(function (x) { return x.label; }).join(', '));
        }
        if (docsMissing.length) {
          push('req', 'warn', '제출서류 누락 확인: ' + docsMissing[0].label + (docsMissing.length > 1 ? ' 외 ' + (docsMissing.length - 1) + '종' : ''),
            '이 파일에서 아래 서류 이름이 보이지 않아요. 별도 파일로 제출했거나 다른 표현으로 적었다면 직접 확인하세요: ' + docsMissing.map(function (x) { return x.label; }).join(', '));
        }
        if (!reqDocs.length) {
          push('req', 'info', '신청 단계 제출서류 정보 없음', '공고문에서 신청 단계 제출서류 목록을 찾지 못했어요. 원문 공고를 확인해 주세요.');
        }
        if (extraDocs.length) {
          push('ref', 'info', '최종 합격자·추가 제출서류(참고) ' + extraDocs.length + '종',
            '최종 합격 후·계약 시 내는 서류라 신청 단계 점검에서는 뺐어요: ' + extraDocs.map(function (x) { return x.label; }).join(', '));
        }
      }

      /* ①-4 강사료 언급(있는 경우만) */
      if (isFiniteNum(p.payAmount) && p.payAmount > 0) {
        var payRe = /(?:강사료|시급|차시당|시간당|수당|급여)[^\n\d]{0,14}((?:\d{1,3}(?:,\d{3})+|\d{3,7}))\s*원/g, pm;
        var payVals = [];
        while ((pm = payRe.exec(src)) !== null) payVals.push(Number(pm[1].replace(/,/g, '')));
        if (payVals.length) {
          var same = payVals.some(function (v) { return Math.abs(v - p.payAmount) < 1; });
          var diff = payVals.filter(function (v) { return Math.abs(v - p.payAmount) >= 1; });
          if (same && !diff.length) {
            push('req', 'ok', '강사료 언급', '지원서에 적은 강사료가 공고와 일치해요(' + fmtNum(p.payAmount) + '원).');
          } else {
            push('req', 'warn', '강사료 불일치 확인', '지원서에 적은 강사료 ' + fmtNum(diff[0]) + '원이 공고(' + payTextInfo(p).text + ')와 달라요.');
          }
        }
      }

      /* ①-5 요일 언급(있는 경우만) */
      var pa = analyzePosting(p);
      if (!pa.ambiguousSchedule) {
        var pDays = (Array.isArray(p.days) && p.days.length) ? p.days.slice() : [];
        if (!pDays.length && Array.isArray(p.schedules)) {
          p.schedules.forEach(function (s) {
            if (s && Number(s.day) >= 1 && Number(s.day) <= 7 && pDays.indexOf(Number(s.day)) === -1) pDays.push(Number(s.day));
          });
        }
        if (pDays.length) {
          var dayMap = { '월': 1, '화': 2, '수': 3, '목': 4, '금': 5, '토': 6, '일': 7 };
          var dayRe = /(?:매주\s*|매\s*)?([월화수목금토일])\s*요일/g, dm;
          var mentioned = [], mset = {};
          while ((dm = dayRe.exec(src)) !== null) {
            var dd = dayMap[dm[1]];
            if (!mset[dd]) { mset[dd] = true; mentioned.push(dd); }
          }
          if (mentioned.length) {
            var overlap = mentioned.filter(function (d) { return pDays.indexOf(d) !== -1; });
            var daysTxt = pDays.slice().sort(function (a, b) { return a - b; }).map(function (d) { return DAY_NAMES[d]; }).join('·');
            var mentionTxt = mentioned.map(function (d) { return DAY_NAMES[d] + '요일'; }).join(', ');
            if (overlap.length) push('req', 'ok', '요일 언급', '지원서 요일 언급(' + mentionTxt + ')이 공고 수업 요일(' + daysTxt + ')과 겹쳐요.');
            else push('req', 'warn', '요일 불일치 확인', '지원서에 적은 요일(' + mentionTxt + ')이 공고 수업 요일(' + daysTxt + ')과 맞지 않아요.');
          }
        }
      }
    }

    /* ②-1 빈칸·자리표시자 */
    var phPatterns = [
      { name: 'O·0·X 자리표시자', re: /(^|[^0-9A-Za-z,.])((?:O{3,}|○{2,}|0{3,}|X{3,}))(?![0-9A-Za-z])/g, group: 2 },
      { name: '밑줄 빈칸', re: /_{2,}/g, group: 0 },
      { name: '문구 자리표시자', re: /여\s*기\s*에\s*입\s*력|작\s*성\s*예\s*시|홍\s*길\s*동|미\s*기\s*재|미\s*작\s*성|작\s*성\s*요\s*망|입\s*력\s*요\s*망/g, group: 0 },
      { name: '괄호 자리표시자', re: /[\(\[]\s*(?:날\s*짜|이\s*름|성\s*명|연\s*락\s*처|학\s*교\s*명|과\s*목|지\s*원\s*분\s*야|생\s*년\s*월\s*일|주\s*소|이\s*메\s*일)\s*[)\)\]]/g, group: 0 },
      { name: '대괄호 자리표시자', re: /\[[^\]\n]{1,20}\]/g, group: 0 }
    ];
    var phHits = [];
    var seenPh = {};
    lines.forEach(function (line, i) {
      var trimmed = line.trim();
      if (!trimmed) return;
      phPatterns.forEach(function (pt) {
        pt.re.lastIndex = 0;
        var m;
        while ((m = pt.re.exec(line)) !== null) {
          var matched = String(pt.group ? m[pt.group] : m[0]).trim();
          if (!matched) continue;
          /* v4.2.2 · 010-0000-0000 같은 자리표시자 전화번호는 ‘연락처 없음’에서 한 번만 알린다(이중 집계 방지) */
          if (/^0+$/.test(matched) && /(?:^|[^0-9])0\d{1,2}\s*[-.)]?\s*0{3,4}\s*[-.)]?\s*0{4}(?![0-9])/.test(line)) continue;
          var key = (i + 1) + '|' + matched.toLowerCase();
          if (!seenPh[key]) {
            seenPh[key] = true;
            phHits.push({ line: i + 1, pattern: pt.name, match: matched, sample: trimmed.length > 70 ? trimmed.slice(0, 68) + '…' : trimmed });
          }
          if (m.index === pt.re.lastIndex) pt.re.lastIndex++;
        }
      });
    });
    if (phHits.length) {
      phHits.slice(0, 12).forEach(function (h) {
        push('error', 'fail', '빈칸·자리표시자: ' + h.match, h.line + '번째 줄 · ' + h.pattern, h.sample);
      });
      if (phHits.length > 12) push('error', 'fail', '빈칸·자리표시자 외 ' + (phHits.length - 12) + '곳', '자리표시자가 더 남아 있어요. 원문을 확인해 주세요.');
    } else {
      push('error', 'ok', '빈칸·자리표시자 없음', 'OOO·000·___·홍길동 같은 빈칸 표시가 없어요.');
    }

    /* v4.4 · 빈칸 점검(analyzeBlankText)에서만 잡히는 빈칸·값 없는 항목도 함께 합쳐 ‘한 번에 점검’ */
    var blankRes = analyzeBlankText(src);
    var phMatchSeen = {};
    phHits.forEach(function (h) { phMatchSeen[String(h.match).toLowerCase()] = true; });
    var extraBlank = (blankRes.hits || []).filter(function (h) { return !phMatchSeen[String(h.match).toLowerCase()]; });
    if (extraBlank.length) {
      extraBlank.slice(0, 8).forEach(function (h) {
        push('error', 'fail', '빈칸·자리표시자: ' + h.match, h.line + '번째 줄 · ' + h.pattern, h.sample);
      });
      if (extraBlank.length > 8) push('error', 'fail', '빈칸·자리표시자 외 ' + (extraBlank.length - 8) + '곳', '빈칸 표시가 더 남아 있어요. 원문을 확인해 주세요.');
    }
    if (blankRes.filled && blankRes.filled.length) {
      var filledNames = [];
      blankRes.filled.forEach(function (f) { if (filledNames.indexOf(f.label) === -1) filledNames.push(f.label); });
      push('error', 'ok', '작성된 항목 ' + blankRes.filled.length + '개', '값이 채워진 항목: ' + filledNames.slice(0, 6).join(', ') + (filledNames.length > 6 ? ' 외' : ''));
    }

    /* ②-2 연락처(전화·이메일) */
    var phones = findValidPhones(src);
    if (phones.length) {
      push('error', 'ok', '연락처(전화번호)', '전화번호 형식이 확인돼요: ' + maskPhoneDigits(phones[0]));
    } else {
      push('error', 'fail', '연락처(전화번호) 없음', '전화번호가 지원서에서 보이지 않아요.');
    }
    var emailRe = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/g;
    var emails = src.match(emailRe) || [];
    if (emails.length) {
      push('error', 'ok', '이메일', '이메일 주소가 확인돼요: ' + maskEmailAddr(emails[0]));
    } else if (src.indexOf('@') !== -1) {
      push('error', 'warn', '이메일 형식 확인', '‘@’가 있지만 올바른 이메일 형식으로 보이지 않아요.');
    } else {
      push('error', 'warn', '이메일 없음', '이메일 주소가 지원서에서 보이지 않아요.');
    }

    /* ②-3 예전 연도(이전 공고·이전 지원서 재사용) */
    if (p) {
      var targetYear = appCheckTargetYear(p);
      if (targetYear) {
        var yearRe = /(20\d{2})\s*(?:년|학년도)/g, ym;
        var staleHits = [], seenStale = {};
        lines.forEach(function (line, i) {
          yearRe.lastIndex = 0;
          var trimmed = line.trim();
          if (!trimmed) return;
          while ((ym = yearRe.exec(line)) !== null) {
            var yy = Number(ym[1]);
            if (yy <= targetYear - 2) {
              var sk = (i + 1) + '|' + yy;
              if (!seenStale[sk]) {
                seenStale[sk] = true;
                staleHits.push({ line: i + 1, year: yy, sample: trimmed.length > 70 ? trimmed.slice(0, 68) + '…' : trimmed });
              }
            }
          }
        });
        if (staleHits.length) {
          staleHits.slice(0, 6).forEach(function (h) {
            push('error', 'warn', '날짜·연도 확인: ' + h.year + '년', '공고 기준 ' + targetYear + '학년도인데 ‘' + h.year + '년’이 적혀 있어요. 이전 지원서인지 확인하세요(경력 연도면 괜찮아요).', h.sample);
          });
        } else {
          var targetMentionRe = new RegExp('(^|[^0-9])' + targetYear + '\\s*(?:학년도|년)');
          if (targetMentionRe.test(src)) {
            push('error', 'ok', '지원 연도', '공고 기준 ' + targetYear + '학년도와 맞아요.');
          }
        }
      }
    }

    var failN = 0, warnN = 0, okN = 0;
    checks.forEach(function (c) {
      if (c.status === 'fail') failN++;
      else if (c.status === 'warn') warnN++;
      else if (c.status === 'ok') okN++;
    });
    return { checks: checks, fail: failN, warn: warnN, ok: okN, need: failN + warnN, total: checks.length, charCount: src.length };
  }

  /* ---- v4.2 UI ---- */

  function appCheckSummaryBadgeHTML(res) {
    if (!res) return '';
    if (res.need > 0) {
      var cls = res.fail > 0 ? 'is-fail' : 'is-warn';
      return '<span class="appcheck-badge ' + cls + '">확인 필요 ' + res.need + '건</span>';
    }
    return '<span class="appcheck-badge is-ok">양호 ' + res.ok + '건</span>';
  }

  function appCheckStatusHTML(ac) {
    var out = '';
    if (ac.fileName) {
      out += '<div class="appcheck-fileline">' + ICON.save + '<span>선택한 파일: <b>' + esc(ac.fileName) + '</b></span></div>';
    }
    if (ac.note) out += '<div class="appcheck-note">' + esc(ac.note) + '</div>';
    if (ac.error) out += '<div class="appcheck-note err">' + ICON.alert + '<span>' + esc(ac.error) + '</span></div>';
    if (ac.busy) out += '<div class="appcheck-note">파일을 읽는 중이에요…</div>';
    return out;
  }

  function appCheckRowHTML(c) {
    var ico = c.status === 'ok' ? ICON.checkCircle : (c.status === 'info' ? ICON.info : ICON.alert);
    return '<div class="appcheck-row ' + esc(c.status) + '">'
      + '<span class="appcheck-ico">' + ico + '</span>'
      + '<div class="appcheck-row-main"><b>' + esc(c.label) + '</b>'
      + '<span>' + esc(c.detail || '') + '</span>'
      + (c.sample ? '<em class="appcheck-sample">' + esc(c.sample) + '</em>' : '')
      + '</div></div>';
  }

  function appCheckResultHTML(res) {
    if (!res) {
      return '<div class="appcheck-empty">파일을 고르거나 내용을 붙여넣고 ‘점검하기’를 누르면 빈칸·제출서류·과목·날짜를 한 번에 확인해 드려요.</div>';
    }
    if (!res.total) return '<div class="appcheck-empty">점검할 항목이 없어요.</div>';
    var tone = res.need > 0 ? (res.fail > 0 ? 'fail' : 'warn') : 'ok';
    var ico = tone === 'ok' ? ICON.checkCircle : ICON.alert;
    var html = '<div class="appcheck-summary ' + tone + '">' + ico
      + '<div class="appcheck-summary-main"><b>즉시 확인 필요 ' + res.need + '건 · 양호 ' + res.ok + '건</b>'
      + '<span>' + (res.need > 0 ? ('오류 ' + res.fail + '건 · 확인 필요 ' + res.warn + '건') : '공고 요건과 맞게 쓰였어요') + '</span></div></div>';
    ['req', 'error', 'ref'].forEach(function (sec) {
      var rows = res.checks.filter(function (c) { return c.section === sec; });
      if (!rows.length) return;
      var secTitle = sec === 'req' ? '① 공고 요건 (학교·과목·서류)' : (sec === 'error' ? '② 빈칸·연락처·날짜' : '참고 · 합격 후 추가 서류');
      html += '<div class="appcheck-sec"><div class="appcheck-sec-title">' + secTitle + '</div>'
        + rows.map(appCheckRowHTML).join('') + '</div>';
    });
    return html;
  }

  /* v4.4 · ‘지원서 자동 점검’ + ‘내 지원서류 빈칸 점검’ → 접이식 카드 ‘지원서 점검’ 1개로 통합 */
  function renderAppCheckCardHTML(p) {
    var ac = ensureAppCheck();
    var open = !!ac.open;
    var tab = ac.tab === 'paste' ? 'paste' : 'file';
    return '<div class="appcheck-card" id="appCheckBlock" data-appcheck-card>'
      + '<button type="button" class="appcheck-head" data-action="appcheck-toggle" aria-expanded="' + (open ? 'true' : 'false') + '" aria-controls="appCheckBody">'
      +   '<span class="appcheck-head-main"><span class="appcheck-title">지원서 점검</span><span class="pid-tag">' + ICON.shield + '무료 · 기기 내 처리</span>' + appCheckSummaryBadgeHTML(ac.result) + '</span>'
      +   '<span class="appcheck-chev" aria-hidden="true">' + ICON.chevron + '</span>'
      + '</button>'
      + '<p class="appcheck-privacy">' + ICON.shield + '<span>서버 미전송 · 이 기기 안에서만 점검해요.</span></p>'
      + '<div class="appcheck-body" id="appCheckBody"' + (open ? '' : ' hidden') + '>'
      +   '<div class="seg seg-full seg-appcheck" role="tablist" aria-label="지원서 입력 방법">'
      +     '<button type="button" class="seg-btn' + (tab === 'file' ? ' is-active' : '') + '" data-action="appcheck-tab" data-tab="file" role="tab" aria-selected="' + (tab === 'file') + '">파일 올리기</button>'
      +     '<button type="button" class="seg-btn' + (tab === 'paste' ? ' is-active' : '') + '" data-action="appcheck-tab" data-tab="paste" role="tab" aria-selected="' + (tab === 'paste') + '">직접 붙여넣기</button>'
      +   '</div>'
      +   '<div class="appcheck-pane" data-appcheck-pane="file"' + (tab === 'file' ? '' : ' hidden') + '>'
      +     '<div class="appcheck-dropzone" data-appcheck-dropzone>'
      +       '<div class="appcheck-drop-text">' + ICON.upload + '<span>지원서 파일을 여기로 끌어다 놓거나</span></div>'
      +       '<label class="btn btn-primary btn-sm upload-inline">' + ICON.upload + '파일 선택(텍스트·PDF·워드)<input type="file" class="file-input-hidden appcheck-file" accept=".txt,.md,.markdown,.pdf,.docx,.hwp,.hwpx,text/plain,text/markdown,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"></label>'
      +     '</div>'
      +     '<p class="appcheck-hint">한글 파일은 여기서 바로 읽기 어려워요. PDF·워드·텍스트 파일로 저장하거나 ‘직접 붙여넣기’로 옮겨 주세요.</p>'
      +     '<div class="appcheck-status" data-appcheck-status>' + appCheckStatusHTML(ac) + '</div>'
      +   '</div>'
      +   '<div class="appcheck-pane" data-appcheck-pane="paste"' + (tab === 'paste' ? '' : ' hidden') + '>'
      +     '<textarea class="input appcheck-text" rows="5" placeholder="이력서·자기소개서·수업계획서 내용을 붙여넣으세요. 한글 파일도 전체를 복사해 붙여넣으면 점검할 수 있어요." aria-label="점검할 지원서 본문">' + esc(ac.text || '') + '</textarea>'
      +     '<div class="appcheck-actions">'
      +       '<button type="button" class="btn btn-primary btn-sm" data-action="appcheck-run">' + ICON.check + '점검하기</button>'
      +       '<button type="button" class="btn btn-ghost btn-sm" data-action="appcheck-sample">예시로 보기</button>'
      +       '<button type="button" class="btn btn-ghost btn-sm" data-action="appcheck-sample-copy" aria-label="예시 내용 복사">복사</button>'
      +       '<button type="button" class="btn btn-ghost btn-sm" data-action="appcheck-clear">지우기</button>'
      +     '</div>'
      +     '<div class="appcheck-status" data-appcheck-status>' + appCheckStatusHTML(ac) + '</div>'
      +   '</div>'
      +   '<div class="appcheck-result" data-appcheck-result>' + appCheckResultHTML(ac.result) + '</div>'
      + '</div>'
      + '</div>';
  }

  function updateAppCheckCardUI() {
    var card = document.querySelector('[data-appcheck-card]');
    if (!card) return;
    var p = getPosting(state.ui.detailId);
    if (!p) return;
    var tmp = document.createElement('div');
    tmp.innerHTML = renderAppCheckCardHTML(p);
    if (tmp.firstChild) card.parentNode.replaceChild(tmp.firstChild, card);
    updateMailShareUI(); /* v4.3 · 고른 서류 파일이 있으면 이메일 지원 블록에 '내 서류 파일 공유하기' 표시 */
  }

  function refreshAppCheckDynamic() {
    var ac = ensureAppCheck();
    var headMain = document.querySelector('[data-appcheck-card] .appcheck-head-main');
    if (headMain) {
      var old = headMain.querySelector('.appcheck-badge');
      if (old && old.parentNode) old.parentNode.removeChild(old);
      var badge = appCheckSummaryBadgeHTML(ac.result);
      if (badge) {
        var tmp = document.createElement('span');
        tmp.innerHTML = badge;
        if (tmp.firstChild) headMain.appendChild(tmp.firstChild);
      }
    }
    var resEl = document.querySelector('[data-appcheck-result]');
    if (resEl) resEl.innerHTML = appCheckResultHTML(ac.result);
    $all('[data-appcheck-status]').forEach(function (el) { el.innerHTML = appCheckStatusHTML(ac); });
  }

  function onAppCheckToggle() {
    var ac = ensureAppCheck();
    ac.open = !ac.open;
    updateAppCheckCardUI();
    var btn = document.querySelector('[data-appcheck-card] .appcheck-head');
    if (btn && btn.focus) { try { btn.focus({ preventScroll: true }); } catch (e) { btn.focus(); } }
  }

  function onAppCheckTab(el) {
    var ac = ensureAppCheck();
    ac.tab = el.getAttribute('data-tab') === 'paste' ? 'paste' : 'file';
    updateAppCheckCardUI();
  }

  function onAppCheckRun() {
    var p = getPosting(state.ui.detailId);
    if (!p) return;
    var ac = ensureAppCheck();
    var card = document.querySelector('[data-appcheck-card]');
    var ta = card ? card.querySelector('.appcheck-text') : null;
    var text = ta ? ta.value : (ac.text || '');
    if (String(text).trim().length < 10) {
      toast('점검할 지원서 내용을 붙여넣어 주세요', 'warn');
      if (ta) ta.focus();
      return;
    }
    ac.text = String(text).slice(0, APPCHECK_MAX_TEXT);
    ac.error = '';
    ac.result = analyzeApplication(ac.text, p);
    ac.note = '붙여넣은 내용 ' + fmtNum(ac.text.length) + '글자를 점검했어요 · 기기 안에서만 처리';
    refreshAppCheckDynamic();
    var n = ac.result.need;
    toast(n ? '지원서 점검 완료 · 즉시 확인 필요 ' + n + '건' : '지원서 점검 완료 · 공고 요건과 맞아요', n ? 'warn' : 'ok');
  }

  /* v4.4 · 예시 서류로 빈칸·서류·과목·날짜 점검을 바로 보여 준다 */
  function onAppCheckSample() {
    var p = getPosting(state.ui.detailId);
    var ac = ensureAppCheck();
    ac.tab = 'paste';
    ac.open = true;
    ac.text = BLANK_SAMPLE_TEXT;
    ac.fileName = '';
    ac.file = null;
    ac.error = '';
    ac.result = analyzeApplication(BLANK_SAMPLE_TEXT, p);
    ac.note = '예시 서류로 점검했어요 (실제 서류는 내 파일·내용으로 다시 점검해 주세요)';
    updateAppCheckCardUI();
    toast('예시 서류로 점검을 해 봤어요', 'ok');
  }

  /* v4.6.9 · 예시 내용 1탭 복사 */
  function onAppCheckSampleCopy() {
    copyPlainText(BLANK_SAMPLE_TEXT, function (ok) {
      toast(ok ? '예시 내용을 복사했어요' : '복사하지 못했어요 — 내용을 길게 눌러 복사해 주세요', ok ? 'ok' : 'error', 3000);
    });
  }

  function onAppCheckClear() {
    var ac = ensureAppCheck();
    ac.text = '';
    ac.fileName = '';
    ac.file = null;
    ac.note = '';
    ac.error = '';
    ac.result = null;
    ac.busy = false;
    updateAppCheckCardUI();
  }

  function onAppCheckFileChange(input) {
    var f = input.files && input.files[0];
    if (f) handleAppCheckFile(f);
    input.value = '';
  }

  function handleAppCheckFile(file) {
    var ac = ensureAppCheck();
    var name = String(file.name || '');
    var ext = name.indexOf('.') !== -1 ? name.split('.').pop().toLowerCase() : '';
    var size = Number(file.size || 0);
    ac.fileName = name;
    ac.file = null;
    ac.note = '';
    ac.error = '';
    ac.result = null;
    ac.text = '';
    ac.busy = false;

    if (size > APPCHECK_MAX_FILE) {
      ac.error = '파일이 너무 커요(15MB 이하 파일을 골라 주세요).';
      updateAppCheckCardUI();
      return;
    }
    if (ext === 'hwp' || ext === 'hwpx') {
      ac.error = '한글 파일은 여기서 바로 읽지 못해요. PDF·워드·텍스트 파일로 저장하거나 글자를 붙여넣어 주세요.';
      updateAppCheckCardUI();
      toast('한글 파일은 바로 읽지 못해요 — PDF·워드·텍스트 파일로 저장하거나 붙여넣어 주세요', 'warn', 3200);
      return;
    }
    if (ext === 'doc') {
      ac.error = '예전 워드 파일은 읽지 못해요. PDF·워드·텍스트 파일로 저장하거나 글자를 붙여넣어 주세요.';
      updateAppCheckCardUI();
      return;
    }
    var isText = ext === 'txt' || ext === 'md' || ext === 'markdown' || ext === 'csv' || /^text\//.test(file.type || '');
    var isPdf = ext === 'pdf' || file.type === 'application/pdf';
    var isDocx = ext === 'docx' || file.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (!isText && !isPdf && !isDocx) {
      ac.error = '텍스트·PDF·워드 파일을 골라 주세요. 다른 문서는 글자를 복사해 붙여넣으면 돼요.';
      updateAppCheckCardUI();
      return;
    }

    ac.file = file; /* v4.3 · 메일 앱으로 바로 넘길 File 객체(메모리 전용) */
    ac.busy = true;
    updateAppCheckCardUI();
    var postingId = ac.postingId;

    readFileArrayBuffer(file).then(function (buf) {
      if (isText) return { text: decodeTextBuffer(buf), kind: 'text' };
      if (isDocx) return extractDocxText(buf).then(function (r) { return { text: r.text, kind: 'docx' }; });
      return extractPdfText(buf).then(function (r) { return { text: r.text, kind: 'pdf', numPages: r.numPages, truncated: r.truncated }; });
    }).then(function (res) {
      if (!state.ui.appCheck || state.ui.appCheck.postingId !== postingId) return;
      ac = state.ui.appCheck;
      ac.busy = false;
      var text = String(res.text || '').replace(/^\uFEFF/, '').trim();
      if (!text || text.replace(/\s+/g, '').length < 5) {
        if (res.kind === 'pdf') ac.error = '문서에서 글자를 찾지 못했어요. 사진으로 찍은 문서는 읽을 수 없어요. 글자를 복사해 붙여넣어 주세요.';
        else if (res.kind === 'docx') ac.error = '워드 파일에서 글자를 찾지 못했어요. 내용을 복사해 붙여넣어 주세요.';
        else ac.error = '파일이 비어 있거나 글자를 찾지 못했어요.';
        ac.text = '';
        ac.result = null;
        updateAppCheckCardUI();
        toast('파일에서 점검할 텍스트를 찾지 못했어요', 'warn', 3000);
        return;
      }
      if (text.length > APPCHECK_MAX_TEXT) text = text.slice(0, APPCHECK_MAX_TEXT);
      ac.text = text;
      ac.error = '';
      ac.result = analyzeApplication(text, getPosting(postingId));
      ac.note = '파일 ‘' + name + '’에서 ' + fmtNum(text.length) + '글자를 읽었어요'
        + (res.kind === 'pdf' && res.truncated ? ' (앞 40쪽까지)' : '')
        + ' · 기기 안에서만 처리';
      updateAppCheckCardUI();
      var n = ac.result.need;
      toast(n ? '지원서 점검 완료 · 즉시 확인 필요 ' + n + '건' : '지원서 점검 완료 · 공고 요건과 맞아요', n ? 'warn' : 'ok');
    }).catch(function (err) {
      if (!state.ui.appCheck || state.ui.appCheck.postingId !== postingId) return;
      ac = state.ui.appCheck;
      ac.busy = false;
      var msg = String((err && err.message) || '');
      if (isPdf) {
        if (msg === 'script-load-failed' || msg === 'pdfjs-unavailable') ac.error = '문서를 읽을 준비를 못 했어요. 인터넷 연결을 확인한 뒤 다시 시도하거나 글자를 복사해 붙여넣어 주세요.';
        else ac.error = '문서를 읽지 못했어요. 잠긴 파일이거나 손상된 파일이에요. 글자를 복사해 붙여넣어 주세요.';
      } else if (isDocx) {
        ac.error = '워드 파일을 읽지 못했어요. 다시 저장하거나 다른 형식으로 바꿔 보세요.';
      } else {
        ac.error = '파일을 읽지 못했어요. 글자를 복사해 붙여넣어 주세요.';
      }
      updateAppCheckCardUI();
      toast(ac.error, 'warn', 3200);
    });
  }


  /* ------------------------------------------------------------------ */
  /* v4 · 자소서·수업계획서 초안 도우미 (무료 템플릿)                          */
  /* ------------------------------------------------------------------ */

  function openDraftHelper(postingId) {
    var p = postingId ? getPosting(postingId) : null;
    state.ui.watchlinksOpen = false;
    state.ui.draftHelper = {
      postingId: p ? p.id : null,
      kind: 'cover',
      title: p ? String(p.title || '') : '',
      school: p ? String(displaySchoolName(p) || '') : '',
      subject: p ? defaultSubject(p) : '',
      strengths: '',
      result: '',
      resultKind: ''
    };
    renderModal();
  }

  function readDraftHelperDom() {
    var dh = state.ui.draftHelper;
    if (!dh) return;
    var g = function (id) { var el = document.getElementById(id); return el ? el.value : null; };
    var t = g('dh-title'); if (t !== null) dh.title = t;
    var s = g('dh-school'); if (s !== null) dh.school = s;
    var sub = g('dh-subject'); if (sub !== null) dh.subject = sub;
    var st = g('dh-strengths'); if (st !== null) dh.strengths = st;
  }

  function draftValue(v, fallback) {
    var s = String(v || '').trim();
    return s || fallback;
  }

  function buildDraftText(dh) {
    var title = draftValue(dh.title, '(공고 제목을 입력해 주세요)');
    var school = draftValue(dh.school, 'OO학교');
    var subject = draftValue(dh.subject, '방과후 프로그램');
    var memoLines = String(dh.strengths || '').split(/\r?\n/).map(function (s) { return s.replace(/^[\s•\-*·]+/, '').trim(); }).filter(Boolean);
    var lines = [];
    if (dh.kind === 'plan') {
      lines.push('[수업계획서 초안]');
      lines.push('');
      lines.push('프로그램명: ' + subject);
      lines.push('운영 학교: ' + school);
      lines.push('관련 공고: ' + title);
      lines.push('대상·정원: (공고문에서 확인해 주세요)');
      lines.push('운영 기간: (학기·주차는 공고문에 맞게 수정해 주세요)');
      lines.push('');
      if (memoLines.length) {
        lines.push('■ 강사 강점·운영 메모');
        memoLines.forEach(function (m) { lines.push('- ' + m); });
        lines.push('');
      }
      lines.push('■ 수업 목표');
      lines.push('1. ' + subject + '에 대한 흥미와 자신감을 키운다.');
      lines.push('2. 기초 기능을 익히고 스스로 결과물을 완성해 본다.');
      lines.push('3. 친구와 협력하며 발표·공유의 즐거움을 경험한다.');
      lines.push('');
      lines.push('■ 주차별 계획 (12주 기준 · 학사일정에 맞게 조정)');
      var weeks = [
        ['오리엔테이션·흥미 진단', subject + ' 수업 안내, 준비물 확인, 기초 수준 확인'],
        ['기초 개념·기능 익히기', '기본 개념과 기초 활동으로 수업에 익숙해지기'],
        ['기초 활동 실습', '배운 내용을 직접 해 보며 성취감 느끼기'],
        ['응용 활동 1', subject + ' 응용 활동으로 표현 넓히기'],
        ['응용 활동 2', '모둠별 활동으로 협력하며 문제 해결하기'],
        ['중간 점검·피드백', '배운 내용 정리, 개별 피드백'],
        ['심화 활동 1', '관심 분야를 골라 깊이 있게 도전'],
        ['심화 활동 2', '완성도를 높이는 반복 연습'],
        ['협동 프로젝트 1', '모둠 프로젝트 기획·제작'],
        ['협동 프로젝트 2', '제작 마무리 및 점검'],
        ['발표·공유', '결과물 발표와 서로의 작품 감상'],
        ['성장 기록·마무리', '성장 기록 정리, 다음 학기 안내']
      ];
      weeks.forEach(function (w, i) { lines.push(' ' + (i + 1) + '주차 | ' + w[0] + ' | ' + w[1]); });
      lines.push('');
      lines.push('■ 지도 방법');
      lines.push('- 설명보다 직접 해 보는 활동 중심으로 운영합니다.');
      lines.push('- 수준 차이를 고려해 개별·모둠 활동을 함께 구성합니다.');
      lines.push('- 매 수업 준비물과 안전 수칙을 미리 안내합니다.');
      lines.push('');
      lines.push('■ 평가·피드백');
      lines.push('- 참여도·활동 결과물·성장 기록을 함께 확인합니다.');
      lines.push('- 학기 말에는 결과물 전시·발표로 성장을 공유합니다.');
      lines.push('');
      lines.push('※ 이 초안은 기본 양식으로 만든 초안입니다. 학교와 공고에 맞게 다듬어 제출하세요.');
      return lines.join('\n');
    }
    lines.push('[자기소개서 초안]');
    lines.push('');
    lines.push('지원 공고: ' + title);
    lines.push('지원 학교: ' + school);
    lines.push('지원 분야: ' + subject);
    lines.push('');
    lines.push('1. 지원 동기');
    lines.push(school + '의 ' + subject + ' 강사로 아이들과 만나고 싶습니다. 아이들이 직접 해 보고 즐기는 수업을 통해 ' + subject + '에 대한 흥미와 자신감을 키워 주고 싶어 지원했습니다.');
    lines.push('');
    lines.push('2. 경력과 강점');
    if (memoLines.length) memoLines.forEach(function (m) { lines.push('- ' + m); });
    else {
      lines.push('- (예: 초등 방과후 지도 경력 3년 · 관련 자격증 · 프로젝트 수업 경험)');
      lines.push('- 내 보유 강점·경력 메모를 2~3줄 입력하면 여기에 그대로 반영돼요.');
    }
    lines.push('');
    lines.push('3. 수업관과 운영 방식');
    lines.push('- 아이의 눈높이에 맞춘 활동 중심 수업을 운영합니다.');
    lines.push('- 매 수업 참여와 성장을 확인하며 따뜻하게 피드백합니다.');
    lines.push('- 학교·담당 선생님·학부모와 원활하게 소통합니다.');
    lines.push('');
    lines.push('4. 마무리');
    lines.push('성실함과 책임감으로 한 학기 수업을 꾸준히 이어 가겠습니다. 기회를 주신다면 아이들의 성장을 함께하는 강사가 되겠습니다. 감사합니다.');
    lines.push('');
    lines.push('※ 이 초안은 기본 양식으로 만든 초안입니다. 학교와 공고에 맞게 다듬어 제출하세요.');
    return lines.join('\n');
  }

  function draftFileBase(dh) {
    var base = dh.kind === 'plan' ? '수업계획서_초안_' : '자기소개서_초안_';
    var s = String(dh.school || dh.title || '').replace(/[\\/:*?"<>|\s]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 24);
    return base + (s || '수업모아');
  }

  function buildDraftHtmlFile(dh) {
    var txt = dh.result || '';
    var title = (dh.kind === 'plan' ? '수업계획서 초안' : '자기소개서 초안') + (dh.school ? ' - ' + dh.school : '');
    return '<!doctype html>\n<html lang="ko"><head><meta charset="utf-8"><title>' + esc(title) + '</title>'
      + '<style>body{font-family:"Pretendard","Apple SD Gothic Neo","Malgun Gothic",sans-serif;line-height:1.7;color:#191F28;max-width:780px;margin:32px auto;padding:0 20px;font-size:14px}h1{font-size:20px;border-bottom:2px solid #FFE03C;padding-bottom:8px}pre{white-space:pre-wrap;font-family:inherit;font-size:14px;line-height:1.7}@media print{body{margin:0}}</style></head><body><h1>' + esc(title) + '</h1><pre>' + esc(txt) + '</pre></body></html>';
  }

  function renderDraftHelperModal() {
    var dh = state.ui.draftHelper;
    if (!dh) return '';
    var kind = dh.kind === 'plan' ? 'plan' : 'cover';
    var result = dh.result
      ? '<div class="draft-result-block" id="draftResultBlock">'
        + '<div class="draft-result-head"><span class="draft-result-title">' + (dh.resultKind === 'plan' ? '수업계획서 초안' : '자기소개서 초안') + '</span>'
        + '<div class="draft-result-actions">'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="dh-copy">복사</button>'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="dh-download-txt">텍스트로 저장</button>'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="dh-download-html">문서로 저장</button>'
        +   '<button type="button" class="btn btn-ghost btn-sm" data-action="dh-print">인쇄</button>'
        + '</div></div>'
        + '<pre class="draft-output" id="draftPrintArea" tabindex="0">' + esc(dh.result) + '</pre>'
        + '<p class="doc-fit-note">기본 양식으로 만든 초안이에요. 학교·공고에 맞게 내용을 다듬어 제출하세요.</p>'
        + '</div>'
      : '';
    return '<div class="modal-backdrop" data-action="close-draft-helper"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="draftHelperTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">초안 도우미</span><button type="button" class="icon-btn" data-action="close-draft-helper" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="draftHelperTitle">자소서·수업계획서 초안 도우미</h2>'
      +   '<div class="draft-notice">' + ICON.info + '<span>기본 양식으로 초안을 만들어요. 학교·공고에 맞게 다듬어 제출하세요.</span></div>'
      +   '<div class="seg seg-full seg-kind" role="tablist" aria-label="초안 종류">'
      +     '<button type="button" class="seg-btn' + (kind === 'cover' ? ' is-active' : '') + '" data-action="dh-kind" data-kind="cover" role="tab" aria-selected="' + (kind === 'cover') + '">자기소개서</button>'
      +     '<button type="button" class="seg-btn' + (kind === 'plan' ? ' is-active' : '') + '" data-action="dh-kind" data-kind="plan" role="tab" aria-selected="' + (kind === 'plan') + '">수업계획서</button>'
      +   '</div>'
      +   '<label class="field"><span class="field-label">공고 제목</span><input type="text" class="input" id="dh-title" value="' + esc(dh.title) + '" placeholder="예: 2027학년도 1학기 방과후 코딩 강사 모집" autocomplete="off"></label>'
      +   '<div class="form-grid two">'
      +     '<label class="field"><span class="field-label">학교명</span><input type="text" class="input" id="dh-school" value="' + esc(dh.school) + '" placeholder="예: 서울연희초등학교" autocomplete="off"></label>'
      +     '<label class="field"><span class="field-label">과목·프로그램</span><input type="text" class="input" id="dh-subject" value="' + esc(dh.subject) + '" placeholder="예: 코딩" autocomplete="off"></label>'
      +   '</div>'
      +   '<label class="field"><span class="field-label">내 보유 강점·경력 메모 (2~3줄) <small class="label-sub">초안에 그대로 반영돼요</small></span><textarea class="input dh-strengths" id="dh-strengths" rows="3" placeholder="예) 초등 방과후 코딩 지도 3년&#10;정보처리기사·GTQ 자격증&#10;스크래치·엔트리 프로젝트 수업 경험">' + esc(dh.strengths) + '</textarea></label>'
      +   '<button type="button" class="btn btn-primary btn-block" data-action="dh-generate">' + ICON.save + '초안 만들기</button>'
      +   result
      +   '<p class="hint">입력한 내용은 서버로 보내지 않고 이 기기에서만 초안을 만들어요. 복사하거나 파일로 저장·인쇄할 수 있어요.</p>'
      + '</div>'
      + '<div class="sheet-foot"><button type="button" class="btn btn-ghost btn-block" data-action="close-draft-helper">닫기</button></div>'
      + '</div>';
  }

  function copyTextFallback(text) {
    try {
      var ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      var ok = document.execCommand('copy');
      document.body.removeChild(ta);
      return !!ok;
    } catch (e) { return false; }
  }

  function onDraftCopy() {
    var dh = state.ui.draftHelper;
    if (!dh || !dh.result) { toast('먼저 초안을 생성해 주세요', 'warn'); return; }
    var text = dh.result;
    var fallback = function () {
      if (copyTextFallback(text)) toast('초안을 복사했어요', 'ok');
      else toast('복사하지 못했어요 — 결과 영역을 길게 눌러 복사해 주세요', 'error');
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(text).then(function () { toast('초안을 복사했어요', 'ok'); }).catch(fallback);
      } else fallback();
    } catch (e) { fallback(); }
  }

  function onDraftDownload(kind) {
    var dh = state.ui.draftHelper;
    if (!dh || !dh.result) { toast('먼저 초안을 생성해 주세요', 'warn'); return; }
    var base = draftFileBase(dh);
    if (kind === 'html') {
      downloadBlob(new Blob([buildDraftHtmlFile(dh)], { type: 'text/html;charset=utf-8' }), base + '.html');
      toast('문서 파일을 내려받았어요');
    } else {
      downloadBlob(new Blob([dh.result], { type: 'text/plain;charset=utf-8' }), base + '.txt');
      toast('텍스트 파일을 내려받았어요');
    }
  }

  function onDraftPrint() {
    var dh = state.ui.draftHelper;
    if (!dh || !dh.result) { toast('먼저 초안을 생성해 주세요', 'warn'); return; }
    document.body.classList.add('printing-draft');
    var cleanup = function () { document.body.classList.remove('printing-draft'); };
    try { window.addEventListener('afterprint', cleanup, { once: true }); } catch (e) {}
    setTimeout(function () {
      try { window.print(); } catch (e) {}
      setTimeout(cleanup, 800);
    }, 30);
  }

  /* ------------------------------------------------------------------ */
  /* v4 · 관심 게시판 링크 (afterschool.watchlinks.v1)                        */
  /* ------------------------------------------------------------------ */

  function normalizeWatchlinkUrl(v) {
    var t = String(v || '').trim();
    if (!t) return '';
    if (!/^[a-z][a-z0-9+.-]*:/i.test(t)) t = 'https://' + t;
    var ok = safeHttpUrl(t);
    if (!ok) return '';
    try {
      var u = new URL(ok);
      if (u.protocol !== 'http:' && u.protocol !== 'https:') return '';
      return u.href;
    } catch (e) { return ''; }
  }

  function normalizeWatchlinks(raw) {
    if (!Array.isArray(raw)) return [];
    var out = [], seen = {};
    raw.forEach(function (w) {
      if (!w || typeof w !== 'object') return;
      var url = normalizeWatchlinkUrl(w.url);
      if (!url) return;
      var id = (typeof w.id === 'string' && w.id) ? w.id : newId('wl');
      if (seen[id]) id = newId('wl');
      seen[id] = true;
      var name = String(w.name || '').trim().slice(0, 60);
      if (!name) { try { name = new URL(url).hostname; } catch (e) { name = '관심 링크'; } }
      out.push({
        id: id, name: name, url: url,
        note: String(w.note || '').trim().slice(0, 80),
        lastCheckedAt: (typeof w.lastCheckedAt === 'string' && w.lastCheckedAt) ? w.lastCheckedAt : null,
        createdAt: (typeof w.createdAt === 'string') ? w.createdAt : new Date().toISOString()
      });
    });
    return out;
  }

  function loadWatchlinks() {
    try {
      var raw = localStorage.getItem(LS_WATCH);
      if (raw) return normalizeWatchlinks(JSON.parse(raw));
    } catch (e) {}
    return [];
  }

  function saveWatchlinks() {
    try {
      localStorage.setItem(LS_WATCH, JSON.stringify(state.watchlinks));
      return true;
    } catch (e) {
      toast('관심 링크를 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  function fmtWatchChecked(iso) {
    if (!iso) return '아직 확인 안 함';
    var d = toDate(iso);
    if (!d) return '아직 확인 안 함';
    var k = kstInfo(d);
    return k.m + '/' + k.d + ' 확인';
  }

  function renderWatchlinksCardHTML() {
    var list = state.watchlinks;
    var preview = '';
    if (list.length) {
      preview = '<div class="watch-preview">' + list.slice(0, 3).map(function (w) {
        return '<div class="watch-preview-row"><span class="watch-name">' + esc(w.name) + '</span><span class="watch-meta">' + esc(fmtWatchChecked(w.lastCheckedAt)) + '</span></div>';
      }).join('') + (list.length > 3 ? '<div class="watch-more">외 ' + (list.length - 3) + '개</div>' : '') + '</div>';
    }
    return '<section class="settings-card" aria-labelledby="setWatch">'
      + '<h2 class="set-title" id="setWatch">' + ICON.bookmark + '관심 게시판 링크<span class="set-tag">' + list.length + '개</span></h2>'
      + '<p class="set-desc">자주 보는 게시판을 저장해 두고 바로 열어요.</p>'
      + '<p class="watch-note">자동 새 글 알림 서버는 추후 연동 예정 · 현재는 빠른 확인 목록으로 기기 저장</p>'
      + preview
      + '<button type="button" class="btn btn-ghost btn-block" data-action="open-watchlinks">' + ICON.plus + (list.length ? '관심 게시판 링크 관리' : '관심 게시판 링크 추가') + '</button>'
      + '</section>';
  }

  function openWatchlinks() {
    state.ui.watchlinksOpen = true;
    renderModal();
  }

  function renderWatchlinksModal() {
    var list = state.watchlinks;
    var rows = list.length ? list.map(function (w) {
      return '<div class="watch-row" data-watch-id="' + esc(w.id) + '">'
        + '<div class="watch-main"><a class="watch-link" href="' + esc(w.url) + '" target="_blank" rel="noopener noreferrer">' + esc(w.name) + ICON.external + '</a>'
        + '<div class="watch-url">' + esc(w.url) + '</div>'
        + '<div class="watch-checked">마지막 확인: ' + esc(fmtWatchChecked(w.lastCheckedAt)) + '</div></div>'
        + '<div class="watch-actions">'
        +   '<button type="button" class="btn btn-ghost btn-sm watch-check-btn" data-action="watchlink-check" data-id="' + esc(w.id) + '">' + ICON.check + '확인함</button>'
        +   '<button type="button" class="btn btn-ghost btn-sm watch-del-btn" data-action="watchlink-delete" data-id="' + esc(w.id) + '" aria-label="' + esc(w.name) + ' 삭제">' + ICON.trash + '</button>'
        + '</div></div>';
    }).join('') : '<div class="fallback-box">아직 등록한 관심 링크가 없어요. 아래에 별칭과 주소를 넣어 추가해 보세요.</div>';
    return '<div class="modal-backdrop" data-action="close-watchlinks"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="watchTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">관심 게시판 링크</span><button type="button" class="icon-btn" data-action="close-watchlinks" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="watchTitle">관심 게시판 링크</h2>'
      +   '<div class="draft-notice">' + ICON.info + '<span>자동 새 글 알림 서버는 추후 연동 예정 · 현재는 빠른 확인 목록으로 기기 저장</span></div>'
      +   '<div class="watch-list" id="watchList">' + rows + '</div>'
      +   '<div class="watch-add">'
      +     '<label class="field"><span class="field-label">별칭</span><input type="text" class="input" id="wlName" placeholder="예: 서울연희초 공지사항" autocomplete="off"></label>'
      +     '<label class="field"><span class="field-label">주소</span><input type="url" class="input" id="wlUrl" placeholder="예: https://blog.naver.com/..." inputmode="url" autocomplete="off"></label>'
      +     '<button type="button" class="btn btn-primary btn-block" data-action="watchlink-add">' + ICON.plus + '관심 링크 추가</button>'
      +   '</div>'
      +   '<p class="doc-fit-note">입력한 링크는 이 기기의 브라우저 저장소에만 저장돼요. 열기를 누르면 새 탭에서 해당 사이트로 이동해요.</p>'
      + '</div>'
      + '<div class="sheet-foot"><button type="button" class="btn btn-ghost btn-block" data-action="close-watchlinks">닫기</button></div>'
      + '</div>';
  }

  function onWatchlinkAdd() {
    var nEl = document.getElementById('wlName'), uEl = document.getElementById('wlUrl');
    var name = nEl ? nEl.value.trim() : '';
    var url = normalizeWatchlinkUrl(uEl ? uEl.value : '');
    if (!url) { toast('http:// 또는 https:// 주소를 입력해 주세요', 'error'); return; }
    if (!name) { try { name = new URL(url).hostname; } catch (e) { name = '관심 링크'; } }
    if (state.watchlinks.some(function (w) { return w.url === url; })) { toast('이미 등록된 주소예요', 'warn'); return; }
    state.watchlinks.push({ id: newId('wl'), name: name.slice(0, 60), url: url, note: '', lastCheckedAt: null, createdAt: new Date().toISOString() });
    saveWatchlinks();
    renderView();
    renderModal();
    toast('관심 링크를 추가했어요', 'ok');
  }

  function onWatchlinkCheck(id) {
    var w = null;
    state.watchlinks.forEach(function (x) { if (x.id === id) w = x; });
    if (!w) return;
    w.lastCheckedAt = new Date().toISOString();
    saveWatchlinks();
    renderView();
    renderModal();
    toast('‘' + w.name + '’ 오늘 확인으로 기록했어요', 'ok');
  }

  function onWatchlinkDelete(id) {
    var before = state.watchlinks.length;
    state.watchlinks = state.watchlinks.filter(function (x) { return x.id !== id; });
    if (state.watchlinks.length === before) return;
    saveWatchlinks();
    renderView();
    renderModal();
    toast('관심 링크를 삭제했어요');
  }

  /* 카카오맵 길찾기 안전 URL (직선거리 옆 ‘카카오 길찾기 열기’) */
  function buildKakaoRouteUrl(p) {
    if (!p || !isFiniteNum(p.lat) || !isFiniteNum(p.lng)) return '';
    var name = String(displaySchoolName(p) || '학교').trim() || '학교';
    var toPart = encodeURIComponent(name) + ',' + p.lat + ',' + p.lng;
    var base = state.settings.baseLocation;
    if (base && isFiniteNum(base.lat) && isFiniteNum(base.lng)) {
      var fromName = String(base.label || '기준 위치').trim() || '기준 위치';
      return 'https://map.kakao.com/link/from/' + encodeURIComponent(fromName) + ',' + base.lat + ',' + base.lng + '/to/' + toPart;
    }
    return 'https://map.kakao.com/link/to/' + toPart;
  }

  /* ------------------------------------------------------------------ */
  /* v4.6.5 · 소통 게시판                                                 */
  /*   - 단일 게시판 · 닉네임 표기(실명·이메일·UID 노출 금지)               */
  /*   - 관리자 공지 상단 고정(📌 공지) · 태그 필터: 전체/공지/질문·정보/대강·양도/자유 */
  /*   - 상세·댓글 시트 · 글쓰기 시트(관리자만 공지 태그·상단 고정)          */
  /*   - 사용자 입력(제목·본문·닉네임·댓글)은 전부 esc()로만 HTML에 넣는다.   */
  /*   - 서버: Supabase board_posts / board_comments + /api/board 단일 API */
  /* ------------------------------------------------------------------ */

  var BOARD_API_URL = '/api/board';
  var BOARD_PAGE_LIMIT = 30;
  var BOARD_TAGS = [
    { id: 'all', label: '전체' },
    { id: 'notice', label: '공지' },
    { id: 'qna', label: '질문·정보' },
    { id: 'sub', label: '대강·양도' },
    { id: 'free', label: '자유' }
  ];
  var BOARD_TAG_LABEL = { notice: '공지', qna: '질문·정보', sub: '대강·양도', free: '자유' };
  var BOARD_USER_TAGS = ['qna', 'sub', 'free'];
  var BOARD_TITLE_MAX = 80;
  var BOARD_BODY_MAX = 2000;
  var BOARD_COMMENT_MAX = 500;
  var BOARD_PRIVACY_NOTE = '전화번호·이메일 등 개인정보는 올리지 마세요';

  function createBoardState() {
    return {
      loaded: false,
      loading: false,
      loadedTag: '',
      reloadQueued: false,
      error: '',
      posts: [],
      filter: 'all',
      total: 0,
      hasMore: false,
      loadingMore: false,
      detailId: null,
      detailPost: null,
      detailComments: [],
      detailLoaded: false,
      detailLoading: false,
      detailError: '',
      detailMounted: false,
      detailAdminShown: false,
      compose: null,
      composeMounted: false,
      composeAdminShown: false,
      commentText: '',
      commentRequestId: '',
      commentSending: false,
      commentError: '',
      deleteBusy: '',
      deleteError: '',
      deleteReqId: '',
      deleteReqKey: ''
    };
  }

  function boardTagValid(tag) {
    for (var i = 0; i < BOARD_TAGS.length; i++) if (BOARD_TAGS[i].id === tag) return true;
    return false;
  }
  function boardServerTag(filter) {
    return (filter === 'notice' || filter === 'qna' || filter === 'sub' || filter === 'free') ? filter : 'all';
  }
  function boardTagLabel(tag) { return BOARD_TAG_LABEL[tag] || BOARD_TAG_LABEL.free; }
  function boardTagNormalize(v) {
    var s = String(v === null || v === undefined ? '' : v).trim().toLowerCase();
    if (!s) return 'free';
    if (s === 'notice' || s === '공지' || s === 'announcement' || s === 'admin') return 'notice';
    if (s === 'qna' || s === 'question' || s === 'info' || s === '질문·정보' || s === '질문' || s === '정보' || s === 'q&a') return 'qna';
    if (s === 'sub' || s === 'transfer' || s === '대강·양도' || s === '대강' || s === '양도' || s === 'handover' || s === 'trade' || s === 'giveaway') return 'sub';
    return 'free';
  }
  /* 닉네임 표시: 비어 있거나 이메일 형태면 절대 그대로 보여주지 않는다 */
  function boardSafeNickname(v) {
    var s = String(v === null || v === undefined ? '' : v).trim();
    if (!s) return '익명';
    if (s.indexOf('@') !== -1) return '익명';
    return s.slice(0, 20);
  }
  function boardBool(v) { return v === true || v === 1 || v === '1' || v === 'true'; }
  /* 본문·댓글 텍스트: esc()로 전부 이스케이프한 뒤 줄바꿈만 <br>로 */
  function boardTextHTML(v) {
    return esc(v === null || v === undefined ? '' : v).replace(/\r\n?/g, '\n').replace(/\n/g, '<br>');
  }
  function fmtBoardTime(iso) {
    var d = toDate(iso);
    if (!d) return '';
    var diff = Date.now() - d.getTime();
    if (diff < 0) diff = 0;
    if (diff < 60000) return '방금 전';
    if (diff < 3600000) return Math.floor(diff / 60000) + '분 전';
    if (diff < 86400000) return Math.floor(diff / 3600000) + '시간 전';
    if (diff < 2 * 86400000) return '어제';
    var k = kstInfo(d), kn = kstInfo(new Date());
    if (k.y === kn.y) return k.m + '/' + k.d;
    return k.y + '.' + k.m + '.' + k.d;
  }
  function boardSpin(text) { return '<span class="board-spin" aria-hidden="true"></span>' + esc(text); }
  /* 작성·삭제 요청마다 붙이는 client_request_id (10분 내 중복 전송 방어용) */
  function boardUuid() {
    try {
      if (window.crypto && typeof window.crypto.randomUUID === 'function') return String(window.crypto.randomUUID());
    } catch (e) {}
    var hex = '0123456789abcdef';
    var out = '', i;
    for (i = 0; i < 36; i++) {
      if (i === 8 || i === 13 || i === 18 || i === 23) out += '-';
      else if (i === 14) out += '4';
      else if (i === 19) out += ((parseInt(hex.charAt(Math.floor(Math.random() * 16)), 16) & 0x3) | 0x8).toString(16);
      else out += hex.charAt(Math.floor(Math.random() * 16));
    }
    return out;
  }

  /* /api/board 계약(도도 님 측 확정 · 커밋 055a22e):
     Post    = { id, author_nickname, is_admin, is_mine, tag, is_notice, title, body, excerpt, views, comments_count, created_at, updated_at }
     Comment = { id, post_id, author_nickname, is_admin, is_mine, body, created_at } */
  function normalizeBoardPost(raw) {
    raw = raw || {};
    var id = raw.id != null ? raw.id : (raw.post_id != null ? raw.post_id : '');
    var tag = boardTagNormalize(raw.tag != null ? raw.tag : (raw.category != null ? raw.category : raw.type));
    var isNotice = boardBool(raw.is_notice != null ? raw.is_notice : (raw.is_pinned != null ? raw.is_pinned : (raw.pinned != null ? raw.pinned : raw.isNotice)));
    var nick = raw.author_nickname != null ? raw.author_nickname : (raw.nickname != null ? raw.nickname : (raw.author_name != null ? raw.author_name : raw.nick));
    var body = raw.body != null ? raw.body : (raw.content != null ? raw.content : (raw.text != null ? raw.text : ''));
    var cc = raw.comments_count != null ? raw.comments_count : (raw.comment_count != null ? raw.comment_count : (raw.commentsCount != null ? raw.commentsCount : 0));
    return {
      id: String(id),
      tag: tag,
      isNotice: isNotice,
      isAdminPost: boardBool(raw.is_admin),
      title: String(raw.title == null ? '' : raw.title),
      body: String(body == null ? '' : body),
      excerpt: String(raw.excerpt == null ? '' : raw.excerpt),
      views: Math.max(0, Number(raw.views) || 0),
      nickname: boardSafeNickname(nick),
      createdAt: String(raw.created_at || raw.createdAt || raw.created || ''),
      updatedAt: String(raw.updated_at || ''),
      commentCount: Math.max(0, Number(cc) || 0),
      isMine: boardBool(raw.is_mine != null ? raw.is_mine : (raw.mine != null ? raw.mine : raw.isMine)),
      canDelete: boardBool(raw.can_delete != null ? raw.can_delete : raw.canDelete)
    };
  }

  function normalizeBoardComment(raw) {
    raw = raw || {};
    var id = raw.id != null ? raw.id : (raw.comment_id != null ? raw.comment_id : '');
    var nick = raw.author_nickname != null ? raw.author_nickname : (raw.nickname != null ? raw.nickname : (raw.author_name != null ? raw.author_name : raw.nick));
    var body = raw.body != null ? raw.body : (raw.content != null ? raw.content : (raw.comment != null ? raw.comment : (raw.text != null ? raw.text : '')));
    return {
      id: String(id),
      postId: raw.post_id != null ? String(raw.post_id) : '',
      nickname: boardSafeNickname(nick),
      isAdminCmt: boardBool(raw.is_admin),
      body: String(body == null ? '' : body),
      createdAt: String(raw.created_at || raw.createdAt || raw.created || ''),
      isMine: boardBool(raw.is_mine != null ? raw.is_mine : (raw.mine != null ? raw.mine : raw.isMine)),
      canDelete: boardBool(raw.can_delete != null ? raw.can_delete : raw.canDelete)
    };
  }

  /* --- /api/board 단일 어댑터 -------------------------------------------
     도도 님 측 확정 계약(커밋 055a22e · 2026-12-27):
       GET  /api/board?tag=all|notice|qna|sub|free&limit=30&offset=0
            → { ok:true, tag, limit, offset, total, has_more, posts:[Post] }
       GET  /api/board?post_id=<uuid>
            → { ok:true, post:Post, comments:[Comment] }
       POST /api/board  { type:'post', tag, title(1~80), body(1~2000), is_notice?, client_request_id? }
            → 201 { ok:true, type:'post', post }
       POST /api/board  { type:'comment', post_id, body(1~500), client_request_id? }
            → 201 { ok:true, type:'comment', comment, comments_count }
       POST /api/board  { type:'delete_post', post_id, client_request_id? }
            → 200 { ok:true, type:'delete_post', post_id, deleted:true, already_deleted }
       POST /api/board  { type:'delete_comment', comment_id, client_request_id? }
            → 200 { ok:true, type:'delete_comment', comment_id, post_id, deleted:true, already_deleted, comments_count }
       에러: { ok:false, error:'<code>' } (401 unauthorized · 403 not_member/admin_only/forbidden ·
             400 invalid_tag/invalid_title/invalid_body/invalid_comment_body · 404 post_not_found/comment_not_found)
       중복 방어: 10분 내 같은 client_request_id 또는 5초 내 같은 내용 → 200 { ok:true, duplicate:true, 기존 post/comment } = 성공으로 처리
       인증: 로그인 세션 access_token이 있으면 Authorization: Bearer 로 보낸다(조회는 선택, 작성·삭제는 필수).
  --------------------------------------------------------------------- */
  var boardApi = (function () {
    function accessToken() {
      try {
        if (authState && authState.session && authState.session.access_token) return String(authState.session.access_token);
      } catch (e) {}
      return pwaStoredAccessToken();
    }
    function boardFetch(method, query, body) {
      var headers = { 'Accept': 'application/json' };
      if (method !== 'GET') headers['Content-Type'] = 'application/json';
      var token = accessToken();
      if (token) headers['Authorization'] = 'Bearer ' + token;
      var url = BOARD_API_URL;
      if (query) url += '?' + query;
      var init = { method: method, headers: headers, credentials: 'same-origin', cache: 'no-store' };
      if (method !== 'GET') init.body = JSON.stringify(body || {});
      return fetch(url, init).then(function (res) {
        return res.text().then(function (txt) {
          var data = null;
          if (txt) { try { data = JSON.parse(txt); } catch (e) { data = null; } }
          if (!res.ok || (data && data.ok === false)) {
            var code = data ? String(data.error || data.code || '') : '';
            var err = new Error(code || ('HTTP ' + res.status));
            err.status = res.status;
            err.code = code;
            throw err;
          }
          return data || {};
        });
      });
    }
    return {
      list: function (tag, opts) {
        opts = opts || {};
        var q = 'tag=' + encodeURIComponent(boardServerTag(tag)) + '&limit=' + (opts.limit || BOARD_PAGE_LIMIT) + '&offset=' + (opts.offset || 0);
        return boardFetch('GET', q).then(function (d) {
          var arr = (d && Array.isArray(d.posts)) ? d.posts : (Array.isArray(d) ? d : []);
          return {
            posts: arr.map(normalizeBoardPost).filter(function (p) { return !!p.id; }),
            total: Math.max(0, Number(d && d.total) || 0),
            hasMore: !!(d && d.has_more),
            duplicate: !!(d && d.duplicate)
          };
        });
      },
      detail: function (id) {
        return boardFetch('GET', 'post_id=' + encodeURIComponent(String(id))).then(function (d) {
          var post = (d && d.post) ? normalizeBoardPost(d.post) : null;
          var cRaw = (d && Array.isArray(d.comments)) ? d.comments : [];
          return {
            post: post,
            comments: cRaw.map(normalizeBoardComment).filter(function (c) { return !!c.id; })
          };
        });
      },
      createPost: function (p) {
        var body = { type: 'post', tag: p.tag, title: p.title, body: p.body };
        if (p.isNotice) body.is_notice = true;
        if (p.clientRequestId) body.client_request_id = p.clientRequestId;
        return boardFetch('POST', '', body).then(function (d) {
          return { post: (d && d.post) ? normalizeBoardPost(d.post) : null, duplicate: !!(d && d.duplicate) };
        });
      },
      createComment: function (postId, body, clientRequestId) {
        var payload = { type: 'comment', post_id: postId, body: body };
        if (clientRequestId) payload.client_request_id = clientRequestId;
        return boardFetch('POST', '', payload).then(function (d) {
          return {
            comment: (d && d.comment) ? normalizeBoardComment(d.comment) : null,
            commentsCount: (d && typeof d.comments_count === 'number') ? d.comments_count : null,
            duplicate: !!(d && d.duplicate)
          };
        });
      },
      deletePost: function (postId, clientRequestId) {
        var payload = { type: 'delete_post', post_id: postId };
        if (clientRequestId) payload.client_request_id = clientRequestId;
        return boardFetch('POST', '', payload).then(function (d) {
          return { deleted: !!(d && d.deleted), alreadyDeleted: !!(d && d.already_deleted) };
        });
      },
      deleteComment: function (commentId, clientRequestId) {
        var payload = { type: 'delete_comment', comment_id: commentId };
        if (clientRequestId) payload.client_request_id = clientRequestId;
        return boardFetch('POST', '', payload).then(function (d) {
          return {
            deleted: !!(d && d.deleted),
            alreadyDeleted: !!(d && d.already_deleted),
            postId: (d && d.post_id) ? String(d.post_id) : '',
            commentsCount: (d && typeof d.comments_count === 'number') ? d.comments_count : null
          };
        });
      }
    };
  })();

  /* 확정 에러 코드 → 쉬운 한국어 안내 */
  var BOARD_ERROR_TEXT = {
    unauthorized: GUEST_LEAD + ' 다시 로그인해 주세요.',
    not_member: '정회원 인증 후 이용할 수 있어요.',
    admin_only: '관리자만 할 수 있어요.',
    forbidden: '권한이 없어요.',
    invalid_tag: '태그를 다시 선택해 주세요.',
    invalid_title: '제목은 1~80자로 입력해 주세요.',
    invalid_body: '내용은 1~2000자로 입력해 주세요.',
    invalid_comment_body: '댓글은 1~500자로 입력해 주세요.',
    post_not_found: '삭제되었거나 없는 글이에요.',
    comment_not_found: '삭제되었거나 없는 댓글이에요.'
  };
  function boardErrorMessage(err) {
    var code = err && err.code ? String(err.code) : '';
    if (code && BOARD_ERROR_TEXT[code]) return BOARD_ERROR_TEXT[code];
    if (err && err.status === 401) return BOARD_ERROR_TEXT.unauthorized;
    if (err && err.status === 403) return '권한이 없어요.';
    if (err && err.status === 404) return '삭제되었거나 없는 글이에요.';
    if (err && err.status === 429) return '잠시 후 다시 시도해 주세요.';
    if (err && err.status >= 500) return '서버가 잠시 문제가 있어요. 잠시 후 다시 시도해 주세요.';
    return '인터넷 연결을 확인하고 다시 시도해 주세요.';
  }

  /* 공지 스타일은 서버가 준 tag === 'notice' 또는 is_notice 플래그로만 결정한다.
     (일반 회원이 제목에 [공지]를 적어도 여기서는 아무 영향이 없다) */
  function boardIsNoticeLike(p) { return !!p && (p.tag === 'notice' || p.isNotice === true); }
  function boardDisplayTag(p) {
    if (boardIsNoticeLike(p)) return 'notice';
    return (p && p.tag && p.tag !== 'notice') ? p.tag : 'free';
  }
  /* 삭제 버튼은 서버가 준 is_mine / can_delete 이거나 내가 관리자(isAdminNow)일 때만 노출한다 */
  function boardCanDeletePost(p) { return !!(p && (p.isMine || p.canDelete || isAdminNow())); }
  function boardCanDeleteComment(c) { return !!(c && (c.isMine || c.canDelete || isAdminNow())); }
  function boardFindPost(id) {
    id = String(id == null ? '' : id);
    var posts = state.board.posts || [];
    for (var i = 0; i < posts.length; i++) if (posts[i].id === id) return posts[i];
    return null;
  }
  function boardTimeValue(p) { var d = toDate(p && p.createdAt); return d ? d.getTime() : 0; }
  function boardSortDesc(list) {
    return list.slice().sort(function (a, b) { return boardTimeValue(b) - boardTimeValue(a); });
  }
  function boardUpdateListPost(id, patch) {
    id = String(id == null ? '' : id);
    state.board.posts.forEach(function (p, i) {
      if (p.id === id) {
        var next = {};
        Object.keys(p).forEach(function (k) { next[k] = p[k]; });
        Object.keys(patch).forEach(function (k) { next[k] = patch[k]; });
        state.board.posts[i] = next;
      }
    });
    if (state.board.detailPost && state.board.detailPost.id === id) {
      Object.keys(patch).forEach(function (k) { state.board.detailPost[k] = patch[k]; });
    }
  }

  /* --- 불러오기 --------------------------------------------------------- */
  function loadBoardList(opts) {
    opts = opts || {};
    var b = state.board;
    if (b.loading) { b.reloadQueued = true; return; }
    var tag = boardServerTag(b.filter);
    var silent = !!opts.silent && b.loaded && b.loadedTag === tag && !opts.reset;
    b.loading = true;
    b.reloadQueued = false;
    if (!silent) {
      b.error = '';
      b.loaded = false;
      b.posts = [];
      if (state.tab === 'board') renderView();
    }
    boardApi.list(tag, { limit: BOARD_PAGE_LIMIT, offset: 0 }).then(function (res) {
      b.loading = false;
      if (boardServerTag(b.filter) !== tag) { loadBoardList(); return; }
      b.loaded = true;
      b.loadedTag = tag;
      b.error = '';
      b.posts = res.posts;
      b.total = res.total;
      b.hasMore = res.hasMore;
      if (state.tab === 'board') refreshBoardListArea();
      if (b.reloadQueued) { b.reloadQueued = false; loadBoardList({ silent: true }); }
    }).catch(function (err) {
      b.loading = false;
      if (boardServerTag(b.filter) !== tag) { loadBoardList(); return; }
      b.error = boardErrorMessage(err);
      if (state.tab === 'board') {
        if (b.posts.length && b.loaded) refreshBoardListArea();
        else renderView();
      }
    });
  }

  function loadMoreBoardPosts() {
    var b = state.board;
    if (b.loading || b.loadingMore || !b.hasMore) return;
    var tag = boardServerTag(b.filter);
    b.loadingMore = true;
    refreshBoardListArea();
    boardApi.list(tag, { limit: BOARD_PAGE_LIMIT, offset: b.posts.length }).then(function (res) {
      b.loadingMore = false;
      if (boardServerTag(b.filter) !== tag) return;
      var seen = {};
      b.posts.forEach(function (p) { seen[p.id] = true; });
      var add = res.posts.filter(function (p) { return !seen[p.id]; });
      b.posts = b.posts.concat(add);
      b.total = res.total;
      b.hasMore = res.hasMore;
      if (state.tab === 'board') refreshBoardListArea();
    }).catch(function (err) {
      b.loadingMore = false;
      b.error = boardErrorMessage(err);
      if (state.tab === 'board') refreshBoardListArea();
    });
  }

  function refreshBoardListArea() {
    if (state.tab !== 'board') return;
    var area = document.getElementById('boardListArea');
    if (area) area.innerHTML = renderBoardListHTML();
    else renderView();
  }

  function onBoardEnter() {
    if (!state.board.loaded && !state.board.loading && !state.board.error) loadBoardList();
    else if (!state.board.loading) loadBoardList({ silent: true });
  }

  /* --- 목록 렌더 -------------------------------------------------------- */
  function boardCardHTML(p) {
    var notice = boardIsNoticeLike(p);
    var dtag = boardDisplayTag(p);
    var tagTxt = notice ? '📌 공지' : boardTagLabel(dtag);
    var preview = String(p.excerpt || p.body || '').replace(/\s+/g, ' ').trim();
    if (preview.length > 80) preview = preview.slice(0, 80) + '…';
    return '<article class="board-card' + (notice ? ' is-notice' : '') + '" role="button" tabindex="0" data-action="board-open-post" data-id="' + esc(p.id) + '" aria-label="' + esc(p.title || '제목 없음') + ' 자세히 보기">'
      + '<div class="board-card-top">'
      +   '<span class="board-tag is-' + esc(dtag) + '">' + esc(tagTxt) + '</span>'
      +   '<span class="board-card-time" title="' + esc(p.createdAt) + '">' + esc(fmtBoardTime(p.createdAt)) + '</span>'
      + '</div>'
      + '<h3 class="board-card-title">' + esc(p.title || '(제목 없음)') + '</h3>'
      + (preview ? '<p class="board-card-preview">' + esc(preview) + '</p>' : '')
      + '<div class="board-card-meta">'
      +   '<span class="board-nick">' + esc(p.nickname || '익명') + '</span>'
      +   '<span class="board-cc" data-cc="' + esc(p.id) + '">💬 댓글 <b>' + String(p.commentCount || 0) + '</b></span>'
      + '</div>'
      + '</article>';
  }

  function boardEmptyHTML(filter) {
    var filtered = filter && filter !== 'all';
    return '<div class="empty board-empty" id="boardEmpty">'
      + '<div class="empty-icon" aria-hidden="true">' + ICON.chat + '</div>'
      + '<h3>' + (filtered ? '아직 ' + esc(boardTagLabel(filter)) + ' 글이 없어요' : '아직 글이 없어요') + '</h3>'
      + '<p>' + (filtered ? '다른 태그의 글을 보거나 첫 글을 남겨 보세요.' : '궁금한 점이나 좋은 정보를 첫 글로 남겨 보세요.') + '</p>'
      + '<div class="empty-actions">'
      +   (filtered ? '<button type="button" class="btn btn-ghost btn-sm" data-action="board-filter" data-tag="all">전체 글 보기</button>' : '')
      +   '<button type="button" class="btn btn-primary btn-sm" data-action="board-open-compose">첫 글 작성하기</button>'
      + '</div></div>';
  }

  function renderBoardListHTML() {
    var b = state.board;
    if (b.loading && !b.loaded) {
      return '<div class="board-skeleton" id="boardSkeleton" aria-label="글 불러오는 중"><div class="sk board-sk-card"></div><div class="sk board-sk-card"></div></div>';
    }
    if (b.error && !b.posts.length) {
      return '<div class="board-error" id="boardError" role="alert">'
        + '<div class="board-error-title">소통 글을 불러오지 못했어요</div>'
        + '<p class="board-error-msg">' + esc(b.error) + '</p>'
        + '<button type="button" class="btn btn-ghost btn-sm" data-action="board-reload">' + ICON.refresh + '다시 불러오기</button>'
        + '</div>';
    }
    var posts = b.posts || [];
    var filter = b.filter || 'all';
    var html = '';
    if (b.error && posts.length) {
      html += '<div class="board-inline-error" role="alert">' + esc(b.error) + ' <button type="button" class="link-inline" data-action="board-reload">다시 불러오기</button></div>';
    }
    if (!posts.length) return html + boardEmptyHTML(filter);
    if (filter === 'all') {
      var pinned = posts.filter(boardIsNoticeLike).sort(function (a, b2) { return boardTimeValue(b2) - boardTimeValue(a); });
      var rest = boardSortDesc(posts.filter(function (p) { return !boardIsNoticeLike(p); }));
      if (pinned.length) {
        html += '<section class="board-pinned" id="boardPinned" aria-label="공지">'
          + '<div class="board-section-label">📌 공지</div>'
          + pinned.map(boardCardHTML).join('')
          + '</section>';
      }
      if (rest.length) html += '<div class="board-list" id="boardList">' + rest.map(boardCardHTML).join('') + '</div>';
    } else {
      var filtered = boardSortDesc(posts.filter(function (p) { return boardDisplayTag(p) === filter; }));
      if (!filtered.length) html += boardEmptyHTML(filter);
      else html += '<div class="board-list" id="boardList">' + filtered.map(boardCardHTML).join('') + '</div>';
    }
    if (b.hasMore) {
      html += '<button type="button" class="btn btn-ghost btn-block board-more-btn" id="boardMoreBtn" data-action="board-more"' + (b.loadingMore ? ' disabled' : '') + '>'
        + (b.loadingMore ? boardSpin('불러오는 중…') : '글 더 보기') + '</button>';
    }
    return html;
  }

  function renderBoardTab() {
    var filter = state.board.filter || 'all';
    return '<div class="board-wrap" id="boardTab">'
      + '<section class="section-head board-head">'
      +   '<h1 class="page-title">소통</h1>'
      +   '<p class="page-sub">질문·정보·대강 양도를 선생님들과 나눠요</p>'
      + '</section>'
      + '<div class="board-filter" role="group" aria-label="글 태그">'
      + BOARD_TAGS.map(function (t) {
          var on = filter === t.id;
          return '<button type="button" class="board-chip' + (on ? ' is-on' : '') + '" aria-pressed="' + (on ? 'true' : 'false') + '" data-action="board-filter" data-tag="' + esc(t.id) + '">' + esc(t.label) + '</button>';
        }).join('')
      + '</div>'
      + '<div id="boardListArea">' + renderBoardListHTML() + '</div>'
      + '<button type="button" class="board-fab" id="boardFab" data-action="board-open-compose" aria-label="글쓰기"><span aria-hidden="true">✏️</span> 글쓰기</button>'
      + '</div>';
  }

  /* --- 상세·댓글 시트 --------------------------------------------------- */
  function boardCommentHTML(c) {
    var canDel = boardCanDeleteComment(c);
    var busy = state.board.deleteBusy === 'comment:' + c.id;
    return '<div class="board-comment" data-comment-id="' + esc(c.id) + '">'
      + '<div class="board-comment-top">'
      +   '<span class="board-comment-nick">' + esc(c.nickname || '익명') + '</span>'
      +   '<span class="board-comment-time" title="' + esc(c.createdAt) + '">' + esc(fmtBoardTime(c.createdAt)) + '</span>'
      +   (canDel ? '<button type="button" class="board-comment-del" data-action="board-delete-comment" data-id="' + esc(c.id) + '"' + (busy ? ' disabled' : '') + '>' + (busy ? boardSpin('삭제 중…') : '삭제') + '</button>' : '')
      + '</div>'
      + '<div class="board-comment-body">' + boardTextHTML(c.body) + '</div>'
      + '</div>';
  }

  function renderBoardDetailModal() {
    var b = state.board;
    var post = b.detailPost || boardFindPost(b.detailId);
    var delPostBusy = !!(post && b.deleteBusy === 'post:' + post.id);
    var stableCls = b.detailMounted ? ' is-stable' : '';
    var head = '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">소통</span>'
      + '<div class="sheet-head-actions">'
      +   (post && boardCanDeletePost(post) ? '<button type="button" class="board-del-btn" id="boardDeletePostBtn" data-action="board-delete-post"' + (delPostBusy ? ' disabled' : '') + '>' + (delPostBusy ? boardSpin('삭제 중…') : '삭제') + '</button>' : '')
      +   '<button type="button" class="icon-btn" data-action="board-close-detail" aria-label="닫기"' + (delPostBusy ? ' disabled' : '') + '>' + ICON.x + '</button>'
      + '</div></div>';
    var bodyHTML = '';
    if (!post) {
      if (b.detailError) {
        bodyHTML = '<h2 class="sheet-title" id="boardDetailTitle">글을 불러오지 못했어요</h2>'
          + '<div class="board-error board-error-sm" id="boardDetailError" role="alert">'
          + '<p class="board-error-msg">' + esc(b.detailError) + '</p>'
          + '<button type="button" class="btn btn-ghost btn-sm" data-action="board-retry-detail">' + ICON.refresh + '다시 불러오기</button>'
          + '</div>';
      } else {
        bodyHTML = '<h2 class="sheet-title" id="boardDetailTitle">글 불러오는 중…</h2>'
          + '<div class="board-comments-status" id="boardDetailLoading">잠시만 기다려 주세요.</div>';
      }
      return '<div class="modal-backdrop board-backdrop' + stableCls + '" data-action="board-close-detail"></div>'
        + '<div class="sheet board-sheet' + stableCls + '" id="boardDetailModal" role="dialog" aria-modal="true" aria-labelledby="boardDetailTitle">'
        + head + '<div class="sheet-body" id="boardDetailScroll">' + bodyHTML + '</div></div>';
    }
    var dtag = boardDisplayTag(post);
    var notice = dtag === 'notice';
    var comments = b.detailComments || [];
    var cc = b.detailLoaded ? comments.length : (Number(post.commentCount) || 0);
    var sending = !!b.commentSending;
    bodyHTML += '<div class="board-detail-tags"><span class="board-tag is-' + esc(dtag) + '">' + esc(notice ? '📌 공지' : boardTagLabel(dtag)) + '</span></div>'
      + '<h2 class="sheet-title board-detail-title" id="boardDetailTitle">' + esc(post.title || '(제목 없음)') + '</h2>'
      + '<div class="board-detail-meta"><span class="board-nick">' + esc(post.nickname || '익명') + '</span><span class="board-dot" aria-hidden="true">·</span><span class="board-card-time">' + esc(fmtBoardTime(post.createdAt)) + '</span></div>'
      + '<div class="board-detail-body" id="boardDetailBody">' + (post.body ? boardTextHTML(post.body) : '<span class="board-muted">내용이 없어요.</span>') + '</div>';
    bodyHTML += '<div class="board-comments" id="boardComments">'
      + '<div class="board-comments-head">댓글 <b id="boardDetailCommentCount">' + String(cc) + '</b></div>';
    if (b.detailLoading && !b.detailLoaded) {
      bodyHTML += '<div class="board-comments-status" id="boardCommentsLoading">댓글 불러오는 중…</div>';
    } else if (b.detailError && !b.detailLoaded) {
      bodyHTML += '<div class="board-error board-error-sm" id="boardCommentsError" role="alert">'
        + '<p class="board-error-msg">댓글을 불러오지 못했어요. ' + esc(b.detailError) + '</p>'
        + '<button type="button" class="btn btn-ghost btn-sm" data-action="board-retry-detail">' + ICON.refresh + '다시 불러오기</button></div>';
    } else if (!comments.length) {
      bodyHTML += '<div class="board-comments-empty" id="boardCommentsEmpty">아직 댓글이 없어요. 첫 댓글을 남겨 보세요.</div>';
    } else {
      bodyHTML += comments.map(boardCommentHTML).join('');
    }
    bodyHTML += '</div>';
    if (b.commentError) bodyHTML += '<p class="board-form-error" id="boardCommentError" role="alert">' + esc(b.commentError) + '</p>';
    if (b.deleteError) bodyHTML += '<p class="board-form-error" id="boardDeleteError" role="alert">' + esc(b.deleteError) + '</p>';

    /* v4.6.7 · 비로그인에게는 활성 입력창 대신 잠금 안내 박스 — 누르면 로그인 안내(초대받는 방법 줄 포함) */
    var form;
    if (!isLoggedIn()) {
      form = '<div class="board-comment-locked-wrap">'
        + '<button type="button" class="board-comment-locked" id="boardCommentLocked" data-action="open-login-prompt" aria-label="' + esc(GUEST_LEAD) + ' · 로그인 안내 보기">'
        +   '<span class="bcl-ico" aria-hidden="true">🔒</span>'
        +   '<span class="bcl-text"><b>로그인하면 댓글을 쓸 수 있어요</b><small>눌러서 로그인 안내 보기</small></span>'
        +   '<span class="bcl-go" aria-hidden="true">›</span>'
        + '</button>'
        + '<button type="button" class="guest-invite-line" data-action="open-invite-help">' + esc(GUEST_INVITE_LINE) + '</button>'
        + '</div>';
    } else {
      form = '<form class="board-comment-form" id="boardCommentForm" novalidate>'
        + '<textarea class="board-comment-input" id="boardCommentInput" name="comment" rows="1" maxlength="' + BOARD_COMMENT_MAX + '" placeholder="댓글을 입력하세요" aria-label="댓글 입력"' + (sending ? ' disabled' : '') + '>' + esc(b.commentText || '') + '</textarea>'
        + '<button type="submit" class="btn btn-primary btn-sm board-comment-send" id="boardCommentSend"' + (sending ? ' disabled' : '') + '>' + (sending ? boardSpin('등록 중…') : '등록') + '</button>'
        + '</form>';
    }

    return '<div class="modal-backdrop board-backdrop' + stableCls + '" data-action="board-close-detail"></div>'
      + '<div class="sheet board-sheet' + stableCls + '" id="boardDetailModal" role="dialog" aria-modal="true" aria-labelledby="boardDetailTitle">'
      + head
      + '<div class="sheet-body" id="boardDetailScroll">' + bodyHTML + '</div>'
      + form
      + '</div>';
  }

  /* --- 글쓰기 시트 ------------------------------------------------------ */
  function renderBoardComposeModal() {
    var c = state.board.compose;
    if (!c) return '';
    var admin = isAdminNow();
    var sending = !!c.sending;
    var tags = admin ? ['qna', 'sub', 'free', 'notice'] : BOARD_USER_TAGS;
    var selTag = tags.indexOf(c.tag) !== -1 ? c.tag : 'qna';
    var dis = sending ? ' disabled' : '';
    var stableCls = state.board.composeMounted ? ' is-stable' : '';
    var tagBtns = tags.map(function (t) {
      var on = selTag === t;
      return '<button type="button" class="board-tag-pick is-' + esc(t) + (on ? ' is-on' : '') + '" data-action="board-compose-tag" data-tag="' + esc(t) + '" aria-pressed="' + (on ? 'true' : 'false') + '"' + dis + '>' + esc(t === 'notice' ? '📌 공지' : boardTagLabel(t)) + '</button>';
    }).join('');
    var pinRow = '';
    if (admin) {
      pinRow = '<button type="button" class="board-pin-toggle' + (c.pinned ? ' is-on' : '') + '" id="boardPinToggle" data-action="board-compose-pin" role="switch" aria-checked="' + (c.pinned ? 'true' : 'false') + '"' + dis + '>'
        + '<span class="board-pin-box" aria-hidden="true">✓</span><span>상단 고정 (📌 공지)</span><small>관리자</small></button>';
    }
    return '<div class="modal-backdrop board-backdrop' + stableCls + '" data-action="board-close-compose"></div>'
      + '<div class="sheet board-sheet board-compose-sheet' + stableCls + '" id="boardComposeModal" role="dialog" aria-modal="true" aria-labelledby="boardComposeTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">소통</span>'
      +   '<button type="button" class="icon-btn" id="boardComposeClose" data-action="board-close-compose" aria-label="닫기"' + dis + '>' + ICON.x + '</button></div>'
      + '<form id="boardComposeForm" novalidate>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="boardComposeTitle">글쓰기</h2>'
      +   '<div class="board-form-tagrow" role="group" aria-label="태그 선택">' + tagBtns + '</div>'
      +   '<label class="field board-field" for="boardTitleInput"><span class="field-label">제목</span>'
      +     '<input type="text" class="input board-title-input" id="boardTitleInput" maxlength="' + BOARD_TITLE_MAX + '" placeholder="제목을 입력하세요" autocomplete="off" value="' + esc(c.title || '') + '"' + dis + '></label>'
      +   '<label class="field board-field" for="boardBodyInput"><span class="field-label">내용</span>'
      +     '<textarea class="input board-body-input" id="boardBodyInput" rows="6" maxlength="' + BOARD_BODY_MAX + '" placeholder="궁금한 점이나 선생님들과 나눌 이야기를 적어 주세요"' + dis + '>' + esc(c.body || '') + '</textarea></label>'
      +   '<p class="board-privacy-note" id="boardPrivacyNote">🔒 ' + esc(BOARD_PRIVACY_NOTE) + '</p>'
      +   pinRow
      +   (c.error ? '<p class="board-form-error" id="boardComposeError" role="alert">' + esc(c.error) + '</p>' : '')
      + '</div>'
      + '<div class="sheet-foot board-compose-foot">'
      +   '<button type="button" class="btn btn-ghost board-cancel-btn" id="boardComposeCancel" data-action="board-close-compose"' + dis + '>취소</button>'
      +   '<button type="submit" class="btn btn-primary board-submit-btn" id="boardComposeSubmit"' + dis + '>' + (sending ? boardSpin('등록 중…') : '등록') + '</button>'
      + '</div>'
      + '</form>'
      + '</div>';
  }

  /* --- 동작 ------------------------------------------------------------- */
  function syncBoardComposeFromDom() {
    var c = state.board.compose;
    if (!c) return;
    var ti = document.getElementById('boardTitleInput');
    var bi = document.getElementById('boardBodyInput');
    if (ti && ti.value !== c.title) { c.title = ti.value; c.clientRequestId = ''; }
    if (bi && bi.value !== c.body) { c.body = bi.value; c.clientRequestId = ''; }
  }

  function syncBoardComposePinDom() {
    var c = state.board.compose;
    var el = document.getElementById('boardPinToggle');
    if (!c || !el) return;
    el.classList.toggle('is-on', !!c.pinned);
    el.setAttribute('aria-checked', c.pinned ? 'true' : 'false');
  }

  function openBoardPost(id) {
    var b = state.board;
    var post = boardFindPost(id);
    b.detailId = String(id == null ? '' : id);
    b.detailPost = post || null;
    b.detailComments = [];
    b.detailLoaded = false;
    b.detailLoading = true;
    b.detailError = '';
    b.commentText = '';
    b.commentRequestId = '';
    b.commentError = '';
    b.commentSending = false;
    b.deleteBusy = '';
    b.deleteError = '';
    b.deleteReqId = '';
    b.deleteReqKey = '';
    renderModal();
    fetchBoardDetail(b.detailId);
  }

  function fetchBoardDetail(id) {
    var b = state.board;
    id = String(id == null ? '' : id);
    b.detailLoading = true;
    b.detailError = '';
    if (b.detailId === id) renderModal();
    boardApi.detail(id).then(function (res) {
      if (b.detailId !== id) return;
      b.detailLoading = false;
      b.detailLoaded = true;
      b.detailError = '';
      var comments = (res && res.comments) || [];
      var post = res && res.post;
      if (post && post.id) {
        /* 상세 응답에 is_mine이 없어도 목록에서 이미 내 글로 확인했으면 유지 */
        if (!post.isMine && b.detailPost && b.detailPost.isMine) post.isMine = true;
        if (!post.canDelete && b.detailPost && b.detailPost.canDelete) post.canDelete = true;
        post.commentCount = comments.length;
        b.detailPost = post;
        boardUpdateListPost(id, { commentCount: comments.length });
      } else if (b.detailPost) {
        b.detailPost.commentCount = comments.length;
        boardUpdateListPost(id, { commentCount: comments.length });
      }
      b.detailComments = comments;
      renderModal();
      refreshBoardListArea();
    }).catch(function (err) {
      if (b.detailId !== id) return;
      b.detailLoading = false;
      b.detailError = boardErrorMessage(err);
      renderModal();
    });
  }

  function closeBoardDetail() {
    var b = state.board;
    if (b.deleteBusy) return; /* 삭제 요청 중에는 닫지 않는다 */
    b.detailId = null;
    b.detailPost = null;
    b.detailComments = [];
    b.detailLoaded = false;
    b.detailLoading = false;
    b.detailError = '';
    b.commentText = '';
    b.commentRequestId = '';
    b.commentError = '';
    b.commentSending = false;
    b.deleteBusy = '';
    b.deleteError = '';
    b.deleteReqId = '';
    b.deleteReqKey = '';
    renderModal();
  }

  function openBoardCompose() {
    if (!requireLogin()) return;
    var b = state.board;
    if (b.compose) return;
    b.compose = { title: '', body: '', tag: 'qna', pinned: false, sending: false, error: '', clientRequestId: '' };
    if (currentAuthUid()) checkAdminStatus(currentAuthUid());
    renderModal();
  }

  function closeBoardCompose() {
    var b = state.board;
    if (!b.compose || b.compose.sending) return;
    b.compose = null;
    renderModal();
  }

  function submitBoardCompose() {
    var b = state.board;
    var c = b.compose;
    if (!c || c.sending) return;
    syncBoardComposeFromDom();
    var title = String(c.title || '').trim();
    var body = String(c.body || '').trim();
    if (!isLoggedIn()) { c.error = GUEST_LEAD; renderModal(); return; }
    if (!title) { c.error = '제목을 입력해 주세요.'; renderModal(); return; }
    if (title.length > BOARD_TITLE_MAX) { c.error = '제목은 ' + BOARD_TITLE_MAX + '자까지 쓸 수 있어요.'; renderModal(); return; }
    if (!body) { c.error = '내용을 입력해 주세요.'; renderModal(); return; }
    if (body.length > BOARD_BODY_MAX) { c.error = '내용은 ' + BOARD_BODY_MAX + '자까지 쓸 수 있어요.'; renderModal(); return; }
    var admin = isAdminNow();
    var tag = c.tag;
    if (!admin && tag === 'notice') tag = 'free';
    if (BOARD_USER_TAGS.indexOf(tag) === -1 && !(tag === 'notice' && admin)) tag = 'free';
    var isNotice = admin && (tag === 'notice' || !!c.pinned);
    if (!c.clientRequestId) c.clientRequestId = boardUuid();
    var reqId = c.clientRequestId;
    c.title = title; c.body = body; c.tag = tag;
    c.sending = true; c.error = '';
    renderModal();
    boardApi.createPost({ title: title, body: body, tag: tag, isNotice: isNotice, clientRequestId: reqId }).then(function (res) {
      if (!b.compose) return;
      var created = res && res.post ? res.post : null;
      b.compose = null;
      if (created && created.id) {
        created.isMine = true;
        created.isNotice = isNotice || created.isNotice;
        if (!created.nickname || created.nickname === '익명') created.nickname = boardSafeNickname(authNickname());
        var ctag = boardDisplayTag(created);
        if (b.filter !== 'all' && ctag !== b.filter) b.filter = 'all';
        var srvTag = boardServerTag(b.filter);
        if (b.filter === 'all' || ctag === b.filter) {
          b.posts = [created].concat(b.posts.filter(function (p) { return p.id !== created.id; }));
          b.loaded = true;
          b.loadedTag = srvTag;
        }
        if (state.tab === 'board') renderView();
        loadBoardList({ silent: true });
      } else {
        b.loaded = false;
        if (state.tab === 'board') renderView();
        loadBoardList();
      }
      renderModal();
      toast('글을 올렸어요', 'ok');
      try { window.scrollTo(0, 0); } catch (e) {}
    }).catch(function (err) {
      if (!b.compose) return;
      b.compose.sending = false;
      b.compose.error = '글을 올리지 못했어요. ' + boardErrorMessage(err);
      renderModal();
    });
  }

  function submitBoardComment() {
    var b = state.board;
    if (!b.detailId || b.commentSending) return;
    var inp = document.getElementById('boardCommentInput');
    if (inp && inp.value !== b.commentText) { b.commentText = inp.value; b.commentRequestId = ''; }
    var text = String(b.commentText || '').trim();
    if (!isLoggedIn()) { b.commentError = GUEST_LEAD; renderModal(); return; }
    if (!text) { b.commentError = '댓글을 입력해 주세요.'; renderModal(); return; }
    if (text.length > BOARD_COMMENT_MAX) { b.commentError = '댓글은 ' + BOARD_COMMENT_MAX + '자까지 쓸 수 있어요.'; renderModal(); return; }
    if (!b.commentRequestId) b.commentRequestId = boardUuid();
    var reqId = b.commentRequestId;
    var postId = b.detailId;
    b.commentSending = true;
    b.commentError = '';
    b.deleteError = '';
    renderModal();
    boardApi.createComment(postId, text, reqId).then(function (res) {
      if (b.detailId !== postId) return;
      var created = res && res.comment ? res.comment : null;
      b.commentSending = false;
      b.commentText = '';
      b.commentRequestId = '';
      if (created && created.id) {
        created.isMine = true;
        if (!created.nickname || created.nickname === '익명') created.nickname = boardSafeNickname(authNickname());
        if (!b.detailComments.some(function (x) { return x.id === created.id; })) b.detailComments = b.detailComments.concat([created]);
        var cnt = (res.commentsCount !== null && res.commentsCount !== undefined) ? res.commentsCount : b.detailComments.length;
        if (b.detailPost) b.detailPost.commentCount = cnt;
        boardUpdateListPost(postId, { commentCount: cnt });
        renderModal();
        refreshBoardListArea();
        var sc = document.getElementById('boardDetailScroll');
        if (sc) sc.scrollTop = sc.scrollHeight;
      } else {
        renderModal();
        fetchBoardDetail(postId);
      }
    }).catch(function (err) {
      if (b.detailId !== postId) return;
      b.commentSending = false;
      b.commentError = '댓글을 등록하지 못했어요. ' + boardErrorMessage(err);
      renderModal();
    });
  }

  function deleteBoardPost() {
    var b = state.board;
    var post = b.detailPost || boardFindPost(b.detailId);
    if (!post || !post.id || b.deleteBusy) return;
    var id = post.id;
    var key = 'post:' + id;
    if (!b.deleteReqId || b.deleteReqKey !== key) { b.deleteReqId = boardUuid(); b.deleteReqKey = key; }
    var reqId = b.deleteReqId;
    b.deleteBusy = key;
    b.deleteError = '';
    renderModal();
    boardApi.deletePost(id, reqId).then(function () {
      b.deleteBusy = '';
      b.deleteReqId = '';
      b.deleteReqKey = '';
      b.posts = b.posts.filter(function (p) { return p.id !== id; });
      b.detailId = null;
      b.detailPost = null;
      b.detailComments = [];
      b.detailLoaded = false;
      b.detailLoading = false;
      b.detailError = '';
      b.deleteError = '';
      b.commentError = '';
      b.commentText = '';
      b.commentRequestId = '';
      renderModal();
      refreshBoardListArea();
      toast('글을 삭제했어요');
      loadBoardList({ silent: true });
    }).catch(function (err) {
      if (b.detailId !== id) return;
      b.deleteBusy = '';
      if (err && err.code === 'post_not_found') {
        /* 이미 삭제된 글 — 목록에서도 지우고 닫는다 */
        b.posts = b.posts.filter(function (p) { return p.id !== id; });
        b.detailId = null;
        b.detailPost = null;
        b.detailComments = [];
        renderModal();
        refreshBoardListArea();
        toast('이미 삭제된 글이에요', 'warn');
        loadBoardList({ silent: true });
        return;
      }
      b.deleteError = '글을 삭제하지 못했어요. ' + boardErrorMessage(err);
      renderModal();
    });
  }

  function deleteBoardComment(commentId) {
    var b = state.board;
    if (!b.detailId || !commentId || b.deleteBusy) return;
    var postId = b.detailId;
    var key = 'comment:' + commentId;
    if (!b.deleteReqId || b.deleteReqKey !== key) { b.deleteReqId = boardUuid(); b.deleteReqKey = key; }
    var reqId = b.deleteReqId;
    b.deleteBusy = key;
    b.deleteError = '';
    renderModal();
    boardApi.deleteComment(commentId, reqId).then(function (res) {
      if (b.detailId !== postId) return;
      b.deleteBusy = '';
      b.deleteReqId = '';
      b.deleteReqKey = '';
      b.detailComments = b.detailComments.filter(function (c) { return c.id !== commentId; });
      var cnt = (res && res.commentsCount !== null && res.commentsCount !== undefined) ? res.commentsCount : b.detailComments.length;
      if (b.detailPost) b.detailPost.commentCount = cnt;
      boardUpdateListPost(postId, { commentCount: cnt });
      renderModal();
      refreshBoardListArea();
      toast('댓글을 삭제했어요');
    }).catch(function (err) {
      if (b.detailId !== postId) return;
      b.deleteBusy = '';
      if (err && err.code === 'comment_not_found') {
        b.detailComments = b.detailComments.filter(function (c) { return c.id !== commentId; });
        if (b.detailPost) b.detailPost.commentCount = b.detailComments.length;
        boardUpdateListPost(postId, { commentCount: b.detailComments.length });
        renderModal();
        refreshBoardListArea();
        toast('이미 삭제된 댓글이에요', 'warn');
        return;
      }
      b.deleteError = '댓글을 삭제하지 못했어요. ' + boardErrorMessage(err);
      renderModal();
    });
  }

  function resetBoardForAuthChange() {
    var b = state.board;
    b.loaded = false;
    b.loading = false;
    b.loadedTag = '';
    b.reloadQueued = false;
    b.error = '';
    b.posts = [];
    b.total = 0;
    b.hasMore = false;
    b.loadingMore = false;
    b.detailId = null;
    b.detailPost = null;
    b.detailComments = [];
    b.detailLoaded = false;
    b.detailLoading = false;
    b.detailError = '';
    b.compose = null;
    b.commentText = '';
    b.commentRequestId = '';
    b.commentError = '';
    b.commentSending = false;
    b.deleteBusy = '';
    b.deleteError = '';
    b.deleteReqId = '';
    b.deleteReqKey = '';
  }

  /* ------------------------------------------------------------------ */
  /* 이벤트 위임                                                          */
  /* ------------------------------------------------------------------ */

  var ACTIONS = {
    /* v4.4.6 · 홈 탭: 카드 행 이동 · 바로가기 추가 버튼 · 인라인 안내 닫기 */
    'home-go': function (el) {
      var tab = el.getAttribute('data-tab');
      var hint = el.getAttribute('data-hint');
      switchTab(tab);
      if (hint === 'appcheck') {
        state.ui.postingsHint = 'appcheck';
        renderView();
        try { window.scrollTo(0, 0); } catch (e) {}
      }
    },
    'home-install-add': function () { onHomeInstallClick(); },
    'close-home-install-guide': function () { closeHomeInstallGuide(); },
    'close-postings-hint': function () { state.ui.postingsHint = null; renderView(); },
    'nav-tab': function (el) {
      var tab = el.getAttribute('data-tab');
      /* v4.4 · 비로그인도 저장 탭에 들어가 안내 카드 + 카카오 로그인 버튼을 본다(팝업으로 막지 않음) */
      switchTab(tab);
    },
    'recommend-show-more': function () {
      state.ui.recShowAll = true;
      refreshViewPreservingPosition();
    },
    'detail-notice-toggle': function (el) {
      var body = document.getElementById('detailNoticeBody');
      if (!body) return;
      var open = body.hidden;
      body.hidden = !open;
      state.ui.detailNoticeOpen = open;
      if (el) {
        el.setAttribute('aria-expanded', open ? 'true' : 'false');
        el.classList.toggle('is-open', open);
      }
    },
    'close-login-prompt': function () { state.ui.loginPrompt = null; renderModal(); },
    'login-prompt-kakao': function () { onAuthKakaoLogin(); },
    'open-login-prompt': function () { openLoginPrompt(); },
    /* v4.6.7 · ‘초대받는 방법’ 안내 모달 */
    'open-invite-help': function () { state.ui.inviteHelp = true; renderModal(); },
    'close-invite-help': function () { state.ui.inviteHelp = false; renderModal(); },
    'invite-help-code': function () {
      state.ui.inviteHelp = false;
      state.ui.loginPrompt = null;
      openInviteLock();
      renderModal();
    },
    /* v4.5.0 · 초대코드 잠금 모달 · 내 초대권 */
    'open-invite-lock': function () { openInviteLock(); },
    /* v4.5.8 · 상단 알약: 정회원은 설정 > 내 초대권으로, 그 밖에는 초대/로그인 모달 */
    'appbar-invite-go': function () {
      if (isLoggedIn() && isFullMember()) { goMyInvites(); return; }
      openInviteLock();
    },
    'close-invite-lock': function () { state.ui.inviteLock = null; renderModal(); },
    /* v4.6.2 · 오늘의 공유왕 축하 팝업 — 닫기/✕/내 초대권 보러 가기 모두 본 것으로 기록 */
    'reward-popup-close': function () { closeRewardPopup(false); },
    'reward-popup-go': function () { closeRewardPopup(true); },
    /* v4.6.8 · 친구 초대 혜택 안내 팝업 — 닫기/다시 보지 않기 · 내 초대 코드 복사 */
    'invite-benefit-close': function () { closeInviteBenefit(); },
    'invite-benefit-copy': function () { onInviteBenefitCopy(); },
    /* v4.6.10 · 홈 화면 추가 안내 팝업 — 닫기/나중에 할게요(세션) · 다시 보지 않기(영구) · 홈 화면에 추가하기 */
    'pwaadd-close': function () { dismissHomeAddPrompt(false); },
    'pwaadd-never': function () { dismissHomeAddPrompt(true); },
    'pwaadd-install': function () { onHomeAddPromptInstall(); },
    'invite-redeem': function () { onInviteRedeemClick(); },
    'invite-kakao-login': function () { onInviteKakaoLoginClick(); },
    'invite-copy-link': function () { onInviteCopyLink(); },
    'invite-share': function () { onInviteShare(); },
    'onboarding-start': function () { dismissOnboarding(true); },
    'onboarding-close': function () { dismissOnboarding(false); },
    'onboarding-add-lesson': function () { startWithAddLesson(); },
    'onboarding-reopen': function () { state.ui.onboarding = true; renderModal(); },
    'preview-posting': function (el) { if (!requireLogin()) return; previewPosting(el.getAttribute('data-id')); },
    'preview-remove': function (el) {
      var id = el.getAttribute('data-id');
      state.previewPostings = state.previewPostings.filter(function (x) { return x !== id; });
      renderView();
      toast('미리보기에서 뺐어요');
    },
    'preview-close': function () { state.previewPostings = []; renderView(); toast('겹치는지 미리 보기를 닫았어요'); },
    'preview-scrap-all': function () { if (!requireLogin()) return; previewScrapAll(); },
    'share-ics': function () { if (!requireLogin()) return; state.ui.calMenuOpen = false; renderView(); onShareIcs(); },
    /* v4.4 · ‘달력으로 내보내기’ + ‘일정 공유하기’ → 통합 1개(기기 공유 지원 시 공유, 아니면 .ics 저장) */
    'export-share-ics': function () {
      if (!requireLogin()) return;
      state.ui.calMenuOpen = false;
      renderView();
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') onShareIcs();
      else onExportIcs();
    },
    'cal-week': function (el) { state.ui.calWeekOffset = Number(el.getAttribute('data-offset')) || 0; renderView(); },
    'open-timetable-wide': function () { state.ui.timetableWide = true; renderModal(); },
    'close-timetable-wide': function () { state.ui.timetableWide = false; renderModal(); },
    'ics-pick-file': function () { state.ui.icsGuide = false; renderModal(); var fi = $('#icsFile'); if (fi) fi.click(); },
    'close-ics-guide': function () { state.ui.icsGuide = false; renderModal(); },
    'close-ics-preview': function () { state.ui.icsPreview = null; renderModal(); },
    'ics-apply': function () { icsApplyPreview(); },
    'reload-data': function () { loadData(); },
    'open-detail': function (el) {
      /* v4.5.0 · 비로그인·미초대는 상세 정보 대신 초대 잠금 모달 */
      if (isPreviewRestricted()) { openInviteLock(); return; }
      openDetail(el.getAttribute('data-id'));
    },
    /* v4.6.11 · 수업모아 단독 의뢰 — 상세 · 바로 지원 · ‘단독 의뢰만’ 토글 */
    'toggle-exclusive-only': function () {
      if (!hasExclusiveItems()) return;
      state.ui.exclusiveOnly = !state.ui.exclusiveOnly;
      refreshViewPreservingPosition('[data-action="toggle-exclusive-only"]');
    },
    'open-exclusive-detail': function (el) { openExclusiveDetail(el.getAttribute('data-id')); },
    'exclusive-apply-open': function (el) { openExclusiveApply(el.getAttribute('data-id')); },
    'exclusive-day-toggle': function (el) { toggleExclusiveDay(el); },
    'exclusive-apply-submit': function () { submitExclusiveApply(); },
    'close-modal': function () { closeModal(); },
    'toggle-scrap': function (el) { if (!requireLogin()) return; toggleScrapAction(el.getAttribute('data-id')); },
    /* v4.6.9 · 저장 지원 상태 알약 순환 · 마감 정리 · 공고 오류 제보 · 인앱 탈출 */
    'scrap-status-cycle': function (el) { cycleScrapStatus(el.getAttribute('data-id')); },
    'scrap-clean-closed': function () { onScrapCleanClosed(); },
    'open-posting-report': function (el) { openPostingReport(el.getAttribute('data-id')); },
    'close-posting-report': function () { state.ui.postingReport = null; renderModal(); },
    'posting-report-copy': function () { onPostingReportCopy(); },
    'posting-report-send': function () { onPostingReportSend(); },
    'inapp-open-external': function () { onInappOpenExternal(); },
    'scrap-filter': function (el) {
      var f = el.getAttribute('data-filter');
      state.ui.scrapFilter = (f === 'open' || f === 'done') ? f : 'all';
      refreshViewPreservingPosition();
    },
    'detail-add-open': function () { if (!requireLogin()) return; openDetailAdd(); },
    'detail-add-cancel': function () {
      state.ui.detailAdd = false;
      state.ui.detailDraft = null;
      renderModal();
    },
    'detail-preset': function (el) { if (!requireLogin()) return; onDetailPreset(Number(el.getAttribute('data-idx'))); },
    'detail-add-save': function () { if (!requireLogin()) return; onDetailAddSave(); },
    'edit-event': function (el) { if (!requireLogin()) return; openEventFormForEdit(el.getAttribute('data-id')); },
    'add-event-open': function () { if (!requireLogin()) return; openEventFormForAdd(); },
    'event-save': function () { onEventSave(); },
    'event-delete': function () { onEventDelete(); },
    'ef-day': function (el) {
      var f = state.ui.eventForm;
      if (!f) return;
      var d = Number(el.getAttribute('data-day'));
      if (!(d >= 1 && d <= 7)) return;
      if (!Array.isArray(f.days)) f.days = [];
      if (f.id) {
        f.days = [d];
      } else {
        var i = f.days.indexOf(d);
        if (i === -1) f.days.push(d); else f.days.splice(i, 1);
        f.days.sort(function (a, b) { return a - b; });
      }
      syncEfDayChips(f);
      updateOverlapWarn('ef', f, f.id);
    },
    'ef-kind': function (el) {
      var f = state.ui.eventForm;
      if (!f) return;
      applyEfDomToForm(f, readEfDom());
      f.kind = el.getAttribute('data-kind') === 'single' ? 'single' : 'recurring';
      if (f.kind === 'single' && !isValidYmd(f.singleDate)) f.singleDate = weekInfo(0).todayYmd;
      renderModal();
      afterEfRender(f);
    },
    'ef-vac-add': function (el) {
      var f = state.ui.eventForm;
      if (!f) return;
      applyEfDomToForm(f, readEfDom());
      if (el.getAttribute('data-kind') === 'schedule') f.vacationSchedules.push({ day: '', start: '09:00', end: '10:00' });
      else f.vacationPeriods.push({ start: '', end: '' });
      renderModal();
      afterEfRender(f);
    },
    'ef-vac-remove': function (el) {
      var f = state.ui.eventForm;
      if (!f) return;
      applyEfDomToForm(f, readEfDom());
      var idx = Number(el.getAttribute('data-idx'));
      var kind = el.getAttribute('data-kind');
      if (kind === 'schedule') { if (idx >= 0 && idx < f.vacationSchedules.length) f.vacationSchedules.splice(idx, 1); }
      else if (idx >= 0 && idx < f.vacationPeriods.length) f.vacationPeriods.splice(idx, 1);
      renderModal();
      afterEfRender(f);
    },
    'ef-photo-notice': function () {
      if (!requireLogin()) return;
      toast('사진 자동 입력은 준비 중이에요 · 1인 1회 무료', 'warn', 3000);
    },
    'auth-kakao-login': function () { onAuthKakaoLogin(); },
    'auth-logout': function () { onAuthLogout(); },
    /* v4.3 · 오류 제보 · 면접·발표일 · 관리자 통계 · 일정 종류 */
    'open-error-report': function () { openErrorReportModal(); },
    'close-error-report': function () { state.ui.errorReport = null; renderModal(); },
    'error-report-send': function () { onErrorReportSend(); },
    'open-result-dates': function (el) { if (!requireLogin()) return; openResultDatesModal(el.getAttribute('data-id')); },
    'result-dates-skip': function () { onResultDatesSkip(); },
    'result-dates-add': function () { if (!requireLogin()) return; onResultDatesAdd(); },
    'open-admin-stats': function () { openAdminStats(); },
    'close-admin-stats': function () { closeAdminStats(); },
    'reload-admin-stats': function () { reloadAdminStats(); },
    'ef-evtype': function (el) { onEfEvType(el.getAttribute('data-evtype')); },
    'ef-ampm': function (el) { applyEfAmpm(el.getAttribute('data-ampm') === 'am' ? 'am' : 'pm'); },
    'ef-term': function (el) {
      var f = state.ui.eventForm;
      if (!f) return;
      f.term = el.getAttribute('data-term') === 'vacation' ? 'vacation' : 'semester';
      syncEfSegUI(f);
      updateAmpmPreview('ef', f, f.term);
    },
    'ef-auto-parse': function () { parseAndFillEf(); },
    'cal-view': function (el) {
      state.ui.calView = el.getAttribute('data-view') === 'list' ? 'list' : 'grid';
      state.ui.calMenuOpen = false;
      renderView();
    },
    /* v4.3.1 · 내 캘린더 상단 ⋮ 메뉴 (가져오기·내보내기·토·일 포함) / 전체 공고 ‘조건 더 보기’ 접힘 */
    'toggle-cal-menu': function () {
      state.ui.calMenuOpen = !state.ui.calMenuOpen;
      refreshViewPreservingPosition();
    },
    'close-cal-menu': function () {
      if (!state.ui.calMenuOpen) return;
      state.ui.calMenuOpen = false;
      refreshViewPreservingPosition('[data-action="toggle-cal-menu"]');
    },
    'toggle-subjects-more': function () {
      state.ui.subjectsMoreOpen = !state.ui.subjectsMoreOpen;
      refreshPostingsView('[data-action="toggle-subjects-more"]');
    },
    'toggle-more-filters': function () {
      state.ui.filtersMoreOpen = !state.ui.filtersMoreOpen;
      refreshPostingsView('#moreFiltersBtn');
    },
    'export-ics': function () { if (!requireLogin()) return; state.ui.calMenuOpen = false; renderView(); onExportIcs(); },
    'import-ics': function () { if (!requireLogin()) return; state.ui.calMenuOpen = false; renderView(); state.ui.icsGuide = true; renderModal(); },
    'export-json': function () { onExportJson(); },
    'import-json': function () {
      var fi = $('#importFile');
      if (fi) fi.click();
    },
    'reset-events': function () { onResetEvents(); },
    'reset-settings': function () { onResetSettings(); },
    'confirm-yes': function () {
      var c = state.ui.confirm;
      state.ui.confirm = null;
      if (c && typeof c.onConfirm === 'function') c.onConfirm();
      renderView();
      renderTabbar();
      renderModal();
    },
    'confirm-no': function () {
      state.ui.confirm = null;
      renderModal();
    },
    'clear-search': function () {
      state.ui.filters.q = '';
      var input = $('#qInput');
      if (input) { input.value = ''; input.focus(); }
      updatePostingsResults();
    },
    'reset-filters': function () {
      state.ui.filters = { q: '', regions: [], sggs: [], level: '', type: '', subjects: [], days: [], sort: 'deadline', includeHidden: false, includeClosed: false };
      state.ui.exclusiveOnly = false; /* v4.6.11 · ‘단독 의뢰만’ 토글도 함께 초기화 */
      renderView();
    },
    'run-search': function () { runPostingsSearch(); },
    'apply-filters': function () { applyPostingsFilters(); },
    'filter-region': function (el) { toggleFilterRegion(el.getAttribute('data-value')); },
    'filter-chip-remove': function (el) {
      var kind = el.getAttribute('data-kind');
      var val = el.getAttribute('data-value') || '';
      var f = state.ui.filters;
      if (kind === 'q') f.q = '';
      else if (kind === 'region') {
        f.regions = f.regions.filter(function (x) { return x !== val; });
        f.sggs = f.sggs.filter(function (k) { var ps = parseSubKey(k); return !ps || ps.sido !== val; });
      } else if (kind === 'sgg') {
        f.sggs = f.sggs.filter(function (x) { return x !== val; });
      } else if (kind === 'level') f.level = '';
      else if (kind === 'type') f.type = '';
      else if (kind === 'subject') f.subjects = f.subjects.filter(function (x) { return x !== val; });
      else if (kind === 'day') f.days = f.days.filter(function (x) { return String(x) !== String(val); });
      else if (kind === 'closed') f.includeClosed = false;
      else if (kind === 'hidden') f.includeHidden = false;
      else if (kind === 'exclusive') state.ui.exclusiveOnly = false; /* v4.6.11 */
      else return;
      if (kind === 'q') {
        var qi = $('#qInput');
        if (qi) qi.value = '';
      }
      refreshPostingsView();
    },
    'filter-sub-all': function (el) { toggleFilterSubAll(el.getAttribute('data-sido')); },
    'filter-sub': function (el) { toggleFilterSub(el.getAttribute('data-value')); },
    'filter-day': function (el) { toggleFilterDay(el.getAttribute('data-day'), el); },
    'filter-subject': function (el) { toggleFilterSubject(el.getAttribute('data-value'), el); },
    'filter-kw-add': function () { addFilterKeywordFromInput(); },
    'clear-regions': function () {
      state.ui.filters.regions = [];
      state.ui.filters.sggs = [];
      refreshPostingsView();
    },
    'toggle-pref': function (el) { onTogglePref(el); },
    'toggle-pref-all': function (el) { onTogglePrefAll(el); },
    'apply-settings-go': function () { applySettingsGo(); },
    'kw-add': function () { addKeywordsFromInput(); },
    'kw-remove': function (el) { removeKeyword(el.getAttribute('data-kw')); },
    'pick-school': function (el) { pickSchool(el.getAttribute('data-id')); },
    'clear-base': function () { clearBaseLocation(); },
    'save-manual-base': function () { saveManualBase(); },
    'base-mode': function (el) {
      var m = el.getAttribute('data-mode');
      state.ui.baseMode = (m === 'dong' || m === 'school') ? m : 'sgg';
      updateBaseModeUI();
    },
    'apply-base-sgg': function () { applyBaseSgg(); },
    'pick-dong': function (el) { pickDong(el.getAttribute('data-sido'), el.getAttribute('data-sgg'), el.getAttribute('data-dong')); },
    'apply-dong-query': function () { applyDongQuery(); },
    'apply-address': function () { applyAddressQuery(); },
    /* v4 동작 */
    'detail-doc-todos': function () { if (!requireLogin()) return; onDetailDocTodos(); },
    'mail-copy-addr': function (el) { onMailCopyAddr(el); },
    'mail-share-file': function () { onMailShareFile(); },
    'open-draft-helper': function (el) { openDraftHelper(el && el.getAttribute ? (el.getAttribute('data-id') || null) : null); },
    'close-draft-helper': function () { state.ui.draftHelper = null; renderModal(); },
    'dh-kind': function (el) {
      var dh = state.ui.draftHelper;
      if (!dh) return;
      readDraftHelperDom();
      dh.kind = el.getAttribute('data-kind') === 'plan' ? 'plan' : 'cover';
      dh.result = '';
      dh.resultKind = '';
      renderModal();
    },
    'dh-generate': function () {
      var dh = state.ui.draftHelper;
      if (!dh) return;
      readDraftHelperDom();
      dh.resultKind = dh.kind === 'plan' ? 'plan' : 'cover';
      dh.result = buildDraftText(dh);
      renderModal();
      toast('초안을 만들었어요 — 복사·저장·인쇄까지 할 수 있어요', 'ok');
      var rb = document.getElementById('draftResultBlock');
      if (rb && rb.scrollIntoView) { try { rb.scrollIntoView({ block: 'start' }); } catch (e) {} }
    },
    'dh-copy': function () { onDraftCopy(); },
    'dh-download-txt': function () { onDraftDownload('txt'); },
    'dh-download-html': function () { onDraftDownload('html'); },
    'dh-print': function () { onDraftPrint(); },
    'open-watchlinks': function () { openWatchlinks(); },
    'close-watchlinks': function () { state.ui.watchlinksOpen = false; renderModal(); },
    'watchlink-add': function () { onWatchlinkAdd(); },
    'watchlink-check': function (el) { onWatchlinkCheck(el.getAttribute('data-id')); },
    'watchlink-delete': function (el) { onWatchlinkDelete(el.getAttribute('data-id')); },
    'appcheck-toggle': function () { onAppCheckToggle(); },
    'appcheck-tab': function (el) { onAppCheckTab(el); },
    'appcheck-run': function () { onAppCheckRun(); },
    'appcheck-sample': function () { onAppCheckSample(); },
    'appcheck-sample-copy': function () { onAppCheckSampleCopy(); },
    'appcheck-clear': function () { onAppCheckClear(); },
    'todo-delete': function (el) { onTodoDelete(el.getAttribute('data-id')); },
    'todo-clear-done': function () { onTodoClearDone(); },
    /* v4.6.5 · 소통 게시판 */
    'board-filter': function (el) {
      var tag = el.getAttribute('data-tag');
      if (!tag || !boardTagValid(tag)) return;
      if (state.board.filter === tag && state.board.loaded) return;
      state.board.filter = tag;
      state.board.hasMore = false;
      state.board.total = 0;
      $all('.board-chip').forEach(function (b) {
        var on = b.getAttribute('data-tag') === tag;
        b.classList.toggle('is-on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      loadBoardList();
    },
    'board-reload': function () { loadBoardList(); },
    'board-more': function () { loadMoreBoardPosts(); },
    'board-open-post': function (el) { openBoardPost(el.getAttribute('data-id')); },
    'board-close-detail': function () { closeBoardDetail(); },
    'board-retry-detail': function () { if (state.board.detailId) fetchBoardDetail(state.board.detailId); },
    'board-open-compose': function () { openBoardCompose(); },
    'board-close-compose': function () { closeBoardCompose(); },
    'board-compose-tag': function (el) {
      var c = state.board.compose;
      if (!c || c.sending) return;
      syncBoardComposeFromDom();
      var tag = el.getAttribute('data-tag');
      var admin = isAdminNow();
      if (!tag) return;
      if (tag === 'notice' && !admin) return;
      if (BOARD_USER_TAGS.indexOf(tag) === -1 && !(tag === 'notice' && admin)) return;
      c.tag = tag;
      c.clientRequestId = '';
      if (tag === 'notice' && admin) { c.pinned = true; syncBoardComposePinDom(); }
      c.error = '';
      var row = el.parentNode;
      if (row) {
        $all('.board-tag-pick', row).forEach(function (b) {
          var on = b.getAttribute('data-tag') === tag;
          b.classList.toggle('is-on', on);
          b.setAttribute('aria-pressed', on ? 'true' : 'false');
        });
      }
    },
    'board-compose-pin': function () {
      var c = state.board.compose;
      if (!c || c.sending || !isAdminNow()) return;
      syncBoardComposeFromDom();
      c.pinned = !c.pinned;
      c.clientRequestId = '';
      syncBoardComposePinDom();
    },
    'board-delete-post': function () { deleteBoardPost(); },
    'board-delete-comment': function (el) { deleteBoardComment(el.getAttribute('data-id')); }
  };

  /* v4.4.3 · 일정 입력 모달 '세부 설정 더 보기' 펼침 상태를 다시 그려도 유지 */
  document.addEventListener('toggle', function (ev) {
    var t = ev.target;
    if (t && t.id === 'efMore' && state.ui && state.ui.eventForm) {
      state.ui.efMoreOpen = !!t.open;
    }
  }, true);

  document.addEventListener('click', function (ev) {
    var target = ev.target;
    /* v4.2.3 · 이메일 지원(mailto) 링크는 기본 동작(메일 앱 열기)을 막지 않고 주소 복사·안내만 함께 처리 */
    var mailLink = target && target.closest ? target.closest('a[href^="mailto:"]') : null;
    if (mailLink) onMailApplyTap(mailLink);
    if (target && target.closest && target.closest('.scrap-ui')) return; // 체크박스/라벨은 change가 처리
    var el = target && target.closest ? target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.getAttribute('data-action');
    var fn = ACTIONS[action];
    if (!fn) return;
    ev.preventDefault();
    fn(el, ev);
  });

  /* v4.2 · 지원서 파일 드래그 앤 드롭 (기기 안에서만 처리) */
  document.addEventListener('dragover', function (ev) {
    var z = ev.target && ev.target.closest ? ev.target.closest('.appcheck-dropzone') : null;
    if (!z) return;
    ev.preventDefault();
    try { ev.dataTransfer.dropEffect = 'copy'; } catch (e) {}
    z.classList.add('is-drag');
  });
  document.addEventListener('dragleave', function (ev) {
    var z = ev.target && ev.target.closest ? ev.target.closest('.appcheck-dropzone') : null;
    if (z) z.classList.remove('is-drag');
  });
  document.addEventListener('drop', function (ev) {
    var z = ev.target && ev.target.closest ? ev.target.closest('.appcheck-dropzone') : null;
    if (!z) return;
    ev.preventDefault();
    z.classList.remove('is-drag');
    var f = ev.dataTransfer && ev.dataTransfer.files && ev.dataTransfer.files[0];
    if (f) handleAppCheckFile(f);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (state.ui.onboarding) { dismissOnboarding(); return; }
      if (state.ui.icsPreview) { state.ui.icsPreview = null; renderModal(); return; }
      if (state.ui.icsGuide) { state.ui.icsGuide = false; renderModal(); return; }
      if (state.ui.confirm) { state.ui.confirm = null; renderModal(); return; }
      if (state.ui.eventForm) { state.ui.eventForm = null; renderModal(); return; }
      if (state.ui.resultDates) { state.ui.resultDates = null; renderModal(); return; }
      if (state.ui.errorReport) { state.ui.errorReport = null; renderModal(); return; }
      if (state.ui.postingReport) { state.ui.postingReport = null; renderModal(); return; }
      if (state.ui.inviteHelp) { state.ui.inviteHelp = false; renderModal(); return; }
      if (state.ui.loginPrompt) { state.ui.loginPrompt = null; renderModal(); return; }
      if (state.ui.inviteLock) { state.ui.inviteLock = null; renderModal(); return; }
      if (state.ui.rewardPopup) { closeRewardPopup(false); return; }
      if (state.ui.inviteBenefit) { closeInviteBenefit(); return; }
      if (state.ui.homeAddPrompt) { dismissHomeAddPrompt(false); return; }
      if (state.ui.watchlinksOpen) { state.ui.watchlinksOpen = false; renderModal(); return; }
      if (state.ui.draftHelper) { state.ui.draftHelper = null; renderModal(); return; }
      if (state.ui.timetableWide) { state.ui.timetableWide = false; renderModal(); return; }
      /* v4.6.11 · 수업모아 단독 의뢰 바로 지원 · 상세 모달 */
      if (state.ui.exclusiveApply || state.ui.exclusiveDetailId) { closeModal(); return; }
      if (state.board.compose) { closeBoardCompose(); return; }
      if (state.board.detailId) { closeBoardDetail(); return; }
      if (state.ui.detailId) { closeModal(); return; }
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.getAttribute && ev.target.getAttribute('role') === 'button' && ev.target.getAttribute('data-action')) {
      if (ev.target.closest && ev.target.closest('.scrap-ui')) return;
      ev.preventDefault();
      ev.target.click();
    }
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t) return;

    if (t.classList && t.classList.contains('appcheck-text')) {
      if (state.ui.appCheck) state.ui.appCheck.text = t.value;
      return;
    }
    /* v4.6.5 · 소통 게시판 입력값은 상태에 계속 반영해 실패·재시도 때도 유지한다 */
    if (t.id === 'boardTitleInput' && state.board.compose) { if (state.board.compose.title !== t.value) { state.board.compose.title = t.value; state.board.compose.clientRequestId = ''; } return; }
    if (t.id === 'boardBodyInput' && state.board.compose) { if (state.board.compose.body !== t.value) { state.board.compose.body = t.value; state.board.compose.clientRequestId = ''; } return; }
    if (t.id === 'boardCommentInput') { if (state.board.commentText !== t.value) { state.board.commentText = t.value; state.board.commentRequestId = ''; } return; }
    if (t.type === 'date') { syncDateInputHints(); }
    if (!t.id) return;

    if (t.id === 'qInput') { onSearchInput(t.value); return; }
    if (t.id === 'schoolSearch') {
      state.ui.schoolQuery = t.value;
      renderSchoolResults();
      return;
    }
    if (t.id === 'dongSearch') {
      state.ui.dongQuery = t.value;
      renderDongResults();
      return;
    }
    if (t.id === 'addressSearch') { state.ui.addressQuery = t.value; return; }
    if (t.id === 'inviteCodeInput') { onInviteCodeInput(t); return; }
    if (t.id === 'errorReportMsg' && state.ui.errorReport) { state.ui.errorReport.message = t.value; return; }
    if (t.id === 'postingReportMsg' && state.ui.postingReport) { state.ui.postingReport.message = t.value; return; }
    if (t.id === 'ef-auto') { if (state.ui.eventForm) state.ui.eventForm.autoText = t.value; return; }
    if (t.id === 'ef-file') return;
    if (t.id.indexOf('df-') === 0) { syncFormStateFromDom('df'); return; }
    if (t.id.indexOf('ef-') === 0) { syncFormStateFromDom('ef'); return; }
  });

  document.addEventListener('change', function (ev) {
    var t = ev.target;
    if (!t) return;

    /* 공고 필터 */
    if (t.getAttribute && t.getAttribute('data-filter')) {
      var name = t.getAttribute('data-filter');
      if (name === 'includeHidden') state.ui.filters.includeHidden = !!t.checked;
      else if (name === 'includeClosed') state.ui.filters.includeClosed = !!t.checked;
      else state.ui.filters[name] = t.value;
      updatePostingsResults();
      return;
    }

    /* 저장 지원 완료 체크 */
    if (t.getAttribute && t.getAttribute('data-scrap-applied')) {
      /* v4.3 · 비로그인이면 체크를 되돌리고 로그인 안내 팝업 */
      if (!requireLogin()) { t.checked = false; return; }
      setScrapApplied(t.getAttribute('data-scrap-applied'), !!t.checked);
      return;
    }

    /* v4 · 서류·기한 할 일 체크 */
    if (t.getAttribute && t.getAttribute('data-todo-check')) {
      onToggleTodo(t.getAttribute('data-todo-check'), !!t.checked);
      return;
    }

    /* v4.2 · 지원서 자동 점검 파일 선택 */
    if (t.classList && t.classList.contains('appcheck-file')) {
      onAppCheckFileChange(t);
      return;
    }

    /* 내 보유 서류 체크리스트 (v4.1 설정 탭에서 제거 — 기존 저장값 호환용 처리만 유지) */
    if (t.getAttribute && t.getAttribute('data-doc-check')) {
      var did = t.getAttribute('data-doc-check');
      if (t.checked) {
        if (state.docs.indexOf(did) === -1) state.docs.push(did);
      } else {
        state.docs = state.docs.filter(function (x) { return x !== did; });
      }
      saveDocs();
      return;
    }

    /* 기준 위치 구·시·군 셀렉트 */
    if (t.id === 'baseSido') {
      state.ui.baseSido = t.value;
      state.ui.baseSgg = '';
      var sggEl = $('#baseSgg');
      if (sggEl) sggEl.innerHTML = sggOptionsHTML(t.value, '');
      return;
    }
    if (t.id === 'baseSgg') {
      state.ui.baseSgg = t.value;
      return;
    }

    /* 캘린더 .ics 불러오기 */
    if (t.id === 'icsFile') {
      onImportIcsFile(t.files && t.files[0]);
      return;
    }
    if (t.id === 'ef-file') {
      var efFile = t.files && t.files[0];
      if (efFile) toast('사진·문서 자동 입력은 준비 중이에요 · 안내문 글을 복사해 붙여넣어 주세요', 'warn', 3200);
      var fEl = state.ui.eventForm;
      if (fEl) {
        fEl.parseNote = '사진·문서 자동 분석은 추후 연동 예정 · 글을 복사해 붙여넣어 주세요';
        var resEl = $('#ef-parse-result');
        if (!resEl) {
          var card = document.querySelector('.auto-parse-card');
          if (card) { var d = document.createElement('div'); d.className = 'parse-result'; d.id = 'ef-parse-result'; card.appendChild(d); resEl = d; }
        }
        if (resEl) resEl.textContent = fEl.parseNote;
      }
      t.value = '';
      return;
    }

    /* 설정 값 */
    var setting = t.getAttribute ? t.getAttribute('data-setting') : null;
    if (setting === 'showWeekend') {
      state.settings.showWeekend = !!t.checked;
      saveSettings();
      state.ui.calMenuOpen = false;
      renderView();
      return;
    }
    if (setting === 'travelBuffer') {
      var v = parseInt(t.value, 10);
      if (!isFinite(v) || v < 0) v = 0;
      if (v > 180) v = 180;
      state.settings.travelBuffer = v;
      t.value = v;
      saveSettings();
      toast('이동 시간 여유를 ' + v + '분으로 저장했어요');
      return;
    }
    if (setting === 'maxDistanceKm') {
      var s = String(t.value).trim();
      if (!s) {
        state.settings.maxDistanceKm = null;
        saveSettings();
      } else {
        var n = parseFloat(s);
        if (!isFiniteNum(n) || n <= 0) {
          t.value = '';
          state.settings.maxDistanceKm = null;
          toast('최대 거리는 0보다 큰 숫자로 입력해 주세요', 'error');
        } else {
          state.settings.maxDistanceKm = n;
          saveSettings();
        }
      }
      return;
    }

    /* 백업 파일 가져오기 */
    if (t.id === 'importFile') {
      handleImportFile(t.files && t.files[0]);
      return;
    }

    /* 키워드 입력 Enter/블러 → 추가 */
    if (t.id === 'kwInput') {
      addKeywordsFromInput();
      return;
    }

    /* 일정 폼 필드 */
    if (t.id && t.id.indexOf('df-') === 0) { syncFormStateFromDom('df'); return; }
    if (t.id && t.id.indexOf('ef-') === 0) { syncFormStateFromDom('ef'); return; }
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter') {
      var t = ev.target;
      if (!t) return;
      if (t.id === 'kwInput') { ev.preventDefault(); addKeywordsFromInput(); return; }
      if (t.id === 'qInput') { ev.preventDefault(); runPostingsSearch(); return; }
      if (t.id === 'filterKwInput') { ev.preventDefault(); addFilterKeywordFromInput(); return; }
      if (t.id === 'schoolSearch') { ev.preventDefault(); return; }
      if (t.id === 'dongSearch') { ev.preventDefault(); applyDongQuery(); return; }
      if (t.id === 'addressSearch') { ev.preventDefault(); applyAddressQuery(); return; }
      if (t.id === 'inviteCodeInput') { ev.preventDefault(); onInviteRedeemClick(); return; }
      /* v4.6.5 · 소통 게시판: 댓글 Enter 등록(Shift+Enter 줄바꿈) · 제목 Enter는 내용 칸으로 */
      if (t.id === 'boardCommentInput') {
        if (ev.shiftKey || ev.isComposing) return;
        ev.preventDefault();
        submitBoardComment();
        return;
      }
      if (t.id === 'boardTitleInput' && state.board.compose) {
        if (ev.isComposing) return;
        ev.preventDefault();
        var bbi = document.getElementById('boardBodyInput');
        if (bbi) { try { bbi.focus(); } catch (e) {} }
        return;
      }
    }
  });

  /* v4.6.5 · 소통 게시판 form 제출(버튼 연타·Enter 중복 제출은 각 제출 함수의 sending 플래그로 막는다) */
  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (!f || !f.id) return;
    if (f.id === 'boardComposeForm') { ev.preventDefault(); submitBoardCompose(); return; }
    if (f.id === 'boardCommentForm') { ev.preventDefault(); submitBoardComment(); return; }
  });

  /* ------------------------------------------------------------------ */
  /* v4.3 · 간편 오류 제보 · 관리자 1장 통계 · 익명 이용 통계(선택 기능)       */
  /*   - 키가 없으면 외부 요청을 하지 않고 조용히 넘어간다(콘솔 에러 없음).        */
  /*   - 로그인 상태에서만 익명 숫자·시·도·과목군만 최대 1회/분 upsert.           */
  /*   - 학교명·수업명·지원서 원문·키워드 자유입력은 절대 보내지 않는다.          */
  /* ------------------------------------------------------------------ */

  var appErrorState = { lastError: '' };

  function recordLastError(msg) {
    var s = String(msg === null || msg === undefined ? '' : msg).replace(/\s+/g, ' ').trim().slice(0, 300);
    if (s) appErrorState.lastError = s;
  }

  window.addEventListener('error', function (ev) {
    try { if (ev && ev.message) recordLastError(ev.message); } catch (e) {}
  });
  window.addEventListener('unhandledrejection', function (ev) {
    try {
      var r = ev && ev.reason;
      recordLastError(r && r.message ? r.message : String(r || '처리하지 못한 오류'));
    } catch (e) {}
  });

  function currentTabLabel() {
    var id = state.tab;
    for (var i = 0; i < TABS.length; i++) { if (TABS[i].id === id) return TABS[i].label; }
    return String(id || '');
  }

  function collectDeviceInfo() {
    var ua = '';
    try { ua = navigator.userAgent || ''; } catch (e) {}
    var vp = '';
    try { vp = (window.innerWidth || 0) + 'x' + (window.innerHeight || 0); } catch (e2) {}
    return (vp + ' · ' + ua).replace(/\s+/g, ' ').trim().slice(0, 240);
  }

  /* 주요 오류 건수 기록(카카오 로그인 오류 등) — 테이블이 없거나 실패해도 조용히 넘어감 */
  function logAppError(code, tabName) {
    var c = String(code || '').trim().slice(0, 80);
    if (!c) return;
    if (!getAuthConfig().configured) return;
    ensureAuthClient().then(function (client) {
      try {
        var q = client.from('app_error_logs').insert({
          app_version: APP_VERSION,
          error_code: c,
          tab_name: String(tabName || currentTabLabel() || '').slice(0, 40)
        });
        if (q && typeof q.then === 'function') q.then(function () {}, function () {});
      } catch (e) {}
    }).catch(function () {});
  }

  /* --- v4.3 · 비로그인 개인 액션 → 로그인 안내 팝업 --- */
  function isLoggedIn() {
    return !!(authState && authState.user && authState.user.id);
  }
  function openLoginPrompt() {
    state.ui.loginPrompt = { at: Date.now() };
    renderModal();
  }
  /* 로그인해야 쓸 수 있는 개인 액션 앞에 세운다. 로그인 전이면 팝업을 띄우고 false */
  function requireLogin() {
    if (isLoggedIn()) return true;
    openLoginPrompt();
    return false;
  }
  function renderLoginPromptModal() {
    var cfg = getAuthConfig();
    var loading = !!authState.loading;
    var errText = authState.error ? String(authState.error) : '';
    if (!cfg.configured) errText = '';
    return '<div class="modal-backdrop" data-action="close-login-prompt"></div>'
      + '<div class="sheet login-prompt-sheet" id="loginPromptModal" role="dialog" aria-modal="true" aria-labelledby="lpTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">로그인 안내</span>'
      +   '<button type="button" class="icon-btn" data-action="close-login-prompt" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body login-prompt-body">'
      +   '<div class="login-prompt-icon">' + ICON.shield + '</div>'
      +   '<h2 class="sheet-title" id="lpTitle">' + esc(GUEST_LEAD) + '</h2>'
      +   '<p class="login-prompt-desc">' + esc(GUEST_INVITE_TITLE) + '</p>'
      +   '<p class="login-prompt-sub">' + esc(GUEST_FREE_NOTE) + '</p>'
      +   '<button type="button" class="guest-invite-line" data-action="open-invite-help">' + esc(GUEST_INVITE_LINE) + '</button>'
      +   (errText ? '<p class="auth-err">' + esc(errText) + ' <button type="button" class="link-inline" data-action="open-error-report">오류 제보하기</button></p>' : '')
      + '</div>'
      + '<div class="sheet-foot login-prompt-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="close-login-prompt">닫기</button>'
      +   '<button type="button" class="btn kakao-login-btn" data-action="login-prompt-kakao"' + (loading ? ' disabled' : '') + '>' + (loading ? '로그인 확인 중…' : '카카오로 로그인') + '</button>'
      + '</div></div>';
  }

  /* ------------------------------------------------------------------ */
  /* v4.5.0 · 초대제 + 미리보기 제한 + 초대 보상 3일 무료권                */
  /*   - 비로그인 / 로그인해도 초대 전(is_member=false) → 미리보기 제한      */
  /*   - 초대코드는 카카오 로그인 전후로 이어지도록 localStorage에 임시 저장  */
  /*   - 남은 초대 장수는 숫자 배지만 조용히 표시 (설명 문구 없음)          */
  /* ------------------------------------------------------------------ */

  var inviteState = {
    loading: false,
    loadingFor: '',
    loaded: false,
    known: false,          /* RPC 응답으로 is_member 여부를 확인했는지 */
    tableMissing: false,   /* SQL 미적용(404/PGRST205) 안전 처리 */
    code: '',
    remaining: 0,
    isMember: false,
    isUnlimited: false,    /* v4.5.9 · 무제한 초대권(마스터 코드) — is_unlimited === true */
    proCoupons3d: 0,       /* v4.6.0 · 적립된 3일 무료 체험권 장수 (get_my_invite_state.pro_coupons_3d, 기본 0) */
    proBonusDays: 0,       /* v4.6.2 · 공유왕 선물 일수 (get_my_invite_state.pro_bonus_days, 기본 0) */
    proTotalDays: 0,       /* v4.6.2 · 무료 이용권 총 일수 (pro_total_days, 없으면 pro_coupons_3d*3 + pro_bonus_days) */
    rewardBadge: '',       /* v4.6.2 · 오늘의 공유왕 배지 문구 (get_my_invite_state.reward_badge, 없으면 '') */
    usedCount: 0,          /* v4.5.9 · 이 초대 링크로 가입한 누적 인원(total_used_count 우선, 없으면 used_count) */
    weeklyInvites: null,   /* v4.6.9 · 이번 주 내 초대 수 (get_my_invite_state.weekly_invites, 없으면 null) */
    weeklyRank: null,      /* v4.6.9 · 이번 주 공유 순위 (get_my_invite_state.weekly_rank, 없으면 null) */
    redeemBusy: false,
    autoRedeemTried: '',
    appliedCode: '',     /* v4.5.3 · 서버(redeem ok)에서 확인된 초대코드만 기록 */
    error: '',
    lastCopiedLink: ''
  };

  var INVITE_ERR_TEXT = {
    invalid_code: '올바르지 않은 초대코드예요. 다시 확인해 주세요.',
    no_remaining: '이 초대권은 모두 사용됐어요. 다른 지인에게 초대를 받아 주세요.',
    self_invite: '본인 초대코드는 사용할 수 없어요.'
  };
  var INVITE_ERR_DEFAULT = '초대코드를 확인하지 못했어요. 잠시 후 다시 시도해 주세요.';

  function normalizeInviteCode(v) {
    return String(v == null ? '' : v).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 12);
  }
  function readPendingInviteCode() {
    try { return normalizeInviteCode(localStorage.getItem(LS_PENDING_INVITE) || ''); } catch (e) { return ''; }
  }
  function savePendingInviteCode(code) {
    var c = normalizeInviteCode(code);
    try {
      if (c) localStorage.setItem(LS_PENDING_INVITE, c);
      else localStorage.removeItem(LS_PENDING_INVITE);
    } catch (e) {}
  }
  function inviteRedeemErrorMessage(code) {
    var k = String(code || '');
    return INVITE_ERR_TEXT[k] || INVITE_ERR_DEFAULT;
  }
  function isMissingInviteTableError(err) {
    if (!err) return false;
    var code = String(err.code || err.error_code || '');
    var msg = String(err.message || '') + ' ' + String(err.details || '') + ' ' + String(err.hint || '');
    if (code === 'PGRST205' || code === 'PGRST202' || code === '42P01' || code === '42883' || code === '404') return true;
    if (err.status === 404) return true;
    if (/could not find the (table|function)|schema cache|does not exist|not found/i.test(msg)) return true;
    return false;
  }

  /* 접근 제어: 정회원이면 전체 열람, 비로그인·미초대면 미리보기 제한 */
  function isFullMember() {
    if (!isLoggedIn()) return false;
    if (inviteState.tableMissing) return true; /* SQL 미적용 시 기존 로그인 사용자만 임시 허용 */
    if (inviteState.isMember === true) return true;
    if (!inviteState.known) return true;       /* 확인 전·일시 오류 시 기존 로그인 사용자를 막지 않음 */
    return false;
  }
  function isPreviewRestricted() {
    if (!isLoggedIn()) return true;
    if (inviteState.tableMissing) return false;
    return inviteState.known && inviteState.isMember !== true;
  }

  function resetInviteState() {
    inviteState.loading = false;
    inviteState.loadingFor = '';
    inviteState.loaded = false;
    inviteState.known = false;
    inviteState.tableMissing = false;
    inviteState.code = '';
    inviteState.remaining = 0;
    inviteState.isMember = false;
    inviteState.isUnlimited = false;
    inviteState.proCoupons3d = 0;
    inviteState.proBonusDays = 0;
    inviteState.proTotalDays = 0;
    inviteState.rewardBadge = '';
    inviteState.usedCount = 0;
    inviteState.weeklyInvites = null;
    inviteState.weeklyRank = null;
    inviteState.redeemBusy = false;
    inviteState.autoRedeemTried = '';
    inviteState.appliedCode = '';
    inviteState.error = '';
    shareKingState.loading = false;
    shareKingState.loaded = false;
    shareKingState.data = null;
  }

  function applyInviteStateData(data) {
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
    if (Array.isArray(data)) data = data.length ? data[0] : null;
    if (!data || typeof data !== 'object') return;
    if (typeof data.code === 'string' && data.code) inviteState.code = normalizeInviteCode(data.code);
    var rc = Number(data.remaining_count);
    if (isFinite(rc)) inviteState.remaining = Math.max(0, Math.floor(rc));
    if (data.is_member === true || data.is_member === 'true' || data.is_member === 1) inviteState.isMember = true;
    else if (data.is_member === false || data.is_member === 'false' || data.is_member === 0) inviteState.isMember = false;
    inviteState.isUnlimited = (data.is_unlimited === true);
    /* v4.6.0 · 적립된 3일 무료 체험권 장수(pro_coupons_3d, 정수 · 기본 0) — 만료일·타이머 없음 */
    var pc = Number(data.pro_coupons_3d);
    inviteState.proCoupons3d = (isFinite(pc) && pc > 0) ? Math.floor(pc) : 0;
    /* v4.6.2 · 공유왕 선물 일수(pro_bonus_days) · 무료 이용권 총 일수(pro_total_days) · 배지(reward_badge) */
    var pb = Number(data.pro_bonus_days);
    inviteState.proBonusDays = (isFinite(pb) && pb > 0) ? Math.floor(pb) : 0;
    var ptd = Number(data.pro_total_days);
    var hasProTotal = (data.pro_total_days !== null && data.pro_total_days !== undefined && data.pro_total_days !== '' && isFinite(ptd));
    /* pro_total_days가 숫자면 그대로, 없을 때만 pro_coupons_3d*3 + pro_bonus_days 로 계산 */
    inviteState.proTotalDays = hasProTotal
      ? Math.max(0, Math.floor(ptd))
      : (inviteState.proCoupons3d * 3 + inviteState.proBonusDays);
    inviteState.rewardBadge = (typeof data.reward_badge === 'string') ? data.reward_badge.trim() : '';
    /* v4.5.9 · 누적 가입 수는 total_used_count 우선, 없으면 used_count */
    var usedRaw = (data.total_used_count !== null && data.total_used_count !== undefined) ? data.total_used_count : data.used_count;
    var uc = Number(usedRaw);
    inviteState.usedCount = (isFinite(uc) && uc > 0) ? Math.floor(uc) : 0;
    /* v4.6.9 · 주간 공유왕 진행 1줄용 선택 필드 — weekly_invites/weekly_rank(또는 my_used_count/my_rank). 없거나 숫자가 아니면 null(줄 숨김) */
    var wiRaw = (data.weekly_invites !== undefined && data.weekly_invites !== null) ? data.weekly_invites : ((data.week_invites !== undefined && data.week_invites !== null) ? data.week_invites : data.my_used_count);
    var wrRaw = (data.weekly_rank !== undefined && data.weekly_rank !== null) ? data.weekly_rank : ((data.week_rank !== undefined && data.week_rank !== null) ? data.week_rank : data.my_rank);
    var wi = Number(wiRaw), wr = Number(wrRaw);
    inviteState.weeklyInvites = (wiRaw !== undefined && wiRaw !== null && wiRaw !== '' && isFinite(wi) && wi >= 0) ? Math.floor(wi) : null;
    inviteState.weeklyRank = (wrRaw !== undefined && wrRaw !== null && wrRaw !== '' && isFinite(wr) && wr >= 1) ? Math.floor(wr) : null;
    inviteState.known = true;
  }

  /* 로그인한 사용자의 초대 상태 조회(RPC). SQL 미적용(404/PGRST205)이면 조용히 tableMissing */
  function loadInviteState(force) {
    if (!isLoggedIn()) return;
    var client = authState.client;
    if (!client || typeof client.rpc !== 'function') return;
    var uid = authState.user.id;
    if (inviteState.loading && inviteState.loadingFor === uid && !force) return;
    inviteState.loading = true;
    inviteState.loadingFor = uid;
    var p;
    try { p = client.rpc('get_my_invite_state'); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(function (res) {
      if (!isLoggedIn() || authState.user.id !== uid) return;
      inviteState.loading = false;
      inviteState.loadingFor = '';
      inviteState.loaded = true;
      var err = res && res.error;
      if (err) {
        if (isMissingInviteTableError(err)) {
          inviteState.tableMissing = true;
          inviteState.known = true;
          inviteState.error = '';
        } else {
          inviteState.error = 'invite_state_failed';
          inviteState.known = false;
        }
        finishInviteStateLoad();
        return;
      }
      inviteState.tableMissing = false;
      inviteState.error = '';
      applyInviteStateData(res ? res.data : null);
      finishInviteStateLoad();
    }, function () {
      if (!isLoggedIn() || authState.user.id !== uid) return;
      inviteState.loading = false;
      inviteState.loadingFor = '';
      inviteState.loaded = true;
      inviteState.error = 'invite_state_failed';
      inviteState.known = false;
      finishInviteStateLoad();
    });
  }

  function finishInviteStateLoad() {
    if (isLoggedIn() && inviteState.known && !inviteState.tableMissing && inviteState.isMember === false) {
      var pending = readPendingInviteCode();
      if (isFullMember()) {
        if (pending) savePendingInviteCode('');
      } else if (pending && inviteState.autoRedeemTried !== pending) {
        inviteState.autoRedeemTried = pending;
        redeemInviteCode(pending, { auto: true });
      }
    }
    if (state.ui.inviteLock && isFullMember()) { state.ui.inviteLock = null; renderModal(); }
    refreshInviteViews();
    maybeShowRewardPopup();
    maybeShowInviteBenefit(); /* v4.6.8 · 정회원 최초 1회 친구 초대 혜택 안내 팝업 (공유왕 팝업이 있으면 그 뒤에) */
    /* v4.6.9 · RPC가 주간 순위를 안 줬으면 공개 GET /api/share-king으로 1줄 슬롯을 채운다(없으면 숨김 유지) */
    if (isLoggedIn() && (inviteState.weeklyRank === null || inviteState.weeklyInvites === null) && !shareKingState.loaded) loadShareKing();
  }

  /* v4.6.9 · 공개 주간 공유 순위 (GET /api/share-king) — 내 이번 주 초대 수·순위만 1줄 슬롯에 사용.
     엔드포인트가 없거나(404) 실패하면 아무 숫자도 넣지 않고 줄을 숨긴 채 둔다. */
  var shareKingState = { loading: false, loaded: false, data: null };
  function applyShareKingData(data) {
    if (typeof data === 'string') { try { data = JSON.parse(data); } catch (e) { data = null; } }
    if (!data || typeof data !== 'object' || data.ok !== true) return false;
    var muRaw = data.my_used_count;
    var mu = Number(muRaw);
    if (muRaw === undefined || muRaw === null || muRaw === '' || !isFinite(mu) || mu < 0) return false;
    var changed = false;
    if (inviteState.weeklyInvites !== Math.floor(mu)) { inviteState.weeklyInvites = Math.floor(mu); changed = true; }
    var mrRaw = data.my_rank;
    var mr = Number(mrRaw);
    if (mrRaw !== undefined && mrRaw !== null && mrRaw !== '' && isFinite(mr) && mr >= 1) {
      if (inviteState.weeklyRank !== Math.floor(mr)) { inviteState.weeklyRank = Math.floor(mr); changed = true; }
    }
    return changed;
  }
  function loadShareKing() {
    if (!isLoggedIn() || shareKingState.loading) return;
    shareKingState.loading = true;
    var headers = { 'Accept': 'application/json' };
    var token = usageCurrentToken();
    if (token) headers['Authorization'] = 'Bearer ' + token;
    var p;
    try {
      p = fetch('./api/share-king', { headers: headers, cache: 'no-store', credentials: 'omit' });
    } catch (e) { shareKingState.loading = false; return; }
    Promise.resolve(p).then(function (res) {
      if (!res || !res.ok) return null;
      return res.json();
    }).then(function (data) {
      shareKingState.loading = false;
      if (!data) return;
      shareKingState.loaded = true;
      shareKingState.data = data;
      if (applyShareKingData(data)) {
        try {
          renderAppbarAuth();
          if (state.tab === 'settings' && !state.ui.detailId && !state.ui.confirm) renderView();
        } catch (e) {}
      }
    }).catch(function () { shareKingState.loading = false; });
  }

  function refreshInviteViews() {
    try {
      renderAppbarAuth();
      if (state.ui.inviteLock) renderModal();
      if (state.tab === 'postings') { updatePostingsResults(); return; }
      if (state.tab === 'recommend' || state.tab === 'settings' || state.tab === 'scraps') {
        if (!state.ui.detailId && !state.ui.onboarding && !state.ui.confirm && !state.ui.loginPrompt && !state.ui.inviteLock) renderView();
      }
    } catch (e) {}
  }

  function setInviteLockError(msg) {
    if (!state.ui.inviteLock) state.ui.inviteLock = { code: readPendingInviteCode(), error: '', busy: false };
    state.ui.inviteLock.error = msg || '';
    state.ui.inviteLock.busy = false;
  }

  function openInviteLock() {
    if (isFullMember()) { toast('지금은 모든 공고를 볼 수 있어요', 'ok', 2000); return; }
    var cur = (state.ui.inviteLock && state.ui.inviteLock.code) ? state.ui.inviteLock.code : readPendingInviteCode();
    var curCode = normalizeInviteCode(cur);
    /* v4.5.4 · ?invite= 링크·홈 배지로 들어와 초대코드가 채워진 채 열면 환영 모드 */
    state.ui.inviteLock = { code: curCode, error: '', busy: false, welcome: !isLoggedIn() && !!curCode };
    /* v4.5.3 · 자동 포커스 제거 (모바일 키보드가 하단 로그인 버튼을 가리지 않게) */
    renderModal();
  }

  function onInviteCodeInput(el) {
    var norm = normalizeInviteCode(el.value);
    if (el.value !== norm) el.value = norm;
    if (inviteState.appliedCode && inviteState.appliedCode !== norm) inviteState.appliedCode = '';
    var switchedToLock = false;
    if (state.ui.inviteLock) {
      state.ui.inviteLock.code = norm;
      if (!norm && state.ui.inviteLock.welcome) {
        /* v4.5.4 · 코드를 지우면 기본 잠금 안내로 */
        state.ui.inviteLock.welcome = false;
        switchedToLock = true; /* v4.5.8 · QA P2 — 환영 모달 힌트·버튼 문구 잔상 없이 즉시 기본 🔒 잠금 모달로 전환 */
      }
      if (state.ui.inviteLock.error) {
        state.ui.inviteLock.error = '';
        var errEl = document.getElementById('inviteLockError');
        if (errEl) { errEl.hidden = true; errEl.textContent = ''; }
      }
    }
    savePendingInviteCode(norm);
    if (switchedToLock) {
      renderModal();
      var inp = document.getElementById('inviteCodeInput');
      if (inp) { try { inp.focus({ preventScroll: true }); } catch (e) { try { inp.focus(); } catch (e2) {} } }
    }
  }

  function onInviteRedeemClick() {
    var input = document.getElementById('inviteCodeInput');
    var code = input ? normalizeInviteCode(input.value) : (state.ui.inviteLock ? normalizeInviteCode(state.ui.inviteLock.code) : '');
    if (state.ui.inviteLock) state.ui.inviteLock.code = code;
    if (!code) {
      if (!state.ui.inviteLock) state.ui.inviteLock = { code: '', error: '', busy: false };
      state.ui.inviteLock.error = '초대코드를 입력해 주세요.';
      state.ui.inviteLock.busy = false;
      renderModal();
      return;
    }
    savePendingInviteCode(code);
    if (!isLoggedIn()) { onAuthKakaoLogin(); return; }
    redeemInviteCode(code);
  }

  function onInviteKakaoLoginClick() {
    var input = document.getElementById('inviteCodeInput');
    var code = input ? normalizeInviteCode(input.value) : (state.ui.inviteLock ? normalizeInviteCode(state.ui.inviteLock.code) : '');
    if (code) savePendingInviteCode(code);
    if (state.ui.inviteLock) state.ui.inviteLock.code = code;
    onAuthKakaoLogin();
  }

  function redeemInviteCode(rawCode, opts) {
    opts = opts || {};
    var code = normalizeInviteCode(rawCode);
    if (!code) return;
    if (!isLoggedIn()) { savePendingInviteCode(code); onAuthKakaoLogin(); return; }
    if (inviteState.redeemBusy) return;
    var client = authState.client;
    if (!client || typeof client.rpc !== 'function') {
      setInviteLockError(INVITE_ERR_DEFAULT);
      renderModal();
      return;
    }
    inviteState.redeemBusy = true;
    var autoMode = !!opts.auto;
    /* v4.5.8 · 자동 확인(auto: 로그인 상태에서 저장된 초대코드 자동 적용)은 모달을 새로 열지 않는다.
       기로그인 기기에 ?invite= 로 들어와도 초대코드 창이 1프레임도 반짝이지 않게 조용히 처리.
       사용자가 직접 연 잠금 모달이 있으면 그 모달의 로딩 상태만 바꿔 준다. */
    if (!autoMode) {
      if (!state.ui.inviteLock) state.ui.inviteLock = { code: code, error: '', busy: true };
      state.ui.inviteLock.code = code;
      state.ui.inviteLock.error = '';
      state.ui.inviteLock.busy = true;
      renderModal();
    } else if (state.ui.inviteLock) {
      state.ui.inviteLock.code = code;
      state.ui.inviteLock.error = '';
      state.ui.inviteLock.busy = true;
      renderModal();
    }
    renderAppbarAuth(); /* v4.5.8 · 자동 redeem 진행 중에는 상단 알약을 숨겨(빈 자리) 반짝임을 막는다 */
    var p;
    try { p = client.rpc('redeem_invite_code', { p_code: code }); } catch (e) { p = Promise.reject(e); }
    Promise.resolve(p).then(function (res) {
      inviteState.redeemBusy = false;
      if (state.ui.inviteLock) state.ui.inviteLock.busy = false;
      var err = res && res.error;
      if (err) {
        if (isMissingInviteTableError(err)) {
          inviteState.tableMissing = true;
          inviteState.known = true;
          inviteState.loaded = true;
          state.ui.inviteLock = null;
          recordLastError('invite_redeem_table_missing');
          toast('지금은 초대코드 없이도 모든 공고를 볼 수 있어요', 'warn', 2400);
          renderModal();
          refreshInviteViews();
          return;
        }
        /* v4.5.8 · 실패는 조용히 삼키지 않는다 — 오류 코드·상태 기록 + 로그 + 사용자 안내 */
        recordLastError('invite_redeem_failed: ' + String(err.code || err.message || 'unknown'));
        logAppError('invite_redeem_' + String(err.code || err.message || 'failed').slice(0, 40), currentTabLabel());
        if (autoMode && !state.ui.inviteLock) toast(INVITE_ERR_DEFAULT, 'error', 3200);
        else { setInviteLockError(INVITE_ERR_DEFAULT); renderModal(); }
        return;
      }
      var d = res ? res.data : null;
      if (typeof d === 'string') { try { d = JSON.parse(d); } catch (e2) { d = null; } }
      if (Array.isArray(d)) d = d.length ? d[0] : null;
      if (!d || typeof d !== 'object') d = {};
      if (d.ok) {
        inviteState.isMember = true;
        inviteState.known = true;
        inviteState.tableMissing = false;
        inviteState.appliedCode = code; /* v4.5.3 · 서버 확인 완료된 코드만 '적용됐어요' 표시 */
        savePendingInviteCode(''); /* v4.5.8 · 서버 확인(ok) 성공 시에만 저장된 초대코드 정리 */
        inviteState.autoRedeemTried = '';
        state.ui.inviteLock = null;
        toast('초대가 확인됐어요! 이제 모든 공고를 볼 수 있어요', 'ok', 3000);
        renderModal();
        loadInviteState(true);
        refreshInviteViews();
        return;
      }
      var msg = inviteRedeemErrorMessage(d.error);
      /* v4.5.8 · 실패 오류 코드 기록(저장된 초대코드는 지우지 않는다 — 재시도 가능) */
      recordLastError('invite_redeem_' + String(d.error || 'failed'));
      logAppError('invite_redeem_' + String(d.error || 'failed').slice(0, 40), currentTabLabel());
      if (autoMode && !state.ui.inviteLock) {
        toast(msg, 'error', 3200);
      } else {
        if (!state.ui.inviteLock) state.ui.inviteLock = { code: code, error: '', busy: false };
        state.ui.inviteLock.code = code;
        state.ui.inviteLock.error = msg;
        renderModal();
      }
    }, function (e) {
      inviteState.redeemBusy = false;
      recordLastError('invite_redeem_network_failed');
      logAppError('invite_redeem_network_failed', currentTabLabel());
      if (autoMode && !state.ui.inviteLock) toast(INVITE_ERR_DEFAULT, 'error', 3200);
      else { setInviteLockError(INVITE_ERR_DEFAULT); renderModal(); }
    });
  }

  function renderInviteLockModal() {
    var lock = state.ui.inviteLock || { code: readPendingInviteCode(), error: '', busy: false };
    var code = normalizeInviteCode(lock.code || '');
    var logged = isLoggedIn();
    var member = isFullMember();
    var loading = !!authState.loading;
    /* v4.5.4 · 초대 링크(?invite=)로 들어와 초대코드가 미리 채워진 비로그인 상태 = 환영 모드 */
    var welcome = !!(lock.welcome && !logged && !member && code);
    var applied = !welcome && !!(inviteState.appliedCode && code && inviteState.appliedCode === code);
    var err = lock.error || '';
    var buttons;
    if (welcome) {
      /* v4.5.4 · 환영 모달 — 자물쇠 대신 🎉, 핵심 기능 3줄, 미리 채워진 초대코드. 서버 확인 전이므로 완료 배지는 띄우지 않는다. */
      return '<div class="modal-backdrop" data-action="close-invite-lock"></div>'
        + '<div class="sheet invite-lock-sheet invite-welcome-sheet" id="inviteLockModal" role="dialog" aria-modal="true" aria-labelledby="inviteLockTitle">'
        + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">초대</span>'
        +   '<button type="button" class="icon-btn" data-action="close-invite-lock" aria-label="닫기">' + ICON.x + '</button></div>'
        + '<div class="sheet-body invite-lock-body invite-welcome-body">'
        +   '<div class="invite-welcome-icon" aria-hidden="true">🎉</div>'
        +   '<h2 class="sheet-title" id="inviteLockTitle">초대받으셨어요!</h2>'
        +   '<ul class="invite-welcome-list">'
        +     '<li><span class="invite-welcome-emoji" aria-hidden="true">📍</span><span>내 근처 방과후·강사 공고 한 번에 모아보기</span></li>'
        +     '<li><span class="invite-welcome-emoji" aria-hidden="true">🗓️</span><span>내 시간표와 겹치는지 미리 확인</span></li>'
        +     '<li><span class="invite-welcome-emoji" aria-hidden="true">📄</span><span>지원서 학교명·오타 점검</span></li>'
        +   '</ul>'
        +   '<label class="field"><span class="field-label">초대코드</span>'
        +     '<input type="text" class="input invite-code-input" id="inviteCodeInput" value="' + esc(code) + '" placeholder="예: AB3K9M2P" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="초대코드"></label>'
        +   '<p class="invite-lock-hint invite-welcome-hint" id="inviteWelcomeHint">초대코드가 미리 입력돼 있어요</p>'
        +   '<div class="form-error" id="inviteLockError"' + (err ? '' : ' hidden') + ' role="alert">' + esc(err) + '</div>'
        + '</div>'
        + '<div class="sheet-foot invite-lock-foot">'
        +   '<button type="button" class="btn btn-ghost" data-action="close-invite-lock">닫기</button>'
        +   '<button type="button" class="btn kakao-login-btn invite-kakao-login-btn" data-action="invite-kakao-login"' + (loading ? ' disabled' : '') + '>' + (loading ? '로그인 확인 중…' : '카카오로 바로 시작하기') + '</button>'
        + '</div>'
        + '</div>';
    }
    if (!logged) {
      buttons = '<button type="button" class="btn btn-ghost" data-action="close-invite-lock">닫기</button>'
        + '<button type="button" class="btn kakao-login-btn invite-kakao-login-btn" data-action="invite-kakao-login"' + (loading ? ' disabled' : '') + '>' + (loading ? '로그인 확인 중…' : '초대코드 넣고 카카오로 로그인') + '</button>';
    } else if (member) {
      buttons = '<button type="button" class="btn btn-ghost btn-block" data-action="close-invite-lock">닫기</button>';
    } else {
      buttons = '<button type="button" class="btn btn-ghost" data-action="close-invite-lock">닫기</button>'
        + '<button type="button" class="btn btn-primary" data-action="invite-redeem"' + (lock.busy ? ' disabled' : '') + '>' + (lock.busy ? '확인 중…' : '초대코드 확인하기') + '</button>';
    }
    return '<div class="modal-backdrop" data-action="close-invite-lock"></div>'
      + '<div class="sheet invite-lock-sheet" id="inviteLockModal" role="dialog" aria-modal="true" aria-labelledby="inviteLockTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">초대코드</span>'
      +   '<button type="button" class="icon-btn" data-action="close-invite-lock" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body invite-lock-body">'
      +   '<div class="invite-lock-icon" aria-hidden="true">🔒</div>'
      +   '<h2 class="sheet-title" id="inviteLockTitle">' + esc(GUEST_INVITE_TITLE) + '</h2>'
      +   '<p class="invite-lock-lead">' + esc(GUEST_LEAD) + '</p>'
      +   (applied ? '<p class="invite-applied-badge" id="inviteAppliedBadge">초대코드가 적용됐어요</p>' : '')
      +   '<label class="field"><span class="field-label">초대코드</span>'
      +     '<input type="text" class="input invite-code-input" id="inviteCodeInput" value="' + esc(code) + '" placeholder="예: AB3K9M2P" maxlength="12" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" aria-label="초대코드"></label>'
      +   '<p class="invite-lock-hint">' + (logged ? '초대코드를 넣고 ‘초대코드 확인하기’를 눌러 주세요.' : '초대코드를 넣고 카카오로 로그인하면 바로 확인돼요.') + '</p>'
      +   '<div class="form-error" id="inviteLockError"' + (err ? '' : ' hidden') + ' role="alert">' + esc(err) + '</div>'
      +   '<button type="button" class="guest-invite-line" data-action="open-invite-help">' + esc(GUEST_INVITE_LINE) + '</button>'
      + '</div>'
      + '<div class="sheet-foot invite-lock-foot">' + buttons + '</div>'
      + '</div>';
  }

  /* v4.6.7 · '초대받는 방법' 안내 — 초대코드가 없어요? 안내 줄에서 연결되는 모달 */
  function renderInviteHelpModal() {
    return '<div class="modal-backdrop" data-action="close-invite-help"></div>'
      + '<div class="sheet invite-help-sheet" id="inviteHelpModal" role="dialog" aria-modal="true" aria-labelledby="inviteHelpTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">초대코드</span>'
      +   '<button type="button" class="icon-btn" data-action="close-invite-help" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body invite-help-body">'
      +   '<div class="invite-lock-icon" aria-hidden="true">🎟️</div>'
      +   '<h2 class="sheet-title" id="inviteHelpTitle">초대받는 방법</h2>'
      +   '<ol class="invite-help-steps">'
      +     '<li><b>1. 선생님께 초대 링크 받기</b><span>수업모아를 쓰는 선생님께 초대 링크를 받아 주세요.</span></li>'
      +     '<li><b>2. 받은 링크 열기</b><span>링크를 열면 초대코드가 자동으로 입력돼요.</span></li>'
      +     '<li><b>3. 카카오로 로그인</b><span>로그인하면 전체 공고와 상세 정보를 볼 수 있어요.</span></li>'
      +   '</ol>'
      +   '<p class="invite-lock-hint">이미 초대코드를 받았다면 아래 버튼으로 바로 넣어 주세요.</p>'
      + '</div>'
      + '<div class="sheet-foot invite-lock-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="close-invite-help">닫기</button>'
      +   '<button type="button" class="btn btn-primary" data-action="invite-help-code">초대코드 넣기</button>'
      + '</div></div>';
  }

  /* v4.6.9 · 잠긴 카드 1장 — 지역 · 과목 · 마감일만 까끔하게 1줄 미리보기 */
  function inviteLockedCardHTML(p) {
    if (!p) return '';
    var region = [p.sido, p.sgg].filter(Boolean).join(' ') || '지역 미기재';
    var a = analyzePosting(p);
    var subj = '';
    if (a.tokens && a.tokens.length) subj = a.tokens[0];
    if (!subj) subj = defaultSubject(p) || '';
    if (!subj) subj = '과목 미기재';
    var dlt = resolveDeadline(p);
    var dlTxt = '마감일 미기재';
    if (dlt) {
      var k = kstInfo(dlt);
      dlTxt = k.m + '/' + k.d + ' 마감';
    }
    return '<div class="card posting-card invite-locked-card" aria-hidden="true">'
      + '<span class="invite-locked-badge" aria-hidden="true">🔒</span>'
      + '<span class="invite-locked-line">' + esc(region) + ' · ' + esc(subj) + ' · ' + esc(dlTxt) + '</span>'
      + '</div>';
  }

  /* 목록 하단: 11번째 이후 잠긴 미리보기 카드 + 잠금 안내 카드 */
  function invitePreviewTailHTML(extraItems) {
    extraItems = extraItems || [];
    var locked = extraItems.map(inviteLockedCardHTML).join('');
    return '<div class="invite-preview-tail" id="invitePreviewTail">'
      + '<div class="invite-blur-stack invite-locked-list" aria-hidden="true">' + locked + '</div>'
      + '<div class="invite-lock-card" id="inviteLockCard" role="note">'
      +   '<span class="invite-lock-label" id="inviteLockLabel">🔒 잠금</span>'
      +   '<h3 class="invite-lock-title">' + esc(GUEST_INVITE_TITLE) + '</h3>'
      +   '<p class="invite-lock-sub">공고 10건까지만 미리 볼 수 있어요</p>'
      +   '<button type="button" class="btn btn-primary btn-block invite-lock-btn" data-action="open-invite-lock">초대코드 입력 / 로그인</button>'
      + '</div>'
      + '</div>';
  }

  /* v4.5.8 · 홈 중간 초대 배지(inviteHomeBadgeHTML) 제거 — 상단 바 오른쪽 작은 알약으로 역할 이전.
     홈 탭에서는 어떤 상태(비로그인/기로그인/만료/오류)에도 배지·모달·초대 문구를 그리지 않는다. */

  /* v4.5.8 · 홈 외 5개 탭 상단 바 오른쪽(↻ 왼쪽) 작은 알약 버튼
     - 로그인 정회원(inviteState 로드 완료): 🎟️ 초대 {남은수} → 클릭 시 설정 > 내 초대권
     - 로그인 비정회원(확정): 🔒 초대코드 → 클릭 시 초대코드 모달
     - 비로그인 확정: 로그인 → 클릭 시 초대/로그인 모달
     - 그 밖(세션·초대 상태 확인 중, auto redeem 진행 중, 일시 오류로 저장 세션 미확인): 빈 자리(폭 고정) — 번쩍임 0px */
  function appbarAuthState() {
    if (isLoggedIn()) {
      if (authState.loading || hasAuthRedirectParams()) return 'pending';
      if (!inviteState.loaded || inviteState.redeemBusy) return 'pending';
      if (isFullMember()) return (inviteState.code && !inviteState.tableMissing) ? 'member' : 'pending';
      return 'locked';
    }
    if (authState.loading || hasAuthRedirectParams()) return 'pending';
    if (hasStoredAuthSession()) return 'pending'; /* 저장된 세션 확인 전·일시 오류 — 로그인으로 단정하지 않고 자리만 유지 */
    return 'guest';
  }

  function appbarAuthHTML() {
    var st = appbarAuthState();
    if (st === 'member') {
      /* v4.5.9 · 무제한 초대권(마스터 코드)은 남은 장수 대신 '🎟️ 무제한'으로 표시 */
      if (inviteState.isUnlimited === true) {
        return '<button type="button" class="appbar-pill appbar-invite-pill appbar-unlimited-pill" id="appbarInviteBtn" data-action="appbar-invite-go" aria-label="내 초대권 · 무제한 초대">'
          + '<span aria-hidden="true">🎟️</span> 무제한</button>';
      }
      var rem = Math.max(0, Number(inviteState.remaining) || 0);
      return '<button type="button" class="appbar-pill appbar-invite-pill" id="appbarInviteBtn" data-action="appbar-invite-go" aria-label="내 초대권 · 남은 초대 ' + rem + '장">'
        + '<span aria-hidden="true">🎟️</span> 초대 <span class="appbar-invite-num" id="appbarInviteNum">' + rem + '</span></button>';
    }
    if (st === 'locked') {
      return '<button type="button" class="appbar-pill appbar-lock-pill" id="appbarLockBtn" data-action="appbar-invite-go" aria-label="초대코드 확인">'
        + '<span aria-hidden="true">🔒</span> 초대코드</button>';
    }
    if (st === 'guest') {
      return '<button type="button" class="appbar-pill appbar-login-pill" id="appbarLoginBtn" data-action="appbar-invite-go" aria-label="' + esc(GUEST_LEAD) + '" title="' + esc(GUEST_LEAD) + '">로그인</button>';
    }
    return ''; /* pending — 빈 자리(자리 폭은 CSS 고정) */
  }

  var appbarAuthLastHTML = null;
  function renderAppbarAuth() {
    var slot = document.getElementById('appbarAuthSlot');
    if (!slot) return;
    /* 홈 탭은 상단 바가 없으므로 DOM에도 버튼을 두지 않는다(홈 초대/로그인 버튼 0건) */
    var html = (state.tab === 'home') ? '' : appbarAuthHTML();
    if (html === appbarAuthLastHTML) return;
    appbarAuthLastHTML = html;
    slot.innerHTML = html;
  }

  /* 정회원 알약 클릭 → 설정 탭 > 내 초대권 카드로 이동 */
  function goMyInvites() {
    if (state.tab !== 'settings') switchTab('settings');
    else renderView();
    setTimeout(function () {
      var card = document.getElementById('myInvitesCard');
      if (!card) return;
      try { card.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { try { card.scrollIntoView(); } catch (e2) {} }
    }, 80);
  }

  /* v4.6.2 · 오늘의 공유왕 축하 팝업 — reward_badge 가 있을 때 로그인 후 딱 1회만 노출.
     닫기(✕ · 닫기 · 내 초대권 보러 가기)를 누르면 localStorage 에 본 것으로 기록해 다시 띄우지 않는다.
     다른 모달(초대 잠금 · 온보딩 등)이 열려 있으면 닫힌 뒤로 미룬다. */
  var rewardPopupTimer = null;
  function rewardPopupSeenKey() {
    return 'suupmoa_reward_popup_seen_' + (inviteState.code || '') + '_' + (inviteState.rewardBadge || '');
  }
  function isRewardPopupSeen() {
    try { return localStorage.getItem(rewardPopupSeenKey()) === '1'; } catch (e) { return false; }
  }
  function markRewardPopupSeen() {
    try { localStorage.setItem(rewardPopupSeenKey(), '1'); } catch (e) {}
  }
  function rewardPopupNickname() {
    var u = authState.user;
    var meta = (u && u.user_metadata) || {};
    var nm = meta.nickname || meta.name || meta.full_name || (authState.profile && authState.profile.nickname) || '';
    return String(nm || '').trim();
  }
  function maybeShowRewardPopup() {
    if (!isLoggedIn() || !inviteState.loaded || inviteState.tableMissing) return;
    if (!inviteState.rewardBadge || !inviteState.code) return;
    if (state.ui.rewardPopup) return;
    if (isRewardPopupSeen()) return;
    if (isAnyModalOpen() || inviteState.redeemBusy) {
      if (!rewardPopupTimer) {
        rewardPopupTimer = setTimeout(function () { rewardPopupTimer = null; maybeShowRewardPopup(); }, 400);
      }
      return;
    }
    state.ui.rewardPopup = { badge: inviteState.rewardBadge };
    renderModal();
  }
  function closeRewardPopup(goInvites) {
    if (!state.ui.rewardPopup) return;
    markRewardPopupSeen();
    state.ui.rewardPopup = null;
    /* v4.6.8 · 공유왕 팝업이 닫힌 뒤에 친구 초대 혜택 안내 팝업을 이어서 띄운다(겹치지 않음) */
    if (!goInvites && openInviteBenefitIfIdle()) { renderModal(); return; }
    renderModal();
    if (goInvites) {
      goMyInvites();
      setTimeout(function () { maybeShowInviteBenefit(); }, 450);
    } else {
      maybeShowHomeAddPrompt(); /* v4.6.10 · 공유왕 팝업이 닫힌 뒤 홈 화면 추가 안내 확인 */
    }
  }

  /* v4.6.8 · 친구 초대 혜택 안내 팝업 — 정회원(로그인 + 초대 승인 완료)에게 최초 1회만 노출.
     - 계정별 localStorage 키(suupmoa_invite_benefit_seen_v1:<user_id>)로 본 것으로 영구 기록
     - 오늘의 공유왕 축하 팝업(rewardPopup)이 먼저 뜨고, 닫힌 뒤에 이어서 노출한다(겹침 없음).
     - 비로그인 · 미승인 회원 · 초대 상태 확인 전에는 노출하지 않는다.
     - 초대권 개수·주간 리셋 안내 문구는 넣지 않는다.
     - '주간 공유왕 3개월 유료회원권'은 안내 문구만 표시(자동 지급 DB 로직 없음, pro_coupons_3d 계산 무변경). */
  var inviteBenefitTimer = null;
  var LS_INVITE_BENEFIT_SEEN = 'suupmoa_invite_benefit_seen_v1';
  function inviteBenefitSeenKey() {
    return LS_INVITE_BENEFIT_SEEN + ':' + (currentAuthUid() || inviteState.code || 'member');
  }
  function isInviteBenefitSeen() {
    try { return localStorage.getItem(inviteBenefitSeenKey()) === '1'; } catch (e) { return false; }
  }
  function markInviteBenefitSeen() {
    try { localStorage.setItem(inviteBenefitSeenKey(), '1'); } catch (e) {}
  }
  function isInviteBenefitMember() {
    return !!(isLoggedIn() && inviteState.loaded && !inviteState.tableMissing && inviteState.isMember === true && inviteState.code);
  }
  function inviteBenefitCanShow() {
    return isInviteBenefitMember() && !isInviteBenefitSeen();
  }
  /* 다른 모달도 공유왕 팝업도 없을 때만 바로 연다. 열었으면 true */
  function openInviteBenefitIfIdle() {
    if (!inviteBenefitCanShow()) return false;
    if (state.ui.inviteBenefit) return true;
    if (state.ui.rewardPopup) return false;
    if (isAnyModalOpen() || inviteState.redeemBusy) return false;
    state.ui.inviteBenefit = true;
    return true;
  }
  function maybeShowInviteBenefit() {
    if (state.ui.inviteBenefit) return;
    if (!inviteBenefitCanShow()) return;
    /* 공유왕 축하 팝업이 우선 — 닫힐 때(closeRewardPopup · popstate) 다시 호출된다 */
    if (state.ui.rewardPopup) return;
    if (isAnyModalOpen() || inviteState.redeemBusy) {
      if (!inviteBenefitTimer) {
        inviteBenefitTimer = setTimeout(function () { inviteBenefitTimer = null; maybeShowInviteBenefit(); }, 400);
      }
      return;
    }
    state.ui.inviteBenefit = true;
    renderModal();
  }
  function closeInviteBenefit() {
    markInviteBenefitSeen();
    if (!state.ui.inviteBenefit) return;
    state.ui.inviteBenefit = false;
    renderModal();
    maybeShowHomeAddPrompt(); /* v4.6.10 · 친구 초대 팝업이 닫힌 뒤 홈 화면 추가 안내 확인 */
  }
  /* 내 초대 코드(8자리) 복사 — 기존 copyPlainText(클립보드 + 폴백) 사용 */
  function copyMyInviteCode(cb) {
    var code = String(inviteState.code || '');
    if (!code) { if (cb) cb(false, ''); return; }
    copyPlainText(code, function (ok) { if (cb) cb(!!ok, code); });
  }
  function onInviteBenefitCopy() {
    var code = String(inviteState.code || '');
    if (!code) {
      /* 초대 코드가 아직 없으면 본 것으로 저장하지 않고 팝업을 그대로 둔다 */
      toast('초대 코드를 아직 불러오지 못했어요. 잠시 후 다시 시도해 주세요', 'warn', 2800);
      return;
    }
    copyMyInviteCode(function (ok, copied) {
      if (ok) {
        toast('초대 코드를 복사했어요: ' + copied, 'ok', 2600);
        markInviteBenefitSeen();
        if (state.ui.inviteBenefit) { state.ui.inviteBenefit = false; renderModal(); }
      } else {
        /* 복사 실패 시에는 본 것으로 저장하지 않고 팝업을 유지해 다시 시도할 수 있게 한다 */
        toast('복사하지 못했어요 · 내 초대 코드는 ' + copied + '예요', 'error', 3400);
      }
    });
  }
  function renderInviteBenefitModal() {
    return '<div class="shareking-layer invitebenefit-layer" id="inviteBenefitModal" role="dialog" aria-modal="true" aria-labelledby="inviteBenefitTitle">'
      + '<div class="invitebenefit-modal">'
      +   '<div class="invitebenefit-glow" aria-hidden="true"></div>'
      +   '<span class="invitebenefit-dot d1" aria-hidden="true"></span>'
      +   '<span class="invitebenefit-dot d2" aria-hidden="true"></span>'
      +   '<button type="button" class="shareking-close invitebenefit-close" data-action="invite-benefit-close" aria-label="닫기">×</button>'
      +   '<div class="invitebenefit-pill">수업모아 초대 혜택</div>'
      +   '<h2 class="invitebenefit-title" id="inviteBenefitTitle">🎁 친구 초대 혜택 안내</h2>'
      +   '<p class="invitebenefit-lead">친구 1명 초대할 때마다<br><b>유료 기능 3일 무료권</b>이 쌓여요!</p>'
      +   '<p class="invitebenefit-desc">방과후 일정이 바쁜 동료 선생님께<br>수업모아를 공유해 주세요.</p>'
      +   '<div class="invitebenefit-list">'
      +     '<p class="invitebenefit-item">- 초대받은 선생님이 가입하면 바로 적립</p>'
      +     '<p class="invitebenefit-item">- 쌓인 무료권은 추후 유료 기능 오픈 시 사용</p>'
      +     '<p class="invitebenefit-item">- 주간 공유왕에게는 3개월 유료회원권 증정!</p>'
      +     '<p class="invitebenefit-item invitebenefit-item-sub">(집계: 12/28(월)~1/3(일) · 발표: 1/4(월) 오전 11시)</p>'
      +   '</div>'
      +   '<button type="button" class="invitebenefit-btn-primary" data-action="invite-benefit-copy">내 초대 코드 복사</button>'
      +   '<button type="button" class="invitebenefit-btn-ghost" data-action="invite-benefit-close">다시 보지 않기</button>'
      + '</div></div>';
  }
  function renderRewardPopupModal() {
    var nick = rewardPopupNickname();
    var rem = Math.max(0, Math.floor(Number(inviteState.remaining) || 0));
    var coupons = Math.max(0, Math.floor(Number(inviteState.proCoupons3d) || 0));
    var bonus = Math.max(0, Math.floor(Number(inviteState.proBonusDays) || 0));
    var total = Math.max(0, Math.floor(Number(inviteState.proTotalDays) || 0));
    var subHTML = nick
      ? '<strong>' + esc(nick) + '</strong> 님, 주변 선생님께<br>수업모아를 알려주셔서 고마워요'
      : '선생님, 주변 선생님께<br>수업모아를 알려주셔서 고마워요';
    return '<div class="shareking-layer" id="shareKingModal" role="dialog" aria-modal="true" aria-labelledby="shareKingTitle">'
      + '<div class="shareking-modal">'
      +   '<div class="shareking-confetti" aria-hidden="true"></div>'
      +   '<span class="shareking-dot d1" aria-hidden="true"></span>'
      +   '<span class="shareking-dot d2" aria-hidden="true"></span>'
      +   '<span class="shareking-dot d3" aria-hidden="true"></span>'
      +   '<button type="button" class="shareking-close" data-action="reward-popup-close" aria-label="닫기">×</button>'
      +   '<div class="shareking-pill">오늘의 공유왕 특별 감사</div>'
      +   '<div class="shareking-crown" aria-hidden="true">👑</div>'
      +   '<h1 class="shareking-title" id="shareKingTitle">오늘의 공유왕!</h1>'
      +   '<p class="shareking-sub">' + subHTML + '</p>'
      +   '<div class="shareking-rewards">'
      +     '<div class="shareking-row">'
      +       '<div class="shareking-rleft"><div class="shareking-ico blue" aria-hidden="true">🎟️</div>'
      +         '<div><div class="shareking-rtitle">초대장 ' + rem + '장으로 초기화</div>'
      +         '<div class="shareking-rdesc">더 많은 선생님께 나눌 수 있어요</div></div></div>'
      +       '<div class="shareking-rval">' + rem + '장</div>'
      +     '</div>'
      +     '<div class="shareking-row">'
      +       '<div class="shareking-rleft"><div class="shareking-ico gold" aria-hidden="true">🎁</div>'
      +         '<div><div class="shareking-rtitle">유료 기능 무료 이용권</div>'
      +         '<div class="shareking-rdesc">기존 ' + (coupons * 3) + '일 + 공유왕 선물 ' + bonus + '일</div></div></div>'
      +       '<div class="shareking-rval gold">+' + bonus + '일</div>'
      +     '</div>'
      +   '</div>'
      +   '<div class="shareking-summary"><span>현재 쌓인 무료 이용권</span><b>총 ' + total + '일</b></div>'
      +   '<p class="shareking-note">유료 기능이 열리면 그때부터 원하실 때 사용돼요.<br>지금은 날짜가 줄어들지 않아요.</p>'
      +   '<p class="shareking-criteria" id="shareKingCriteria">오늘 가장 많이 초대해 주신 분께 드려요<br>초대장은 다시 ' + rem + '장으로 채워 드려요</p>'
      +   '<button type="button" class="shareking-btn-primary" data-action="reward-popup-go">내 초대권 보러 가기</button>'
      +   '<button type="button" class="shareking-btn-close" data-action="reward-popup-close">닫기</button>'
      + '</div></div>';
  }

  /* 설정 탭 상단 ‘내 초대권’ (로그인 정회원에게만 노출) */
  function inviteCardHTML() {
    if (!isLoggedIn() || !isFullMember() || inviteState.tableMissing) return '';
    var code = inviteState.code;
    if (!code) return '';
    var unlimited = (inviteState.isUnlimited === true);
    var rem = Math.max(0, Number(inviteState.remaining) || 0);
    var used = Math.max(0, Math.floor(Number(inviteState.usedCount) || 0));
    /* v4.6.2 · 무료 이용권 총 일수(pro_total_days, 없으면 pro_coupons_3d*3 + pro_bonus_days) — 타이머·날짜 표시 없음 */
    var totalDays = Math.max(0, Math.floor(Number(inviteState.proTotalDays) || 0));
    var rewardBadge = inviteState.rewardBadge ? String(inviteState.rewardBadge) : '';
    /* v4.6.9 · 주간 공유 진행 1줄 — 백엔드가 weekly_invites·weekly_rank를 줄 때만 표시, 없으면 숨김(가짜 숫자 0) */
    var weeklyHTML = (inviteState.weeklyInvites !== null && inviteState.weeklyRank !== null)
      ? '<p class="invite-weekly-line" id="myInviteWeekly">이번 주 초대 <b>' + esc(inviteState.weeklyInvites) + '</b>명 · 현재 <b>' + esc(inviteState.weeklyRank) + '</b>위</p>'
      : '';
    /* v4.5.9 · 무제한 초대권은 '남은 초대 N장' 대신 '무제한 초대' 배지 + '이 링크로 N명 가입했어요'를 크게 따로 표시 */
    var quotaHTML = unlimited
      ? '<span class="invite-quota-badge is-unlimited" id="myInviteQuota">무제한 초대</span>'
      : '<span class="invite-quota-badge' + (rem <= 0 ? ' is-empty' : '') + '" id="myInviteQuota">남은 초대 ' + rem + '장</span>';
    var usedHTML = unlimited
      ? '<p class="invite-used-big" id="myInviteUsed">이 링크로 <b class="invite-used-num" id="myInviteUsedNum">' + used + '</b>명 가입했어요</p>'
      : '';
    /* v4.6.2 · reward_badge가 있으면 제목 옆에 👑 배지 (esc로 이스케이프) */
    var badgeHTML = rewardBadge
      ? '<span class="invite-reward-badge" id="myInviteRewardBadge"><span aria-hidden="true">👑</span> ' + esc(rewardBadge) + '</span>'
      : '';
    var couponHTML = totalDays > 0
      ? '<div class="invite-coupon-box" id="myInviteCoupons">'
        + '<p class="invite-coupon-title"><span aria-hidden="true">🎟️</span> 무료 이용권 <b class="invite-coupon-num" id="myInviteCouponNum">' + totalDays + '</b>일</p>'
        + '<p class="invite-coupon-note">유료 기능 오픈 시 사용할 수 있어요</p>'
        + '</div>'
      : '';
    return '<section class="settings-card invite-card" id="myInvitesCard" aria-labelledby="setInvites">'
      + '<h2 class="set-title" id="setInvites"><span aria-hidden="true">🎟️</span>내 초대권' + badgeHTML + '</h2>'
      + '<div class="invite-code-row">'
      +   '<span class="invite-code" id="myInviteCode">' + esc(code) + '</span>'
      +   quotaHTML
      + '</div>'
      + usedHTML
      + weeklyHTML
      + couponHTML
      + '<p class="invite-reward-note">친구가 내 초대로 가입하면 3일 무료 혜택을 드려요</p>'
      /* v4.6.4 · QA P2 — 오늘의 공유왕에게만 선정 기준·초대장 채움 설명 한 줄 (일반 회원 카드 문구는 그대로) */
      + (rewardBadge ? '<p class="invite-shareking-note" id="myInviteShareKingNote">오늘 가장 많이 초대해 주신 분께 드리는 혜택이에요 · 초대장은 다시 ' + rem + '장으로 채워 드려요</p>' : '')
      + '<div class="invite-actions">'
      +   '<button type="button" class="btn btn-ghost btn-sm invite-copy-btn" data-action="invite-copy-link">초대 링크 복사</button>'
      +   '<button type="button" class="btn btn-primary btn-sm invite-share-btn" data-action="invite-share">공유하기</button>'
      + '</div>'
      + '</section>';
  }

  function inviteLinkUrl() {
    var code = inviteState.code || '';
    var enc = encodeURIComponent(code);
    try {
      if (window.location && /^https?:$/.test(window.location.protocol)) {
        return window.location.origin + window.location.pathname + '?invite=' + enc;
      }
    } catch (e) {}
    return 'https://suupmoa.vercel.app/?invite=' + enc;
  }

  function onInviteCopyLink() {
    var url = inviteLinkUrl();
    copyPlainText(url, function (ok) {
      if (ok) { inviteState.lastCopiedLink = url; toast('초대 링크를 복사했어요', 'ok'); }
      else toast('초대 링크를 복사하지 못했어요', 'error');
    });
  }

  function onInviteShare() {
    var url = inviteLinkUrl();
    var text = '수업모아 — 일당백하자! 방과후·늘봄 강사 공고 모아보기';
    function fallback() {
      copyPlainText(url, function (ok) {
        if (ok) { inviteState.lastCopiedLink = url; toast('초대 링크를 복사했어요', 'ok'); }
        else toast('공유하지 못했어요', 'error');
      });
    }
    try {
      if (navigator.share) {
        Promise.resolve(navigator.share({ title: '수업모아 초대', text: text, url: url })).catch(function (err) {
          if (err && err.name === 'AbortError') return;
          fallback();
        });
        return;
      }
    } catch (e) {}
    fallback();
  }

  /* ?invite=CODE 로 들어온 경우 임시 저장하고 주소에서 invite 파라미터만 정리 */
  function captureInviteFromUrl() {
    var code = '';
    try {
      var u = new URL(window.location.href);
      code = normalizeInviteCode(u.searchParams.get('invite') || '');
      if (!code) return '';
      savePendingInviteCode(code);
      u.searchParams.delete('invite');
      var q = u.searchParams.toString();
      history.replaceState(null, '', u.pathname + (q ? '?' + q : '') + u.hash);
    } catch (e) { return code; }
    return code;
  }

  /* --- 간편 오류 제보 모달 --- */
  function openErrorReportModal() {
    state.ui.errorReport = { sending: false, message: '' };
    renderModal();
  }
  function renderErrorReportModal() {
    var er = state.ui.errorReport || {};
    var sending = !!er.sending;
    var lastErr = (appErrorState.lastError || authState.error || '').slice(0, 160);
    return '<div class="modal-backdrop" data-action="close-error-report"></div>'
      + '<div class="sheet err-sheet" id="errorReportModal" role="dialog" aria-modal="true" aria-labelledby="errReportTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">도움 · 의견</span>'
      +   '<button type="button" class="icon-btn" data-action="close-error-report" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="errReportTitle">오류 제보하기</h2>'
      +   '<p class="set-desc">불편했던 점을 한 줄로 적어 주세요. 로그인하지 않아도 보낼 수 있어요.</p>'
      +   '<label class="field"><span class="field-label">한 줄 메모</span>'
      +     '<textarea class="input err-textarea" id="errorReportMsg" rows="2" maxlength="1000" placeholder="예: 이메일 지원 버튼을 눌렀는데 아무 반응이 없어요">' + esc(er.message || '') + '</textarea></label>'
      +   '<div class="err-auto-box">'
      +     '<div class="err-auto-title">' + ICON.shield + '함께 보내지는 내용 (개인정보·지원서 내용 없음)</div>'
      +     '<ul class="err-auto-list">'
      +       '<li>앱 버전: v' + esc(APP_VERSION) + '</li>'
      +       '<li>화면: ' + esc(currentTabLabel()) + '</li>'
      +       '<li>기기 정보: ' + esc(collectDeviceInfo()) + '</li>'
      +       '<li>최근 오류 1줄: ' + esc(lastErr || '없음') + '</li>'
      +     '</ul>'
      +   '</div>'
      +   '<div class="form-error" id="errorReportErr" hidden></div>'
      + '</div>'
      + '<div class="sheet-foot err-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="close-error-report">취소</button>'
      +   '<button type="button" class="btn btn-primary" data-action="error-report-send"' + (sending ? ' disabled' : '') + '>' + (sending ? '보내는 중…' : '보내기') + '</button>'
      + '</div></div>';
  }
  function onErrorReportSend() {
    if (state.ui.errorReport && state.ui.errorReport.sending) return;
    var ta = document.getElementById('errorReportMsg');
    var msg = ta ? String(ta.value || '').replace(/\s+/g, ' ').trim().slice(0, 1000) : '';
    var errBox = document.getElementById('errorReportErr');
    if (!msg) {
      if (errBox) { errBox.hidden = false; errBox.textContent = '한 줄 메모를 적어 주세요.'; }
      return;
    }
    if (!getAuthConfig().configured) {
      if (errBox) { errBox.hidden = false; errBox.textContent = '지금은 제보를 보낼 수 없어요. 잠시 후 다시 시도해 주세요.'; }
      return;
    }
    state.ui.errorReport = { sending: true, message: msg };
    renderModal();
    ensureAuthClient().then(function (client) {
      var payload = {
        app_version: APP_VERSION,
        tab_name: currentTabLabel(),
        device_info: collectDeviceInfo(),
        last_error: String(appErrorState.lastError || authState.error || '').replace(/\s+/g, ' ').trim().slice(0, 400),
        message: msg,
        user_id: authState.user && authState.user.id ? authState.user.id : null
      };
      return Promise.resolve(client.from('error_reports').insert(payload)).then(function (res) {
        if (res && res.error) throw res.error;
      });
    }).then(function () {
      state.ui.errorReport = null;
      renderModal();
      toast('제보를 보냈어요. 고맙습니다!', 'ok');
    }).catch(function () {
      state.ui.errorReport = { sending: false, message: msg };
      renderModal();
      var box = document.getElementById('errorReportErr');
      if (box) { box.hidden = false; box.textContent = '제보를 보내지 못했어요. 잠시 후 다시 시도해 주세요.'; }
    });
  }

  /* v4.6.9 · 잘못된 공고·오류 제보 — 공고 ID·제목을 미리 채운 최소 시트.
     기존 error_reports 전송 경로를 그대로 쓰고, 전송 불가·실패 시에도 1탭 '복사'로 안내만 조용히 실패하지 않는다. */
  function openPostingReport(id) {
    var p = getPosting(id);
    var title = p ? String(p.title || '') : '';
    var idStr = p ? String(p.id) : String(id || '');
    state.ui.postingReport = {
      postingId: idStr,
      message: '[잘못된 공고] ' + title + ' (ID: ' + idStr + ')',
      sending: false,
      error: ''
    };
    renderModal();
  }
  function renderPostingReportModal() {
    var pr = state.ui.postingReport;
    if (!pr) return '';
    var p = getPosting(pr.postingId);
    var sending = !!pr.sending;
    return '<div class="modal-backdrop" data-action="close-posting-report"></div>'
      + '<div class="sheet pr-sheet" id="postingReportModal" role="dialog" aria-modal="true" aria-labelledby="postingReportTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">도움 · 제보</span>'
      +   '<button type="button" class="icon-btn" data-action="close-posting-report" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="postingReportTitle">잘못된 공고·오류 제보</h2>'
      +   '<p class="add-target">' + esc(p ? (p.title || '') : '') + '</p>'
      +   '<p class="pr-id">공고 ID: ' + esc(pr.postingId) + '</p>'
      +   '<label class="field"><span class="field-label">제보 내용</span>'
      +     '<textarea class="input pr-textarea" id="postingReportMsg" rows="3" maxlength="1000" aria-label="제보 내용">' + esc(pr.message || '') + '</textarea></label>'
      +   '<div class="form-error" id="postingReportErr"' + (pr.error ? '' : ' hidden') + ' role="alert">' + esc(pr.error || '') + '</div>'
      + '</div>'
      + '<div class="sheet-foot pr-foot">'
      +   '<button type="button" class="btn btn-ghost" data-action="posting-report-copy">복사</button>'
      +   '<button type="button" class="btn btn-primary" data-action="posting-report-send"' + (sending ? ' disabled' : '') + '>' + (sending ? '보내는 중…' : '보내기') + '</button>'
      + '</div></div>';
  }
  function readPostingReportMsg() {
    var ta = document.getElementById('postingReportMsg');
    if (ta && state.ui.postingReport) state.ui.postingReport.message = String(ta.value || '');
    return state.ui.postingReport ? String(state.ui.postingReport.message || '').replace(/[ \t]+/g, ' ').trim().slice(0, 1000) : '';
  }
  function onPostingReportCopy() {
    var msg = readPostingReportMsg();
    if (!msg) { toast('복사할 제보 내용이 없어요', 'warn'); return; }
    copyPlainText(msg, function (ok) {
      toast(ok ? '제보 내용을 복사했어요' : '복사하지 못했어요 — 내용을 길게 눌러 복사해 주세요', ok ? 'ok' : 'error', 3000);
    });
  }
  function onPostingReportSend() {
    var pr = state.ui.postingReport;
    if (!pr || pr.sending) return;
    var msg = readPostingReportMsg();
    if (!msg) { pr.message = msg; pr.error = '제보 내용을 적어 주세요.'; renderModal(); return; }
    pr.message = msg;
    if (!getAuthConfig().configured) {
      pr.error = '지금은 자동 전송을 쓸 수 없어요. ‘복사’로 내용을 복사해 보내 주세요.';
      renderModal();
      return;
    }
    pr.sending = true;
    pr.error = '';
    renderModal();
    ensureAuthClient().then(function (client) {
      var payload = {
        app_version: APP_VERSION,
        tab_name: currentTabLabel(),
        device_info: collectDeviceInfo(),
        last_error: 'posting_report:' + pr.postingId,
        message: msg,
        user_id: authState.user && authState.user.id ? authState.user.id : null
      };
      return Promise.resolve(client.from('error_reports').insert(payload)).then(function (res) {
        if (res && res.error) throw res.error;
      });
    }).then(function () {
      if (state.ui.postingReport === pr) state.ui.postingReport = null;
      renderModal();
      toast('제보를 보냈어요. 고맙습니다!', 'ok');
    }).catch(function () {
      pr.sending = false;
      pr.error = '제보를 보내지 못했어요. ‘복사’로 내용을 복사해 보내 주세요.';
      renderModal();
    });
  }

  /* --- 관리자 판별 --- */
  var adminState = { checkedFor: '', checking: false, isAdmin: false };
  var adminData = { loading: false, loaded: false, failed: false, fetchedAt: 0, users: [], reports: [], errorLogs: [] };

  function adminIdList() {
    var raw = window.SUUPMOA_ADMIN_IDS;
    if (typeof raw === 'string') raw = raw.split(/[\s,]+/);
    if (!Array.isArray(raw)) return [];
    var out = [];
    raw.forEach(function (x) { var v = String(x || '').trim().toLowerCase(); if (v) out.push(v); });
    return out;
  }
  function currentAuthUid() {
    return (authState.user && authState.user.id) ? String(authState.user.id) : '';
  }
  function isAdminNow() {
    var uid = currentAuthUid();
    if (!uid) return false;
    if (adminIdList().indexOf(uid.toLowerCase()) !== -1) return true;
    return !!(adminState.checkedFor === uid && adminState.isAdmin);
  }
  function checkAdminStatus(uid) {
    if (!uid || adminState.checking || adminState.checkedFor === uid) return;
    if (adminIdList().indexOf(String(uid).toLowerCase()) !== -1) {
      adminState.checking = false; adminState.checkedFor = uid; adminState.isAdmin = true;
      return;
    }
    if (!getAuthConfig().configured) { adminState.checkedFor = uid; adminState.isAdmin = false; return; }
    adminState.checking = true;
    ensureAuthClient().then(function (client) {
      return Promise.resolve(client.from('app_admins').select('user_id').eq('user_id', uid).maybeSingle()).then(function (res) {
        adminState.checking = false;
        adminState.checkedFor = uid;
        adminState.isAdmin = !!(res && !res.error && res.data);
        refreshAuthViews();
      });
    }).catch(function () {
      adminState.checking = false;
      adminState.checkedFor = uid;
      adminState.isAdmin = false;
      refreshAuthViews();
    });
  }

  /* --- 관리자 1장 통계 화면 --- */
  function fmtAvg(sum, n) {
    if (!n) return '0';
    var v = Math.round((sum / n) * 10) / 10;
    return String(v).replace(/\.0$/, '');
  }
  function kstYmdOfIso(iso) {
    var d = toDate(iso);
    if (!d) return '';
    return kstInfo(d).ymd;
  }
  function topOfCount(obj, limit) {
    return Object.keys(obj).map(function (k) { return { name: k, count: obj[k] }; })
      .sort(function (a, b) { return b.count - a.count || a.name.localeCompare(b.name, 'ko'); })
      .slice(0, limit || 5);
  }
  function computeAdminStats(users, reports, errorLogs, now) {
    now = now || new Date();
    users = Array.isArray(users) ? users : [];
    reports = Array.isArray(reports) ? reports : [];
    errorLogs = Array.isArray(errorLogs) ? errorLogs : [];
    var t = kstInfo(now);
    var days = [];
    var dayIdx = {};
    for (var i = 6; i >= 0; i--) {
      var dt = new Date(t.dayUTC - i * 86400000);
      var ymd = dt.getUTCFullYear() + '-' + pad2(dt.getUTCMonth() + 1) + '-' + pad2(dt.getUTCDate());
      dayIdx[ymd] = days.length;
      days.push({ ymd: ymd, label: (dt.getUTCMonth() + 1) + '/' + dt.getUTCDate(), count: 0 });
    }
    var sums = { school: 0, scrap: 0, applied: 0 };
    var regionCount = {}, subjectCount = {};
    users.forEach(function (u) {
      if (!u) return;
      sums.school += Math.max(0, Number(u.school_count) || 0);
      sums.scrap += Math.max(0, Number(u.scrap_count) || 0);
      sums.applied += Math.max(0, Number(u.applied_count) || 0);
      var sd = kstYmdOfIso(u.signed_up_at);
      if (sd && Object.prototype.hasOwnProperty.call(dayIdx, sd)) days[dayIdx[sd]].count++;
      (Array.isArray(u.regions) ? u.regions : []).forEach(function (r) {
        var k = String(r || '').trim();
        if (k) regionCount[k] = (regionCount[k] || 0) + 1;
      });
      (Array.isArray(u.subject_groups) ? u.subject_groups : []).forEach(function (s) {
        var k = String(s || '').trim();
        if (k) subjectCount[k] = (subjectCount[k] || 0) + 1;
      });
    });
    var recentCutoff = t.dayUTC - 6 * 86400000;
    var errorsRecent = errorLogs.filter(function (e) {
      var d = toDate(e && e.created_at);
      return !!d && kstInfo(d).dayUTC >= recentCutoff;
    }).length;
    var codeCount = {};
    errorLogs.forEach(function (e) {
      var c = String((e && e.error_code) || '').trim() || '기타';
      codeCount[c] = (codeCount[c] || 0) + 1;
    });
    var reportsSorted = reports.slice().sort(function (a, b) {
      return String((b && b.created_at) || '').localeCompare(String((a && a.created_at) || ''));
    });
    var maxDay = 1;
    days.forEach(function (d) { if (d.count > maxDay) maxDay = d.count; });
    return {
      totalUsers: users.length,
      recent7Signups: days.reduce(function (acc, d) { return acc + d.count; }, 0),
      days: days,
      maxDay: maxDay,
      sums: sums,
      userCount: users.length,
      topRegions: topOfCount(regionCount, 5),
      topSubjects: topOfCount(subjectCount, 5),
      errorCount: errorLogs.length,
      errorsRecent: errorsRecent,
      topCodes: topOfCount(codeCount, 5),
      reportCount: reportsSorted.length,
      reports: reportsSorted
    };
  }

  function adminBarListHTML(items, emptyText, unit) {
    if (!items.length) return '<div class="fallback-box">' + esc(emptyText) + '</div>';
    var max = 1;
    items.forEach(function (x) { if (x.count > max) max = x.count; });
    return '<div class="stat-bars">' + items.map(function (x) {
      var pct = Math.max(6, Math.round((x.count / max) * 100));
      return '<div class="stat-bar-row"><span class="stat-bar-name">' + esc(x.name) + '</span>'
        + '<span class="stat-bar-track"><span class="stat-bar-fill" style="width:' + pct + '%"></span></span>'
        + '<span class="stat-bar-num">' + fmtNum(x.count) + esc(unit || '명') + '</span></div>';
    }).join('') + '</div>';
  }

  function renderAdminStatsView() {
    var html = '<section class="section-head admin-stats-head">'
      + '<button type="button" class="link-inline admin-back" data-action="close-admin-stats">‹ 설정으로</button>'
      + '<h1 class="page-title">운영 통계</h1>'
      + '<p class="page-sub">관리자 전용 · 개인정보 없는 익명 집계만 보여요</p>'
      + '</section>';
    if (!currentAuthUid()) {
      return html + '<div class="fallback-box">관리자로 로그인하면 운영 통계를 볼 수 있어요.</div>';
    }
    if (adminData.loading && !adminData.loaded) {
      return html + '<div class="boot"><div class="sk sk-title"></div><div class="sk sk-card"></div></div>';
    }
    if (adminData.failed) {
      return html + '<div class="fallback-box">통계를 불러오지 못했어요. Supabase SQL(<b>supabase-v43-stats-and-errors.sql</b>)을 실행했는지 확인한 뒤 다시 시도해 주세요.</div>'
        + '<button type="button" class="btn btn-ghost btn-block" data-action="reload-admin-stats">다시 불러오기</button>';
    }
    var st = computeAdminStats(adminData.users, adminData.reports, adminData.errorLogs, new Date());
    var signupBars = st.days.map(function (d) {
      var h = d.count ? Math.max(10, Math.round((d.count / st.maxDay) * 100)) : 3;
      return '<div class="stat-day"><span class="stat-day-num">' + (d.count ? fmtNum(d.count) : '') + '</span>'
        + '<span class="stat-day-bar-wrap"><span class="stat-day-bar' + (d.count ? '' : ' is-zero') + '" style="height:' + h + '%"></span></span>'
        + '<span class="stat-day-label">' + esc(d.label) + '</span></div>';
    }).join('');

    html += '<div class="stat-grid">'
      + '<div class="stat-card" id="statUsers"><span class="stat-label">가입자 수</span><span class="stat-value">' + fmtNum(st.totalUsers) + '<small>명</small></span><span class="stat-sub">최근 7일 가입 ' + fmtNum(st.recent7Signups) + '명</span></div>'
      + '<div class="stat-card" id="statErrors"><span class="stat-label">오류 건수</span><span class="stat-value">' + fmtNum(st.errorCount) + '<small>건</small></span><span class="stat-sub">최근 7일 ' + fmtNum(st.errorsRecent) + '건 · 제보 ' + fmtNum(st.reportCount) + '건</span></div>'
      + '</div>';
    html += '<section class="stat-panel" id="statTrend"><h2 class="stat-title">최근 7일 가입 추이</h2><div class="stat-days">' + signupBars + '</div></section>';
    html += '<section class="stat-panel" id="statAverages"><h2 class="stat-title">사용자별 평균 · 합계</h2><div class="stat-metrics">'
      + '<div class="stat-metric"><span>등록 학교</span><b>평균 ' + fmtAvg(st.sums.school, st.userCount) + ' · 합계 ' + fmtNum(st.sums.school) + '</b></div>'
      + '<div class="stat-metric"><span>저장</span><b>평균 ' + fmtAvg(st.sums.scrap, st.userCount) + ' · 합계 ' + fmtNum(st.sums.scrap) + '</b></div>'
      + '<div class="stat-metric"><span>지원 완료</span><b>평균 ' + fmtAvg(st.sums.applied, st.userCount) + ' · 합계 ' + fmtNum(st.sums.applied) + '</b></div>'
      + '</div></section>';
    html += '<div class="stat-two">'
      + '<section class="stat-panel" id="statRegions"><h2 class="stat-title">주요 지역(시·도) TOP</h2>' + adminBarListHTML(st.topRegions, '아직 지역 통계가 없어요', '명') + '</section>'
      + '<section class="stat-panel" id="statSubjects"><h2 class="stat-title">과목군 TOP</h2>' + adminBarListHTML(st.topSubjects, '아직 과목군 통계가 없어요', '명') + '</section>'
      + '</div>';
    html += '<section class="stat-panel" id="statErrorCodes"><h2 class="stat-title">오류 코드 TOP</h2>' + adminBarListHTML(st.topCodes, '아직 기록된 주요 오류가 없어요', '건') + '</section>';
    html += '<section class="stat-panel" id="adminReportList"><h2 class="stat-title">오류 제보 목록 <span class="stat-count">' + fmtNum(st.reportCount) + '건</span></h2>';
    if (!st.reports.length) html += '<div class="fallback-box">아직 받은 오류 제보가 없어요.</div>';
    else html += '<div class="report-list">' + st.reports.slice(0, 50).map(function (r) {
      var when = r.created_at ? String(r.created_at).slice(0, 16).replace('T', ' ') : '';
      return '<div class="report-item">'
        + '<div class="report-head"><span class="report-tab">' + esc(r.tab_name || '화면 미상') + '</span><span class="report-time">' + esc(when) + '</span><span class="report-ver">v' + esc(r.app_version || '?') + '</span></div>'
        + '<div class="report-msg">' + esc(r.message || '(메모 없음)') + '</div>'
        + (r.last_error ? '<div class="report-err">최근 오류: ' + esc(String(r.last_error).slice(0, 160)) + '</div>' : '')
        + (r.device_info ? '<div class="report-dev">' + esc(String(r.device_info).slice(0, 140)) + '</div>' : '')
        + '</div>';
    }).join('') + '</div>';
    html += '</section>';
    html += '<p class="privacy-note stat-privacy">' + ICON.shield + '개인정보·지원서 원문·수업명·실제 학교명 원문은 수집하지 않습니다.</p>';
    return html;
  }

  function safeQuery(promise) {
    return Promise.resolve(promise).then(function (res) {
      return { data: (res && res.data) ? res.data : null, error: (res && res.error) ? res.error : null };
    }).catch(function (e) { return { data: null, error: e || new Error('query-failed') }; });
  }

  function loadAdminStats() {
    if (adminData.loading) return;
    if (!currentAuthUid()) { adminData.loading = false; adminData.loaded = false; renderView(); return; }
    adminData.loading = true;
    adminData.failed = false;
    if (state.ui.statsOpen && state.tab === 'settings') renderView();
    ensureAuthClient().then(function (client) {
      return Promise.all([
        safeQuery(client.from('user_usage_stats').select('*').order('updated_at', { ascending: false }).limit(1000)),
        safeQuery(client.from('error_reports').select('*').order('created_at', { ascending: false }).limit(100)),
        safeQuery(client.from('app_error_logs').select('*').order('created_at', { ascending: false }).limit(1000))
      ]).then(function (rs) {
        adminData.loading = false;
        adminData.loaded = true;
        adminData.fetchedAt = Date.now();
        adminData.failed = !!(rs[0].error || rs[1].error || rs[2].error);
        adminData.users = Array.isArray(rs[0].data) ? rs[0].data : [];
        adminData.reports = Array.isArray(rs[1].data) ? rs[1].data : [];
        adminData.errorLogs = Array.isArray(rs[2].data) ? rs[2].data : [];
        if (state.ui.statsOpen && state.tab === 'settings') renderView();
      });
    }).catch(function () {
      adminData.loading = false;
      adminData.loaded = true;
      adminData.failed = true;
      if (state.ui.statsOpen && state.tab === 'settings') renderView();
    });
  }

  function openAdminStats() {
    if (!isAdminNow()) { toast('관리자만 볼 수 있어요', 'warn'); return; }
    state.ui.statsOpen = true;
    adminData.loaded = false;
    adminData.failed = false;
    adminData.loading = false;
    renderView();
    try { window.scrollTo(0, 0); } catch (e) {}
    loadAdminStats();
  }
  function closeAdminStats() {
    state.ui.statsOpen = false;
    renderView();
    try { window.scrollTo(0, 0); } catch (e) {}
  }
  function reloadAdminStats() {
    adminData.loaded = false;
    adminData.failed = false;
    adminData.loading = false;
    loadAdminStats();
  }

  /* --- 익명 이용 통계 upsert (로그인 상태에서만 · 변경 시 · 최대 1회/분) --- */
  var usageSync = { timer: null, lastAt: 0, lastHash: '', inFlight: false, pending: false, disabled: false };

  function buildUsageStatsPayload() {
    var u = authState.user;
    if (!u || !u.id) return null;
    var schoolKeys = {};
    (state.events || []).forEach(function (ev) {
      if (!ev || (ev.evType && ev.evType !== 'class')) return;
      var k = normSchoolKey(ev.school || '');
      if (k) schoolKeys[k] = true;
    });
    var regions = {};
    (state.settings.regions || []).forEach(function (r) {
      var v = String(r || '').trim();
      if (v && STANDARD_SIDO.indexOf(v) !== -1) regions[v] = true;
    });
    (state.scraps || []).forEach(function (sc) {
      var p = getPosting(sc && sc.id);
      if (p && p.sido && STANDARD_SIDO.indexOf(p.sido) !== -1) regions[p.sido] = true;
    });
    var subjects = {};
    (state.settings.subjects || []).forEach(function (s) {
      var v = String(s || '').trim().slice(0, 30);
      if (v) subjects[v] = true;
    });
    (state.scraps || []).forEach(function (sc) {
      var p = getPosting(sc && sc.id);
      if (!p) return;
      var lab = String(p.subjectGroupLabel || p.subjectGroupKey || '').trim().slice(0, 40);
      if (lab) subjects[lab] = true;
    });
    return {
      user_id: u.id,
      signed_up_at: (u.created_at && toDate(u.created_at)) ? new Date(u.created_at).toISOString() : new Date().toISOString(),
      school_count: Object.keys(schoolKeys).length,
      scrap_count: (state.scraps || []).length,
      applied_count: (state.scraps || []).filter(function (s) { return !!(s && s.applied); }).length,
      regions: Object.keys(regions).slice(0, 20),
      subject_groups: Object.keys(subjects).slice(0, 30),
      updated_at: new Date().toISOString()
    };
  }

  function scheduleUsageSync(delayMs) {
    if (!authState.user || usageSync.disabled) return;
    if (!getAuthConfig().configured) return;
    if (usageSync.timer) clearTimeout(usageSync.timer);
    var wait = (typeof delayMs === 'number' && delayMs > 0) ? delayMs : 2500;
    usageSync.timer = setTimeout(function () { usageSync.timer = null; pushUsageStats(); }, wait);
  }

  function pushUsageStats() {
    if (!authState.user || usageSync.disabled) return;
    if (!getAuthConfig().configured) return;
    if (usageSync.inFlight) { usageSync.pending = true; return; }
    var payload = buildUsageStatsPayload();
    if (!payload) return;
    var hash = [payload.user_id, payload.school_count, payload.scrap_count, payload.applied_count,
      payload.regions.join(','), payload.subject_groups.join(',')].join('|');
    if (hash === usageSync.lastHash) return;
    var now = Date.now();
    var since = now - usageSync.lastAt;
    if (usageSync.lastAt && since < 60000) {
      scheduleUsageSync(60000 - since + 50);
      return;
    }
    usageSync.inFlight = true;
    ensureAuthClient().then(function (client) {
      return Promise.resolve(client.from('user_usage_stats').upsert(payload, { onConflict: 'user_id' })).then(function (res) {
        usageSync.inFlight = false;
        if (res && res.error) { usageSync.disabled = true; return; } /* 테이블 미생성 등 → 조용히 스킵 */
        usageSync.lastAt = Date.now();
        usageSync.lastHash = hash;
        if (usageSync.pending) { usageSync.pending = false; scheduleUsageSync(60000); }
      });
    }).catch(function () {
      usageSync.inFlight = false;
      usageSync.disabled = true;
    });
  }

  /* ------------------------------------------------------------------ */
  /* v4.2.2 · 카카오 간편로그인 (Supabase Auth · 선택 기능)                 */
  /*   - 공개 URL·anon 키는 배포 시 window.SUUPMOA_SUPABASE_URL /          */
  /*     window.SUUPMOA_SUPABASE_ANON_KEY (또는 meta/config)로 주입된다.    */
  /*   - 키가 없으면 ‘로그인 준비 중(키 설정 필요)’만 보여 주고 외부 요청을 하지 않는다. */
  /*   - 평소 공고 보기·달력·무료 지원서 자동 점검은 로그인 없이 그대로 쓸 수 있다.    */
  /* ------------------------------------------------------------------ */

  var AUTH_CDN_SRC = 'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/dist/umd/supabase.js';
  var AUTH_SESSION_HINT_KEY = 'suupmoa.auth.hint.v1';

  var authState = {
    loading: false,
    client: null,
    user: null,
    session: null, /* v4.6.3 · PWA 설치 이벤트 Authorization Bearer 토큰용 */
    profile: null,
    error: ''
  };

  function authMetaContent(name) {
    try {
      var el = document.querySelector('meta[name="' + name + '"]');
      return el ? String(el.getAttribute('content') || '').trim() : '';
    } catch (e) { return ''; }
  }

  function getAuthConfig() {
    var w = window;
    var cfg = (w.SUUPMOA_CONFIG && typeof w.SUUPMOA_CONFIG === 'object') ? w.SUUPMOA_CONFIG : {};
    var url = String(w.SUUPMOA_SUPABASE_URL || cfg.supabaseUrl || cfg.SUPABASE_URL || authMetaContent('suupmoa-supabase-url') || '').trim();
    var anon = String(w.SUUPMOA_SUPABASE_ANON_KEY || cfg.supabaseAnonKey || cfg.SUPABASE_ANON_KEY || authMetaContent('suupmoa-supabase-anon-key') || '').trim();
    if (!/^https:\/\/[A-Za-z0-9.-]+/.test(url) || !anon) return { url: '', anon: '', configured: false };
    if (/service_role/i.test(anon)) return { url: '', anon: '', configured: false };
    return { url: url.replace(/\/+$/, ''), anon: anon, configured: true };
  }

  /* v4.4.3 · Supabase 가 localStorage(또는 sessionStorage)에 저장한 세션 토큰(sb-*-auth-token)이 있으면
     AUTH_SESSION_HINT_KEY 값과 무관하게 세션을 복구한다. */
  function hasSupabaseStoredToken() {
    try {
      for (var i = 0; i < localStorage.length; i++) {
        var k = localStorage.key(i);
        if (k && /^sb-.*-auth-token/i.test(k)) return true;
      }
    } catch (e) {}
    try {
      for (var j = 0; j < sessionStorage.length; j++) {
        var sk = sessionStorage.key(j);
        if (sk && /^sb-.*-auth-token/i.test(sk)) return true;
      }
    } catch (e2) {}
    return false;
  }

  function hasStoredAuthSession() {
    try {
      if (localStorage.getItem(AUTH_SESSION_HINT_KEY) === '1') return true;
    } catch (e) {}
    return hasSupabaseStoredToken();
  }

  /* v4.5.8 · localStorage 의 sb-*-auth-token 이 있는데 AUTH_SESSION_HINT_KEY 가 없으면 '1' 로 자동 복구 */
  function restoreAuthHintFromStoredToken() {
    if (!hasSupabaseStoredToken()) return false;
    try {
      if (localStorage.getItem(AUTH_SESSION_HINT_KEY) !== '1') localStorage.setItem(AUTH_SESSION_HINT_KEY, '1');
    } catch (e) {}
    return true;
  }

  /* v4.5.8 · 저장된 세션 토큰 만료가 5분 안쪽으로 다가왔는지 */
  function authSessionExpiresSoon(session) {
    try {
      var exp = Number(session && session.expires_at);
      if (!isFinite(exp) || exp <= 0) return false;
      return (exp * 1000 - Date.now()) < 5 * 60 * 1000;
    } catch (e) { return false; }
  }

  /* v4.4.3 · OAuth(PKCE·implicit) 리다이렉트로 돌아온 직후인지 — 이때는 자동 새로고침·URL 정리를 보류한다 */
  function hasAuthRedirectParams() {
    try {
      var q = window.location.search || '';
      if (/[?&](code|state|access_token|refresh_token|error_description|error_code)=/.test(q)) return true;
      var h = window.location.hash || '';
      if (/[#&](access_token|refresh_token|provider_token|state|code)=/.test(h)) return true;
    } catch (e) {}
    return false;
  }

  function authPlanLabel(plan) {
    var p = String(plan || 'free').toLowerCase();
    if (p === 'season') return '시즌 패스';
    if (p === 'monthly') return '월 구독';
    return '무료';
  }

  function authNickname() {
    var u = authState.user;
    var meta = (u && u.user_metadata) || {};
    var nm = meta.nickname || meta.name || meta.full_name || (authState.profile && authState.profile.nickname) || '';
    return String(nm || '카카오 사용자');
  }

  function authPlanText() {
    var plan = (authState.profile && authState.profile.plan) ? String(authState.profile.plan).toLowerCase() : 'free';
    var txt = authPlanLabel(plan) + ' (' + plan + ')';
    var exp = authState.profile && authState.profile.plan_expires_at ? String(authState.profile.plan_expires_at) : '';
    if (exp) txt += ' · ~' + exp.slice(0, 10);
    return txt;
  }

  function ensureAuthClient() {
    if (authState.client) return Promise.resolve(authState.client);
    var cfg = getAuthConfig();
    if (!cfg.configured) return Promise.reject(new Error('not-configured'));
    return loadScriptOnce('supabase', AUTH_CDN_SRC).then(function () {
      if (!window.supabase || typeof window.supabase.createClient !== 'function') throw new Error('supabase-unavailable');
      if (!authState.client) {
        authState.client = window.supabase.createClient(cfg.url, cfg.anon, {
          auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' }
        });
        try {
          authState.client.auth.onAuthStateChange(function (event, session) {
            handleAuthSession(session, event);
          });
        } catch (e) {}
      }
      return authState.client;
    });
  }

  function cleanupAuthRedirectUrl() {
    try {
      var u = new URL(window.location.href);
      if (!/[?&](code|state)=/.test(u.search)) return;
      /* v4.4.3 · 세션 교환(getSession)이 끝나 사용자가 확인되기 전에는 URL의 인증 파라미터를 지우지 않는다 */
      if (!authState.user && !hasSupabaseStoredToken()) return;
      u.searchParams.delete('code');
      u.searchParams.delete('state');
      var q = u.searchParams.toString();
      history.replaceState(null, '', u.pathname + (q ? '?' + q : '') + u.hash);
    } catch (e) {}
  }

  function fetchAuthProfile(userId) {
    var client = authState.client;
    if (!client || !userId) return;
    try {
      var q = client.from('user_profiles').select('nickname, plan, plan_expires_at, image_free_used, image_parse_count').eq('id', userId);
      var p = (q && typeof q.maybeSingle === 'function') ? q.maybeSingle() : q.single();
      Promise.resolve(p).then(function (res) {
        authState.profile = (res && res.data) ? res.data : null;
        refreshAuthViews();
      }).catch(function () { refreshAuthViews(); });
    } catch (e) {}
  }

  function handleAuthSession(session, event) {
    var user = session && session.user ? session.user : null;
    var prevAuthUid = currentAuthUid();
    var nextAuthUid = (user && user.id) ? String(user.id) : '';
    authState.user = user;
    authState.session = session || null;
    try { usageOnAuthSessionChange(); } catch (e) {}
    /* v4.3 · 사용자가 바뀌면 관리자 판별·익명 통계 동기화 상태를 새로 맞춘다 */
    adminState.checkedFor = ''; adminState.checking = false; adminState.isAdmin = false;
    usageSync.lastAt = 0; usageSync.lastHash = ''; usageSync.disabled = false; usageSync.pending = false;
    if (usageSync.timer) { clearTimeout(usageSync.timer); usageSync.timer = null; }
    try {
      if (user) localStorage.setItem(AUTH_SESSION_HINT_KEY, '1');
      else if (event === 'SIGNED_OUT') localStorage.removeItem(AUTH_SESSION_HINT_KEY);
    } catch (e) {}
    var closedPrompt = false;
    var boardResetForAuth = false;
    /* v4.6.5 · 소통 게시판: 로그인 사용자가 바뀌면 내 글 표시(is_mine)·시트를 비우고 다시 불러온다 */
    if (state.board && prevAuthUid !== nextAuthUid) { resetBoardForAuthChange(); boardResetForAuth = true; }
    if (user) {
      cleanupAuthRedirectUrl();
      fetchAuthProfile(user.id);
      loadInviteState(true); /* v4.5.0 · 로그인되면 내 초대 상태를 확인하고, 저장된 초대코드가 있으면 자동 확인 */
      if (prevAuthUid !== nextAuthUid) loadExclusiveProfileFromServer(); /* v4.6.11 · 로그인 회원의 단독 의뢰 프로필(GET /api/exclusive-profile) 불러오기 */
      scheduleUsageSync(600); /* v4.3 · 로그인 상태에서만 익명 통계 upsert */
      if (state.ui.loginPrompt) { state.ui.loginPrompt = null; closedPrompt = true; } /* 로그인되면 안내 팝업 닫기 */
    } else {
      authState.profile = null;
      resetInviteState();
      if (state.ui.inviteBenefit) { state.ui.inviteBenefit = false; closedPrompt = true; } /* v4.6.8 · 로그아웃되면 친구 초대 혜택 팝업 닫기 */
      if (state.ui.statsOpen) state.ui.statsOpen = false;
    }
    refreshAuthViews();
    refreshInviteViews();
    if (closedPrompt || boardResetForAuth) renderModal();
  }

  function initAuth() {
    var cfg = getAuthConfig();
    if (!cfg.configured) return; /* 키가 없으면 라이브러리도 내려받지 않는다 */
    var hasRedirect = hasAuthRedirectParams();
    if (!hasRedirect && !hasStoredAuthSession()) return; /* 로그인한 적 없으면 지연 로드 */
    authState.loading = true;
    refreshAuthViews();
    ensureAuthClient().then(function (client) {
      return client.auth.getSession().then(function (res) {
        authState.loading = false;
        var session = (res && res.data) ? res.data.session : null;
        var err = res && res.error;
        if (err) {
          /* v4.5.8 · getSession 오류(일시적 네트워크 오류 등) — 저장된 토큰·AUTH_SESSION_HINT_KEY 를 절대 지우지 않는다.
             기로그인 기기(hasStoredAuthSession)에서는 환영/잠금 모달을 절대 자동으로 띄우지 않는다 (P1-2) */
          authState.error = '로그인 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
          recordLastError(authState.error);
          logAppError('auth_session_failed', '설정');
          refreshAuthViews();
          refreshInviteViews();
          if (!hasStoredAuthSession() && state.ui.pendingUrlInvite) {
            state.ui.pendingUrlInvite = '';
            openInviteLock();
          }
          return;
        }
        /* v4.5.8 · 세션 없음이 명시적으로 확인된 경우(error 없음)에만 로그인 힌트를 정리 → 비로그인 확정.
           SIGNED_OUT 이벤트 외에는 오류로 힌트를 지우지 않는다. */
        if (!session) { try { localStorage.removeItem(AUTH_SESSION_HINT_KEY); } catch (e) {} }
        if (session) authState.error = '';
        if (session) state.ui.pendingUrlInvite = ''; /* 이미 로그인된 기기 — ?invite 로 환영 모달을 절대 띄우지 않는다 */
        handleAuthSession(session, 'INITIAL');
        /* v4.5.6 · 저장된 세션이 만료돼 비로그인으로 확인된 경우에만 대기 중이던 초대 환영창을 1회 표시.
           v4.5.8 · 저장된 세션 토큰이 남아 있으면(기로그인 기기) 절대 자동 오픈하지 않는다 (P1-2) */
        if (!session && state.ui.pendingUrlInvite && !hasStoredAuthSession()) {
          state.ui.pendingUrlInvite = '';
          openInviteLock();
        }
      });
    }).catch(function () {
      authState.loading = false;
      authState.error = '로그인 정보를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.';
      recordLastError(authState.error);
      logAppError('auth_session_failed', '설정');
      refreshAuthViews();
      refreshInviteViews();
      /* v4.5.8 · P1-2 — 토큰·힌트는 그대로 두고, 기로그인 기기에서는 초대 모달을 자동으로 열지 않는다 */
      if (!hasStoredAuthSession() && state.ui.pendingUrlInvite) {
        state.ui.pendingUrlInvite = '';
        openInviteLock();
      }
    });
  }

  /* v4.5.8 · 자동 로그인 유지·복구 — 탭으로 돌아올 때(visibilitychange · pageshow · focus)
     저장된 세션 토큰이 있고 현재 비로딩이면 조용히 getSession() 을 확인하고,
     토큰 만료가 가까우면 refreshSession() 을 자동 시도한다.
     일시적 네트워크 오류로는 저장된 토큰·AUTH_SESSION_HINT_KEY 를 절대 지우지 않는다. */
  var authAutoCheckAt = 0;
  var authAutoCheckBusy = false;
  var authAutoCheckInstalled = false;

  function autoCheckAuthSession(reason) {
    try {
      if (!getAuthConfig().configured) return;
      if (authState.loading || authAutoCheckBusy) return;
      if (!hasSupabaseStoredToken()) return; /* 저장된 세션 토큰이 있을 때만 */
      var now = Date.now();
      if (now - authAutoCheckAt < 3000) return; /* visibilitychange·focus 중복 호출 방지 */
      authAutoCheckAt = now;
      authAutoCheckBusy = true;
      ensureAuthClient().then(function (client) {
        return Promise.resolve(client.auth.getSession()).then(function (res) {
          if (res && res.error) return null; /* 일시 오류 — 토큰·힌트·화면 그대로 */
          var session = (res && res.data) ? res.data.session : null;
          if (!session) return null; /* 세션 없음이 확인돼도 자동 체크에서는 힌트를 지우지 않는다(SIGNED_OUT 이벤트에서만 정리) */
          if (authSessionExpiresSoon(session) && typeof client.auth.refreshSession === 'function') {
            return Promise.resolve(client.auth.refreshSession()).then(function (r2) {
              if (r2 && r2.error) return session; /* 토큰 새로받기 실패(일시 오류) 시에도 기존 세션 유지 */
              return (r2 && r2.data && r2.data.session) || session;
            }, function () { return session; });
          }
          return session;
        });
      }).then(function (session) {
        authAutoCheckBusy = false;
        if (!session || !session.user) return;
        if (isLoggedIn() && authState.user && authState.user.id === session.user.id) {
          authState.user = session.user;
          authState.session = session;
          authState.error = '';
          refreshAuthViews();
          return;
        }
        authState.error = '';
        handleAuthSession(session, 'INITIAL');
      }).catch(function () {
        authAutoCheckBusy = false; /* 오류 시에도 토큰·힌트는 그대로 둔다 */
      });
    } catch (e) { authAutoCheckBusy = false; }
  }

  function installAuthAutoCheckListeners() {
    if (authAutoCheckInstalled) return;
    authAutoCheckInstalled = true;
    try {
      document.addEventListener('visibilitychange', function () {
        if (document.visibilityState !== 'visible') return;
        autoCheckAuthSession('visibilitychange');
      });
    } catch (e) {}
    try {
      window.addEventListener('pageshow', function () { autoCheckAuthSession('pageshow'); });
    } catch (e) {}
    try {
      window.addEventListener('focus', function () { autoCheckAuthSession('focus'); });
    } catch (e) {}
  }

  function onAuthKakaoLogin() {
    var cfg = getAuthConfig();
    if (!cfg.configured) { toast('로그인 준비 중이에요', 'warn', 2600); return; }
    if (authState.loading) return;
    authState.loading = true;
    authState.error = '';
    refreshAuthViews();
    ensureAuthClient().then(function (client) {
      var redirectTo = window.location.origin + window.location.pathname;
      return Promise.resolve(client.auth.signInWithOAuth({ provider: 'kakao', options: { redirectTo: redirectTo } })).then(function (res) {
        authState.loading = false;
        if (res && res.error) {
          authState.error = '카카오 로그인을 시작하지 못했어요. 잠시 후 다시 시도해 주세요.';
          recordLastError(res.error.message || res.error.code || authState.error);
          logAppError('kakao_login_start_failed', '설정');
        }
        refreshAuthViews();
      });
    }).catch(function () {
      authState.loading = false;
      authState.error = '로그인을 준비하지 못했어요. 인터넷 연결을 확인해 주세요.';
      recordLastError(authState.error);
      logAppError('kakao_login_start_failed', '설정');
      refreshAuthViews();
    });
  }

  function onAuthLogout() {
    if (!authState.client) {
      authState.user = null; authState.session = null; authState.profile = null; refreshAuthViews(); return;
    }
    authState.loading = true;
    refreshAuthViews();
    Promise.resolve(authState.client.auth.signOut()).then(function () {
      authState.loading = false;
      authState.user = null;
      authState.session = null;
      authState.profile = null;
      adminState.checkedFor = ''; adminState.isAdmin = false;
      state.ui.statsOpen = false;
      try { localStorage.removeItem(AUTH_SESSION_HINT_KEY); } catch (e) {}
      refreshAuthViews();
      toast('로그아웃했어요');
    }).catch(function () {
      authState.loading = false;
      logAppError('auth_logout_failed', '설정');
      refreshAuthViews();
    });
  }

  function refreshAuthViews() {
    try {
      renderAppbarAuth();
      if (state.ui.loginPrompt) renderModal();
      if ((state.tab === 'settings' || state.tab === 'scraps') && !state.ui.detailId && !state.ui.onboarding && !state.ui.confirm) {
        renderView();
      }
      /* v4.6.5 · 소통 게시판: 로그인·관리자 판별이 바뀌면 목록과 시트를 다시 그린다 */
      if (state.board && state.tab === 'board') {
        if (!state.board.loaded && !state.board.loading && !state.board.error && !state.board.detailId) loadBoardList();
        else if (!state.board.detailId) refreshBoardListArea();
        if (state.board.compose && state.board.composeAdminShown !== isAdminNow()) renderModal();
        if (state.board.detailId && state.board.detailAdminShown !== isAdminNow()) renderModal();
      } else if (state.board && state.board.compose && state.board.composeAdminShown !== isAdminNow()) {
        renderModal();
      }
      if (state.ui.eventForm) {
        try { applyEfDomToForm(state.ui.eventForm, readEfDom()); } catch (e) {}
        renderModal();
      }
    } catch (e) {}
  }

  /* 사진 자동 입력 안내 영역용 — 한 줄 로그인 상태/버튼 */
  function authInlineHTML() {
    var cfg = getAuthConfig();
    if (!cfg.configured) return '<span class="auth-note">로그인 준비 중이에요</span>';
    if (authState.loading) return '<span class="auth-note">로그인 확인 중…</span>';
    if (authState.user) {
      return '<span class="auth-who">' + esc(authNickname()) + ' · ' + esc(authPlanText()) + '</span>'
        + '<button type="button" class="btn btn-ghost btn-sm" data-action="auth-logout">로그아웃</button>';
    }
    return '<button type="button" class="btn btn-ghost btn-sm kakao-login-btn" data-action="auth-kakao-login">카카오로 로그인</button>';
  }

  function renderAuthCardHTML() {
    var cfg = getAuthConfig();
    var body = '';
    if (!cfg.configured) {
      body = '<p class="auth-note">로그인 준비 중이에요</p>'
        + '<p class="auth-sub">지금도 공고 보기·달력·지원서 자동 점검은 로그인 없이 쓸 수 있어요.</p>';
    } else if (authState.loading) {
      body = '<p class="auth-note">로그인 확인 중…</p>';
    } else if (authState.user) {
      body = '<div class="auth-me"><b>' + esc(authNickname()) + '</b><span>' + esc(authPlanText()) + '</span></div>'
        + '<button type="button" class="btn btn-ghost btn-sm" data-action="auth-logout">로그아웃</button>';
    } else {
      body = '<div class="auth-actions"><button type="button" class="btn btn-primary btn-sm kakao-login-btn" data-action="auth-kakao-login">카카오로 로그인</button></div>'
        + '<p class="auth-sub">사진 자동 입력 같은 유료 기능을 쓸 때 필요해요. 지금도 공고 보기·달력·지원서 자동 점검은 로그인 없이 쓸 수 있어요.</p>';
    }
    if (authState.error) body += '<p class="auth-err">' + esc(authState.error) + ' <button type="button" class="link-inline" data-action="open-error-report">오류 제보하기</button></p>';
    return '<section class="settings-card auth-card" aria-labelledby="setAuth" id="authCard">'
      + '<h2 class="set-title" id="setAuth">' + ICON.shield + '카카오 간편로그인</h2>'
      + body
      + '</section>';
  }

  /* ------------------------------------------------------------------ */
  /* Service Worker 등록 + 부팅                                            */
  /* ------------------------------------------------------------------ */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    /* v4.2.2 · 새 버전 서비스워커가 활성화되면 이전 캐시 화면을 한 번만 자동 새로고침한다.
       sessionStorage 플래그로 무한 새로고침을 막는다. */
    var hadController = !!navigator.serviceWorker.controller;
    var RELOAD_KEY = 'suupmoa.swReloaded.v1';
    function reloadForNewVersion() {
      /* v4.4.3 · OAuth 코드 교환·세션 복구 중이거나 인증 파라미터가 URL에 남아 있으면 절대 새로고침하지 않는다 */
      if (authState.loading) return;
      if (hasAuthRedirectParams()) return;
      try {
        if (sessionStorage.getItem(RELOAD_KEY) === '1') return;
        sessionStorage.setItem(RELOAD_KEY, '1');
      } catch (e) { return; }
      try { window.location.reload(); } catch (e) {}
    }
    try {
      navigator.serviceWorker.addEventListener('controllerchange', function () {
        if (!hadController) { hadController = true; return; } /* 첫 설치 때는 새로고침하지 않음 */
        reloadForNewVersion();
      });
    } catch (e) {}
    window.addEventListener('load', function () {
      try {
        navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then(function (reg) {
          try { reg.update(); } catch (e) {}
          var lastCheck = 0;
          document.addEventListener('visibilitychange', function () {
            if (document.visibilityState !== 'visible') return;
            if (Date.now() - lastCheck < 60000) return;
            lastCheck = Date.now();
            try { reg.update(); } catch (e) {}
          });
        }).catch(function () { /* file:// 등에서 실패해도 앱은 정상 동작 */ });
      } catch (e) {}
    });
  }

  function init() {
    registerServiceWorker();
    restoreAuthHintFromStoredToken(); /* v4.5.8 · sb-*-auth-token 이 있는데 힌트가 없으면 자동 복구 */
    setupInappBar(); /* v4.6.9 · 인앱 브라우저일 때만 상단 1줄 탈출 안내 */
    installAuthAutoCheckListeners(); /* v4.5.8 · visibilitychange·pageshow·focus 자동 세션 체크 */
    state.subjectGroups = normalizeSubjectGroups(DEFAULT_SUBJECT_GROUPS);
    /* v4.4.6 · 첫 방문에도 사용법 모달·스플래시를 자동으로 띄우지 않는다 — 바로 홈 탭 (사용법은 설정에서 수동으로) */
    state.ui.onboarding = false;
    /* v4.5.6 · ?invite=CODE 진입 시: 저장된 로그인 세션/리다이렉트가 있으면
       세션 확인이 끝날 때까지 초대 화면을 절대 먼저 띄우지 않는다 (반짝임 0).
       완전 비로그인일 때만 초대 환영 모달을 즉시 1회 띄운다. */
    var urlInvite = captureInviteFromUrl();
    var maybeAuthed = hasStoredAuthSession() || hasAuthRedirectParams();
    render();
    if (urlInvite) {
      if (maybeAuthed) state.ui.pendingUrlInvite = urlInvite;
      else openInviteLock();
    }
    loadData();
    requestSubjectGroupsOverride();
    initAuth();
    trackPwaStandaloneOpen(); /* v4.6.3 · 설치된 앱으로 열면 기기당 1일 1회 전송 */
    startUsageTracking(); /* v4.6.6 · 방문·사용시간 수집 시작(앱 진입 1회) */
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
