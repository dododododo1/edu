'use strict';

/**
 * 수업모아 — 관리자 운영 액션 API (Vercel Serverless Function) · v4.6.9
 *
 * POST /api/admin-action
 *   - 인증: x-admin-token 헤더 또는 Authorization: Bearer <ADMIN_SUMMARY_TOKEN> (상수시간 비교)
 *   - 환경변수: ADMIN_SUMMARY_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (서버에서만 읽음)
 *   - 공통 body: { action, request_id?: 1~64자 [A-Za-z0-9_-] }
 *       같은 action+code+request_id 재시도는 10분간 같은 응답에 duplicate:true (재지급 없음)
 *   - 모든 성공 액션은 admin_audit_logs 에 1행 INSERT (actor 'admin_token') 후 응답에 audit_id.
 *     감사 로그 INSERT 실패는 액션 자체를 실패시키지 않는다(audit_id: null). duplicate 응답은 감사 로그를 다시 쓰지 않음.
 *   - action 1: approve_member { code, request_id? }
 *       invite_codes.is_member = true. 이미 정회원이면 already_member:true.
 *   - action 2: approve_members { codes[1~100], reason(1~200자 필수), request_id? }
 *       대기 회원 일괄 승인. 응답 { approved[], already_member[], not_found[], total_requested }.
 *   - action 3: grant_share_king { code, reset_remaining?=10 (1~100), bonus_days?=7 (0~365),
 *       badge?='오늘의 공유왕' (≤20자), reason(1~200자 필수), request_id? }
 *       pro_bonus_days 누적 합산, remaining_count 리셋, reward_badge 변경. 직전 값 조건부 PATCH(409 conflict_retry).
 *   - action 4: set_unlimited { code, is_unlimited:boolean, reason(필수), request_id? }
 *       조건부 PATCH. 오너 코드 C6N26QL3 를 OFF 로 바꾸려 하면 409 owner_code_protected.
 *   - action 5: adjust_bonus { code, mode:'add'|'set', days, reason(필수), request_id? }
 *       add: days 1~3650 (prev+days), set: days 0~3650 (days). pro_bonus_days 만 변경.
 *   - 개인정보(이메일·UID·토큰·원문 이름)는 응답과 로그 어디에도 남기지 않는다.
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

const OWNER_INVITE_CODE = 'C6N26QL3';

const DEFAULT_RESET_REMAINING = 10;
const MIN_RESET_REMAINING = 1;
const MAX_RESET_REMAINING = 100;

const DEFAULT_BONUS_DAYS = 7;
const MIN_BONUS_DAYS = 0;
const MAX_BONUS_DAYS = 365;

const MIN_ADJUST_DAYS = 0;
const MAX_ADJUST_DAYS = 3650;

const DEFAULT_BADGE = '오늘의 공유왕';
const MAX_BADGE_CHARS = 20;

const MIN_REASON_CHARS = 1;
const MAX_REASON_CHARS = 200;

const MIN_BATCH_CODES = 1;
const MAX_BATCH_CODES = 100;

const AUDIT_ACTION_APPROVE_MEMBER = 'approve_member';
const AUDIT_ACTION_APPROVE_MEMBERS = 'approve_members';
const AUDIT_ACTION_GRANT_SHARE_KING = 'grant_share_king';
const AUDIT_ACTION_SET_UNLIMITED = 'set_unlimited';
const AUDIT_ACTION_ADJUST_BONUS = 'adjust_bonus';

const KNOWN_ACTIONS = [
  'approve_member',
  'approve_members',
  'grant_share_king',
  'set_unlimited',
  'adjust_bonus'
];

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

/* 사유: 공백만 불가, 1~200자(코드포인트) → 트림된 문자열. 실패 시 null */
function parseReason(value) {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  const len = Array.from(trimmed).length;
  if (len < MIN_REASON_CHARS || len > MAX_REASON_CHARS) return null;
  return trimmed;
}

