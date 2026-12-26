'use strict';

/**
 * 수업모아 — 관리자 운영 액션 API (Vercel Serverless Function)
 *
 * POST /api/admin-action
 *   - 인증: x-admin-token 헤더 또는 Authorization: Bearer <ADMIN_SUMMARY_TOKEN> (상수시간 비교)
 *   - 환경변수: ADMIN_SUMMARY_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (서버에서만 읽음)
 *   - action 1: approve_member { code }
 *       invite_codes 행의 is_member 를 true 로 승인. 이미 정회원이면 PATCH 없이
 *       already_member: true 로 멱등 응답. 없는 코드는 404.
 *   - action 2: grant_share_king { code, reset_remaining?, bonus_days?, badge?, request_id? }
 *       reset_remaining 기본 10 (1~100), bonus_days 기본 7 (0~365), badge 기본 '오늘의 공유왕'(최대 20자).
 *       pro_bonus_days 에 bonus_days 누적 합산, remaining_count = reset_remaining,
 *       reward_badge = badge 로 PATCH. 응답에 변경 전 값(prev_*)과 누적 결과를 반환.
 *       중복 지급 방어: 요청별 request_id 를 10분 기억해 같은 요청의 재시도는 재지급 없이
 *       같은 응답을 duplicate: true 로 돌려주고, PATCH 는 직전 값(pro_bonus_days·remaining_count)을
 *       조건으로 걸어 동시 요청이 겹치면 한쪽만 반영되고 나머지는 409 conflict_retry.
 *   - 개인정보(이메일·UID·토큰·원문 이름)는 응답과 로그 어디에도 남기지 않는다.
 *     로그에는 action·code·변경 전후 숫자만 남긴다.
 *   - 에러 응답에는 스택트레이스·업스트림 원문·접속 정보를 넣지 않는다.
 */

const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-admin-token',
  'Access-Control-Max-Age': '600'
};

const CODE_PATTERN = /^[A-Z0-9]{4,16}$/;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const DEFAULT_RESET_REMAINING = 10;
const MIN_RESET_REMAINING = 1;
const MAX_RESET_REMAINING = 100;

const DEFAULT_BONUS_DAYS = 7;
const MIN_BONUS_DAYS = 0;
const MAX_BONUS_DAYS = 365;

const DEFAULT_BADGE = '오늘의 공유왕';
const MAX_BADGE_CHARS = 20;

const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_MAX_ENTRIES = 200;

/* 같은 서버리스 인스턴스에서 반복된 동일 요청(재시도·중복 클릭)을 기억한다. */
const idempotencyStore = new Map();

class UpstreamError extends Error {
  constructor(status) {
    super('upstream_' + status);
    this.code = 'upstream_' + status;
  }
}

function sha256(value) {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

/* 길이가 달라도 예외 없이 상수시간으로 비교한다. */
function constantTimeEqual(provided, expected) {
  if (typeof provided !== 'string' || typeof expected !== 'string') return false;
  if (!provided || !expected) return false;
  const a = sha256(provided);
  const b = sha256(expected);
  return crypto.timingSafeEqual(a, b);
}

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

function extractToken(req) {
  const xToken = readHeader(req, 'x-admin-token').trim();
  if (xToken) return xToken;
  const auth = readHeader(req, 'authorization').trim();
  if (auth) {
    const match = auth.match(/^Bearer\s+(.+)$/i);
    if (match) return match[1].trim();
  }
  return '';
}

function applyCommonHeaders(res) {
  for (const key of Object.keys(CORS_HEADERS)) {
    res.setHeader(key, CORS_HEADERS[key]);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
}

const MAX_BODY_BYTES = 16 * 1024;

/* Vercel 은 JSON 본문을 req.body 로 파싱해 준다. 문자열/버퍼/스트림도 받는다. */
async function readJsonBody(req) {
  let raw = req ? req.body : undefined;
  if (raw === undefined || raw === null) {
    if (!req || typeof req.on !== 'function') return null;
    raw = await new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (chunk) => {
        size += chunk.length;
        if (size > MAX_BODY_BYTES) {
          reject(new Error('body_too_large'));
          return;
        }
        chunks.push(chunk);
      });
      req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      req.on('error', () => reject(new Error('body_read_failed')));
    });
  }
  if (typeof raw === 'string') {
    if (!raw.trim()) return null;
    try {
      return JSON.parse(raw);
    } catch (error) {
      return null;
    }
  }
  if (Buffer.isBuffer(raw)) {
    try {
      return JSON.parse(raw.toString('utf8'));
    } catch (error) {
      return null;
    }
  }
  if (typeof raw === 'object') return raw;
  return null;
}

function parseCode(value) {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return CODE_PATTERN.test(code) ? code : null;
}

