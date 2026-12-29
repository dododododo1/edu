'use strict';

/**
 * 수업모아 — [수업모아 단독 의뢰] 로그인 회원 지원 프로필 API (Vercel Serverless Function)
 *
 * 로그인 회원(Supabase Auth 세션)이 간단 지원 폼 자동 입력용 프로필을 저장·조회한다.
 * 비로그인 사용자는 프론트가 localStorage 로 처리한다 → 이 API 는 토큰이 없거나 무효면 401 unauthorized.
 *
 * GET /api/exclusive-profile
 *   - 인증: Authorization: Bearer <Supabase access token> 필수
 *   - 응답 200: { ok:true, profile: { name, phone, area, availableDays, careerSummary, updatedAt } | null }
 *     (저장된 프로필이 없으면 404 가 아니라 profile: null)
 *
 * POST /api/exclusive-profile  (Content-Type: application/json)
 *   - 인증: Authorization: Bearer <Supabase access token> 필수
 *   - 요청 body: { name, phone, area, availableDays, careerSummary }
 *     (간단 지원 폼과 같은 5개 필드 · 같은 검증/정제 규칙)
 *   - user_id 기준 upsert(회원 1명 1행) → 200 { ok:true, profile:{ name, phone, area, availableDays,
 *     careerSummary, updatedAt } }
 *
 * 에러: { ok:false, error:'<code>' }  (429 는 Retry-After 헤더 동반)
 *   401 unauthorized · 405 method_not_allowed · 500 server_misconfigured · 502 upstream_failed
 *   POST 만: 400 invalid_json | invalid_body | invalid_name | invalid_phone | invalid_area |
 *            invalid_available_days | invalid_career_summary · 413 body_too_large · 429 rate_limited
 *   POST 레이트 리밋(인메모리·인스턴스별): 회원 30회/60초 · 같은 IP 전체 60회/60초
 *
 * 환경변수(서버 전용): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
 *   SUPABASE_ANON_KEY(선택: /auth/v1/user 조회용 apikey, 없으면 service role 키 사용)
 * 테이블: public.exclusive_profiles (RLS 전면 차단, service_role 전용)
 *   — supabase/03_exclusive_postings.sql
 */

const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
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

/* 인메모리 레이트 리밋 (서버리스 인스턴스별) */
const RATE_WINDOW_MS = 60 * 1000;
const RATE_LIMIT_PER_USER = 30;
const RATE_LIMIT_PER_IP = 60;
const RATE_MAP_MAX_KEYS = 5000;
const rateUserBuckets = new Map();
const rateIpBuckets = new Map();

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PHONE_DIGITS_PATTERN = /^[0-9]{9,15}$/;
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

const PROFILE_COLUMNS = 'name,phone,area,available_days,career_summary,updated_at';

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

function toIsoSeconds(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/* ------------------------------------------------------------------ */
/* 요청 본문 읽기                                                      */
/* ------------------------------------------------------------------ */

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
/* 입력 정제·검증 (exclusive-apply.js 와 같은 규칙)                       */
/* ------------------------------------------------------------------ */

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

function normalizePhone(value) {
  if (typeof value !== 'string') return null;
  const cleaned = value.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
  if (!cleaned || cleaned.length > LIMITS.phone) return null;
  if (!/^[0-9+\-(). ]+$/.test(cleaned)) return null;
  const digits = cleaned.replace(/[^0-9]/g, '');
  if (!PHONE_DIGITS_PATTERN.test(digits)) return null;
  return { phone: cleaned, phoneDigits: digits };
}

function parseProfileFields(body) {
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
      area,
      availableDays,
      careerSummary
    }
  };
}

function toProfile(row) {
  return {
    name: String(row.name || ''),
    phone: String(row.phone || ''),
    area: String(row.area || ''),
    availableDays: String(row.available_days || ''),
    careerSummary: String(row.career_summary || ''),
    updatedAt: toIsoSeconds(row.updated_at)
  };
}

/* ------------------------------------------------------------------ */
/* 인증                                                                */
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