/* approve_members codes: 배열 1~100개, 각 trim+uppercase 후 CODE_PATTERN. 정규화된 중복 제거 배열 또는 null */
function parseCodesList(value) {
  if (!Array.isArray(value)) return null;
  if (value.length < MIN_BATCH_CODES || value.length > MAX_BATCH_CODES) return null;
  const seen = new Set();
  const out = [];
  for (const item of value) {
    const code = parseCode(item);
    if (!code) return null;
    if (seen.has(code)) continue;
    seen.add(code);
    out.push(code);
  }
  if (out.length === 0) return null;
  return out;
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

/* admin_audit_logs 1행 INSERT. 테이블이 없거나 실패해도 액션은 계속 진행 — audit_id null. */
async function writeAudit(ctx, entry) {
  const payload = {
    actor: 'admin_token',
    action: String(entry.action || '').slice(0, 40),
    target_type: String(entry.target_type || 'invite_code').slice(0, 20),
    target_id: String(entry.target_id || '').slice(0, 64),
    code: String(entry.code || '').slice(0, 16),
    reason: String(entry.reason || '').slice(0, 300),
    before_state: entry.before_state && typeof entry.before_state === 'object' ? entry.before_state : {},
    after_state: entry.after_state && typeof entry.after_state === 'object' ? entry.after_state : {},
    request_id: entry.request_id ? String(entry.request_id).slice(0, 64) : null
  };
  try {
    const response = await fetch(ctx.supabaseUrl + '/rest/v1/admin_audit_logs', {
      method: 'POST',
      headers: supabaseHeaders(ctx.serviceRoleKey, {
        'Content-Type': 'application/json',
        Prefer: 'return=representation'
      }),
      body: JSON.stringify(payload)
    });
    if (!response.ok) return null;
    const body = await response.json();
    const row = Array.isArray(body) ? body[0] : body;
    if (!row || row.id === undefined || row.id === null) return null;
    const id = Number(row.id);
    return Number.isFinite(id) ? id : null;
  } catch (error) {
    return null;
  }
}

function sendError(res, status, error) {
  res.status(status).json({ ok: false, error });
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

function idempotencyKeyFor(action, keyPart, requestId) {
  if (!requestId) return null;
  return action + '|' + keyPart + '|' + requestId;
}

function sendDuplicateIfHit(res, action, keyPart, requestId) {
  const key = idempotencyKeyFor(action, keyPart, requestId);
  const previous = idempotencyGet(key);
  if (!previous) return { key, hit: false };
  console.log('admin-action ' + action + ' duplicate request_id');
  res.status(200).json(Object.assign({}, previous, { duplicate: true }));
  return { key, hit: true };
}

/* ------------------------------------------------------------------ */
/* approve_member                                                      */
/* ------------------------------------------------------------------ */

async function handleApproveMember(ctx, res, body, requestId) {
  const code = parseCode(body.code);
  if (!code) {
    sendError(res, 400, 'invalid_code');
    return;
  }

  const idem = sendDuplicateIfHit(res, 'approve_member', code, requestId);
  if (idem.hit) return;

  const auditReason = typeof body.reason === 'string' ? body.reason.trim().slice(0, MAX_REASON_CHARS) : '';

  const rows = await restGet(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) + '&select=code,is_member&limit=1'
  );
  if (rows.length === 0) {
    sendError(res, 404, 'code_not_found');
    return;
  }

  const row = rows[0] || {};
  if (row.is_member === true) {
    const auditId = await writeAudit(ctx, {
      action: AUDIT_ACTION_APPROVE_MEMBER,
      code,
      reason: auditReason,
      before_state: { is_member: true },
      after_state: { is_member: true },
      request_id: requestId
    });
    const response = {
      ok: true,
      action: 'approve_member',
      code,
      is_member: true,
      already_member: true,
      audit_id: auditId
    };
    if (requestId) response.request_id = requestId;
    idempotencySet(idem.key, response);
    console.log('admin-action approve_member code=' + code + ' prev_is_member=true already_member=true');
    res.status(200).json(response);
    return;
  }

  /* 직전 값(false/null) 조건부 PATCH — 동시 승인 요청이 겹치면 한쪽만 반영된다. */
  const memberFilter =
    row.is_member === null || row.is_member === undefined ? 'is_member=is.null' : 'is_member=eq.false';
  const patched = await restPatch(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) + '&' + memberFilter,
    { is_member: true, updated_at: new Date().toISOString() }
  );

  if (patched.length === 0) {
    /* 다른 요청이 먼저 승인했는지 확인 */
    const after = await restGet(
      ctx,
      'invite_codes?code=eq.' + encodeURIComponent(code) + '&select=code,is_member&limit=1'
    );
    if (after.length === 0) {
      sendError(res, 404, 'code_not_found');
      return;
    }
    if (after[0] && after[0].is_member === true) {
      const auditId = await writeAudit(ctx, {
        action: AUDIT_ACTION_APPROVE_MEMBER,
        code,
        reason: auditReason,
        before_state: { is_member: true },
        after_state: { is_member: true },
        request_id: requestId
      });
      const response = {
        ok: true,
        action: 'approve_member',
        code,
        is_member: true,
        already_member: true,
        audit_id: auditId
      };
      if (requestId) response.request_id = requestId;
      idempotencySet(idem.key, response);
      res.status(200).json(response);
      return;
    }
    sendError(res, 409, 'conflict_retry');
    return;
  }

  const updated = patched[0] || {};
  const isMember = updated.is_member === true;
  const auditId = await writeAudit(ctx, {
    action: AUDIT_ACTION_APPROVE_MEMBER,
    code,
    reason: auditReason,
    before_state: { is_member: false },
    after_state: { is_member: isMember },
    request_id: requestId
  });
  const response = {
    ok: true,
    action: 'approve_member',
    code,
    is_member: isMember,
    audit_id: auditId
  };
  if (requestId) response.request_id = requestId;
  idempotencySet(idem.key, response);
  console.log(
    'admin-action approve_member code=' + code +
    ' prev_is_member=false is_member=' + String(isMember)
  );
  res.status(200).json(response);
}