function parseIntegerInRange(value, fallback, min, max) {
  if (value === undefined || value === null) return fallback;
  if (typeof value !== 'number' || !Number.isInteger(value)) return null;
  if (value < min || value > max) return null;
  return value;
}

function parseBadge(value) {
  if (value === undefined || value === null) return DEFAULT_BADGE;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const badge = trimmed || DEFAULT_BADGE;
  if (Array.from(badge).length > MAX_BADGE_CHARS) return null;
  return badge;
}

function parseRequestId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined; /* 잘못된 형식 */
  const trimmed = value.trim();
  if (!REQUEST_ID_PATTERN.test(trimmed)) return undefined;
  return trimmed;
}

function toInt(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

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

/* 업스트림 오류는 상태 코드만 남긴다. 응답 원문·본문은 절대 옮기지 않는다. */
async function restGet(ctx, pathAndQuery) {
  let response;
  try {
    response = await fetch(ctx.supabaseUrl + '/rest/v1/' + pathAndQuery, {
      method: 'GET',
      headers: supabaseHeaders(ctx.serviceRoleKey)
    });
  } catch (error) {
    throw new UpstreamError('network');
  }
  if (!response.ok) throw new UpstreamError(response.status);
  const body = await response.json();
  if (!Array.isArray(body)) throw new UpstreamError('shape');
  return body;
}

async function restPatch(ctx, pathAndQuery, payload) {
  let response;
  try {
    response = await fetch(ctx.supabaseUrl + '/rest/v1/' + pathAndQuery, {
      method: 'PATCH',
      headers: supabaseHeaders(ctx.serviceRoleKey, {
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      }),
      body: JSON.stringify(payload)
    });
  } catch (error) {
    throw new UpstreamError('network');
  }
  if (!response.ok) throw new UpstreamError(response.status);
  const body = await response.json();
  if (!Array.isArray(body)) throw new UpstreamError('shape');
  return body;
}

function sendError(res, status, error) {
  res.status(status).json({ ok: false, error });
}

async function handleApproveMember(ctx, res, body) {
  const code = parseCode(body.code);
  if (!code) {
    sendError(res, 400, 'invalid_code');
    return;
  }

  const rows = await restGet(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) + '&select=code,is_member&limit=1'
  );
  if (rows.length === 0) {
    sendError(res, 404, 'code_not_found');
    return;
  }

  const row = rows[0];
  if (row && row.is_member === true) {
    console.log('admin-action approve_member code=' + code + ' prev_is_member=true already_member=true');
    res.status(200).json({
      ok: true,
      action: 'approve_member',
      code,
      is_member: true,
      already_member: true
    });
    return;
  }

  const patched = await restPatch(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code),
    { is_member: true, updated_at: new Date().toISOString() }
  );
  if (patched.length === 0) {
    sendError(res, 404, 'code_not_found');
    return;
  }

  const updated = patched[0] || {};
  const isMember = updated.is_member === true;
  console.log(
    'admin-action approve_member code=' + code +
    ' prev_is_member=' + String(row && row.is_member === true) +
    ' is_member=' + String(isMember)
  );
  res.status(200).json({ ok: true, action: 'approve_member', code, is_member: isMember });
}

function idempotencyGet(key) {
  if (!key) return null;
  const hit = idempotencyStore.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    idempotencyStore.delete(key);
    return null;
  }
  return hit.response;
}

function idempotencySet(key, response) {
  if (!key) return;
  if (idempotencyStore.size >= IDEMPOTENCY_MAX_ENTRIES) {
    for (const [existingKey, entry] of idempotencyStore) {
      if (entry.expiresAt <= Date.now()) idempotencyStore.delete(existingKey);
    }
    while (idempotencyStore.size >= IDEMPOTENCY_MAX_ENTRIES) {
      const oldestKey = idempotencyStore.keys().next().value;
      idempotencyStore.delete(oldestKey);
    }
  }
  idempotencyStore.set(key, {
    expiresAt: Date.now() + IDEMPOTENCY_TTL_MS,
    response
  });
}

