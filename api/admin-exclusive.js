'use strict';

/**
 * 수업모아 — [수업모아 단독 의뢰] 관리자 API (Vercel Serverless Function) · v4.6.11
 *
 * 인증: x-admin-token 헤더 또는 Authorization: Bearer <ADMIN_SUMMARY_TOKEN> (상수시간 비교)
 *       — 기존 /api/admin-summary · /api/admin-action 과 같은 방식.
 *       ADMIN_TOKEN 환경변수가 따로 설정돼 있으면 그 토큰도 인정(기존 /api/board 와 동일).
 * 환경변수(서버 전용): ADMIN_SUMMARY_TOKEN, ADMIN_TOKEN(선택), SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *
 * ---------------------------------------------------------------------------
 * GET /api/admin-exclusive
 *   - 응답 200:
 *     {
 *       ok: true,
 *       totalApplications: 0,
 *       applications: [ ...전체 지원자 목록(created_at desc · 원소는 아래 공고별 applications 와 같은 모양) ],
 *       postings: [
 *         {
 *           id, sido, sigungu, neighborhood, subject, dayOfWeek,
 *           timeLabel, classInfoLabel, status, postedAt, deadline, sortOrder,
 *           internalSchoolName, internalNote,          // 관리자 전용(학교명 · 내부 메모)
 *           applicationCount,
 *           applications: [
 *             { id, postingId, name, phone, area, availableDays, careerSummary,
 *               status, adminMemo, hasAccount, createdAt, updatedAt }
 *           ]
 *         }
 *       ]
 *     }
 *   - 공고 정렬: sort_order asc → posted_at desc · 공고별 지원자 정렬: created_at desc
 *   - user_id(UUID)는 응답에 넣지 않고 hasAccount(boolean)만 내보낸다.
 *
 * PATCH /api/admin-exclusive  (Content-Type: application/json)
 *   - 요청 body: {
 *       applicationId: uuid,                              // 필수
 *       status?: 'new'|'reviewing'|'contacted'|'confirmed'|'rejected',
 *       adminMemo?: string (0~1000자 · '' 이면 메모 비움)
 *     }
 *     status · adminMemo 중 최소 하나는 있어야 하며, 보낸 값만 바꾼다.
 *   - 응답 200: { ok:true, application:{ id, postingId, name, phone, area, availableDays,
 *        careerSummary, status, adminMemo, hasAccount, createdAt, updatedAt } }
 *   - 상태 의미: new=접수 · reviewing=검토중 · contacted=연락완료 · confirmed=확정 · rejected=보류·마감
 *
 * 에러: { ok:false, error:'<code>' }  (스택·업스트림 원문·키는 노출/로그 금지)
 *   400 invalid_json | invalid_application_id | invalid_status | invalid_admin_memo | nothing_to_update
 *   401 unauthorized · 404 application_not_found · 405 method_not_allowed
 *   500 server_misconfigured · 502 upstream_failed
 *
 * 테이블: public.exclusive_postings · public.exclusive_applications (RLS 전면 차단, service_role 전용)
 *   — supabase/03_exclusive_postings.sql
 */

const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-admin-token',
  'Access-Control-Max-Age': '600'
};

const APPLICATION_STATUSES = ['new', 'reviewing', 'contacted', 'confirmed', 'rejected'];
const DEFAULT_TIME_LABEL = '시간 협의';
const DEFAULT_CLASS_INFO_LABEL = '수강 인원 기준';
const MAX_ADMIN_MEMO_CHARS = 1000;
const MAX_POSTINGS = 200;
const MAX_APPLICATIONS = 1000;
const MAX_BODY_BYTES = 16 * 1024;

const POSTING_COLUMNS = [
  'id',
  'sido',
  'sigungu',
  'neighborhood',
  'subject',
  'day_of_week',
  'time_label',
  'class_info_label',
  'status',
  'sort_order',
  'posted_at',
  'deadline',
  'internal_school_name',
  'internal_note'
].join(',');

const APPLICATION_COLUMNS = [
  'id',
  'posting_id',
  'name',
  'phone',
  'area',
  'available_days',
  'career_summary',
  'status',
  'admin_memo',
  'user_id',
  'created_at',
  'updated_at'
].join(',');

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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