/* ------------------------------------------------------------------ */
/* approve_members (일괄 승인)                                          */
/* ------------------------------------------------------------------ */

async function handleApproveMembers(ctx, res, body, requestId) {
  const codes = parseCodesList(body.codes);
  if (!codes) {
    sendError(res, 400, 'invalid_codes');
    return;
  }
  const reason = parseReason(body.reason);
  if (reason === null) {
    sendError(res, 400, 'invalid_reason');
    return;
  }

  const idem = sendDuplicateIfHit(res, 'approve_members', codes.join(','), requestId);
  if (idem.hit) return;

  const rows = await restGet(
    ctx,
    'invite_codes?code=in.(' + codes.join(',') + ')&select=code,is_member'
  );
  const rowByCode = new Map();
  for (const row of rows) {
    if (row && typeof row.code === 'string') rowByCode.set(row.code, row);
  }

  const notFound = [];
  const alreadyMember = [];
  const pending = [];
  for (const code of codes) {
    const row = rowByCode.get(code);
    if (!row) notFound.push(code);
    else if (row.is_member === true) alreadyMember.push(code);
    else pending.push(code);
  }

  let approved = [];
  if (pending.length > 0) {
    const patched = await restPatch(
      ctx,
      'invite_codes?code=in.(' + pending.join(',') + ')',
      { is_member: true, updated_at: new Date().toISOString() }
    );
    const approvedSet = new Set();
    for (const row of patched) {
      if (row && typeof row.code === 'string') approvedSet.add(row.code);
    }
    approved = pending.filter((code) => approvedSet.has(code));
    /* PATCH 응답에서 빠진 코드는 다른 요청이 먼저 승인한 것으로 본다 */
    for (const code of pending) {
      if (!approvedSet.has(code)) alreadyMember.push(code);
    }
  }

  const auditId = await writeAudit(ctx, {
    action: AUDIT_ACTION_APPROVE_MEMBERS,
    code: '',
    reason,
    before_state: {
      total_requested: codes.length,
      already_member_count: alreadyMember.length,
      not_found_count: notFound.length
    },
    after_state: {
      approved_count: approved.length,
      approved_codes: approved
    },
    request_id: requestId
  });

  const response = {
    ok: true,
    action: 'approve_members',
    approved,
    already_member: alreadyMember,
    not_found: notFound,
    total_requested: codes.length,
    reason,
    audit_id: auditId
  };
  if (requestId) response.request_id = requestId;
  idempotencySet(idem.key, response);
  console.log(
    'admin-action approve_members total=' + codes.length +
    ' approved=' + approved.length +
    ' already=' + alreadyMember.length +
    ' not_found=' + notFound.length
  );
  res.status(200).json(response);
}

