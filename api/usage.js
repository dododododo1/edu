'use strict';

/**
 * 수업모아 — 방문·사용시간 수집 API (Vercel Serverless Function)
 *
 * POST /api/usage
 *   - 공개 엔드포인트(로그인 불필요). CORS 허용.
 *   - Content-Type: application/json 또는 text/plain (navigator.sendBeacon 대응).
 *   - 요청 body (JSON):
 *     {
 *       session_id: uuid,                       // 필수 · 프론트가 세션(앱 진입 1회)마다 새로 만든다
 *       device_id?: string,                     // 선택 · 128자로 자름 (예: localStorage suupmoa_device_id)
 *       event: 'start' | 'ping' | 'end',        // 필수
 *       tab?: 'home'|'recommend'|'postings'|'calendar'|'saved'|'scraps'|'board'|'settings',
 *                                               // 선택 · 화이트리스트 밖은 'other' · 생략 시 직전 탭 유지(start는 'other')
 *       duration_delta_sec?: number,            // 선택 · 직전 호출 이후 경과 초. 서버에서 0~120 으로 클램프
 *       is_standalone?: boolean,                // 선택 · 홈 화면 설치 앱(standalone) 표시 여부
 *       platform?: 'android'|'ios'|'desktop'|'unknown'  // 선택 · 그 밖은 'unknown'
 *     }
 *     - body.user_id 등 신원 필드는 무시한다. user_id 는 Authorization 토큰으로만 정한다.
 *   - Authorization: Bearer <Supabase access token> (선택)
 *     · 유효하면 user_id 를 기록, 없거나 무효·만료·검증 실패면 user_id=null 익명 세션 (에러 아님).
 *   - 레이트 리밋(v4.6.9, 인메모리 · 서버리스 인스턴스별):
 *     · 키: 해시(ip + '|' + device_id) 우선, device_id 없으면 해시(ip). IP는 x-forwarded-for 첫 값. 원문 저장·로그 없음.
 *     · 방문자당 60초 창에 120회, 같은 IP 전체 300회/60초. 초과 시 429 { ok:false, error:'rate_limited' }
 *       + Retry-After(남은 초) 헤더 · Cache-Control: no-store.
 *   - 서버 방어
 *     · session_id UUID 형식 아니면 400 invalid_session_id
 *     · event 셋 중 하나 아니면 400 invalid_event
 *     · duration_delta_sec: 숫자 아니면 0, 0 미만 0, 120 초과 120 (정수)
 *     · 탭 화이트리스트 밖은 'other' (앱 내부 'scraps' → 'saved' 로 정규화)
 *     · 단일 세션 누적 최대 4시간(14400초) · 직전 이벤트 이후 경과 초(+5초 여유)보다 큰 증분은 미인정
 *       → Supabase RPC public.usage_session_apply 에서 원자적으로 처리
 *   - 응답: 200 { ok: true, duration_sec: <반영 후 세션 누적 초> } — 그 외 어떤 정보도 반환하지 않는다.
 *   - 에러: { ok:false, error:'<code>' }
 *       400 invalid_body | invalid_session_id | invalid_event · 405 method_not_allowed
 *       413 body_too_large · 429 rate_limited · 500 server_misconfigured · 502 upstream_failed
 *
 * 환경변수(서버 전용): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *   SUPABASE_ANON_KEY(선택: /auth/v1/user 조회용 apikey, 없으면 service role 키 사용)
 * 테이블: public.usage_sessions (RLS 전면 차단, service_role 전용) — supabase/usage.sql
 */

const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600'
};

const TABS = ['home', 'recommend', 'postings', 'calendar', 'saved', 'board', 'settings', 'other'];
const EVENTS = ['start', 'ping', 'end'];
const PLATFORMS = ['android', 'ios', 'desktop', 'unknown'];

const MAX_DELTA_SEC = 120;
const MAX_SESSION_SEC = 14400;
const MAX_DEVICE_ID_LEN = 128;
const MAX_BODY_BYTES = 4096;
const AUTH_TIMEOUT_MS = 3000;

/* v4.6.9 · 인메모리 레이트 리밋 (서버리스 인스턴스별) */
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_PER_VISITOR = 120;
const RATE_LIMIT_PER_IP = 300;
const RATE_MAP_MAX_KEYS = 5000;
const rateVisitorBuckets = new Map();
const rateIpBuckets = new Map();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/* 줄바꿈(\n)·탭 제외한 제어문자와 보이지 않는 문자(ZW/BiDi/BOM) */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

