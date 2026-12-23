/* ==========================================================================
   방과후 강사 보드 — app.js
   초·중·고 외부강사 공고(맞춤 추천 · 전체 공고 · 내 캘린더 · 설정) PWA
   - 프레임워크/CDN 없음 (vanilla ES6+)
   - 데이터: ./data/postings.json, ./data/schools.json, ./data/meta.json
   - 저장: localStorage
       · afterschool.settings.v1 : 첫 화면·추천 조건·기준 위치·이동 버퍼 등
       · afterschool.events.v1   : 내 캘린더 수업 일정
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

  var LS_SETTINGS = 'afterschool.settings.v1';
  var LS_EVENTS = 'afterschool.events.v1';

  var DAY_NAMES = ['', '월', '화', '수', '목', '금', '토', '일'];
  var DAY_FULL = ['', '월요일', '화요일', '수요일', '목요일', '금요일', '토요일', '일요일'];
  var BYDAY = ['', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA', 'SU'];
  var REGIONS = ['서울', '경기', '인천'];
  var LEVELS = ['유치원', '초등학교', '중학교', '고등학교', '특수학교'];
  var DEFAULT_TYPES = ['방과후', '늘봄·맞춤형', '기간제교원', '유치원특성화', '시간강사', '디지털튜터', '협력강사', '돌봄', '동아리·자유학기', '기타'];
  var CONF_LABEL = { high: '높음', medium: '보통', low: '낮음', none: '없음' };
  var KST_MS = 9 * 60 * 60 * 1000;

  var DEFAULT_SETTINGS = {
    startScreen: 'calendar',
    regions: [],
    levels: [],
    types: [],
    keywords: [],
    baseLocation: null,
    travelBuffer: 15,
    maxDistanceKm: null,
    showWeekend: false
  };

  var ICON = {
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
    chevron: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>'
  };

  var TABS = [
    { id: 'recommend', label: '맞춤 추천', icon: ICON.star },
    { id: 'postings', label: '전체 공고', icon: ICON.list },
    { id: 'calendar', label: '내 캘린더', icon: ICON.calendar },
    { id: 'settings', label: '설정', icon: ICON.gear }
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

  function normalizeSettings(raw) {
    var out = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
    if (!raw || typeof raw !== 'object') return out;

    if (raw.startScreen === 'calendar' || raw.startScreen === 'recommend') out.startScreen = raw.startScreen;
    if (Array.isArray(raw.regions)) out.regions = raw.regions.filter(function (x) { return REGIONS.indexOf(x) !== -1; });
    if (Array.isArray(raw.levels)) out.levels = raw.levels.filter(function (x) { return typeof x === 'string' && x; });
    if (Array.isArray(raw.types)) out.types = raw.types.filter(function (x) { return typeof x === 'string' && x; });
    if (Array.isArray(raw.keywords)) {
      out.keywords = raw.keywords.map(function (x) { return String(x).trim(); }).filter(Boolean).slice(0, 30);
    }
    if (raw.baseLocation && typeof raw.baseLocation === 'object' &&
        isFiniteNum(raw.baseLocation.lat) && isFiniteNum(raw.baseLocation.lng) &&
        Math.abs(raw.baseLocation.lat) <= 90 && Math.abs(raw.baseLocation.lng) <= 180) {
      out.baseLocation = {
        label: String(raw.baseLocation.label || '기준 위치'),
        lat: Number(raw.baseLocation.lat),
        lng: Number(raw.baseLocation.lng),
        address: String(raw.baseLocation.address || '')
      };
    }
    if (isFiniteNum(raw.travelBuffer)) {
      out.travelBuffer = Math.max(0, Math.min(180, Math.round(raw.travelBuffer)));
    }
    if (isFiniteNum(raw.maxDistanceKm) && raw.maxDistanceKm > 0) out.maxDistanceKm = Number(raw.maxDistanceKm);
    else out.maxDistanceKm = null;
    if (typeof raw.showWeekend === 'boolean') out.showWeekend = raw.showWeekend;
    return out;
  }

  function loadSettings() {
    try {
      var raw = localStorage.getItem(LS_SETTINGS);
      if (raw) return normalizeSettings(JSON.parse(raw));
    } catch (e) {}
    return normalizeSettings(null);
  }

  function saveSettings() {
    try {
      localStorage.setItem(LS_SETTINGS, JSON.stringify(state.settings));
      return true;
    } catch (e) {
      toast('설정을 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  function sanitizeEvents(arr) {
    if (!Array.isArray(arr)) return [];
    var out = [];
    var seen = {};
    arr.forEach(function (raw) {
      if (!raw || typeof raw !== 'object') return;
      var day = Number(raw.day);
      if (!(day >= 1 && day <= 7)) return;
      var start = String(raw.start || '').trim();
      var end = String(raw.end || '').trim();
      if (parseTimeToMin(start) === null || parseTimeToMin(end) === null) return;
      if (parseTimeToMin(end) <= parseTimeToMin(start)) return;
      var id = (typeof raw.id === 'string' && raw.id) ? raw.id : newId('ev');
      if (seen[id]) id = newId('ev');
      seen[id] = true;
      out.push({
        id: id,
        day: day,
        start: start,
        end: end,
        school: String(raw.school || '').trim(),
        subject: String(raw.subject || '').trim(),
        note: String(raw.note || '').trim(),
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
      return true;
    } catch (e) {
      toast('일정을 저장하지 못했어요 (저장 공간 확인)', 'error');
      return false;
    }
  }

  /* ------------------------------------------------------------------ */
  /* 상태                                                                */
  /* ------------------------------------------------------------------ */

  var state = {
    tab: 'recommend',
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
    ui: {
      filters: { q: '', region: '', level: '', type: '', day: '', sort: 'deadline', includeHidden: false },
      calView: 'grid',
      detailId: null,
      detailAdd: false,
      detailDraft: null,
      eventForm: null,
      confirm: null,
      schoolQuery: ''
    }
  };
  state.tab = state.settings.startScreen === 'calendar' ? 'calendar' : 'recommend';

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

    Promise.all([pPromise, sPromise, mPromise]).then(function () {
      state.loading = false;
      state.loaded = !state.postingsError;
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

  function payText(p) {
    if (p.payText !== null && p.payText !== undefined) {
      var txt = String(p.payText).trim();
      if (txt) {
        // payText가 "시급"처럼 금액 없는 짧은 표현이면 payAmount와 합쳐 보여준다.
        if (!/\d/.test(txt) && isFiniteNum(p.payAmount) && p.payAmount > 0) {
          return txt + ' ' + fmtNum(p.payAmount) + '원';
        }
        return txt;
      }
    }
    if (isFiniteNum(p.payAmount) && p.payAmount > 0) {
      return (p.payType ? p.payType + ' ' : '') + fmtNum(p.payAmount) + '원';
    }
    return '미기재';
  }

  function defaultSubject(p) {
    if (p.subject && String(p.subject).trim() && String(p.subject).trim() !== '-') return String(p.subject).trim();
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
      items.push({ key: d.key, label: d.label, unit: d.unit, value: v, display: display, hl: !!d.hl });
    });
    var year = sc.metricsYear;
    if (typeof year === 'string') year = year.trim();
    if (year === '' || year === undefined || year === null) year = null;
    return { school: sc, year: year, items: items, hasMetrics: items.length > 0 };
  }

  /* 공고 카드용 학교 한 줄 메타: 학교명 · 전교생 650명 · 참여율 48% (값이 있을 때만) */
  function cardSchoolLineHTML(p) {
    var sc = getSchoolForPosting(p);
    var name = p.school || p.schoolRaw || '학교명 미상';
    var parts = [esc(name)];
    if (sc) {
      if (isFiniteNum(sc.students)) parts.push('전교생 ' + esc(fmtMetricNum(sc.students)) + '명');
      if (isFiniteNum(sc.aslParticipationRate)) parts.push('참여율 ' + esc(rateToPercentText(sc.aslParticipationRate)));
    }
    return '<div class="card-school">' + parts.join('<span class="dot-sep">·</span>') + '</div>';
  }

  /* 시간 겹침: 같은 요일에서 이동 버퍼(분)까지 고려해 겹치면 conflict */
  function findConflicts(schedules, events, bufferMin, excludeEventId) {
    var out = [];
    var buf = isFiniteNum(bufferMin) ? bufferMin : 15;
    (schedules || []).forEach(function (s) {
      if (!s || s.day === null || s.day === undefined) return;
      var day = Number(s.day);
      var sStart = parseTimeToMin(s.start);
      var sEnd = parseTimeToMin(s.end);
      if (!(day >= 1 && day <= 7) || sStart === null || sEnd === null || sEnd <= sStart) return;
      (events || []).forEach(function (ev) {
        if (excludeEventId && ev.id === excludeEventId) return;
        if (Number(ev.day) !== day) return;
        var eStart = parseTimeToMin(ev.start);
        var eEnd = parseTimeToMin(ev.end);
        if (eStart === null || eEnd === null) return;
        if (sStart < eEnd + buf && eStart < sEnd + buf) out.push({ schedule: s, event: ev });
      });
    });
    return out;
  }

  function postingConflictState(p) {
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
    var known = scheds.filter(function (s) {
      return s && s.day !== null && s.day !== undefined && Number(s.day) >= 1 && Number(s.day) <= 7 &&
        parseTimeToMin(s.start) !== null && parseTimeToMin(s.end) !== null;
    });
    var conflicts = findConflicts(scheds, state.events, state.settings.travelBuffer, null);
    if (conflicts.length) return { state: 'conflict', conflicts: conflicts };
    if (!known.length) return { state: 'unknown', conflicts: [] };
    return { state: 'free', conflicts: [] };
  }

  /* 직선거리: 기준 위치(집·학교) → 없으면 같은 요일 내 수업 중 가장 가까운 곳 */
  function distanceInfo(p) {
    if (!p || !isFiniteNum(p.lat) || !isFiniteNum(p.lng)) return null;
    var base = state.settings.baseLocation;
    if (base && isFiniteNum(base.lat) && isFiniteNum(base.lng)) {
      return { km: haversineKm(base.lat, base.lng, p.lat, p.lng), ref: base.label || '기준 위치' };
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
        best = { km: km, ref: DAY_NAMES[ev.day] + '요일 수업(' + (ev.school || '내 수업') + ')' };
      }
    });
    return best;
  }

  function hasPreferences() {
    var s = state.settings;
    return !!(s.regions.length || s.levels.length || s.types.length || s.keywords.length ||
      s.baseLocation || (s.maxDistanceKm !== null && s.maxDistanceKm !== undefined));
  }

  function scorePosting(p, now) {
    var s = state.settings;
    var score = 0;
    var reasons = [];

    if (s.regions.length) {
      if (s.regions.indexOf(p.sido) !== -1) { score += 30; reasons.push('선호 지역(' + p.sido + ')'); }
      else score -= 40;
    }
    if (s.levels.length) {
      if (p.level && s.levels.indexOf(p.level) !== -1) { score += 20; reasons.push('선호 학교급(' + p.level + ')'); }
      else score -= 10;
    }
    if (s.types.length) {
      if (p.type && s.types.indexOf(p.type) !== -1) { score += 25; reasons.push('선호 유형(' + p.type + ')'); }
      else score -= 10;
    }
    if (s.keywords.length) {
      var hay = [p.subject, p.subjectGroupName, p.title, p.jobField, p.type].filter(Boolean).join(' ').toLowerCase();
      var hits = s.keywords.filter(function (k) { return hay.indexOf(String(k).toLowerCase()) !== -1; });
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
    else { reasons.push('요일 확인 필요'); }

    var dl = deadlineInfo(p, now);
    if (dl.status === 'today') { score += 12; reasons.push('오늘 마감'); }
    else if (dl.status === 'soon') { score += 8; reasons.push('마감 임박(D-' + dl.daysLeft + ')'); }
    else if (dl.status === 'open' && dl.daysLeft <= 7) { score += 4; reasons.push('마감 D-' + dl.daysLeft); }

    var dist = distanceInfo(p);
    if (dist) {
      if (dist.km <= 3) { score += 15; reasons.push('가까움(' + fmtKm(dist.km) + ')'); }
      else if (dist.km <= 6) { score += 10; reasons.push('가까움(' + fmtKm(dist.km) + ')'); }
      else if (dist.km <= 10) { score += 5; }
    }

    if (p.scheduleConfidence === 'high') score += 5;
    else if (p.scheduleConfidence === 'medium') score += 2;
    if (isFiniteNum(p.payAmount) && p.payAmount > 0) score += 1;

    return { score: score, reasons: reasons, dist: dist, conflict: cs, deadline: dl };
  }

  function buildRecommendations(now) {
    now = now || new Date();
    var s = state.settings;
    var list = [];
    state.postings.forEach(function (p) {
      // hiddenByDefault 공고는 ‘선호 유형’에 그 유형을 넣었을 때만 추천에 포함
      if (p.hiddenByDefault && !(p.type && s.types.indexOf(p.type) !== -1)) return;
      var dl = deadlineInfo(p, now);
      if (dl.status === 'closed') return; // 진행 중인 공고만
      if (s.regions.length && s.regions.indexOf(p.sido) === -1) return;
      var r = scorePosting(p, now);
      if (s.maxDistanceKm && r.dist && r.dist.km > s.maxDistanceKm) return;
      if ((s.levels.length || s.types.length || s.keywords.length) && r.score < 0) return;
      list.push({ p: p, score: r.score, reasons: r.reasons, dist: r.dist, conflict: r.conflict, deadline: r.deadline });
    });
    list.sort(function (a, b) {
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
      var lv = p.level;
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
    distance: function (a, b) {
      return distanceSortValue(a) - distanceSortValue(b);
    }
  };

  function filteredPostings() {
    var f = state.ui.filters;
    var q = f.q.trim().toLowerCase();
    var list = state.postings.filter(function (p) {
      if (p.hiddenByDefault && !f.includeHidden) return false;
      if (f.region && p.sido !== f.region) return false;
      if (f.level && p.level !== f.level) return false;
      if (f.type && p.type !== f.type) return false;
      if (f.day) {
        var days = effectiveDays(p);
        if (days.indexOf(Number(f.day)) === -1) return false;
      }
      if (q) {
        var hay = [p.title, p.school, p.schoolRaw, p.subject, p.subjectGroupName, p.jobField, p.sgg, p.type]
          .filter(Boolean).join(' ').toLowerCase();
        if (hay.indexOf(q) === -1) return false;
      }
      return true;
    });
    list.sort(SORTERS[f.sort] || SORTERS.deadline);
    return list;
  }

  /* ------------------------------------------------------------------ */
  /* 공통 HTML 조각                                                      */
  /* ------------------------------------------------------------------ */

  function tagRowHTML(p) {
    var out = [];
    if (p.level) out.push('<span class="tag tag-level">' + esc(p.level) + '</span>');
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
    if (p.level) parts.push(shortLevelLabel(p.level));
    if (p.type) parts.push(shortTypeLabel(p.type));
    return parts.join(' · ');
  }

  /* 카드 시간 한 줄: 월 09:00~10:20, 월 13:00~14:20 / 목 · 시간 확인 필요 */
  function cardSchedText(p) {
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
    if (!scheds.length) return '시간표 미기재';
    var parts = [];
    scheds.slice(0, 4).forEach(function (s) {
      if (!s) return;
      var dayOk = schedHasDay(s);
      var timeOk = schedHasTime(s);
      if (dayOk && timeOk) parts.push(DAY_NAMES[Number(s.day)] + ' ' + s.start + '~' + s.end);
      else if (dayOk && !timeOk) parts.push(DAY_NAMES[Number(s.day)] + ' · 시간 확인 필요');
      else if (!dayOk && timeOk) parts.push('요일 확인 · ' + s.start + '~' + s.end);
      else parts.push('시간 확인 필요');
    });
    return parts.join(', ') || '시간표 미기재';
  }

  function statusBadgeHTML(cs) {
    if (cs.state === 'free') return '<span class="status status-free"><span class="status-dot"></span>지원 가능</span>';
    if (cs.state === 'conflict') return '<span class="status status-conflict"><span class="status-dot"></span>시간 겹침 ' + cs.conflicts.length + '</span>';
    return '<span class="status status-unknown"><span class="status-dot"></span>요일 확인 필요</span>';
  }

  /* 추천 이유 등 캡션 한 줄: 시간 겹침 없음 · 오늘 마감 · 직선 5.1km */
  function cardCaptionHTML(p, dl, reasons, dist) {
    var parts = [];
    if (reasons && reasons.length) {
      reasons.slice(0, 3).forEach(function (r) { parts.push(r); });
      var hasDeadlineReason = reasons.some(function (r) { return /마감/.test(r); });
      if (!hasDeadlineReason && dl && dl.status !== 'unknown') parts.push(deadlineFootText(p));
    } else {
      parts.push(deadlineFootText(p));
    }
    if (dist) parts.push('직선 ' + fmtKm(dist.km));
    return '<div class="card-caption">' + esc(parts.join(' · ')) + '</div>';
  }

  function renderPostingCard(p, opts) {
    opts = opts || {};
    var now = opts.now || new Date();
    var dl = opts.deadline || deadlineInfo(p, now);
    var cs = opts.conflict || postingConflictState(p);
    var dist = opts.dist !== undefined ? opts.dist : distanceInfo(p);
    var reasons = opts.reasons || [];
    var pay = payText(p);

    return '<article class="card posting-card" role="button" tabindex="0" data-action="open-detail" data-id="' + esc(p.id) + '" aria-label="' + esc(String(p.title || '')) + ' 상세 보기">'
      + '<div class="card-top"><div class="card-meta">' + esc(cardMetaText(p)) + '</div>'
      + '<span class="ddl ddl-' + dl.status + '">' + esc(dl.short) + '</span></div>'
      + '<h3 class="card-title">' + esc(p.title || '(제목 없음)') + '</h3>'
      + cardSchoolLineHTML(p)
      + '<div class="card-pay" title="' + esc(pay) + '">' + esc(pay) + '</div>'
      + '<div class="card-sched"><span class="card-sched-text">' + esc(cardSchedText(p)) + '</span>' + statusBadgeHTML(cs) + '</div>'
      + cardCaptionHTML(p, dl, reasons, dist)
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
      + '<div class="banner-actions"><button type="button" class="btn btn-ghost btn-sm" data-action="reload-data">' + ICON.refresh + '다시 불러오기</button></div>'
      + '</div></div>';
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
    var s = state.settings;
    var prefParts = [];
    if (s.regions.length) prefParts.push(s.regions.join('·'));
    if (s.levels.length) prefParts.push(s.levels.map(shortLevelLabel).join('·'));
    if (s.types.length) prefParts.push(s.types.join('·'));
    if (s.keywords.length) prefParts.push(s.keywords.join(', '));
    if (s.baseLocation) prefParts.push('기준 ' + s.baseLocation.label);
    if (s.maxDistanceKm) prefParts.push(s.maxDistanceKm + 'km 이내');
    prefParts.push('이동 버퍼 ' + s.travelBuffer + '분');

    var html = '<section class="section-head">'
      + '<h1 class="page-title">맞춤 추천</h1>'
      + '<p class="page-sub">' + (hasPreferences() ? '내 조건에 맞는 공고' : '시간 겹침과 마감 순 추천') + '</p>'
      + '<div class="pref-summary"><span class="pref-text">' + esc(prefParts.join(' · ')) + '</span>'
      + '<button type="button" class="link-inline" data-action="nav-tab" data-tab="settings">조건 바꾸기</button></div>'
      + '</section>';

    if (!state.postings.length) {
      html += emptyStateHTML(ICON.list, '아직 공고가 없어요', '데이터 파이프라인이 공고를 수집하면 여기에 맞춤 추천이 표시돼요.',
        '<button type="button" class="btn btn-primary" data-action="reload-data">' + ICON.refresh + '새로고침</button>');
      return html;
    }

    if (!recs.length) {
      html += emptyStateHTML(ICON.star, '조건에 맞는 진행 중 공고가 없어요',
        '선호 조건을 조금 넓히거나 전체 공고에서 직접 찾아보세요.',
        '<button type="button" class="btn btn-primary" data-action="nav-tab" data-tab="postings">전체 공고 보기</button>'
        + '<button type="button" class="btn btn-ghost" data-action="nav-tab" data-tab="settings">조건 바꾸기</button>');
      return html;
    }

    html += '<div class="result-bar"><span class="result-count">추천 공고 <b>' + recs.length + '</b>건</span>'
      + '<span class="result-hint">점수순 · 진행 중 공고만</span></div>'
      + '<div class="card-list">' + recs.map(function (r) {
        return renderPostingCard(r.p, { now: now, deadline: r.deadline, conflict: r.conflict, dist: r.dist, reasons: r.reasons });
      }).join('') + '</div>';

    return html;
  }

  /* ------------------------------------------------------------------ */
  /* 탭 2: 전체 공고                                                      */
  /* ------------------------------------------------------------------ */

  function renderPostingsTab() {
    if (state.postingsError) {
      return '<section class="section-head"><h1 class="page-title">전체 공고</h1></section>'
        + emptyStateHTML(ICON.alert, '공고 데이터를 불러오지 못했어요',
          '인터넷 연결을 확인한 뒤 다시 시도해 주세요.<br>' + (state.postingsError ? '오류: ' + esc(state.postingsError) : ''),
          '<button type="button" class="btn btn-primary" data-action="reload-data">' + ICON.refresh + '다시 불러오기</button>');
    }

    var f = state.ui.filters;
    var types = getTypeOptions();
    var dayOpts = getDayOptions();
    var levelOptions = getLevelOptions();

    var regionOpts = ['<option value="">전체</option>'].concat(REGIONS.map(function (r) {
      return '<option value="' + esc(r) + '"' + (f.region === r ? ' selected' : '') + '>' + esc(r) + '</option>';
    })).join('');

    var levelOpts = ['<option value="">전체</option>'].concat(levelOptions.map(function (l) {
      return '<option value="' + esc(l) + '"' + (f.level === l ? ' selected' : '') + '>' + esc(l) + '</option>';
    })).join('');

    var typeOpts = ['<option value="">전체</option>'].concat(types.map(function (t) {
      return '<option value="' + esc(t) + '"' + (f.type === t ? ' selected' : '') + '>' + esc(t) + '</option>';
    })).join('');

    var dayOptsHtml = ['<option value="">요일 전체</option>'].concat(dayOpts.map(function (d) {
      return '<option value="' + d + '"' + (String(f.day) === String(d) ? ' selected' : '') + '>' + esc(DAY_NAMES[d]) + '요일</option>';
    })).join('');

    var sortOpts = [
      ['deadline', '마감임박순'],
      ['latest', '최신순'],
      ['pay', '강사료 높은순'],
      ['distance', '가까운순']
    ].map(function (o) {
      return '<option value="' + o[0] + '"' + (f.sort === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
    }).join('');

    return '<section class="section-head"><h1 class="page-title">전체 공고</h1>'
      + '<p class="page-sub">공고 검색과 필터</p></section>'
      + '<section class="filter-card" aria-label="공고 검색·필터">'
      +   '<div class="search-box">' + ICON.search
      +     '<input type="search" id="qInput" value="' + esc(f.q) + '" placeholder="공고명·학교·과목·지역 검색" aria-label="공고 검색" autocomplete="off" enterkeyhint="search">'
      +     '<button type="button" class="search-clear' + (f.q ? ' show' : '') + '" id="searchClear" data-action="clear-search" aria-label="검색어 지우기">' + ICON.x + '</button>'
      +   '</div>'
      +   '<div class="filter-grid">'
      +     '<label class="field"><span class="field-label">지역</span><select class="input" data-filter="region" aria-label="지역 필터">' + regionOpts + '</select></label>'
      +     '<label class="field"><span class="field-label">학교급</span><select class="input" data-filter="level" aria-label="학교급 필터">' + levelOpts + '</select></label>'
      +     '<label class="field"><span class="field-label">모집 유형</span><select class="input" data-filter="type" aria-label="모집 유형 필터">' + typeOpts + '</select></label>'
      +   '</div>'
      +   '<div class="filter-grid two">'
      +     '<label class="field"><span class="field-label">요일</span><select class="input" data-filter="day" aria-label="요일 필터">' + dayOptsHtml + '</select></label>'
      +     '<label class="field"><span class="field-label">정렬</span><select class="input" data-filter="sort" aria-label="정렬">' + sortOpts + '</select></label>'
      +   '</div>'
      +   '<label class="switch-row"><input type="checkbox" class="switch-input" data-filter="includeHidden"' + (f.includeHidden ? ' checked' : '') + '>'
      +     '<span class="switch-ui" aria-hidden="true"></span><span>기간제교원 등 기본 숨김 포함</span></label>'
      + '</section>'
      + '<div class="result-bar"><span class="result-count" id="postingsCount"></span><span class="result-hint" id="postingsHint"></span></div>'
      + '<div id="postingsList" class="card-list"></div>';
  }

  function postingsEmptyHTML() {
    return emptyStateHTML(ICON.search, '조건에 맞는 공고가 없어요',
      '검색어를 줄이거나 필터를 ‘전체’로 바꿔 보세요.',
      '<button type="button" class="btn btn-ghost" data-action="reset-filters">필터 초기화</button>');
  }

  function updatePostingsResults() {
    var list = $('#postingsList');
    if (!list) return;
    var f = state.ui.filters;
    var items = filteredPostings();
    list.innerHTML = items.length
      ? items.map(function (p) { return renderPostingCard(p, { now: new Date() }); }).join('')
      : postingsEmptyHTML();

    var totalHidden = state.postings.filter(function (p) { return p.hiddenByDefault; }).length;
    var count = $('#postingsCount');
    if (count) count.innerHTML = '공고 <b>' + items.length + '</b>건 <span style="font-weight:600;color:var(--muted)">/ 전체 ' + state.postings.length + '건</span>';
    var hint = $('#postingsHint');
    if (hint) {
      hint.textContent = f.includeHidden
        ? '기본 숨김 ' + totalHidden + '건 포함'
        : (totalHidden ? '기본 숨김 ' + totalHidden + '건 제외' : '');
    }
    var clearBtn = $('#searchClear');
    if (clearBtn) clearBtn.classList.toggle('show', !!f.q);
  }

  var searchTimer = null;
  function onSearchInput(value) {
    state.ui.filters.q = value;
    if (searchTimer) clearTimeout(searchTimer);
    searchTimer = setTimeout(updatePostingsResults, 110);
    var clearBtn = $('#searchClear');
    if (clearBtn) clearBtn.classList.toggle('show', !!value);
  }

  /* ------------------------------------------------------------------ */
  /* 탭 3: 내 캘린더                                                      */
  /* ------------------------------------------------------------------ */

  function renderCalendarTab() {
    var evs = sortedEvents();
    var view = state.ui.calView;
    var showWeekend = state.settings.showWeekend || evs.some(function (e) { return e.day >= 6; });

    var html = '<section class="section-head"><h1 class="page-title">내 캘린더</h1>'
      + '<p class="page-sub">이번 주 수업 시간표</p></section>'
      + (state.postingsError ? errorBannerHTML('공고 데이터를 불러오지 못했어요.', state.postingsError) : '')
      + '<div class="cal-toolbar">'
      +   '<div class="seg" role="tablist" aria-label="보기 방식">'
      +     '<button type="button" class="seg-btn' + (view === 'grid' ? ' is-active' : '') + '" data-action="cal-view" data-view="grid" role="tab" aria-selected="' + (view === 'grid') + '">' + ICON.calendar + '시간표</button>'
      +     '<button type="button" class="seg-btn' + (view === 'list' ? ' is-active' : '') + '" data-action="cal-view" data-view="list" role="tab" aria-selected="' + (view === 'list') + '">' + ICON.list + '목록</button>'
      +   '</div>'
      +   '<label class="switch-inline"><input type="checkbox" class="switch-input" data-setting="showWeekend"' + (showWeekend ? ' checked' : '') + '><span class="switch-ui" aria-hidden="true"></span><span>토·일 포함</span></label>'
      + '</div>'
      + '<div class="cal-actions">'
      +   '<button type="button" class="btn btn-primary" data-action="add-event-open">' + ICON.plus + '일정 추가</button>'
      +   '<button type="button" class="btn btn-ghost" data-action="export-ics" title="캘린더 앱에 넣으면 홈화면 캘린더 위젯으로 바로 보여요">' + ICON.download + '캘린더·위젯 연동(.ics)</button>'
      + '</div>';

    if (!evs.length) {
      html += emptyStateHTML(ICON.calendar, '아직 등록한 수업이 없어요',
        '공고 상세에서 <b>+ 내 캘린더에 추가</b>로 바로 담거나,<br>아래 버튼으로 직접 추가해 보세요.',
        '<button type="button" class="btn btn-primary" data-action="nav-tab" data-tab="postings">전체 공고 보기</button>'
        + '<button type="button" class="btn btn-ghost" data-action="add-event-open">' + ICON.plus + '직접 추가</button>');
      return html;
    }

    html += '<div class="cal-legend">'
      + '<span class="legend-item"><span class="legend-dot am"></span>오전</span>'
      + '<span class="legend-item"><span class="legend-dot pm"></span>오후</span>'
      + '<span class="legend-item legend-today">수업 ' + evs.length + '개</span>'
      + '</div>';

    if (view === 'grid') html += renderTimetableHTML(evs, showWeekend);
    else html += renderCalendarListHTML(evs);

    html += '<p class="tt-foot-note">블록을 눌러 수정·삭제 · .ics는 캘린더 앱에서 가져오기</p>';
    return html;
  }

  function shortSchool(name) {
    var s = String(name || '').trim();
    if (!s) return '학교';
    s = s.replace(/^(서울특별시|서울|인천광역시|인천|경기도|경기)\s*/, '');
    s = s.replace(/초등학교$/, '초').replace(/중학교$/, '중').replace(/고등학교$/, '고').replace(/유치원$/, '유').replace(/학교$/, '교');
    return s || '학교';
  }

  function weekDayDates() {
    var t = kstInfo(new Date());
    var mondayUTC = t.dayUTC - (t.dow - 1) * 86400000;
    var map = {};
    for (var d = 1; d <= 7; d++) {
      var dt = new Date(mondayUTC + (d - 1) * 86400000);
      map[d] = { m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
    }
    return { map: map, todayDow: t.dow };
  }

  function renderTimetableHTML(evs, showWeekend) {
    var days = showWeekend ? [1, 2, 3, 4, 5, 6, 7] : [1, 2, 3, 4, 5];
    var visible = evs.filter(function (e) { return days.indexOf(e.day) !== -1; });
    var HOUR_H = 56;

    var minStart = 8 * 60;
    var maxEnd = 15 * 60;
    visible.forEach(function (e) {
      var s = parseTimeToMin(e.start), en = parseTimeToMin(e.end);
      if (s !== null) minStart = Math.min(minStart, s);
      if (en !== null) maxEnd = Math.max(maxEnd, en);
    });
    var minH = Math.max(6, Math.floor(minStart / 60));
    var maxH = Math.min(22, Math.max(minH + 3, Math.ceil(maxEnd / 60)));
    var hours = maxH - minH;
    var bodyH = hours * HOUR_H;

    var wk = weekDayDates();

    var head = '<div class="tt-head"><div class="tt-corner"></div>' + days.map(function (d) {
      var isToday = wk.todayDow === d;
      return '<div class="tt-day' + (isToday ? ' is-today' : '') + '">' + DAY_NAMES[d] + '<span>' + wk.map[d].d + '</span></div>';
    }).join('') + '</div>';

    var gutter = '<div class="tt-gutter">';
    for (var h = 0; h <= hours; h++) {
      var hour = minH + h;
      var cls = hour < 12 ? ' is-am' : (hour === 12 ? ' is-noon' : ' is-pm');
      gutter += '<div class="tt-hour' + cls + '" style="top:' + (h * HOUR_H) + 'px">' + pad2(hour) + ':00</div>';
    }
    gutter += '</div>';

    var cols = days.map(function (d) {
      var isToday = wk.todayDow === d;
      var dayEvents = visible.filter(function (e) { return e.day === d; });
      var blocks = dayEvents.map(function (e) {
        var s = parseTimeToMin(e.start), en = parseTimeToMin(e.end);
        if (s === null || en === null) return '';
        var top = ((s - minH * 60) / 60) * HOUR_H;
        var height = Math.max(28, ((en - s) / 60) * HOUR_H - 2);
        var am = s < 720;
        var ampm = am ? '오전' : '오후';
        var cls = 'tt-ev ' + (am ? 'am' : 'pm') + (height < 44 ? ' tiny' : '');
        var aria = DAY_FULL[d] + ' ' + ampm + ' ' + e.start + '부터 ' + e.end + '까지, ' + (e.school || '수업') + (e.subject ? ', ' + e.subject : '');
        return '<button type="button" class="' + cls + '" style="top:' + top.toFixed(1) + 'px;height:' + height.toFixed(1) + 'px" data-action="edit-event" data-id="' + esc(e.id) + '" aria-label="' + esc(aria) + '" title="' + esc(aria) + '">'
          + '<span class="tt-ev-time">' + esc(e.start) + '~' + esc(e.end) + '</span>'
          + '<span class="tt-ev-school">' + esc(shortSchool(e.school)) + '</span>'
          + (e.subject ? '<span class="tt-ev-subject">' + esc(e.subject) + '</span>' : '')
          + '</button>';
      }).join('');
      return '<div class="tt-col' + (isToday ? ' is-today' : '') + '">' + blocks + '</div>';
    }).join('');

    return '<div class="tt" style="--days:' + days.length + ';--hour-h:' + HOUR_H + 'px">'
      + head
      + '<div class="tt-body" style="height:' + bodyH + 'px">' + gutter + cols + '</div>'
      + '</div>';
  }

  function renderCalendarListHTML(evs) {
    var am = evs.filter(function (e) { return parseTimeToMin(e.start) !== null && parseTimeToMin(e.start) < 720; });
    var pm = evs.filter(function (e) { return parseTimeToMin(e.start) === null || parseTimeToMin(e.start) >= 720; });

    function section(list, kind) {
      if (!list.length) return '';
      var label = kind === 'am' ? '오전 수업' : '오후 수업';
      var desc = kind === 'am' ? '12시 전 · ' + list.length + '개' : '12시 이후 · ' + list.length + '개';
      return '<section class="ampm-section" aria-label="' + label + '">'
        + '<div class="ampm-head"><span class="ampm-label ' + kind + '"><span class="legend-dot ' + kind + '"></span>' + label + '</span><span class="ampm-desc">' + desc + '</span></div>'
        + '<div class="ev-list">' + list.map(function (e) {
          var ampm = ampmLabel(e.start);
          var sub = [e.subject, e.note].filter(Boolean).join(' · ');
          return '<button type="button" class="ev-row ' + kind + '" data-action="edit-event" data-id="' + esc(e.id) + '">'
            + '<span class="day-pill">' + esc(DAY_NAMES[e.day] || '?') + '</span>'
            + '<span class="ev-main"><span class="ev-school">' + esc(e.school || '학교 미입력') + '</span><span class="ev-sub">' + esc(sub || '과목 미입력') + '</span></span>'
            + '<span class="ev-time">' + esc(e.start) + ' ~ ' + esc(e.end) + '<small>' + ampm + '</small></span>'
            + '</button>';
        }).join('') + '</div>'
        + '</section>';
    }

    return section(am, 'am') + section(pm, 'pm');
  }

  /* ------------------------------------------------------------------ */
  /* 탭 4: 설정                                                          */
  /* ------------------------------------------------------------------ */

  function chipBtn(kind, value, active) {
    return '<button type="button" class="chip' + (active ? ' on' : '') + '" data-action="toggle-pref" data-kind="' + kind + '" data-value="' + esc(value) + '" aria-pressed="' + (active ? 'true' : 'false') + '">' + esc(value) + '</button>';
  }

  function renderSettingsTab() {
    var s = state.settings;
    var types = getTypeOptions();
    var levelOptions = getLevelOptions();

    var html = '<section class="section-head"><h1 class="page-title">설정</h1>'
      + '<p class="page-sub">앱 설정과 데이터</p></section>'
      + (state.postingsError ? errorBannerHTML('공고 데이터를 불러오지 못했어요.', state.postingsError) : '');

    /* 첫 화면 선택 */
    html += '<section class="settings-card" aria-labelledby="setStart">'
      + '<h2 class="set-title" id="setStart">' + ICON.home + '첫 화면 선택<span class="set-tag">다음 실행부터 적용</span></h2>'
      + '<p class="set-desc">앱을 열었을 때 가장 먼저 보여줄 화면이에요.</p>'
      + '<div class="radio-group" role="radiogroup" aria-label="첫 화면 선택">'
      +   '<label class="radio-card' + (s.startScreen === 'recommend' ? ' is-on' : '') + '"><input type="radio" name="startScreen" value="recommend"' + (s.startScreen === 'recommend' ? ' checked' : '') + ' data-start-screen><span class="radio-title">맞춤 공고</span><span class="radio-desc">조건에 맞는 추천 공고부터</span></label>'
      +   '<label class="radio-card' + (s.startScreen === 'calendar' ? ' is-on' : '') + '"><input type="radio" name="startScreen" value="calendar"' + (s.startScreen === 'calendar' ? ' checked' : '') + ' data-start-screen><span class="radio-title">내 캘린더</span><span class="radio-desc">주간 시간표부터 바로</span></label>'
      + '</div>'
      + '<p class="hint" id="startHint">현재: 다음 실행 시 ‘' + (s.startScreen === 'calendar' ? '내 캘린더' : '맞춤 공고') + '’ 화면으로 열립니다.</p>'
      + '</section>';

    /* 맞춤 추천 설정 */
    html += '<section class="settings-card" aria-labelledby="setPrefs">'
      + '<h2 class="set-title" id="setPrefs">' + ICON.sliders + '맞춤 추천 설정</h2>'
      + '<p class="set-desc">선택한 조건은 ‘맞춤 추천’ 점수와 정렬에 바로 반영돼요. 바꾸면 자동 저장됩니다.</p>'

      + '<div class="set-block"><span class="field-label">선호 지역</span><div class="chip-row">'
      + REGIONS.map(function (r) { return chipBtn('regions', r, s.regions.indexOf(r) !== -1); }).join('')
      + '</div></div>'

      + '<div class="set-block"><span class="field-label">선호 학교급</span><div class="chip-row">'
      + levelOptions.map(function (l) { return chipBtn('levels', l, s.levels.indexOf(l) !== -1); }).join('')
      + '</div></div>'

      + '<div class="set-block"><span class="field-label">선호 모집 유형</span><div class="chip-row">'
      + types.map(function (t) { return chipBtn('types', t, s.types.indexOf(t) !== -1); }).join('')
      + '</div></div>'

      + '<div class="set-block"><label class="field-label" for="kwInput">관심 과목·키워드</label>'
      +   '<div class="kw-add-row"><input type="text" class="input" id="kwInput" placeholder="예: 수학, 영어, 돌봄, 피아노 (쉼표로 구분)" autocomplete="off">'
      +   '<button type="button" class="btn btn-ghost" data-action="kw-add">추가</button></div>'
      +   '<div class="kw-chips" id="kwChips">' + kwChipsHTML() + '</div>'
      + '</div>'

      + '<div class="set-block"><label class="field-label" for="schoolSearch">기준 위치 (집 또는 기준 학교)</label>'
      +   '<div class="search-box">' + ICON.search
      +     '<input type="text" id="schoolSearch" value="' + esc(state.ui.schoolQuery) + '" placeholder="학교 이름·지역으로 검색 (예: 연희초, 마포구)" autocomplete="off">'
      +   '</div>'
      +   '<div class="school-results" id="schoolResults"></div>'
      +   '<div id="baseLocBox" class="base-box" style="margin-top:8px">' + baseLocBoxHTML() + '</div>'
      +   '<details class="manual-details"><summary>좌표 직접 입력 (위도·경도)</summary>'
      +     '<div class="manual-grid">'
      +       '<label class="field"><span class="field-label">이름</span><input type="text" class="input" id="baseManName" placeholder="예: 우리 집" value="' + esc(s.baseLocation ? s.baseLocation.label : '') + '"></label>'
      +       '<label class="field"><span class="field-label">위도 (lat)</span><input type="text" class="input" id="baseManLat" inputmode="decimal" placeholder="37.5665" value="' + esc(s.baseLocation ? s.baseLocation.lat : '') + '"></label>'
      +       '<label class="field"><span class="field-label">경도 (lng)</span><input type="text" class="input" id="baseManLng" inputmode="decimal" placeholder="126.9780" value="' + esc(s.baseLocation ? s.baseLocation.lng : '') + '"></label>'
      +     '</div>'
      +     '<button type="button" class="btn btn-ghost btn-sm" data-action="save-manual-base">좌표로 기준 위치 저장</button>'
      +   '</details>'
      + '</div>'

      + '<div class="set-block inline-2">'
      +   '<label class="field"><span class="field-label">이동 시간 버퍼 (분)</span><input type="number" class="input" id="travelBuffer" data-setting="travelBuffer" inputmode="numeric" min="0" max="180" step="5" value="' + esc(s.travelBuffer) + '"></label>'
      +   '<label class="field"><span class="field-label">최대 거리 (km, 선택)</span><input type="number" class="input" id="maxDistanceKm" data-setting="maxDistanceKm" inputmode="decimal" min="0" step="1" placeholder="제한 없음" value="' + esc(s.maxDistanceKm !== null && s.maxDistanceKm !== undefined ? s.maxDistanceKm : '') + '"></label>'
      + '</div>'
      + '<p class="hint">이동 시간 버퍼는 수업 사이 이동 시간을 고려해 ‘시간 겹침’을 판정하는 기준이에요. (기본 15분)</p>'
      + '</section>';

    /* 데이터 상태 */
    html += '<section class="settings-card" aria-labelledby="setData">'
      + '<h2 class="set-title" id="setData">' + ICON.database + '데이터 상태 요약'
      + (state.meta && state.meta.sample ? '<span class="set-tag">샘플 데이터</span>' : '')
      + '</h2>'
      + '<p class="set-desc">공고 데이터 파이프라인이 마지막으로 갱신한 현황이에요.</p>'
      + renderDataStatusHTML()
      + '</section>';

    /* 백업 / 초기화 */
    html += '<section class="settings-card" aria-labelledby="setBackup">'
      + '<h2 class="set-title" id="setBackup">' + ICON.save + '일정 백업 · 초기화</h2>'
      + '<p class="set-desc">내 캘린더 일정(' + state.events.length + '개)과 설정을 JSON 파일로 백업하거나 복원할 수 있어요.</p>'
      + '<div class="backup-row">'
      +   '<button type="button" class="btn btn-ghost" data-action="export-json">' + ICON.download + 'JSON 내보내기</button>'
      +   '<button type="button" class="btn btn-ghost" data-action="import-json">' + ICON.upload + 'JSON 가져오기</button>'
      + '</div>'
      + '<input type="file" id="importFile" class="file-input-hidden" accept="application/json,.json" aria-label="백업 파일 선택">'
      + '<div class="btn-row" style="margin-top:8px">'
      +   '<button type="button" class="btn btn-danger" data-action="reset-events">' + ICON.trash + '일정 초기화</button>'
      +   '<button type="button" class="btn btn-ghost" data-action="reset-settings">설정 기본값으로</button>'
      + '</div>'
      + '</section>';

    html += '<p class="settings-foot"><b>일당백</b> · 수업모아, 일당백하자! — 방과후 강사 보드 v1.1.0 · 오프라인 지원 PWA<br>데이터: ./data/postings.json · schools.json · meta.json</p>';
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
      return '<div class="base-empty">기준 위치를 정하면 공고마다 직선거리(km)를 계산하고 ‘가까운순’ 정렬에 써요. 정하지 않으면 같은 요일 내 수업 중 가장 가까운 곳을 기준으로 계산해요.</div>';
    }
    return '<div class="base-current">'
      + ICON.pin
      + '<span class="base-name">' + esc(b.label) + '</span>'
      + '<button type="button" class="btn btn-ghost btn-sm" data-action="clear-base">해제</button>'
      + '<span class="base-addr">' + esc(b.address || '') + ' · <span class="base-coords">' + Number(b.lat).toFixed(4) + ', ' + Number(b.lng).toFixed(4) + '</span></span>'
      + '</div>';
  }

  function renderSchoolResults() {
    var box = $('#schoolResults');
    if (!box) return;
    var q = (state.ui.schoolQuery || '').trim().toLowerCase();
    if (!q) { box.innerHTML = ''; return; }
    if (!state.schools.length) {
      box.innerHTML = '<div class="fallback-box">학교 목록(schools.json)을 불러오지 못해 검색할 수 없어요. 아래 ‘좌표 직접 입력’을 이용해 주세요.</div>';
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

  function renderDataStatusHTML() {
    var m = state.meta;
    if (!m) {
      return '<div class="fallback-box">데이터 상태 정보(meta.json)를 불러오지 못했어요.<br>공고·캘린더 기능은 그대로 사용할 수 있습니다.'
        + (state.metaError ? '<br><span style="color:#b91c1c">(' + esc(state.metaError) + ')</span>' : '') + '</div>';
    }
    var total = isFiniteNum(m.totalPostings) ? m.totalPostings : state.postings.length;
    var parsed = isFiniteNum(m.detailParsed) ? m.detailParsed : 0;
    var pct = total > 0 ? Math.round((parsed / total) * 100) : 0;

    var html = '<div class="stat-grid">'
      + '<div class="stat-tile accent"><div class="num">' + esc(fmtNum(total)) + '건</div><div class="lbl">전체 공고</div></div>'
      + '<div class="stat-tile accent"><div class="num">' + esc(fmtNum(parsed)) + '건 <span style="font-size:12px;color:var(--muted)">(' + pct + '%)</span></div><div class="lbl">상세 파싱 완료</div></div>'
      + '<div class="stat-tile"><div class="num">' + esc(fmtNum(state.postings.length)) + '건</div><div class="lbl">이 화면에 불러온 공고</div></div>'
      + '<div class="stat-tile"><div class="num" style="font-size:14px;line-height:1.4">' + esc(fmtDateTime(m.generatedAt) || '—') + '</div><div class="lbl">데이터 생성 시각 (KST)</div></div>'
      + '</div>';

    /* 지역별 */
    var byRegion = (m.byRegion && typeof m.byRegion === 'object') ? m.byRegion : null;
    if (byRegion && Object.keys(byRegion).length) {
      var regionKeys = REGIONS.filter(function (r) { return Object.prototype.hasOwnProperty.call(byRegion, r); })
        .concat(Object.keys(byRegion).filter(function (r) { return REGIONS.indexOf(r) === -1; }));
      var maxV = 1;
      regionKeys.forEach(function (k) { maxV = Math.max(maxV, Number(byRegion[k]) || 0); });
      html += '<div class="set-block"><span class="field-label">지역별 공고</span>'
        + regionKeys.map(function (k) {
          var v = Number(byRegion[k]) || 0;
          return '<div class="bar-row"><span class="bar-label">' + esc(k) + '</span>'
            + '<span class="bar-track"><span class="bar-fill' + (v === 0 ? ' zero' : '') + '" style="width:' + Math.round((v / maxV) * 100) + '%"></span></span>'
            + '<span class="bar-val">' + esc(fmtNum(v)) + '</span></div>';
        }).join('') + '</div>';
    }

    /* 유형별 */
    var byType = (m.byType && typeof m.byType === 'object') ? m.byType : null;
    if (byType && Object.keys(byType).length) {
      html += '<div class="set-block"><span class="field-label">모집 유형별 공고</span><div class="type-grid">'
        + Object.keys(byType).map(function (k) {
          var v = Number(byType[k]) || 0;
          return '<span class="type-item' + (v === 0 ? ' zero' : '') + '">' + esc(k) + ' <b>' + esc(fmtNum(v)) + '</b></span>';
        }).join('') + '</div></div>';
    }

    /* 시간표 신뢰도 */
    var byConf = (m.byScheduleConfidence && typeof m.byScheduleConfidence === 'object') ? m.byScheduleConfidence : null;
    if (byConf) {
      html += '<div class="set-block"><span class="field-label">시간표 파싱 신뢰도</span><div class="conf-row">'
        + ['high', 'medium', 'low', 'none'].map(function (k) {
          return '<span class="conf-badge conf-' + k + '">' + esc(CONF_LABEL[k]) + ' ' + esc(fmtNum(Number(byConf[k]) || 0)) + '</span>';
        }).join('') + '</div></div>';
    }

    /* 소스 상태 */
    var sources = Array.isArray(m.sources) ? m.sources : [];
    if (sources.length) {
      html += '<div class="set-block"><span class="field-label">수집 소스 상태</span><div class="source-list">'
        + sources.map(function (src) {
          if (!src) return '';
          var enabled = Number(src.enabled) === 1;
          return '<div class="source-item">'
            + '<div class="item-top"><span class="item-name">' + esc(src.name || src.code || '소스') + '</span>'
            + '<span class="pill ' + (enabled ? 'pill-ok' : 'pill-off') + '">' + (enabled ? '활성' : '비활성') + '</span></div>'
            + '<div class="item-meta">' + esc(src.code || '') + (src.kind ? ' · ' + esc(src.kind) : '') + ' · 마지막 성공: ' + esc(fmtDateTime(src.last_ok_at) || '없음') + '</div>'
            + (src.disabled_reason ? '<div class="item-err">비활성 사유: ' + esc(src.disabled_reason) + '</div>' : '')
            + '</div>';
        }).join('') + '</div></div>';
    }

    /* 최근 실행 */
    var runs = Array.isArray(m.recentRuns) ? m.recentRuns : [];
    html += '<div class="set-block"><span class="field-label">최근 수집 실행</span>';
    if (!runs.length) {
      html += '<div class="fallback-box">최근 실행 기록이 없습니다.</div>';
    } else {
      html += '<div class="run-list">' + runs.slice(0, 8).map(function (r) {
        if (!r) return '';
        var ok = String(r.status || '').toLowerCase() === 'ok' || String(r.status || '').toLowerCase() === 'success';
        return '<div class="run-item">'
          + '<div class="item-top"><span class="item-name">' + esc(r.source_code || '—') + '</span>'
          + '<span class="pill ' + (ok ? 'pill-ok' : 'pill-err') + '">' + esc(r.status || '—') + '</span></div>'
          + '<div class="item-meta">수집 ' + esc(fmtNum(Number(r.items_seen) || 0)) + ' · 신규 ' + esc(fmtNum(Number(r.items_new) || 0))
          + ' · 갱신 ' + esc(fmtNum(Number(r.items_updated) || 0)) + ' · 실패 ' + esc(fmtNum(Number(r.items_failed) || 0))
          + ' · ' + esc(fmtDateTime(r.finished_at) || '—') + '</div>'
          + (r.error_message ? '<div class="item-err">' + esc(r.error_message) + '</div>' : '')
          + '</div>';
      }).join('') + '</div>';
    }
    html += '</div>';

    return html;
  }

  /* ------------------------------------------------------------------ */
  /* 상세 시트 (포스팅 상세 + 내 캘린더에 추가)                            */
  /* ------------------------------------------------------------------ */

  function conflictBannerHTML(cs) {
    var buf = state.settings.travelBuffer;
    if (cs.state === 'conflict') {
      var items = cs.conflicts.slice(0, 2).map(function (c) {
        return esc(DAY_NAMES[c.schedule.day]) + '요일 ' + esc(c.schedule.start) + '~' + esc(c.schedule.end)
          + ' ↔ ' + esc(c.event.school || '내 수업') + ' (' + esc(DAY_NAMES[c.event.day]) + ' ' + esc(c.event.start) + '~' + esc(c.event.end) + ')';
      }).join('<br>');
      var more = cs.conflicts.length > 2 ? '<span class="b-sub">외 ' + (cs.conflicts.length - 2) + '건 더 겹쳐요</span>' : '';
      return '<div class="detail-banner conflict">' + ICON.alert + '<div><strong>시간 겹침 — 내 캘린더와 ' + cs.conflicts.length + '건 겹쳐요</strong>'
        + items + more + '<span class="b-sub">이동 시간 ' + esc(buf) + '분을 포함한 판정이에요.</span></div></div>';
    }
    if (cs.state === 'free') {
      return '<div class="detail-banner free">' + ICON.checkCircle + '<div><strong>내 캘린더와 시간 겹침 없음</strong>'
        + '<span class="b-sub">‘내 캘린더’의 수업과 이동 시간 ' + esc(buf) + '분을 포함해 비교했어요.</span></div></div>';
    }
    return '<div class="detail-banner unknown">' + ICON.alert + '<div><strong>요일 확인 필요</strong>'
      + '<span class="b-sub">공고에 요일 정보가 없어 겹침을 확인하지 못했어요. 원문에서 시간표를 확인해 주세요.</span></div></div>';
  }

  function renderDetailInfo(p) {
    var now = new Date();
    var dl = deadlineInfo(p, now);
    var cs = postingConflictState(p);
    var dist = distanceInfo(p);
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
    var urlOk = safeHttpUrl(p.url);
    var phoneRaw = (p.phone === null || p.phone === undefined) ? '' : String(p.phone).trim();
    var phoneDigits = phoneRaw.replace(/[^\d+]/g, '');
    var phoneHref = (/^[0-9+\-().\s]+$/.test(phoneRaw) && phoneDigits.replace(/\D/g, '').length >= 7) ? 'tel:' + phoneDigits : '';
    var emailOk = typeof p.email === 'string' && /^[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(p.email.trim());

    var html = '<div class="detail-kicker"><div class="tag-row">' + tagRowHTML(p) + '</div>'
      + '<span class="ddl ddl-' + dl.status + '">' + esc(dl.short) + '</span></div>'
      + '<h2 class="detail-title" id="detailTitle">' + esc(p.title || '(제목 없음)') + '</h2>'
      + '<div class="detail-school-line">' + ICON.school + '<span>' + esc(p.school || p.schoolRaw || '학교명 미상') + '</span>'
      + (p.headcount ? '<span class="tag">모집 ' + esc(p.headcount) + '명</span>' : '')
      + (p.detailParsed === false ? '<span class="tag" style="background:var(--warn-soft);border-color:var(--warn-line);color:var(--warn)">상세 미파싱</span>' : '')
      + '</div>';

    html += conflictBannerHTML(cs);

    /* 핵심 정보 */
    var workPeriod = (p.workStart || p.workEnd)
      ? (esc(p.workStart || '?') + ' ~ ' + esc(p.workEnd || '?'))
      : '미기재';
    var distText = dist
      ? ('직선 약 ' + fmtKm(dist.km) + '<span class="sub">기준: ' + esc(dist.ref) + '</span>')
      : '기준 위치 미설정<span class="sub">설정에서 기준 위치(집·학교)를 정하면 거리를 계산해요</span>';

    html += '<div class="info-grid">'
      + '<div class="info-row"><span class="info-label">마감</span><span class="info-value strong">' + esc(deadlineFullText(p)) + '</span></div>'
      + '<div class="info-row"><span class="info-label">강사료</span><span class="info-value strong">' + esc(payText(p)) + '</span></div>'
      + '<div class="info-row"><span class="info-label">근무기간</span><span class="info-value">' + workPeriod + '</span></div>'
      + '<div class="info-row"><span class="info-label">모집분야</span><span class="info-value">' + esc(p.jobField || '미기재') + '</span></div>'
      + '<div class="info-row"><span class="info-label">과목</span><span class="info-value">' + esc(p.subject || '미기재')
      + (p.subjectGroupName ? '<span class="sub">과목군: ' + esc(p.subjectGroupName) + '</span>' : '') + '</span></div>'
      + '<div class="info-row"><span class="info-label">지역</span><span class="info-value">' + esc([p.sido, p.sgg].filter(Boolean).join(' ') || '미기재') + '</span></div>'
      + '<div class="info-row"><span class="info-label">주소</span><span class="info-value">' + esc(p.address || '미기재') + '</span></div>'
      + '<div class="info-row"><span class="info-label">거리</span><span class="info-value">' + distText + '</span></div>'
      + '<div class="info-row"><span class="info-label">접수 시작</span><span class="info-value">' + esc(fmtDateTime(p.receiptStart) || '미기재') + '</span></div>'
      + '</div>';

    /* 시간표 */
    var schedHTML = '';
    if (scheds.length) {
      schedHTML = '<div class="sched-list">' + scheds.map(function (s) {
        if (!s) return '';
        var dayKnown = schedHasDay(s);
        var timeKnown = schedHasTime(s);
        var ampm = timeKnown ? ampmOf(s.start) : null;
        var cls = timeKnown ? ampm : 'unknown';
        var dayTxt = dayKnown ? DAY_NAMES[Number(s.day)] + '요일' : '요일 확인 필요';
        var timeTxt = timeKnown ? (s.start + ' ~ ' + s.end) : '시간 확인 필요';
        return '<div class="sched-item ' + cls + '">'
          + '<span class="s-day">' + esc(dayTxt) + '</span>'
          + '<span class="s-time' + (timeKnown ? '' : ' is-unknown') + '">' + esc(timeTxt) + '</span>'
          + (timeKnown ? '<span class="ampm-badge ' + ampm + '">' + (ampm === 'am' ? '오전' : '오후') + '</span>' : '')
          + '<span class="conf-badge conf-' + esc(s.confidence || 'none') + '">신뢰 ' + esc(CONF_LABEL[s.confidence] || '—') + '</span>'
          + (s.note ? '<span class="s-note">' + esc(s.note) + '</span>' : '')
          + '</div>';
      }).join('') + '</div>';
    } else {
      schedHTML = '<div class="sched-empty">공고에 시간표 정보가 없어요. 원문 공고에서 수업 시간을 확인해 주세요.</div>';
    }

    html += '<div class="block"><h3 class="block-title"><span class="grow">수업 시간표</span>'
      + '<span class="conf-badge conf-' + esc(p.scheduleConfidence || 'none') + '">신뢰도 ' + esc(CONF_LABEL[p.scheduleConfidence] || '없음') + '</span></h3>'
      + schedHTML + '</div>';

    /* 제출서류 */
    html += '<div class="block"><h3 class="block-title">제출서류</h3>'
      + (p.docs ? '<div class="docs-box">' + textWithBreaks(p.docs) + '</div>' : '<div class="docs-box" style="color:var(--muted)">미기재</div>')
      + '</div>';

    /* 공고 요약 */
    if (p.descExcerpt) {
      html += '<div class="block"><h3 class="block-title">공고 요약</h3><div class="desc-box">' + esc(p.descExcerpt) + '</div></div>';
    }

    /* 연락처 */
    if (phoneHref || emailOk) {
      html += '<div class="block"><h3 class="block-title">문의</h3><div class="contact-row">'
        + (phoneHref ? '<a class="contact-link" href="' + esc(phoneHref) + '">' + ICON.phone + esc(p.phone) + '</a>' : '')
        + (emailOk ? '<a class="contact-link" href="mailto:' + esc(p.email.trim()) + '">' + ICON.mail + esc(p.email.trim()) + '</a>' : '')
        + '</div></div>';
    }

    /* 원문 링크 */
    html += '<div class="block">'
      + (urlOk
        ? '<a class="link-btn btn-block" href="' + esc(urlOk) + '" target="_blank" rel="noopener noreferrer">' + ICON.external + '원문 공고에서 확인하기</a>'
        : '<div class="fallback-box">원문 공고 주소가 없어요.</div>')
      + '</div>';

    /* 학교알리미 지표 (schools.json 9개 필드) */
    html += renderSchoolMetricsCard(p);

    return html;
  }

  function renderSchoolMetricsCard(p) {
    var info = schoolMetrics(p);
    var sc = info.school;
    var sampleTag = (state.meta && state.meta.sample) ? ' · 샘플 데이터' : '';

    if (!info.hasMetrics) {
      return '<div class="block"><div class="school-info-card">'
        + '<div class="school-info-head"><span class="school-info-name">학교알리미 지표</span>'
        + (p.schoolId ? '<span class="school-info-id">' + esc(p.schoolId) + '</span>' : '')
        + '</div>'
        + '<div class="school-info-slot">' + ICON.info + '학교알리미 지표 수집 중 / 미연동</div>'
        + '<div class="school-info-sub">' + esc(p.school || p.schoolRaw || '학교') + '의 전교생 수·방과후 참여율 등 지표가 수집되면 여기에 표시돼요.</div>'
        + '</div></div>';
    }

    var caption = (info.year !== null ? esc(info.year) + '년 공시' : '공시연도 미상') + sampleTag;
    var grid = info.items.map(function (it) {
      return '<div class="metric' + (it.hl ? ' hl' : '') + '">'
        + '<span class="metric-label">' + esc(it.label) + '</span>'
        + '<span class="metric-value">' + esc(it.display) + '<small>' + esc(it.unit) + '</small></span>'
        + '</div>';
    }).join('');

    return '<div class="block"><div class="school-info-card">'
      + '<div class="school-info-head"><span class="school-info-name">학교알리미 지표</span>'
      + '<span class="school-info-id">' + (p.schoolId ? esc(p.schoolId) + ' · ' : '') + caption + '</span></div>'
      + '<div class="metric-grid">' + grid + '</div>'
      + '<div class="school-info-sub">출처: 학교알리미 공시자료' + (sc && sc.name ? ' · ' + esc(sc.name) : '') + '</div>'
      + '</div></div>';
  }

  function detailDraftFromPosting(p, idx) {
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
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
      school: p.school || p.schoolRaw || '',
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
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
    var presetHTML = '';
    if (scheds.length) {
      presetHTML = '<div class="preset-block"><span class="field-label" style="display:block;margin-bottom:2px">공고에 나온 시간표에서 선택</span>'
        + '<div class="preset-list">' + scheds.map(function (s, i) {
          if (!s) return '';
          var dayKnown = schedHasDay(s);
          var timeKnown = schedHasTime(s);
          var label = (dayKnown ? DAY_NAMES[Number(s.day)] + '요일' : '요일 확인 필요')
            + ' · ' + (timeKnown ? (s.start + '~' + s.end) : '시간 확인 필요');
          return '<button type="button" class="chip small' + (i === d.preset ? ' on' : '') + '" data-action="detail-preset" data-idx="' + i + '">' + esc(label) + '</button>';
        }).join('') + '</div></div>';
    }
    return '<div class="add-form">'
      + '<h2 class="sheet-title" id="detailAddTitle">내 캘린더에 추가</h2>'
      + '<p class="add-target">' + esc(p.school || p.schoolRaw || '학교') + ' · ' + esc(p.title || '') + '</p>'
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
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="detailTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">공고 상세</span><button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">' + renderDetailInfo(p) + '</div>'
      + '<div class="sheet-foot"><button type="button" class="btn btn-primary btn-block" data-action="detail-add-open">' + ICON.plus + '내 캘린더에 추가</button></div>'
      + '</div>';
  }

  /* ------------------------------------------------------------------ */
  /* 일정 추가/수정 시트                                                   */
  /* ------------------------------------------------------------------ */

  function renderEventFormModal() {
    var f = state.ui.eventForm;
    if (!f) return '';
    var editing = !!f.id;
    return '<div class="modal-backdrop" data-action="close-modal"></div>'
      + '<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="efTitle">'
      + '<div class="sheet-head"><span class="grabber"></span><span class="sheet-kicker">' + (editing ? '수업 수정' : '수업 추가') + '</span><button type="button" class="icon-btn" data-action="close-modal" aria-label="닫기">' + ICON.x + '</button></div>'
      + '<div class="sheet-body">'
      +   '<h2 class="sheet-title" id="efTitle">' + (editing ? '수업 수정' : '새 수업 추가') + '</h2>'
      +   '<p class="add-target">요일과 시간을 입력하면 오전(12시 전)/오후(12시 이후)가 자동으로 구분돼요.</p>'
      +   '<div id="eventFormBody">' + eventFormFieldsHTML('ef', f) + '</div>'
      +   '<div class="form-actions">'
      +     (editing ? '<button type="button" class="btn btn-danger" data-action="event-delete">' + ICON.trash + '삭제</button>' : '')
      +     '<button type="button" class="btn btn-ghost" data-action="close-modal">취소</button>'
      +     '<button type="button" class="btn btn-primary" data-action="event-save">' + (editing ? '저장' : '추가') + '</button>'
      +   '</div>'
      +   (editing ? '' : '<p class="hint">같은 요일·시간에 수업이 겹치면 저장 전에 경고를 띄워요. (이동 버퍼 ' + esc(state.settings.travelBuffer) + '분 포함)</p>')
      + '</div>'
      + '</div>';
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

  function renderModal() {
    var root = $('#modalRoot');
    if (!root) return;
    var html = '';
    if (state.ui.confirm) html = renderConfirmModal();
    else if (state.ui.eventForm) html = renderEventFormModal();
    else if (state.ui.detailId) html = renderDetailModal();
    root.innerHTML = html;
    var open = !!html;
    root.setAttribute('aria-hidden', open ? 'false' : 'true');
    document.body.classList.toggle('modal-open', open);
  }

  /* ------------------------------------------------------------------ */
  /* 전체 렌더                                                            */
  /* ------------------------------------------------------------------ */

  function renderAppbar() {
    var stamp = $('#dataStamp');
    if (!stamp) return;
    if (state.loading) { stamp.textContent = '데이터 불러오는 중…'; return; }
    if (state.postingsError) { stamp.textContent = '데이터를 불러오지 못했어요'; return; }
    if (state.meta && state.meta.generatedAt) {
      var k = kstInfo(toDate(state.meta.generatedAt) || new Date());
      stamp.textContent = (state.meta.sample ? '샘플 데이터 · ' : '업데이트 ') + pad2(k.m) + '/' + pad2(k.d) + ' ' + pad2(k.hh) + ':' + pad2(k.mm);
      return;
    }
    stamp.textContent = state.postings.length + '건 불러옴';
  }

  function renderTabbar() {
    var root = $('#tabbar');
    if (!root) return;
    root.innerHTML = TABS.map(function (t) {
      var active = state.tab === t.id;
      var badge = '';
      if (t.id === 'calendar' && state.events.length) badge = '<span class="tab-badge">' + state.events.length + '</span>';
      return '<button type="button" class="tab' + (active ? ' is-active' : '') + '" data-action="nav-tab" data-tab="' + t.id + '"' + (active ? ' aria-current="page"' : '') + '>'
        + t.icon + badge + '<span class="tab-label">' + t.label + '</span></button>';
    }).join('');
  }

  function renderView() {
    var view = $('#view');
    if (!view) return;

    if (state.loading && !state.loaded && !state.postings.length && !state.postingsError) {
      view.innerHTML = '<div class="boot"><div class="sk sk-title"></div><div class="sk sk-card"></div><div class="sk sk-card"></div></div>';
      return;
    }

    if (state.tab === 'recommend') view.innerHTML = renderRecommend();
    else if (state.tab === 'postings') {
      view.innerHTML = renderPostingsTab();
      if (!state.postingsError) updatePostingsResults();
    }
    else if (state.tab === 'calendar') view.innerHTML = renderCalendarTab();
    else view.innerHTML = renderSettingsTab();
  }

  function render() {
    renderAppbar();
    renderView();
    renderTabbar();
    renderModal();
  }

  function switchTab(tab) {
    if (['recommend', 'postings', 'calendar', 'settings'].indexOf(tab) === -1) return;
    state.tab = tab;
    state.ui.detailId = null;
    state.ui.detailAdd = false;
    state.ui.detailDraft = null;
    state.ui.eventForm = null;
    state.ui.confirm = null;
    render();
    try { window.scrollTo(0, 0); } catch (e) {}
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
      note: g('note')
    };
  }

  function validateEventDraft(d) {
    if (!d.day) return '요일을 선택해 주세요.';
    if (parseTimeToMin(d.start) === null || parseTimeToMin(d.end) === null) return '시작·종료 시간을 입력해 주세요.';
    if (parseTimeToMin(d.end) <= parseTimeToMin(d.start)) return '종료 시간은 시작 시간보다 늦어야 해요.';
    if (!String(d.school || '').trim()) return '학교명을 입력해 주세요.';
    return null;
  }

  function updateAmpmPreview(prefix, d) {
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
    box.textContent = (am ? '오전 수업' : '오후 수업') + ' · ' + d.start + ' ~ ' + d.end + (am && e > 720 ? ' (12시 이후 종료)' : '');
  }

  function updateOverlapWarn(prefix, d, excludeId) {
    var box = document.getElementById(prefix + '-overlap');
    if (!box) return;
    if (!d.day || parseTimeToMin(d.start) === null || parseTimeToMin(d.end) === null || parseTimeToMin(d.end) <= parseTimeToMin(d.start)) {
      box.hidden = true;
      return;
    }
    var buf = state.settings.travelBuffer;
    var hits = findConflicts([{ day: Number(d.day), start: d.start, end: d.end }], state.events, buf, excludeId);
    if (!hits.length) { box.hidden = true; return; }
    var ev = hits[0].event;
    var extra = hits.length > 1 ? ' 외 ' + (hits.length - 1) + '건' : '';
    box.hidden = false;
    box.innerHTML = ICON.alert + '<span>시간 겹침: ' + esc(DAY_NAMES[ev.day]) + '요일 ' + esc(ev.start) + '~' + esc(ev.end)
      + ' <b>' + esc(ev.school || '내 수업') + '</b>' + extra + ' 수업과 겹쳐요. (이동 ' + esc(buf) + '분 포함)</span>';
  }

  function syncFormStateFromDom(prefix) {
    var d = readEventFormDom(prefix);
    if (prefix === 'ef' && state.ui.eventForm) {
      state.ui.eventForm.day = d.day;
      state.ui.eventForm.start = d.start;
      state.ui.eventForm.end = d.end;
      state.ui.eventForm.school = d.school;
      state.ui.eventForm.subject = d.subject;
      state.ui.eventForm.note = d.note;
    }
    if (prefix === 'df' && state.ui.detailDraft) {
      state.ui.detailDraft.day = d.day;
      state.ui.detailDraft.start = d.start;
      state.ui.detailDraft.end = d.end;
      state.ui.detailDraft.school = d.school;
      state.ui.detailDraft.subject = d.subject;
      state.ui.detailDraft.note = d.note;
    }
    updateAmpmPreview(prefix, d);
    var excludeId = (prefix === 'ef' && state.ui.eventForm) ? state.ui.eventForm.id : null;
    updateOverlapWarn(prefix, d, excludeId);
  }

  /* ------------------------------------------------------------------ */
  /* 동작: 상세 / 캘린더                                                   */
  /* ------------------------------------------------------------------ */

  function openDetail(id) {
    if (!getPosting(id)) return;
    state.ui.detailId = id;
    state.ui.detailAdd = false;
    state.ui.detailDraft = null;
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
    var scheds = Array.isArray(p.schedules) ? p.schedules : [];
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
    var hits = findConflicts([{ day: day, start: d.start, end: d.end }], state.events, state.settings.travelBuffer, null);
    state.events.push({
      id: newId('ev'),
      day: day,
      start: d.start,
      end: d.end,
      school: d.school.trim(),
      subject: d.subject.trim(),
      note: d.note.trim(),
      postingId: p.id,
      lat: isFiniteNum(p.lat) ? p.lat : null,
      lng: isFiniteNum(p.lng) ? p.lng : null,
      createdAt: new Date().toISOString()
    });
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
    state.ui.eventForm = {
      id: null, postingId: null, day: '', start: '09:00', end: '10:00',
      school: '', subject: '', note: '', lat: null, lng: null
    };
    renderModal();
    updateAmpmPreview('ef', state.ui.eventForm);
  }

  function openEventFormForEdit(id) {
    var ev = getEvent(id);
    if (!ev) return;
    state.ui.detailId = null;
    state.ui.eventForm = {
      id: ev.id, postingId: ev.postingId || null, day: String(ev.day), start: ev.start, end: ev.end,
      school: ev.school, subject: ev.subject, note: ev.note, lat: ev.lat, lng: ev.lng
    };
    renderModal();
    syncFormStateFromDom('ef');
  }

  function onEventSave() {
    var f = state.ui.eventForm;
    if (!f) return;
    var d = readEventFormDom('ef');
    var err = validateEventDraft(d);
    var errBox = $('#ef-error');
    if (err) {
      if (errBox) { errBox.hidden = false; errBox.textContent = err; }
      return;
    }
    var day = Number(d.day);
    var hits = findConflicts([{ day: day, start: d.start, end: d.end }], state.events, state.settings.travelBuffer, f.id);
    if (f.id) {
      var ev = getEvent(f.id);
      if (ev) {
        ev.day = day; ev.start = d.start; ev.end = d.end;
        ev.school = d.school.trim(); ev.subject = d.subject.trim(); ev.note = d.note.trim();
      }
      toast(hits.length ? '수업을 수정했어요 — 시간 겹침이 있어요' : '수업을 수정했어요', hits.length ? 'warn' : 'ok');
    } else {
      state.events.push({
        id: newId('ev'), day: day, start: d.start, end: d.end,
        school: d.school.trim(), subject: d.subject.trim(), note: d.note.trim(),
        postingId: f.postingId || null, lat: f.lat, lng: f.lng, createdAt: new Date().toISOString()
      });
      toast(hits.length ? '수업을 추가했어요 — 시간 겹침이 있어요' : '수업을 추가했어요', hits.length ? 'warn' : 'ok');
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
    state.ui.confirm = {
      title: '수업 삭제',
      message: DAY_NAMES[ev.day] + '요일 ' + ev.start + '~' + ev.end + ' ' + (ev.school || '수업') + ' 일정을 삭제할까요?\n삭제한 일정은 되돌릴 수 없어요.',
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
    if (state.ui.detailAdd) { state.ui.detailAdd = false; state.ui.detailDraft = null; renderModal(); return; }
    state.ui.detailId = null;
    state.ui.detailDraft = null;
    renderModal();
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

  function nextOccurrenceYmd(day) {
    var t = kstInfo(new Date());
    var delta = day - t.dow;
    if (delta < 0) delta += 7;
    var dt = new Date(t.dayUTC + delta * 86400000);
    return { y: dt.getUTCFullYear(), m: dt.getUTCMonth() + 1, d: dt.getUTCDate() };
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

    sortedEvents().forEach(function (ev) {
      var occ = nextOccurrenceYmd(ev.day);
      var ymd = '' + occ.y + pad2(occ.m) + pad2(occ.d);
      var start = ymd + 'T' + String(ev.start).replace(':', '') + '00';
      var end = ymd + 'T' + String(ev.end).replace(':', '') + '00';
      var ampm = ampmOf(ev.start) === 'am' ? '오전' : '오후';
      var summary = '[' + ampm + '] ' + (ev.school || '수업') + (ev.subject ? ' - ' + ev.subject : '');
      var desc = [];
      if (ev.subject) desc.push('과목: ' + ev.subject);
      if (ev.note) desc.push('메모: ' + ev.note);
      desc.push('등록: 방과후 강사 보드');

      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + ev.id + '@afterschool-pwa');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;TZID=Asia/Seoul:' + start);
      lines.push('DTEND;TZID=Asia/Seoul:' + end);
      lines.push('RRULE:FREQ=WEEKLY;BYDAY=' + BYDAY[ev.day]);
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
    toast('삼성·아이폰·구글 캘린더에 추가하면 홈화면 캘린더 위젯으로 바로 보여요', 'ok', 4200);
  }

  /* ------------------------------------------------------------------ */
  /* 백업 / 복원                                                          */
  /* ------------------------------------------------------------------ */

  function onExportJson() {
    var now = new Date();
    var k = kstInfo(now);
    var payload = {
      app: 'afterschool-pwa',
      version: 1,
      exportedAt: now.toISOString(),
      settings: state.settings,
      events: state.events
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
        state.ui.confirm = {
          title: '백업 가져오기',
          message: '가져온 데이터로 내 캘린더 일정 ' + events.length + '개' + (settings ? '와 설정' : '') + '를 덮어쓸까요?',
          confirmLabel: '가져오기',
          tone: 'primary',
          onConfirm: function () {
            state.events = events;
            saveEvents();
            if (settings) {
              state.settings = normalizeSettings(settings);
              saveSettings();
            }
            toast('백업을 가져왔어요 (일정 ' + events.length + '개)');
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
      message: '추천 조건·기준 위치·첫 화면 설정을 처음 상태로 되돌릴까요?\n내 캘린더 일정은 그대로 남아요.',
      confirmLabel: '되돌리기',
      tone: 'danger',
      onConfirm: function () {
        state.settings = normalizeSettings(null);
        state.tab = state.settings.startScreen;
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
    if (['regions', 'levels', 'types'].indexOf(kind) === -1) return;
    var arr = state.settings[kind];
    var i = arr.indexOf(value);
    if (i === -1) arr.push(value); else arr.splice(i, 1);
    saveSettings();
    $all('[data-action="toggle-pref"][data-kind="' + kind + '"]').forEach(function (c) {
      var on = state.settings[kind].indexOf(c.getAttribute('data-value')) !== -1;
      c.classList.toggle('on', on);
      c.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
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
      label: sc.name,
      lat: Number(sc.lat),
      lng: Number(sc.lng),
      address: sc.address || ''
    };
    state.ui.schoolQuery = '';
    saveSettings();
    var input = $('#schoolSearch');
    if (input) input.value = '';
    renderSchoolResults();
    var box = $('#baseLocBox');
    if (box) box.innerHTML = baseLocBoxHTML();
    var manName = $('#baseManName'); if (manName) manName.value = sc.name;
    var manLat = $('#baseManLat'); if (manLat) manLat.value = sc.lat;
    var manLng = $('#baseManLng'); if (manLng) manLng.value = sc.lng;
    toast('기준 위치를 ' + sc.name + '(으)로 정했어요');
  }

  function clearBaseLocation() {
    state.settings.baseLocation = null;
    saveSettings();
    var box = $('#baseLocBox');
    if (box) box.innerHTML = baseLocBoxHTML();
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
    state.settings.baseLocation = { label: name, lat: lat, lng: lng, address: '직접 입력한 좌표' };
    saveSettings();
    var box = $('#baseLocBox');
    if (box) box.innerHTML = baseLocBoxHTML();
    toast('기준 위치를 저장했어요');
  }

  function updateStartScreenUI() {
    $all('.radio-card').forEach(function (card) {
      var input = card.querySelector('input[name="startScreen"]');
      card.classList.toggle('is-on', !!(input && input.checked));
    });
    var hint = $('#startHint');
    if (hint) {
      hint.textContent = '저장됨 · 다음 실행 시 ‘' + (state.settings.startScreen === 'calendar' ? '내 캘린더' : '맞춤 공고') + '’ 화면으로 열립니다.';
    }
  }

  /* ------------------------------------------------------------------ */
  /* 이벤트 위임                                                          */
  /* ------------------------------------------------------------------ */

  var ACTIONS = {
    'nav-tab': function (el) { switchTab(el.getAttribute('data-tab')); },
    'reload-data': function () { loadData(); },
    'open-detail': function (el) { openDetail(el.getAttribute('data-id')); },
    'close-modal': function () { closeModal(); },
    'detail-add-open': function () { openDetailAdd(); },
    'detail-add-cancel': function () {
      state.ui.detailAdd = false;
      state.ui.detailDraft = null;
      renderModal();
    },
    'detail-preset': function (el) { onDetailPreset(Number(el.getAttribute('data-idx'))); },
    'detail-add-save': function () { onDetailAddSave(); },
    'edit-event': function (el) { openEventFormForEdit(el.getAttribute('data-id')); },
    'add-event-open': function () { openEventFormForAdd(); },
    'event-save': function () { onEventSave(); },
    'event-delete': function () { onEventDelete(); },
    'cal-view': function (el) {
      state.ui.calView = el.getAttribute('data-view') === 'list' ? 'list' : 'grid';
      renderView();
    },
    'export-ics': function () { onExportIcs(); },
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
      state.ui.filters = { q: '', region: '', level: '', type: '', day: '', sort: 'deadline', includeHidden: false };
      renderView();
    },
    'toggle-pref': function (el) { onTogglePref(el); },
    'kw-add': function () { addKeywordsFromInput(); },
    'kw-remove': function (el) { removeKeyword(el.getAttribute('data-kw')); },
    'pick-school': function (el) { pickSchool(el.getAttribute('data-id')); },
    'clear-base': function () { clearBaseLocation(); },
    'save-manual-base': function () { saveManualBase(); }
  };

  document.addEventListener('click', function (ev) {
    var target = ev.target;
    var el = target && target.closest ? target.closest('[data-action]') : null;
    if (!el) return;
    var action = el.getAttribute('data-action');
    var fn = ACTIONS[action];
    if (!fn) return;
    ev.preventDefault();
    fn(el, ev);
  });

  document.addEventListener('keydown', function (ev) {
    if (ev.key === 'Escape') {
      if (state.ui.confirm) { state.ui.confirm = null; renderModal(); return; }
      if (state.ui.eventForm) { state.ui.eventForm = null; renderModal(); return; }
      if (state.ui.detailId) { closeModal(); return; }
      return;
    }
    if ((ev.key === 'Enter' || ev.key === ' ') && ev.target && ev.target.getAttribute && ev.target.getAttribute('role') === 'button' && ev.target.getAttribute('data-action')) {
      ev.preventDefault();
      ev.target.click();
    }
  });

  document.addEventListener('input', function (ev) {
    var t = ev.target;
    if (!t || !t.id) return;

    if (t.id === 'qInput') { onSearchInput(t.value); return; }
    if (t.id === 'schoolSearch') {
      state.ui.schoolQuery = t.value;
      renderSchoolResults();
      return;
    }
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
      else state.ui.filters[name] = t.value;
      updatePostingsResults();
      return;
    }

    /* 첫 화면 라디오 */
    if (t.getAttribute && t.getAttribute('data-start-screen') !== null && t.name === 'startScreen') {
      state.settings.startScreen = (t.value === 'calendar') ? 'calendar' : 'recommend';
      saveSettings();
      updateStartScreenUI();
      return;
    }

    /* 설정 값 */
    var setting = t.getAttribute ? t.getAttribute('data-setting') : null;
    if (setting === 'showWeekend') {
      state.settings.showWeekend = !!t.checked;
      saveSettings();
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
      toast('이동 시간 버퍼를 ' + v + '분으로 저장했어요');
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
      if (t && t.id === 'kwInput') { ev.preventDefault(); addKeywordsFromInput(); }
      if (t && t.id === 'schoolSearch') { ev.preventDefault(); }
    }
  });

  /* ------------------------------------------------------------------ */
  /* Service Worker 등록 + 부팅                                            */
  /* ------------------------------------------------------------------ */

  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    window.addEventListener('load', function () {
      try {
        navigator.serviceWorker.register('./sw.js').catch(function () { /* file:// 등에서 실패해도 앱은 정상 동작 */ });
      } catch (e) {}
    });
  }

  function init() {
    registerServiceWorker();
    render();
    loadData();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