/* ------------------------------------------------------------------ */
/* grant_share_king                                                    */
/* ------------------------------------------------------------------ */

async function handleGrantShareKing(ctx, res, body, requestId) {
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

  const reason = parseReason(body.reason);
  if (reason === null) {
    sendError(res, 400, 'invalid_reason');
    return;
  }

  const idem = sendDuplicateIfHit(res, 'grant_share_king', code, requestId);
  if (idem.hit) return;

  const rows = await restGet(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) +
      '&select=code,remaining_count,pro_bonus_days,pro_coupons_3d,reward_badge&limit=1'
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
  const prevBadge = typeof row.reward_badge === 'string' && row.reward_badge ? row.reward_badge : null;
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

  const auditId = await writeAudit(ctx, {
    action: AUDIT_ACTION_GRANT_SHARE_KING,
    code,
    reason,
    before_state: {
      remaining_count: prevRemaining === null ? 0 : prevRemaining,
      pro_bonus_days: prevBonus === null ? 0 : prevBonus,
      reward_badge: prevBadge
    },
    after_state: {
      remaining_count: newRemaining,
      pro_bonus_days: newBonus,
      reward_badge: badge
    },
    request_id: requestId
  });

  const response = {
    ok: true,
    action: 'grant_share_king',
    code,
    remaining_count: newRemaining,
    pro_bonus_days: newBonus,
    pro_total_days: proTotalDays,
    reward_badge: badge,
    prev_remaining_count: prevRemaining === null ? 0 : prevRemaining,
    prev_pro_bonus_days: prevBonus === null ? 0 : prevBonus,
    reason,
    audit_id: auditId
  };
  if (requestId) response.request_id = requestId;

  console.log(
    'admin-action grant_share_king code=' + code +
    ' remaining ' + String(prevRemaining) + '->' + newRemaining +
    ' pro_bonus_days ' + String(prevBonus) + '->' + newBonus +
    ' pro_total_days=' + proTotalDays
  );

  idempotencySet(idem.key, response);
  res.status(200).json(response);
}

/* ------------------------------------------------------------------ */
/* set_unlimited                                                       */
/* ------------------------------------------------------------------ */