class UpstreamError extends Error {
  constructor(status) {
    super('upstream_' + status);
    this.code = 'upstream_' + status;
    this.status = typeof status === 'number' ? status : 0;
  }
}

/* ------------------------------------------------------------------ */
/* 공통 유틸                                                           */
/* ------------------------------------------------------------------ */

function readHeader(req, name) {
  const headers = (req && req.headers) || {};
  const direct = headers[name];
  if (typeof direct === 'string') return direct;
  const lower = name.toLowerCase();
  for (const key of Object.keys(headers)) {
    if (key.toLowerCase() === lower) {
      const value = headers[key];
      if (typeof value === 'string') return value;
      if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
    }
  }
  return '';
}

function extractBearer(req) {
  const auth = readHeader(req, 'authorization').trim();
  if (!auth) return '';
  const match = auth.match(/^Bearer\s+(.+)$/i);
  return match ? match[1].trim() : '';
}

function applyCommonHeaders(res) {
  for (const key of Object.keys(CORS_HEADERS)) {
    res.setHeader(key, CORS_HEADERS[key]);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

function sendError(res, status, error) {
  res.status(status).json({ ok: false, error });
}

/* ------------------------------------------------------------------ */
/* 요청 본문 읽기 (application/json · text/plain · sendBeacon 모두)     */
/* ------------------------------------------------------------------ */

/* { text } 또는 { tooLarge:true } 를 돌려준다. 스트림이 아니면 req.body 를 그대로 쓴다. */
async function readBody(req) {
  let raw = req ? req.body : undefined;

  if (raw !== undefined && raw !== null) {
    if (typeof raw === 'string') {
      if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) return { tooLarge: true };
      return { text: raw };
    }
    if (Buffer.isBuffer(raw)) {
      if (raw.length > MAX_BODY_BYTES) return { tooLarge: true };
      return { text: raw.toString('utf8') };
    }
    if (typeof raw === 'object') {
      /* Vercel 이 application/json 본문을 이미 객체로 파싱해 둔 경우 */
      return { object: raw };
    }
    return { text: '' };
  }

  if (!req || typeof req.on !== 'function') return { text: '' };

  const result = await new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk), 'utf8');
      size += buf.length;
      if (size > MAX_BODY_BYTES) {
        reject(new Error('body_too_large'));
        return;
      }
      chunks.push(buf);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', () => reject(new Error('body_read_failed')));
  });
  return { text: result };
}

function parsePayload(bodyResult) {
  if (bodyResult && bodyResult.object) {
    const obj = bodyResult.object;
    if (typeof obj === 'object' && !Array.isArray(obj)) return obj;
    return null;
  }
  const text = String((bodyResult && bodyResult.text) || '').trim();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    return null;
  } catch (error) {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 입력 정제·검증                                                      */
/* ------------------------------------------------------------------ */

function parseUuid(value) {
  if (typeof value !== 'string') return null;
  const str = value.trim().toLowerCase();
  return UUID_PATTERN.test(str) ? str : null;
}

function parseEvent(value) {
  if (typeof value !== 'string') return null;
  const ev = value.trim().toLowerCase();
  return EVENTS.indexOf(ev) === -1 ? null : ev;
}

/* 탭 화이트리스트 밖은 'other'. 값이 없으면 start 는 'other', 그 외는 null(직전 탭 유지) */
function parseTab(value, event) {
  if (value === undefined || value === null) return event === 'start' ? 'other' : null;
  if (typeof value !== 'string') return 'other';
  const tab = value.trim().toLowerCase();
  if (!tab) return event === 'start' ? 'other' : null;
  if (tab === 'scraps') return 'saved';
  return TABS.indexOf(tab) === -1 ? 'other' : tab;
}

/* 0 ~ 120초 정수로 클램프. 숫자가 아니면 0 */
function parseDeltaSec(value) {
  let n;
  if (typeof value === 'number') n = value;
  else if (typeof value === 'string' && /^-?\d+(\.\d+)?$/.test(value.trim())) n = Number(value.trim());
  else return 0;
  if (!Number.isFinite(n)) return 0;
  return Math.max(0, Math.min(MAX_DELTA_SEC, Math.trunc(n)));
}

function parseBool(value) {
  if (value === true) return true;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    return lower === 'true' || lower === '1';
  }
  if (value === 1) return true;
  return false;
}

function parsePlatform(value) {
  if (typeof value !== 'string') return 'unknown';
  const p = value.trim().toLowerCase();
  return PLATFORMS.indexOf(p) === -1 ? 'unknown' : p;
}