/* Supabase Auth 로 Bearer access token 검증. 무효·만료면 null, 업스트림 장애는 UpstreamError. */
async function verifyAccessToken(ctx, accessToken) {
  let response;
  try {
    const init = {
      method: 'GET',
      headers: {
        apikey: ctx.authApiKey,
        Authorization: 'Bearer ' + accessToken,
        Accept: 'application/json'
      }
    };
    const signal = makeAuthSignal();
    if (signal) init.signal = signal;
    response = await fetch(ctx.supabaseUrl + '/auth/v1/user', init);
  } catch (error) {
    throw new UpstreamError('network');
  }
  if (response.status === 400 || response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new UpstreamError(response.status);
  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  if (!data || typeof data.id !== 'string') return null;
  const uid = data.id.trim().toLowerCase();
  if (!UUID_PATTERN.test(uid)) return null;
  return { id: uid };
}

/* ------------------------------------------------------------------ */
/* Supabase REST (service_role)                                        */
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

async function fetchProfile(ctx, userId) {
  const result = await restFetch(
    ctx,
    'GET',
    'exclusive_profiles?user_id=eq.' + encodeURIComponent(userId) +
      '&select=' + PROFILE_COLUMNS + '&limit=1'
  );
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data)) throw new UpstreamError('shape');
  return result.data.length > 0 ? toProfile(result.data[0]) : null;
}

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
  if (!Array.isArray(result.data) || result.data.length === 0) throw new UpstreamError('shape');
  return toProfile(result.data[0]);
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

function checkRateLimit(req, userId, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const ipHash = sha256Hex(getClientIp(req));
  const ipRes = takeToken(rateIpBuckets, 'ip:' + ipHash, RATE_LIMIT_PER_IP, now);
  if (!ipRes.allowed) return ipRes;
  return takeToken(rateUserBuckets, 'u:' + sha256Hex(userId || ''), RATE_LIMIT_PER_USER, now);
}

function resetRateLimitState() {
  rateUserBuckets.clear();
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

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    sendError(res, 405, 'method_not_allowed');
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceRoleKey) {
    sendError(res, 500, 'server_misconfigured');
    return;
  }

  /* 인증을 본문 검증보다 먼저: 비로그인 요청은 항상 401 */
  const ctx = {
    supabaseUrl,
    serviceRoleKey,
    authApiKey: process.env.SUPABASE_ANON_KEY || serviceRoleKey
  };

  const bearer = extractBearer(req);
  if (!bearer) {
    sendError(res, 401, 'unauthorized');
    return;
  }

  try {
    const user = await verifyAccessToken(ctx, bearer);
    if (!user) {
      sendError(res, 401, 'unauthorized');
      return;
    }

    if (req.method === 'GET') {
      const profile = await fetchProfile(ctx, user.id);
      res.status(200).json({ ok: true, profile });
      return;
    }

    /* POST */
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

    const rate = checkRateLimit(req, user.id, Date.now());
    if (!rate.allowed) {
      res.setHeader('Retry-After', String(rate.retryAfter));
      res.setHeader('Cache-Control', 'no-store');
      sendError(res, 429, 'rate_limited');
      return;
    }

    const fieldResult = parseProfileFields(parsed);
    if (fieldResult.error) {
      sendError(res, 400, fieldResult.error);
      return;
    }

    const profile = await upsertProfile(ctx, user.id, fieldResult.fields);
    res.status(200).json({ ok: true, profile });
  } catch (error) {
    const code =
      error && typeof error.code === 'string'
        ? error.code
        : error && typeof error.message === 'string'
          ? error.message
          : 'unknown';
    const safeCode = String(code).replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    console.error('exclusive-profile upstream failure error=' + safeCode);
    if (!res.headersSent) sendError(res, 502, 'upstream_failed');
  }
}

module.exports = handler;
module.exports._internal = {
  LIMITS,
  MAX_BODY_BYTES,
  PROFILE_COLUMNS,
  parseProfileFields,
  sanitizeSingleLine,
  sanitizeMultiline,
  normalizePhone,
  toProfile,
  checkRateLimit,
  resetRateLimitState
};