async function handleSetUnlimited(ctx, res, body, requestId) {
  const code = parseCode(body.code);
  if (!code) {
    sendError(res, 400, 'invalid_code');
    return;
  }

  if (typeof body.is_unlimited !== 'boolean') {
    sendError(res, 400, 'invalid_is_unlimited');
    return;
  }
  const target = body.is_unlimited;

  const reason = parseReason(body.reason);
  if (reason === null) {
    sendError(res, 400, 'invalid_reason');
    return;
  }

  if (code === OWNER_INVITE_CODE && target === false) {
    sendError(res, 409, 'owner_code_protected');
    return;
  }

  const idem = sendDuplicateIfHit(res, 'set_unlimited', code, requestId);
  if (idem.hit) return;

  const rows = await restGet(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) +
      '&select=code,is_unlimited,remaining_count,pro_bonus_days,reward_badge&limit=1'
  );
  if (rows.length === 0) {
    sendError(res, 404, 'code_not_found');
    return;
  }

  const row = rows[0] || {};
  const rawPrev = row.is_unlimited;
  const prev = rawPrev === true;
  const prevRemaining = row.remaining_count === null || row.remaining_count === undefined
    ? null
    : toInt(row.remaining_count);
  const prevBonus = row.pro_bonus_days === null || row.pro_bonus_days === undefined
    ? null
    : toInt(row.pro_bonus_days);
  const prevBadge = typeof row.reward_badge === 'string' && row.reward_badge ? row.reward_badge : null;

  if (prev === target) {
    const auditId = await writeAudit(ctx, {
      action: AUDIT_ACTION_SET_UNLIMITED,
      code,
      reason,
      before_state: { is_unlimited: prev, remaining_count: prevRemaining === null ? 0 : prevRemaining },
      after_state: { is_unlimited: target, remaining_count: prevRemaining === null ? 0 : prevRemaining },
      request_id: requestId
    });
    const response = {
      ok: true,
      action: 'set_unlimited',
      code,
      prev_is_unlimited: prev,
      is_unlimited: target,
      already_state: true,
      reason,
      audit_id: auditId
    };
    if (requestId) response.request_id = requestId;
    idempotencySet(idem.key, response);
    res.status(200).json(response);
    return;
  }

  const prevFilter =
    rawPrev === null || rawPrev === undefined
      ? 'is_unlimited=is.null'
      : 'is_unlimited=eq.' + (prev ? 'true' : 'false');
  const patched = await restPatch(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) + '&' + prevFilter,
    { is_unlimited: target, updated_at: new Date().toISOString() }
  );
  if (patched.length === 0) {
    sendError(res, 409, 'conflict_retry');
    return;
  }

  const auditId = await writeAudit(ctx, {
    action: AUDIT_ACTION_SET_UNLIMITED,
    code,
    reason,
    before_state: {
      is_unlimited: prev,
      remaining_count: prevRemaining === null ? 0 : prevRemaining,
      pro_bonus_days: prevBonus === null ? 0 : prevBonus,
      reward_badge: prevBadge
    },
    after_state: {
      is_unlimited: target,
      remaining_count: prevRemaining === null ? 0 : prevRemaining,
      pro_bonus_days: prevBonus === null ? 0 : prevBonus,
      reward_badge: prevBadge
    },
    request_id: requestId
  });

  const response = {
    ok: true,
    action: 'set_unlimited',
    code,
    prev_is_unlimited: prev,
    is_unlimited: target,
    reason,
    audit_id: auditId
  };
  if (requestId) response.request_id = requestId;
  idempotencySet(idem.key, response);
  console.log('admin-action set_unlimited code=' + code + ' ' + String(prev) + '->' + String(target));
  res.status(200).json(response);
}

/* ------------------------------------------------------------------ */
/* adjust_bonus                                                        */
/* ------------------------------------------------------------------ */