/* 제어문자 제거 + 128자(코드포인트) 제한 */
function sanitizeDeviceId(value) {
  if (typeof value !== 'string') return '';
  const cleaned = value.replace(CONTROL_CHARS, '').replace(/[\r\n\t]+/g, '').trim();
  if (!cleaned) return '';
  return Array.from(cleaned).slice(0, MAX_DEVICE_ID_LEN).join('');
}

/* ------------------------------------------------------------------ */
/* Supabase (service_role)                                             */
/* ------------------------------------------------------------------ */

function makeAuthSignal() {
  try {
    if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
      return AbortSignal.timeout(AUTH_TIMEOUT_MS);
    }
  } catch (error) {
    /* ignore */
  }
  return undefined;
}

/* Supabase Auth 로 Bearer access token 검증. 무효·만료·장애 모두 null (익명 처리, 예외 없음). */
async function resolveUserId(req, ctx) {
  const bearer = extractBearer(req);
  if (!bearer) return null;
  try {
    const signal = makeAuthSignal();
    const init = {
      method: 'GET',
      headers: {
        apikey: ctx.authApiKey,
        Authorization: 'Bearer ' + bearer,
        Accept: 'application/json'
      }
    };
    if (signal) init.signal = signal;
    const response = await fetch(ctx.supabaseUrl + '/auth/v1/user', init);
    if (!response.ok) return null;
    const data = await response.json();
    if (!data || typeof data.id !== 'string') return null;
    const uid = data.id.trim().toLowerCase();
    return UUID_PATTERN.test(uid) ? uid : null;
  } catch (error) {
    return null;
  }
}

function extractDurationSec(data) {
  if (typeof data === 'number' && Number.isFinite(data)) {
    return Math.max(0, Math.min(MAX_SESSION_SEC, Math.trunc(data)));
  }
  if (typeof data === 'string' && /^\d+$/.test(data.trim())) {
    return Math.min(MAX_SESSION_SEC, Number(data.trim()));
  }
  if (Array.isArray(data) && data.length > 0) {
    return extractDurationSec(data[0]);
  }
  if (data && typeof data === 'object' && data.duration_sec !== undefined) {
    return extractDurationSec(data.duration_sec);
  }
  return 0;
}

/* 원자적 세션 반영 RPC. 반영 후 세션 누적 duration_sec 반환. 실패 시 UpstreamError. */
async function applyUsageSession(ctx, payload, userId) {
  let response;
  try {
    response = await fetch(ctx.supabaseUrl + '/rest/v1/rpc/usage_session_apply', {
      method: 'POST',
      headers: {
        apikey: ctx.serviceRoleKey,
        Authorization: 'Bearer ' + ctx.serviceRoleKey,
        Accept: 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        p_session_id: payload.session_id,
        p_event: payload.event,
        p_tab: payload.tab,
        p_delta: payload.duration_delta_sec,
        p_user_id: userId,
        p_device_id: payload.device_id,
        p_is_standalone: payload.is_standalone,
        p_platform: payload.platform
      })
    });
  } catch (error) {
    throw new UpstreamError('network');
  }
  if (!response.ok) throw new UpstreamError(response.status);
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  return extractDurationSec(data);
}

/* ------------------------------------------------------------------ */
/* 레이트 리밋 (v4.6.9 · 인메모리, 서버리스 인스턴스별)                  */
/* ------------------------------------------------------------------ */

