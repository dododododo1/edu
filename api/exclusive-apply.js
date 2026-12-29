'use strict';

/**
 * 수업모아 — [수업모아 단독 의뢰] 간단 지원 접수 API (Vercel Serverless Function)
 *
 * POST /api/exclusive-apply (Content-Type: application/json)
 *   - 공개 엔드포인트(로그인 불필요). CORS 허용.
 *   - Authorization: Bearer <Supabase access token> 은 선택 —
 *     유효하면 user_id 를 함께 기록하고, 없거나 무효·만료면 비로그인(익명)으로 접수한다(에러 아님).
 *   - 요청 body (JSON):
 *     {
 *       postingId: uuid,        // 필수 · 존재하는 공고이고 status 'open' 이어야 함
 *       name: string,           // 필수 · 1~40자
 *       phone: string,          // 필수 · 숫자 9~15자리 (하이픈·공백·괄호 허용)
 *       area: string,           // 필수 · 1~60자 (거주 동네)
 *       availableDays: string,  // 필수 · 1~200자 (출강 가능 요일)
 *       careerSummary: string,  // 필수 · 1~500자 (경력 요약 · 줄바꿈 허용)
 *       saveProfile?: boolean   // 선택 · true 이고 로그인 세션이 있으면 exclusive_profiles 자동 upsert
 *     }
 *   - 응답 201: { ok:true, applicationId: '<uuid>' }
 *     · 같은 공고에 같은 연락처(숫자 기준)로 이미 접수된 건이 있으면 새 행 없이
 *       200 { ok:true, applicationId: '<기존 uuid>', duplicate:true }
 *   - 에러: { ok:false, error:'<code>' }  (429 는 Retry-After 헤더 동반)
 *       400 invalid_json | invalid_body | invalid_posting_id | invalid_name | invalid_phone |
 *           invalid_area | invalid_available_days | invalid_career_summary
 *       404 posting_not_found · 409 posting_closed
 *       413 body_too_large · 429 rate_limited
 *       405 method_not_allowed · 500 server_misconfigured · 502 upstream_failed
 *   - 입력 정제: 제어문자·보이지 않는 문자 제거, 한 줄 필드는 개행/탭 → 공백,
 *     HTML 태그 문자(< >) 제거(XSS 방어), 길이 초과는 잘라 저장하지 않고 400 거부.
 *   - 스팸 방어: 인메모리 레이트 리밋(서버리스 인스턴스별) —
 *     같은 IP 20회/60초 · 같은 IP + 같은 연락처 숫자 해시 5회/60초. IP 원문은 저장·로그하지 않음.
 *   - 저장: public.exclusive_applications (RLS 전면 차단, service_role 전용)
 *     — supabase/03_exclusive_postings.sql
 *   - 환경변수(서버 전용): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *     SUPABASE_ANON_KEY(선택: /auth/v1/user 조회용 apikey, 없으면 service role 키 사용)
 */

const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600'
};

const LIMITS = {
  name: 40,
  phone: 30,
  area: 60,
  availableDays: 200,
  careerSummary: 500
};

const MAX_BODY_BYTES = 8 * 1024;
const AUTH_TIMEOUT_MS = 3000;

/* v4.6.11 · 인메모리 레이트 리밋 (서버리스 인스턴스별) */
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_PER_IP = 20;
const RATE_LIMIT_PER_PHONE = 5;
const RATE_MAP_MAX_KEYS = 5000;
const rateIpBuckets = new Map();
const ratePhoneBuckets = new Map();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_DIGITS_PATTERN = /^[0-9]{9,15}$/;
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

/* ------------------------------------------------------------------ */
/* 요청 본문 읽기 (application/json · text/plain 모두)                    */
/* ------------------------------------------------------------------ */

/* { text } | { object } | { tooLarge:true } 를 돌려준다. */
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
      /* Vercel 이 JSON 본문을 이미 객체로 파싱해 둔 경우 */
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

function parseBool(value) {
  if (value === true) return true;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    return lower === 'true' || lower === '1';
  }
  if (value === 1) return true;
  return false;
}

/* 한 줄 텍스트: 제어문자 제거, 개행·탭은 공백, HTML 꺾쇠(< >) 제거, 공백만이면 null, 길이 초과 null */
function sanitizeSingleLine(value, max) {
  if (typeof value !== 'string') return null;
  let str = value.replace(/\r\n?/g, ' ').replace(CONTROL_CHARS, '');
  str = str.replace(/[\n\t]+/g, ' ');
  str = str.replace(/[<>]/g, '');
  str = str.replace(/ {2,}/g, ' ').trim();
  if (!str) return null;
  if (Array.from(str).length > max) return null;
  return str;
}