async function handleGrantShareKing(ctx, res, body) {
  const code = parseCode(body.code);
  if (!code) {
    sendError(res, 400, 'invalid_code');
    return;
  }

  const resetRemaining = parseIntegerInRange(
    body.reset_remaining,
    DEFAULT_RESET_REMAINING,
    MIN_RESET_REMAINING,
    MAX_RESET_REMAINING
  );
  if (resetRemaining === null) {
    sendError(res, 400, 'invalid_reset_remaining');
    return;
  }

  const bonusDays = parseIntegerInRange(
    body.bonus_days,
    DEFAULT_BONUS_DAYS,
    MIN_BONUS_DAYS,
    MAX_BONUS_DAYS
  );
  if (bonusDays === null) {
    sendError(res, 400, 'invalid_bonus_days');
    return;
  }

  const badge = parseBadge(body.badge);
  if (badge === null) {
    sendError(res, 400, 'invalid_badge');
    return;
  }

  const requestId = parseRequestId(body.request_id);
  if (requestId === undefined) {
    sendError(res, 400, 'invalid_request_id');
    return;
  }

  const idempotencyKey = requestId ? 'grant_share_king|' + code + '|' + requestId : null;
  const previous = idempotencyGet(idempotencyKey);
  if (previous) {
    console.log('admin-action grant_share_king code=' + code + ' duplicate request_id');
    res.status(200).json(Object.assign({}, previous, { duplicate: true }));
    return;
  }

  const rows = await restGet(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) +
      '&select=code,remaining_count,pro_bonus_days,pro_coupons_3d&limit=1'
  );
  if (rows.length === 0) {
    sendError(res, 404, 'code_not_found');
    return;
  }

  const row = rows[0] || {};
  const prevRemaining = row.remaining_count === null || row.remaining_count === undefined
    ? null
    : toInt(row.remaining_count);
  const prevBonus = row.pro_bonus_days === null || row.pro_bonus_days === undefined
    ? null
    : toInt(row.pro_bonus_days);
  const coupons = toInt(row.pro_coupons_3d);

  const newRemaining = resetRemaining;
  const newBonus = (prevBonus === null ? 0 : prevBonus) + bonusDays;
  const proTotalDays = coupons * 3 + newBonus;

  /* 직전 값 조건부 PATCH — 동시 클릭·재시도가 겹치면 한 요청만 반영된다. */
  const remainingFilter = prevRemaining === null ? 'remaining_count=is.null' : 'remaining_count=eq.' + prevRemaining;
  const bonusFilter = prevBonus === null ? 'pro_bonus_days=is.null' : 'pro_bonus_days=eq.' + prevBonus;
  const filter =
    'invite_codes?code=eq.' + encodeURIComponent(code) + '&' + bonusFilter + '&' + remainingFilter;

  const patched = await restPatch(ctx, filter, {
    pro_bonus_days: newBonus,
    remaining_count: newRemaining,
    reward_badge: badge,
    updated_at: new Date().toISOString()
  });

  if (patched.length === 0) {
    console.warn(
      'admin-action grant_share_king conflict code=' + code +
      ' prev_remaining_count=' + String(prevRemaining) +
      ' prev_pro_bonus_days=' + String(prevBonus)
    );
    sendError(res, 409, 'conflict_retry');
    return;
  }

  const response = {
    ok: true,
    action: 'grant_share_king',
    code,
    remaining_count: newRemaining,
    pro_bonus_days: newBonus,
    pro_total_days: proTotalDays,
    reward_badge: badge,
    prev_remaining_count: prevRemaining === null ? 0 : prevRemaining,
    prev_pro_bonus_days: prevBonus === null ? 0 : prevBonus
  };
  if (requestId) response.request_id = requestId;

  console.log(
    'admin-action grant_share_king code=' + code +
    ' remaining ' + String(prevRemaining) + '->' + newRemaining +
    ' pro_bonus_days ' + String(prevBonus) + '->' + newBonus +
    ' pro_total_days=' + proTotalDays
  );

  idempotencySet(idempotencyKey, response);
  res.status(200).json(response);
}

module.exports = async function handler(req, res) {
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

  const expectedToken = process.env.ADMIN_SUMMARY_TOKEN || '';
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!expectedToken || !supabaseUrl || !serviceRoleKey) {
    sendError(res, 500, 'server_misconfigured');
    return;
  }

  const providedToken = extractToken(req);
  if (!constantTimeEqual(providedToken, expectedToken)) {
    sendError(res, 401, 'unauthorized');
    return;
  }

  let body;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    sendError(res, 400, 'invalid_json');
    return;
  }
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    sendError(res, 400, 'invalid_json');
    return;
  }

  const action = typeof body.action === 'string' ? body.action.trim() : '';
  if (action !== 'approve_member' && action !== 'grant_share_king') {
    sendError(res, 400, 'invalid_action');
    return;
  }

  const ctx = { supabaseUrl, serviceRoleKey };

  try {
    if (action === 'approve_member') {
      await handleApproveMember(ctx, res, body);
    } else {
      await handleGrantShareKing(ctx, res, body);
    }
  } catch (error) {
    const code = error && typeof error.code === 'string' ? error.code : 'unknown';
    const safeCode = code.replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    /* 상태 코드·action·code 만 남긴다. 스택·업스트림 원문·토큰·키는 남기지 않는다. */
    console.error('admin-action upstream failure action=' + action + ' error=' + safeCode);
    sendError(res, 502, 'upstream_failed');
  }
};

module.exports._internal = {
  parseCode,
  parseIntegerInRange,
  parseBadge,
  parseRequestId,
  constantTimeEqual,
  idempotencyStore,
  IDEMPOTENCY_TTL_MS
};