function sha256Hex(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

/* IP는 x-forwarded-for 첫 값(없으면 x-real-ip·socket). 원문은 저장·로그하지 않는다(해시만). */
function getClientIp(req) {
  const xff = readHeader(req, 'x-forwarded-for');
  if (xff) {
    const first = xff.split(',')[0].trim();
    if (first) return first;
  }
  const realIp = readHeader(req, 'x-real-ip').trim();
  if (realIp) return realIp;
  const socketIp = req && req.socket && typeof req.socket.remoteAddress === 'string' ? req.socket.remoteAddress : '';
  return socketIp || 'unknown';
}

function pruneWindowMap(map, nowMs) {
  for (const [key, entry] of map) {
    if (!entry || nowMs - entry.windowStart >= RATE_WINDOW_MS) map.delete(key);
  }
}

function ensureRateCapacity(map, nowMs) {
  if (map.size < RATE_MAP_MAX_KEYS) return;
  pruneWindowMap(map, nowMs);
  while (map.size >= RATE_MAP_MAX_KEYS) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
}

/* 60초 고정 창 카운터. 한도 초과 시 { allowed:false, retryAfter: 남은 초 } */
function takeToken(map, key, limit, nowMs) {
  const windowStart = Math.floor(nowMs / RATE_WINDOW_MS) * RATE_WINDOW_MS;
  let entry = map.get(key);
  if (!entry || entry.windowStart !== windowStart) {
    if (!entry) ensureRateCapacity(map, nowMs);
    entry = { windowStart, count: 0 };
  }
  if (entry.count >= limit) {
    map.set(key, entry);
    const retryAfter = Math.max(1, Math.ceil((windowStart + RATE_WINDOW_MS - nowMs) / 1000));
    return { allowed: false, retryAfter };
  }
  entry.count += 1;
  map.set(key, entry);
  return { allowed: true, retryAfter: 0 };
}

function checkRateLimit(req, deviceId, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const ipHash = sha256Hex(getClientIp(req));
  const ipRes = takeToken(rateIpBuckets, 'ip:' + ipHash, RATE_LIMIT_PER_IP, now);
  if (!ipRes.allowed) return ipRes;
  const sanitizedDevice = typeof deviceId === 'string' ? deviceId : '';
  const visitorKey = sanitizedDevice
    ? 'v:' + sha256Hex(getClientIp(req) + '|' + sanitizedDevice)
    : 'v:' + ipHash;
  return takeToken(rateVisitorBuckets, visitorKey, RATE_LIMIT_PER_VISITOR, now);
}

function resetRateLimitState() {
  rateVisitorBuckets.clear();
  rateIpBuckets.clear();
}

/* ------------------------------------------------------------------ */
/* 핸들러                                                              */
/* ------------------------------------------------------------------ */

async function handler(req, res) {
  applyCommonHeaders(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST, OPTIONS');
    sendError(res, 405, 'method_not_allowed');
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceRoleKey) {
    sendError(res, 500, 'server_misconfigured');
    return;
  }

  let bodyResult;
  try {
    bodyResult = await readBody(req);
  } catch (error) {
    const code = error && error.message === 'body_too_large' ? 'body_too_large' : 'invalid_body';
    sendError(res, code === 'body_too_large' ? 413 : 400, code);
    return;
  }
  if (bodyResult.tooLarge) {
    sendError(res, 413, 'body_too_large');
    return;
  }

  const parsed = parsePayload(bodyResult);
  if (!parsed) {
    sendError(res, 400, 'invalid_body');
    return;
  }

  const sessionId = parseUuid(parsed.session_id);
  if (!sessionId) {
    sendError(res, 400, 'invalid_session_id');
    return;
  }

  const event = parseEvent(parsed.event);
  if (!event) {
    sendError(res, 400, 'invalid_event');
    return;
  }

  const payload = {
    session_id: sessionId,
    event,
    tab: parseTab(parsed.tab, event),
    duration_delta_sec: parseDeltaSec(parsed.duration_delta_sec),
    device_id: sanitizeDeviceId(parsed.device_id),
    is_standalone: parseBool(parsed.is_standalone),
    platform: parsePlatform(parsed.platform)
  };

  const ctx = {
    supabaseUrl,
    serviceRoleKey,
    authApiKey: process.env.SUPABASE_ANON_KEY || serviceRoleKey
  };

  /* 레이트 리밋: 방문자(ip+device_id 해시) 120회/60초 · IP 전체 300회/60초 */
  const rate = checkRateLimit(req, payload.device_id, Date.now());
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfter));
    res.setHeader('Cache-Control', 'no-store');
    sendError(res, 429, 'rate_limited');
    return;
  }

  const userId = await resolveUserId(req, ctx);

  try {
    const durationSec = await applyUsageSession(ctx, payload, userId);
    res.status(200).json({ ok: true, duration_sec: durationSec });
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('usage upstream failure: ' + code.slice(0, 60));
    sendError(res, 502, 'upstream_failed');
  }
}

module.exports = handler;
module.exports._internal = {
  TABS,
  EVENTS,
  PLATFORMS,
  MAX_DELTA_SEC,
  MAX_SESSION_SEC,
  MAX_DEVICE_ID_LEN,
  RATE_WINDOW_MS,
  RATE_LIMIT_PER_VISITOR,
  RATE_LIMIT_PER_IP,
  RATE_MAP_MAX_KEYS,
  parseUuid,
  parseEvent,
  parseTab,
  parseDeltaSec,
  parseBool,
  parsePlatform,
  sanitizeDeviceId,
  extractDurationSec,
  parsePayload,
  getClientIp,
  checkRateLimit,
  resetRateLimitState
};