function matchesAnyToken(provided, expectedList) {
  let matched = false;
  for (const expected of expectedList || []) {
    if (constantTimeEqual(provided, expected)) matched = true;
  }
  return matched;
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

function sendError(res, status, error) {
  res.status(status).json({ ok: false, error });
}

/* Vercel 은 JSON 본문을 req.body 로 파싱해 준다. 문자열/버퍼/스트림도 받는다. */
async function readJsonBody(req) {
  let raw = req ? req.body : undefined;

  if (raw !== undefined && raw !== null) {
    if (typeof raw === 'string') {
      if (Buffer.byteLength(raw, 'utf8') > MAX_BODY_BYTES) throw new Error('body_too_large');
      return parseJsonObject(raw);
    }
    if (Buffer.isBuffer(raw)) {
      if (raw.length > MAX_BODY_BYTES) throw new Error('body_too_large');
      return parseJsonObject(raw.toString('utf8'));
    }
    if (typeof raw === 'object') {
      if (Array.isArray(raw)) throw new Error('invalid_json');
      return raw;
    }
    throw new Error('invalid_json');
  }

  if (!req || typeof req.on !== 'function') throw new Error('invalid_json');

  const text = await new Promise((resolve, reject) => {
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
    req.on('error', () => reject(new Error('invalid_json')));
  });
  return parseJsonObject(text);
}

function parseJsonObject(text) {
  const trimmed = String(text || '').trim();
  if (!trimmed) throw new Error('invalid_json');
  let parsed;
  try {
    parsed = JSON.parse(trimmed);
  } catch (error) {
    throw new Error('invalid_json');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('invalid_json');
  return parsed;
}

function toInt(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function toIsoSeconds(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function parseUuid(value) {
  if (typeof value !== 'string') return null;
  const str = value.trim().toLowerCase();
  return UUID_PATTERN.test(str) ? str : null;
}

/* 관리자 메모: 제어문자 제거(개행 유지), 꺾쇠 제거, '' 허용(비우기), 길이 초과 null */
function sanitizeMemo(value, max) {
  if (typeof value !== 'string') return null;
  let str = value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
  str = str.replace(/\t/g, ' ').replace(/[<>]/g, '');
  str = str.replace(/\n{4,}/g, '\n\n\n').trim();
  if (Array.from(str).length > max) return null;
  return str;
}

/* ------------------------------------------------------------------ */
/* 응답 매핑                                                           */
/* ------------------------------------------------------------------ */

function toAdminApplication(row) {
  return {
    id: String(row.id || ''),
    postingId: String(row.posting_id || ''),
    name: String(row.name || ''),
    phone: String(row.phone || ''),
    area: String(row.area || ''),
    availableDays: String(row.available_days || ''),
    careerSummary: String(row.career_summary || ''),
    status: APPLICATION_STATUSES.indexOf(row.status) === -1 ? 'new' : row.status,
    adminMemo: typeof row.admin_memo === 'string' ? row.admin_memo : '',
    hasAccount: !!(row.user_id),
    createdAt: toIsoSeconds(row.created_at),
    updatedAt: toIsoSeconds(row.updated_at)
  };
}

function toAdminPosting(row, applications) {
  const timeLabel = typeof row.time_label === 'string' && row.time_label.trim()
    ? row.time_label.trim()
    : DEFAULT_TIME_LABEL;
  const classInfoLabel = typeof row.class_info_label === 'string' && row.class_info_label.trim()
    ? row.class_info_label.trim()
    : DEFAULT_CLASS_INFO_LABEL;
  const deadline = row.deadline ? String(row.deadline).slice(0, 10) : null;
  const list = Array.isArray(applications) ? applications : [];
  return {
    id: String(row.id || ''),
    sido: String(row.sido || ''),
    sigungu: String(row.sigungu || ''),
    neighborhood: String(row.neighborhood || ''),
    subject: String(row.subject || ''),
    dayOfWeek: String(row.day_of_week || ''),
    timeLabel,
    classInfoLabel,
    status: row.status === 'closed' ? 'closed' : 'open',
    postedAt: toIsoSeconds(row.posted_at),
    deadline: deadline || null,
    sortOrder: toInt(row.sort_order),
    internalSchoolName: String(row.internal_school_name || ''),
    internalNote: typeof row.internal_note === 'string' ? row.internal_note : '',
    applicationCount: list.length,
    applications: list
  };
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
  if (!response.ok) throw new UpstreamError(response.status);
  let body = null;
  try {
    const text = await response.text();
    if (text) {
      try {
        body = JSON.parse(text);
      } catch (error) {
        body = null;
      }
    }
  } catch (error) {
    body = null;
  }
  if (!Array.isArray(body)) throw new UpstreamError('shape');
  return body;
}

/* ------------------------------------------------------------------ */
/* 핸들러 본문                                                         */
/* ------------------------------------------------------------------ */

async function handleGet(ctx, res) {
  const [postingRows, applicationRows] = await Promise.all([
    restFetch(
      ctx,
      'GET',
      'exclusive_postings?select=' + POSTING_COLUMNS +
        '&order=sort_order.asc,posted_at.desc&limit=' + MAX_POSTINGS
    ),
    restFetch(
      ctx,
      'GET',
      'exclusive_applications?select=' + APPLICATION_COLUMNS +
        '&order=created_at.desc&limit=' + MAX_APPLICATIONS
    )
  ]);

  const byPosting = new Map();
  const allApplications = [];
  for (const row of applicationRows) {
    const application = toAdminApplication(row);
    allApplications.push(application);
    const key = String(row.posting_id || '');
    if (!byPosting.has(key)) byPosting.set(key, []);
    byPosting.get(key).push(application);
  }

  const postings = postingRows.map((row) =>
    toAdminPosting(row, byPosting.get(String(row.id || '')) || [])
  );

  res.status(200).json({
    ok: true,
    totalApplications: applicationRows.length,
    applications: allApplications,
    postings
  });
}

async function handlePatch(ctx, res, req) {
  let body;
  try {
    body = await readJsonBody(req);
  } catch (error) {
    const msg = error && error.message === 'body_too_large' ? 'body_too_large' : 'invalid_json';
    sendError(res, msg === 'body_too_large' ? 413 : 400, msg);
    return;
  }

  const applicationId = parseUuid(body.applicationId);
  if (!applicationId) {
    sendError(res, 400, 'invalid_application_id');
    return;
  }

  const updates = {};

  if (body.status !== undefined) {
    if (typeof body.status !== 'string') {
      sendError(res, 400, 'invalid_status');
      return;
    }
    const status = body.status.trim().toLowerCase();
    if (APPLICATION_STATUSES.indexOf(status) === -1) {
      sendError(res, 400, 'invalid_status');
      return;
    }
    updates.status = status;
  }

  if (body.adminMemo !== undefined) {
    const memo = sanitizeMemo(body.adminMemo, MAX_ADMIN_MEMO_CHARS);
    if (memo === null) {
      sendError(res, 400, 'invalid_admin_memo');
      return;
    }
    updates.admin_memo = memo;
  }

  if (Object.keys(updates).length === 0) {
    sendError(res, 400, 'nothing_to_update');
    return;
  }

  const rows = await restFetch(
    ctx,
    'PATCH',
    'exclusive_applications?id=eq.' + encodeURIComponent(applicationId) +
      '&select=' + APPLICATION_COLUMNS,
    {
      headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
      payload: updates
    }
  );

  if (rows.length === 0) {
    sendError(res, 404, 'application_not_found');
    return;
  }

  res.status(200).json({ ok: true, application: toAdminApplication(rows[0]) });
}

/* ------------------------------------------------------------------ */
/* 핸들러                                                              */
/* ------------------------------------------------------------------ */

module.exports = async function handler(req, res) {
  applyCommonHeaders(res);

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET' && req.method !== 'PATCH') {
    res.setHeader('Allow', 'GET, PATCH, OPTIONS');
    sendError(res, 405, 'method_not_allowed');
    return;
  }

  const adminTokens = [process.env.ADMIN_SUMMARY_TOKEN, process.env.ADMIN_TOKEN]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (adminTokens.length === 0 || !supabaseUrl || !serviceRoleKey) {
    sendError(res, 500, 'server_misconfigured');
    return;
  }

  const providedToken = extractToken(req);
  if (!matchesAnyToken(providedToken, adminTokens)) {
    sendError(res, 401, 'unauthorized');
    return;
  }

  const ctx = { supabaseUrl, serviceRoleKey };

  try {
    if (req.method === 'GET') {
      await handleGet(ctx, res);
    } else {
      await handlePatch(ctx, res, req);
    }
  } catch (error) {
    const code =
      error && typeof error.code === 'string'
        ? error.code
        : error && typeof error.message === 'string'
          ? error.message
          : 'unknown';
    const safeCode = String(code).replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    /* 상태 코드·오류 코드만 남긴다. 스택·업스트림 원문·토큰·키·지원자 정보는 남기지 않는다. */
    console.error('admin-exclusive upstream failure error=' + safeCode);
    if (!res.headersSent) sendError(res, 502, 'upstream_failed');
  }
};

module.exports._internal = {
  APPLICATION_STATUSES,
  MAX_ADMIN_MEMO_CHARS,
  POSTING_COLUMNS,
  APPLICATION_COLUMNS,
  constantTimeEqual,
  parseUuid,
  sanitizeMemo,
  toAdminApplication,
  toAdminPosting
};