/* 여러 줄 텍스트: 제어문자 제거(개행 유지), 탭은 공백, 꺾쇠 제거, 공백만이면 null, 길이 초과 null */
function sanitizeMultiline(value, max) {
  if (typeof value !== 'string') return null;
  let str = value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
  str = str.replace(/\t/g, ' ').replace(/[<>]/g, '');
  str = str.replace(/\n{4,}/g, '\n\n\n');
  str = str.trim();
  if (!str) return null;
  if (Array.from(str).length > max) return null;
  return str;
}

/* 연락처: 숫자·하이픈·공백·괄호·+ 만 허용, 숫자 9~15자리. { phone, phoneDigits } | null */
function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > LIMITS.phone) return null;
  if (!/^[0-9+\-(). ]+$/.test(cleaned)) return null;
  const digits = cleaned.replace(/[^0-9]/g, '');
  if (!PHONE_DIGITS_PATTERN.test(digits)) return null;
  return { phone: cleaned, phoneDigits: digits };
}

/* 지원 폼 5개 필드 공통 검증. 실패 시 { error:'invalid_<field>' } */
function parseApplicationFields(body) {
  const name = sanitizeSingleLine(body.name, LIMITS.name);
  if (!name) return { error: 'invalid_name' };
  const phoneInfo = normalizePhone(body.phone);
  if (!phoneInfo) return { error: 'invalid_phone' };
  const area = sanitizeSingleLine(body.area, LIMITS.area);
  if (!area) return { error: 'invalid_area' };
  const availableDays = sanitizeSingleLine(body.availableDays, LIMITS.availableDays);
  if (!availableDays) return { error: 'invalid_available_days' };
  const careerSummary = sanitizeMultiline(body.careerSummary, LIMITS.careerSummary);
  if (!careerSummary) return { error: 'invalid_career_summary' };
  return {
    fields: {
      name,
      phone: phoneInfo.phone,
      phoneDigits: phoneInfo.phoneDigits,
      area,
      availableDays,
      careerSummary
    }
  };
}

/* ------------------------------------------------------------------ */
/* Supabase (service_role)                                             */
/* ------------------------------------------------------------------ */

function supabaseHeaders(serviceRoleKey, extra) {
  return Object.assign(
    {
      apikey: serviceRoleKey,
      Authorization: 'Bearer ' + serviceRoleKey,
      Accept: 'application/json'
    },
    extra || {}
  );
}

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

async function restFetch(ctx, method, pathAndQuery, options) {
  const opts = options || {};
  let response;
  try {
    response = await fetch(ctx.supabaseUrl + '/rest/v1/' + pathAndQuery, {
      method,
      headers: supabaseHeaders(ctx.serviceRoleKey, opts.headers),
      body: opts.payload === undefined ? undefined : JSON.stringify(opts.payload)
    });
  } catch (error) {
    throw new UpstreamError('network');
  }
  let data = null;
  try {
    const text = await response.text();
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        data = null;
      }
    }
  } catch (error) {
    data = null;
  }
  return { ok: response.ok === true, status: response.status, data };
}

async function fetchPosting(ctx, postingId) {
  const result = await restFetch(
    ctx,
    'GET',
    'exclusive_postings?id=eq.' + encodeURIComponent(postingId) + '&select=id,status&limit=1'
  );
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data)) throw new UpstreamError('shape');
  return result.data.length > 0 ? result.data[0] : null;
}

async function findExistingApplication(ctx, postingId, phoneDigits) {
  const result = await restFetch(
    ctx,
    'GET',
    'exclusive_applications?posting_id=eq.' + encodeURIComponent(postingId) +
      '&phone_digits=eq.' + encodeURIComponent(phoneDigits) +
      '&select=id&limit=1'
  );
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data)) throw new UpstreamError('shape');
  return result.data.length > 0 ? result.data[0] : null;
}

async function insertApplication(ctx, payload) {
  const result = await restFetch(ctx, 'POST', 'exclusive_applications', {
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    payload
  });
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data) || result.data.length === 0) throw new UpstreamError('shape');
  return result.data[0];
}

/* 로그인 회원 프로필 upsert (user_id PK). 실패하면 예외를 던진다(호출부에서 best-effort 처리). */
async function upsertProfile(ctx, userId, fields) {
  const result = await restFetch(ctx, 'POST', 'exclusive_profiles?on_conflict=user_id', {
    headers: {
      'Content-Type': 'application/json',
      Prefer: 'resolution=merge-duplicates,return=representation'
    },
    payload: {
      user_id: userId,
      name: fields.name,
      phone: fields.phone,
      area: fields.area,
      available_days: fields.availableDays,
      career_summary: fields.careerSummary
    }
  });
  if (!result.ok) throw new UpstreamError(result.status);
  return true;
}

