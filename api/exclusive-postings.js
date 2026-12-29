'use strict';

/**
 * 수업모아 — [수업모아 단독 의뢰] 공개 공고 목록 API (Vercel Serverless Function)
 *
 * GET /api/exclusive-postings?status=open|closed|all
 *   - 공개 엔드포인트(로그인 불필요). CORS 허용.
 *   - status 생략 시 all. 그 밖의 값은 400 invalid_status.
 *   - 응답 200:
 *     {
 *       ok: true,
 *       postings: [
 *         {
 *           id: uuid,
 *           sido, sigungu, neighborhood, subject, dayOfWeek,
 *           timeLabel,           // 비어 있으면 '시간 협의'
 *           classInfoLabel,      // 비어 있으면 '수강 인원 기준' (고정 강사료/시급 표현 없음)
 *           status,              // 'open' | 'closed'
 *           postedAt,            // ISO 8601 (UTC, 초 단위) 예: '2026-12-29T12:00:00Z'
 *           deadline             // 'YYYY-MM-DD' | null (null = 미정·상시)
 *         }
 *       ]
 *     }
 *   - 정렬: sort_order asc → posted_at desc
 *   - internal_school_name(학교명)·internal_note(내부 메모)는 SELECT 컬럼 자체에서 제외해
 *     어떤 경우에도 응답에 포함되지 않는다. (select=* 사용 금지)
 *   - 에러: { ok:false, error:'<code>' }
 *       400 invalid_status · 405 method_not_allowed
 *       500 server_misconfigured · 502 upstream_failed
 *   - 환경변수(서버 전용): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   - 테이블: public.exclusive_postings (RLS 전면 차단, service_role 전용)
 *     — supabase/03_exclusive_postings.sql
 */

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600'
};

const DEFAULT_TIME_LABEL = '시간 협의';
const DEFAULT_CLASS_INFO_LABEL = '수강 인원 기준';
const STATUSES = ['open', 'closed'];
const MAX_POSTINGS = 200;

/* 공개 응답에 내보내도 되는 컬럼만 명시한다. internal_* 컬럼은 절대 넣지 않는다. */
const PUBLIC_COLUMNS = [
  'id',
  'sido',
  'sigungu',
  'neighborhood',
  'subject',
  'day_of_week',
  'time_label',
  'class_info_label',
  'status',
  'posted_at',
  'deadline'
].join(',');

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

function parseQuery(req) {
  const out = {};
  if (req && req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      const value = req.query[key];
      out[key] = Array.isArray(value) ? value[0] : value;
    }
  }
  return out;
}

/* ISO 8601 UTC(초 단위). 파싱 불가면 null */
function toIsoSeconds(value) {
  if (value === null || value === undefined || value === '') return null;
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

/* deadline(date 컬럼) → 'YYYY-MM-DD' | null */
function toDateString(value) {
  if (value === null || value === undefined || value === '') return null;
  const str = String(value).trim();
  const match = str.match(/^(\d{4}-\d{2}-\d{2})/);
  return match ? match[1] : null;
}

function parseStatusFilter(raw) {
  if (raw === undefined || raw === null || raw === '') return 'all';
  if (typeof raw !== 'string') return null;
  const value = raw.trim().toLowerCase();
  if (value === '' || value === 'all') return 'all';
  return STATUSES.indexOf(value) === -1 ? null : value;
}

function toPublicPosting(row) {
  const timeLabel = typeof row.time_label === 'string' && row.time_label.trim()
    ? row.time_label.trim()
    : DEFAULT_TIME_LABEL;
  const classInfoLabel = typeof row.class_info_label === 'string' && row.class_info_label.trim()
    ? row.class_info_label.trim()
    : DEFAULT_CLASS_INFO_LABEL;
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
    deadline: toDateString(row.deadline)
  };
}

/* ------------------------------------------------------------------ */
/* Supabase REST (service_role)                                        */
/* ------------------------------------------------------------------ */

async function restGetPostings(ctx, statusFilter) {
  const nowIso = new Date().toISOString();
  let pathAndQuery =
    'exclusive_postings?select=' + PUBLIC_COLUMNS +
    '&posted_at=lte.' + encodeURIComponent(nowIso) +
    '&order=sort_order.asc,posted_at.desc' +
    '&limit=' + MAX_POSTINGS;
  if (statusFilter !== 'all') {
    pathAndQuery += '&status=eq.' + encodeURIComponent(statusFilter);
  }
  let response;
  try {
    response = await fetch(ctx.supabaseUrl + '/rest/v1/' + pathAndQuery, {
      method: 'GET',
      headers: {
        apikey: ctx.serviceRoleKey,
        Authorization: 'Bearer ' + ctx.serviceRoleKey,
        Accept: 'application/json'
      }
    });
  } catch (error) {
    throw new UpstreamError('network');
  }
  if (!response.ok) throw new UpstreamError(response.status);
  let body = null;
  try {
    body = await response.json();
  } catch (error) {
    body = null;
  }
  if (!Array.isArray(body)) throw new UpstreamError('shape');
  return body;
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

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    sendError(res, 405, 'method_not_allowed');
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceRoleKey) {
    sendError(res, 500, 'server_misconfigured');
    return;
  }

  const query = parseQuery(req);
  const statusFilter = parseStatusFilter(query.status);
  if (statusFilter === null) {
    sendError(res, 400, 'invalid_status');
    return;
  }

  const ctx = { supabaseUrl, serviceRoleKey };

  try {
    const rows = await restGetPostings(ctx, statusFilter);
    const postings = rows.map(toPublicPosting);
    res.status(200).json({ ok: true, postings });
  } catch (error) {
    const code = error && typeof error.code === 'string' ? error.code : 'unknown';
    const safeCode = String(code).replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    console.error('exclusive-postings upstream failure error=' + safeCode);
    if (!res.headersSent) sendError(res, 502, 'upstream_failed');
  }
}

module.exports = handler;
module.exports._internal = {
  PUBLIC_COLUMNS,
  DEFAULT_TIME_LABEL,
  DEFAULT_CLASS_INFO_LABEL,
  STATUSES,
  parseStatusFilter,
  toPublicPosting,
  toIsoSeconds,
  toDateString
};