async function handleAdjustBonus(ctx, res, body, requestId) {
  const code = parseCode(body.code);
  if (!code) {
    sendError(res, 400, 'invalid_code');
    return;
  }

  const mode = body.mode === 'add' || body.mode === 'set' ? body.mode : null;
  if (!mode) {
    sendError(res, 400, 'invalid_mode');
    return;
  }

  let days;
  if (typeof body.days !== 'number' || !Number.isInteger(body.days)) {
    sendError(res, 400, 'invalid_days');
    return;
  }
  days = body.days;
  if (mode === 'add') {
    if (days < 1 || days > MAX_ADJUST_DAYS) {
      sendError(res, 400, 'invalid_days');
      return;
    }
  } else if (days < MIN_ADJUST_DAYS || days > MAX_ADJUST_DAYS) {
    sendError(res, 400, 'invalid_days');
    return;
  }

  const reason = parseReason(body.reason);
  if (reason === null) {
    sendError(res, 400, 'invalid_reason');
    return;
  }

  const idem = sendDuplicateIfHit(res, 'adjust_bonus', code, requestId);
  if (idem.hit) return;

  const rows = await restGet(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) +
      '&select=code,pro_bonus_days,pro_coupons_3d&limit=1'
  );
  if (rows.length === 0) {
    sendError(res, 404, 'code_not_found');
    return;
  }

  const row = rows[0] || {};
  const rawPrevBonus = row.pro_bonus_days;
  const prevBonus = rawPrevBonus === null || rawPrevBonus === undefined ? 0 : toInt(rawPrevBonus);
  const coupons = toInt(row.pro_coupons_3d);
  const newBonus = mode === 'add' ? prevBonus + days : days;
  const proTotalDays = coupons * 3 + newBonus;

  const bonusFilter =
    rawPrevBonus === null || rawPrevBonus === undefined
      ? 'pro_bonus_days=is.null'
      : 'pro_bonus_days=eq.' + prevBonus;
  const patched = await restPatch(
    ctx,
    'invite_codes?code=eq.' + encodeURIComponent(code) + '&' + bonusFilter,
    { pro_bonus_days: newBonus, updated_at: new Date().toISOString() }
  );
  if (patched.length === 0) {
    sendError(res, 409, 'conflict_retry');
    return;
  }

  const auditId = await writeAudit(ctx, {
    action: AUDIT_ACTION_ADJUST_BONUS,
    code,
    reason,
    before_state: { pro_bonus_days: prevBonus },
    after_state: { pro_bonus_days: newBonus },
    request_id: requestId
  });

  const response = {
    ok: true,
    action: 'adjust_bonus',
    code,
    mode,
    days,
    prev_pro_bonus_days: prevBonus,
    pro_bonus_days: newBonus,
    pro_total_days: proTotalDays,
    reason,
    audit_id: auditId
  };
  if (requestId) response.request_id = requestId;
  idempotencySet(idem.key, response);
  console.log(
    'admin-action adjust_bonus code=' + code + ' mode=' + mode + ' days=' + days +
    ' pro_bonus_days ' + prevBonus + '->' + newBonus
  );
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
  if (KNOWN_ACTIONS.indexOf(action) === -1) {
    sendError(res, 400, 'invalid_action');
    return;
  }

  const requestId = parseRequestId(body.request_id);
  if (requestId === undefined) {
    sendError(res, 400, 'invalid_request_id');
    return;
  }

  const ctx = { supabaseUrl, serviceRoleKey };

  try {
    if (action === 'approve_member') {
      await handleApproveMember(ctx, res, body, requestId);
    } else if (action === 'approve_members') {
      await handleApproveMembers(ctx, res, body, requestId);
    } else if (action === 'grant_share_king') {
      await handleGrantShareKing(ctx, res, body, requestId);
    } else if (action === 'set_unlimited') {
      await handleSetUnlimited(ctx, res, body, requestId);
    } else {
      await handleAdjustBonus(ctx, res, body, requestId);
    }
  } catch (error) {
    const code = error && typeof error.code === 'string' ? error.code : 'unknown';
    const safeCode = code.replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    /* 상태 코드·action·code 만 남긴다. 스택·업스트림 원문·토큰·키는 남기지 않는다. */
    console.error('admin-action upstream failure action=' + action + ' error=' + safeCode);
    if (!res.headersSent) sendError(res, 502, 'upstream_failed');
  }
};

module.exports._internal = {
  parseCode,
  parseIntegerInRange,
  parseBadge,
  parseRequestId,
  parseReason,
  parseCodesList,
  constantTimeEqual,
  idempotencyStore,
  IDEMPOTENCY_TTL_MS,
  OWNER_INVITE_CODE
};