/* ------------------------------------------------------------------ */
/* 레이트 리밋 (인메모리, 서버리스 인스턴스별)                             */
/* ------------------------------------------------------------------ */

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

function checkRateLimit(req, phoneDigits, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const ip = getClientIp(req);
  const ipHash = sha256Hex(ip);
  const ipRes = takeToken(rateIpBuckets, 'ip:' + ipHash, RATE_LIMIT_PER_IP, now);
  if (!ipRes.allowed) return ipRes;
  const phoneKey = 'p:' + sha256Hex(ip + '|' + (phoneDigits || ''));
  return takeToken(ratePhoneBuckets, phoneKey, RATE_LIMIT_PER_PHONE, now);
}

function resetRateLimitState() {
  rateIpBuckets.clear();
  ratePhoneBuckets.clear();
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
    sendError(res, 400, 'invalid_json');
    return;
  }

  const postingId = parseUuid(parsed.postingId);
  if (!postingId) {
    sendError(res, 400, 'invalid_posting_id');
    return;
  }

  const fieldResult = parseApplicationFields(parsed);
  if (fieldResult.error) {
    sendError(res, 400, fieldResult.error);
    return;
  }
  const fields = fieldResult.fields;
  const saveProfile = parseBool(parsed.saveProfile);

  /* 레이트 리밋: 같은 IP 20회/60초 · 같은 IP+연락처 5회/60초 */
  const rate = checkRateLimit(req, fields.phoneDigits, Date.now());
  if (!rate.allowed) {
    res.setHeader('Retry-After', String(rate.retryAfter));
    res.setHeader('Cache-Control', 'no-store');
    sendError(res, 429, 'rate_limited');
    return;
  }

  const ctx = {
    supabaseUrl,
    serviceRoleKey,
    authApiKey: process.env.SUPABASE_ANON_KEY || serviceRoleKey
  };

  const userId = await resolveUserId(req, ctx);

  try {
    const posting = await fetchPosting(ctx, postingId);
    if (!posting) {
      sendError(res, 404, 'posting_not_found');
      return;
    }
    if (posting.status !== 'open') {
      sendError(res, 409, 'posting_closed');
      return;
    }

    /* 같은 공고 + 같은 번호 = 이미 접수된 건. 새 행을 만들지 않고 기존 id 를 돌려준다. */
    const existing = await findExistingApplication(ctx, postingId, fields.phoneDigits);
    if (existing) {
      if (saveProfile && userId) {
        try {
          await upsertProfile(ctx, userId, fields);
        } catch (error) {
          const code = error && typeof error.code === 'string' ? error.code : 'unknown';
          console.error('exclusive-apply profile upsert failed error=' + String(code).replace(/[^a-z0-9_]/gi, '_').slice(0, 60));
        }
      }
      res.status(200).json({ ok: true, applicationId: String(existing.id), duplicate: true });
      return;
    }

    const row = await insertApplication(ctx, {
      posting_id: postingId,
      user_id: userId,
      name: fields.name,
      phone: fields.phone,
      phone_digits: fields.phoneDigits,
      area: fields.area,
      available_days: fields.availableDays,
      career_summary: fields.careerSummary,
      status: 'new'
    });

    if (!row || typeof row.id !== 'string') throw new UpstreamError('shape');

    if (saveProfile && userId) {
      try {
        await upsertProfile(ctx, userId, fields);
      } catch (error) {
        const code = error && typeof error.code === 'string' ? error.code : 'unknown';
        console.error('exclusive-apply profile upsert failed error=' + String(code).replace(/[^a-z0-9_]/gi, '_').slice(0, 60));
      }
    }

    res.status(201).json({ ok: true, applicationId: row.id });
  } catch (error) {
    const code =
      error && typeof error.code === 'string'
        ? error.code
        : error && typeof error.message === 'string'
          ? error.message
          : 'unknown';
    const safeCode = String(code).replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    console.error('exclusive-apply upstream failure error=' + safeCode);
    if (!res.headersSent) sendError(res, 502, 'upstream_failed');
  }
}

module.exports = handler;
module.exports._internal = {
  LIMITS,
  MAX_BODY_BYTES,
  RATE_WINDOW_MS,
  RATE_LIMIT_PER_IP,
  RATE_LIMIT_PER_PHONE,
  parseUuid,
  parseBool,
  parseApplicationFields,
  sanitizeSingleLine,
  sanitizeMultiline,
  normalizePhone,
  getClientIp,
  checkRateLimit,
  resetRateLimitState
};
