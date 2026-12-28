'use strict';

/**
 * 수업모아 — 소통 게시판 API (Vercel Serverless Function)
 *
 * 단일 게시판(board_posts · board_comments) 읽기·쓰기를 담당한다.
 * 테이블은 RLS 로 공개 접근이 막혀 있고, 모든 요청은 이 함수가
 * SUPABASE_SERVICE_ROLE_KEY 로 대행한다. (anon 직접 접근 불가)
 *
 * 환경변수(서버 전용):
 *   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY
 *   ADMIN_TOKEN (없으면 ADMIN_SUMMARY_TOKEN 을 관리자 토큰으로 같이 인정)
 *   ADMIN_USER_IDS (선택: 쉼표 구분 UUID — app_admins/초대코드 없이 관리자 지정)
 *   SUPABASE_ANON_KEY (선택: /auth/v1/user 조회용 apikey, 없으면 service role 키 사용)
 *
 * ---------------------------------------------------------------------------
 * GET /api/board?tag=all|notice|qna|sub|free&limit=30&offset=0
 *   - 공개 읽기(비로그인 손님 포함). 삭제되지 않은 글만.
 *   - 정렬: is_notice DESC, created_at DESC (고정 공지는 항상 맨 위)
 *   - 응답: { ok, tag, limit, offset, total, has_more, posts: [Post] }
 *   - Authorization: Bearer <Supabase access token> 이 유효하면 각 글에 is_mine 반영.
 *
 * GET /api/board?post_id=<uuid>
 *   - 글 상세 + 삭제되지 않은 댓글(created_at ASC)
 *   - 조회수 +1 (best-effort, RPC board_increment_views)
 *   - 응답: { ok, post: Post, comments: [Comment] }
 *
 * POST /api/board  (Content-Type: application/json)
 *   인증: Authorization: Bearer <Supabase access token> (정회원) 또는
 *         x-admin-token: <ADMIN_TOKEN> (관리자 페이지용)
 *   body.type:
 *     'post'           { tag, title, body, is_notice?, client_request_id? }
 *     'comment'        { post_id, body, client_request_id? }
 *     'delete_post'    { post_id, client_request_id? }
 *     'delete_comment' { comment_id, client_request_id? }
 *
 * 신뢰하지 않는 값: body.author_id · body.is_admin · body.author_nickname 는
 * 무시하고 서버가 토큰/프로필에서만 정한다.
 *   - notice 태그 또는 is_notice=true 는 관리자만 가능(아니면 403 admin_only)
 *   - 삭제는 글/댓글 작성자 본인(JWT user.id == author_id) 또는 관리자만
 *
 * 응답 Post:
 *   { id, author_nickname, is_admin, is_mine, tag, is_notice, title, body,
 *     excerpt, views, comments_count, created_at, updated_at }
 * 응답 Comment:
 *   { id, post_id, author_nickname, is_admin, is_mine, body, created_at }
 *   -> author_id(UUID) · 이메일 · 전화번호 · 실명 등 개인정보는 절대 내보내지 않는다.
 *
 * 에러: { ok:false, error:'<code>' }  (스택·업스트림 원문·키는 노출/로그 금지)
 * ---------------------------------------------------------------------------
 */

const crypto = require('crypto');

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-admin-token',
  'Access-Control-Max-Age': '600'
};

const TAGS = ['notice', 'qna', 'sub', 'free'];
const ACTIONS = ['post', 'comment', 'delete_post', 'delete_comment', 'update_post', 'report', 'resolve_report'];
const REPORT_TARGET_TYPES = ['post', 'comment'];
const REPORT_REASONS = ['spam', 'abuse', 'privacy', 'wrong_info', 'other'];
const REPORT_STATUSES = ['open', 'resolved', 'dismissed'];
const REPORT_DETAIL_MAX = 500;
const RESOLUTION_NOTE_MAX = 300;
const ADMIN_QUERY_Q_MAX = 40;
const OWNER_INVITE_CODE = 'C6N26QL3';
const REPORT_COLUMNS =
  'id,created_at,target_type,post_id,comment_id,reporter_id,reporter_nickname,reason,detail,status,resolved_at,resolved_by,resolution_note';

const DEFAULT_LIMIT = 30;
const MAX_LIMIT = 50;
const MAX_OFFSET = 100000;
const MAX_COMMENTS_PER_POST = 500;

const LIMITS = { title: 80, body: 2000, comment: 500, nickname: 20 };

/* 관리자 전용 표시 이름·비관리자 닉네임 사칭 방어 */
const ADMIN_NICKNAME = '관리자';
const FALLBACK_NICKNAME = '강사';
const RESERVED_NICKNAMES = ['관리자', '운영자', '수업모아'];

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const REQUEST_ID_PATTERN = /^[A-Za-z0-9_-]{1,64}$/;

const DUP_WINDOW_MS = 5000;
const IDEMPOTENCY_TTL_MS = 10 * 60 * 1000;
const IDEMPOTENCY_MAX_ENTRIES = 200;
const MAX_BODY_BYTES = 32 * 1024;

const POST_COLUMNS =
  'id,author_id,author_nickname,is_admin,tag,is_notice,title,body,views,comments_count,is_deleted,created_at,updated_at';
const COMMENT_COLUMNS =
  'id,post_id,author_id,author_nickname,is_admin,body,is_deleted,created_at';

/* 줄바꿈(\n)·탭 제외한 제어문자와 보이지 않는 문자(ZW/BiDi/BOM) */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g;

/* 같은 서버리스 인스턴스에서 반복된 동일 요청(중복 클릭·재시도)을 기억한다. */
const idempotencyStore = new Map();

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

function toInt(value) {
  const n = Number(value);
  return Number.isFinite(n) ? Math.trunc(n) : 0;
}

function buildCtx() {
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  const adminTokens = [process.env.ADMIN_TOKEN, process.env.ADMIN_SUMMARY_TOKEN]
    .filter((v) => typeof v === 'string' && v.trim().length > 0)
    .map((v) => v.trim());
  const authApiKey = process.env.SUPABASE_ANON_KEY || serviceRoleKey;
  return {
    ok: !!(supabaseUrl && serviceRoleKey),
    supabaseUrl,
    serviceRoleKey,
    adminTokens,
    authApiKey
  };
}

function parseQuery(req) {
  const out = {};
  if (req && req.query && typeof req.query === 'object') {
    for (const key of Object.keys(req.query)) {
      const value = req.query[key];
      out[key] = Array.isArray(value) ? value[0] : value;
    }
  }
  if (req && typeof req.url === 'string') {
    const qi = req.url.indexOf('?');
    if (qi !== -1) {
      const params = new URLSearchParams(req.url.slice(qi + 1));
      for (const [key, value] of params) {
        if (!(key in out)) out[key] = value;
      }
    }
  }
  return out;
}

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

/* ------------------------------------------------------------------ */
/* 입력 정제·검증                                                      */
/* ------------------------------------------------------------------ */

/* 한 줄 텍스트(제목): 제어문자 제거, 개행·탭은 공백, 공백만이면 거부, 길이(코드포인트) 초과 거부 */
function sanitizeSingleLine(value, max) {
  if (typeof value !== 'string') return null;
  let str = value.replace(/\r\n?/g, ' ').replace(CONTROL_CHARS, '');
  str = str.replace(/[\n\t]+/g, ' ');
  str = str.replace(/ {2,}/g, ' ').trim();
  if (!str) return null;
  if (Array.from(str).length > max) return null;
  return str;
}

/* 여러 줄 텍스트(본문·댓글): 제어문자 제거(개행 유지), 공백만이면 거부, 길이 초과 거부 */
function sanitizeMultiline(value, max) {
  if (typeof value !== 'string') return null;
  let str = value.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '');
  str = str.replace(/\t/g, ' ');
  str = str.replace(/\n{4,}/g, '\n\n\n');
  str = str.trim();
  if (!str) return null;
  if (Array.from(str).length > max) return null;
  return str;
}

function sanitizeNickname(raw, isAdmin) {
  if (isAdmin) return ADMIN_NICKNAME;
  let nickname = '';
  if (typeof raw === 'string') {
    nickname = raw.replace(CONTROL_CHARS, '').replace(/\s+/g, ' ').trim();
  }
  const squeezed = nickname.replace(/\s+/g, '').toLowerCase();
  for (const reserved of RESERVED_NICKNAMES) {
    if (squeezed.indexOf(reserved) !== -1) return FALLBACK_NICKNAME;
  }
  const chars = Array.from(nickname);
  if (chars.length > LIMITS.nickname) {
    nickname = chars.slice(0, LIMITS.nickname).join('').trim();
  }
  if (!nickname) return FALLBACK_NICKNAME;
  return nickname;
}

function parseTag(value, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  if (typeof value !== 'string') return null;
  const tag = value.trim().toLowerCase();
  return TAGS.indexOf(tag) === -1 ? null : tag;
}

function parseBoolean(value, fallback) {
  if (value === undefined || value === null) return fallback;
  if (value === true || value === false) return value;
  if (typeof value === 'string') {
    const lower = value.trim().toLowerCase();
    if (lower === 'true') return true;
    if (lower === 'false') return false;
  }
  return null;
}

function parseUuid(value) {
  if (typeof value !== 'string') return null;
  const str = value.trim().toLowerCase();
  return UUID_PATTERN.test(str) ? str : null;
}

function parseQueryInt(raw, fallback, min, max) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const str = String(raw).trim();
  if (!/^\d{1,9}$/.test(str)) return null;
  const n = Number(str);
  if (!Number.isInteger(n) || n < min || n > max) return null;
  return n;
}

function parseClientRequestId(value) {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return REQUEST_ID_PATTERN.test(trimmed) ? trimmed : undefined;
}

function makeExcerpt(body, max) {
  const limit = typeof max === 'number' ? max : 120;
  const flat = String(body || '').replace(/\s+/g, ' ').trim();
  const chars = Array.from(flat);
  if (chars.length <= limit) return flat;
  return chars.slice(0, limit).join('') + '…';
}

/* ------------------------------------------------------------------ */
/* 공개 응답 변환 (author_id · PII 절대 제외)                           */
/* ------------------------------------------------------------------ */

function toPublicPost(row, viewerUid) {
  const r = row || {};
  return {
    id: r.id,
    author_nickname: r.author_nickname,
    is_admin: r.is_admin === true,
    is_mine: !!(viewerUid && r.author_id && String(r.author_id) === String(viewerUid)),
    tag: r.tag,
    is_notice: r.is_notice === true,
    title: r.title,
    body: r.body,
    excerpt: makeExcerpt(r.body),
    views: toInt(r.views),
    comments_count: toInt(r.comments_count),
    created_at: r.created_at,
    updated_at: r.updated_at
  };
}

function toPublicComment(row, viewerUid) {
  const r = row || {};
  return {
    id: r.id,
    post_id: r.post_id,
    author_nickname: r.author_nickname,
    is_admin: r.is_admin === true,
    is_mine: !!(viewerUid && r.author_id && String(r.author_id) === String(viewerUid)),
    body: r.body,
    created_at: r.created_at
  };
}

/* 신고 응답: 신고자 정보(reporter_id·reporter_nickname)는 넣지 않는다. */
function toPublicReport(row) {
  const r = row || {};
  return {
    id: r.id,
    target_type: r.target_type,
    target_id: r.target_type === 'comment' ? r.comment_id : r.post_id,
    post_id: r.post_id,
    reason: r.reason,
    detail: r.detail || '',
    status: r.status || 'open',
    created_at: r.created_at
  };
}

/* 관리자 글 목록 응답: 공개 Post + is_deleted + report_count */
function toAdminPost(row, reportCount) {
  const r = row || {};
  return Object.assign(toPublicPost(r, null), {
    is_deleted: r.is_deleted === true,
    report_count: toInt(reportCount)
  });
}

function parseTotalFromContentRange(value) {
  if (typeof value !== 'string') return null;
  const slash = value.lastIndexOf('/');
  if (slash === -1) return null;
  const part = value.slice(slash + 1).trim();
  if (!/^\d+$/.test(part)) return null;
  return Number(part);
}

/* ------------------------------------------------------------------ */
/* Supabase REST (service_role)                                        */
/* ------------------------------------------------------------------ */

function supabaseHeaders(ctx, extra) {
  return Object.assign(
    {
      apikey: ctx.serviceRoleKey,
      Authorization: 'Bearer ' + ctx.serviceRoleKey,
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
      headers: supabaseHeaders(ctx, opts.headers),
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
  const getHeader = (name) => {
    try {
      if (response.headers && typeof response.headers.get === 'function') {
        return response.headers.get(name) || '';
      }
    } catch (error) {
      /* ignore */
    }
    return '';
  };
  return { ok: response.ok === true, status: response.status, data, header: getHeader };
}

async function restGetRows(ctx, pathAndQuery, options) {
  const result = await restFetch(ctx, 'GET', pathAndQuery, options);
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data)) throw new UpstreamError('shape');
  return { rows: result.data, contentRange: result.header('content-range') };
}

async function restInsert(ctx, table, payload) {
  const result = await restFetch(ctx, 'POST', table, {
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    payload
  });
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data) || result.data.length === 0) throw new UpstreamError('shape');
  return result.data[0];
}

async function restPatchRows(ctx, pathAndQuery, payload) {
  const result = await restFetch(ctx, 'PATCH', pathAndQuery, {
    headers: { 'Content-Type': 'application/json', Prefer: 'return=representation' },
    payload
  });
  if (!result.ok) throw new UpstreamError(result.status);
  if (!Array.isArray(result.data)) throw new UpstreamError('shape');
  return result.data;
}

/* 조회수 +1 (원자적 RPC). 실패해도 상세 조회 자체는 성공시킨다. */
async function incrementViewsRpc(ctx, postId) {
  const result = await restFetch(ctx, 'POST', 'rpc/board_increment_views', {
    headers: { 'Content-Type': 'application/json' },
    payload: { p_post_id: postId }
  });
  if (!result.ok) throw new UpstreamError(result.status);
  return typeof result.data === 'number' && Number.isFinite(result.data) ? result.data : null;
}

/* ------------------------------------------------------------------ */
/* 인증                                                                */
/* ------------------------------------------------------------------ */

/* Supabase Auth 로 Bearer access token 검증. 무효면 null, 업스트림 장애는 UpstreamError. */
async function verifyAccessToken(ctx, accessToken) {
  let response;
  try {
    response = await fetch(ctx.supabaseUrl + '/auth/v1/user', {
      method: 'GET',
      headers: {
        apikey: ctx.authApiKey,
        Authorization: 'Bearer ' + accessToken,
        Accept: 'application/json'
      }
    });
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
  if (!data || typeof data.id !== 'string' || !UUID_PATTERN.test(data.id)) return null;
  return { id: data.id, user_metadata: data.user_metadata || {} };
}

/* POST 인증: 관리자 토큰 또는 정회원 JWT. */
async function resolveActor(req, ctx) {
  const adminToken = readHeader(req, 'x-admin-token').trim();
  if (adminToken) {
    if (matchesAnyToken(adminToken, ctx.adminTokens)) {
      return { type: 'admin_token', userId: null, isAdmin: true, nickname: ADMIN_NICKNAME };
    }
    return { error: [401, 'unauthorized'] };
  }

  const bearer = extractBearer(req);
  if (!bearer) return { error: [401, 'unauthorized'] };

  const user = await verifyAccessToken(ctx, bearer);
  if (!user) return { error: [401, 'unauthorized'] };

  const uid = user.id;
  const codeRes = await restGetRows(
    ctx,
    'invite_codes?user_id=eq.' + encodeURIComponent(uid) + '&select=code,is_member,is_unlimited&limit=20'
  );
  const codes = codeRes.rows || [];
  const isMember = codes.some((row) => row && row.is_member === true);

  let isAdmin = false;
  const envAdminIds = String(process.env.ADMIN_USER_IDS || '')
    .split(/[\s,]+/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (envAdminIds.indexOf(uid.toLowerCase()) !== -1) isAdmin = true;
  if (!isAdmin && codes.some((row) => row && row.is_unlimited === true)) isAdmin = true;
  if (!isAdmin) {
    /* app_admins 테이블은 아직 없을 수 있다 → 404/오류는 '관리자 아님'으로 처리 */
    try {
      const admins = await restGetRows(
        ctx,
        'app_admins?user_id=eq.' + encodeURIComponent(uid) + '&select=user_id&limit=1'
      );
      if (admins.rows.length > 0) isAdmin = true;
    } catch (error) {
      isAdmin = false;
    }
  }

  if (!isAdmin && !isMember) return { error: [403, 'not_member'] };

  let profileNickname = '';
  if (!isAdmin) {
    try {
      const profiles = await restGetRows(
        ctx,
        'user_profiles?id=eq.' + encodeURIComponent(uid) + '&select=nickname&limit=1'
      );
      if (profiles.rows.length > 0 && typeof profiles.rows[0].nickname === 'string') {
        profileNickname = profiles.rows[0].nickname;
      }
    } catch (error) {
      profileNickname = '';
    }
  }
  const meta = user.user_metadata || {};
  const metaNickname =
    (typeof meta.nickname === 'string' && meta.nickname) ||
    (typeof meta.name === 'string' && meta.name) ||
    (typeof meta.full_name === 'string' && meta.full_name) ||
    '';
  const nickname = sanitizeNickname(profileNickname || metaNickname, isAdmin);

  return { type: 'user', userId: uid, isAdmin, nickname };
}

/* GET 요청의 선택적 신원(없거나 무효여도 공개 읽기는 그대로 동작) */
async function resolveViewerUid(req, ctx) {
  const bearer = extractBearer(req);
  if (!bearer) return null;
  try {
    const user = await verifyAccessToken(ctx, bearer);
    return user ? user.id : null;
  } catch (error) {
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 중복 방어                                                            */
/* ------------------------------------------------------------------ */

function idempotencyGet(key) {
  if (!key) return null;
  const hit = idempotencyStore.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    idempotencyStore.delete(key);
    return null;
  }
  return hit.result;
}

function idempotencySet(key, result) {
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
  idempotencyStore.set(key, { expiresAt: Date.now() + IDEMPOTENCY_TTL_MS, result });
}

function authorFilter(actor) {
  if (actor.userId) return 'author_id=eq.' + encodeURIComponent(actor.userId);
  return 'author_id=is.null&is_admin=eq.true';
}

/* 5초 내 동일 작성자·동일 내용 글 중복 방어(서버리스 인스턴스가 달라도 DB로 확인) */
async function findRecentDuplicatePost(ctx, actor, title, bodyText) {
  const since = new Date(Date.now() - DUP_WINDOW_MS).toISOString();
  const path =
    'board_posts?' + authorFilter(actor) +
    '&is_deleted=eq.false&created_at=gte.' + encodeURIComponent(since) +
    '&select=' + POST_COLUMNS +
    '&order=created_at.desc&limit=5';
  const res = await restGetRows(ctx, path);
  for (const row of res.rows) {
    if (row && row.title === title && row.body === bodyText) return row;
  }
  return null;
}

async function findRecentDuplicateComment(ctx, actor, postId, bodyText) {
  const since = new Date(Date.now() - DUP_WINDOW_MS).toISOString();
  const path =
    'board_comments?post_id=eq.' + postId +
    '&' + authorFilter(actor) +
    '&is_deleted=eq.false&created_at=gte.' + encodeURIComponent(since) +
    '&select=' + COMMENT_COLUMNS +
    '&order=created_at.desc&limit=5';
  const res = await restGetRows(ctx, path);
  for (const row of res.rows) {
    if (row && row.body === bodyText) return row;
  }
  return null;
}

async function fetchCommentsCount(ctx, postId) {
  try {
    const res = await restGetRows(
      ctx,
      'board_posts?id=eq.' + postId + '&select=comments_count&limit=1'
    );
    if (res.rows.length > 0) return toInt(res.rows[0].comments_count);
  } catch (error) {
    /* 개수 재조회 실패는 응답을 막지 않는다 */
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* GET                                                                 */
/* ------------------------------------------------------------------ */

/* ------------------------------------------------------------------ */
/* GET 관리자 조회 (?admin=posts | ?admin=reports)                     */
/* ------------------------------------------------------------------ */

function isAdminTokenRequest(req, ctx) {
  const adminToken = readHeader(req, 'x-admin-token').trim();
  if (adminToken) return matchesAnyToken(adminToken, ctx.adminTokens);
  const bearer = extractBearer(req);
  if (bearer) return matchesAnyToken(bearer, ctx.adminTokens);
  return false;
}

function sanitizeSearchTerm(value) {
  if (typeof value !== 'string') return '';
  let q = value.trim();
  if (Array.from(q).length > ADMIN_QUERY_Q_MAX) q = Array.from(q).slice(0, ADMIN_QUERY_Q_MAX).join('');
  /* PostgREST or= 문법 구분자·와일드카드 제거 (부분일치 검색에만 사용) */
  return q.replace(/[%*,()\\:]/g, ' ').replace(/ {2,}/g, ' ').trim();
}

async function adminListPosts(res, ctx, query) {
  let tag = 'all';
  if (query.tag !== undefined && query.tag !== null && String(query.tag).trim() !== '') {
    tag = String(query.tag).trim().toLowerCase();
    if (tag !== 'all' && TAGS.indexOf(tag) === -1) {
      sendError(res, 400, 'invalid_tag');
      return;
    }
  }
  const limit = parseQueryInt(query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
  if (limit === null) {
    sendError(res, 400, 'invalid_limit');
    return;
  }
  const offset = parseQueryInt(query.offset, 0, 0, MAX_OFFSET);
  if (offset === null) {
    sendError(res, 400, 'invalid_offset');
    return;
  }
  const rawIncludeDeleted = query.include_deleted;
  const includeDeleted =
    rawIncludeDeleted === '1' || rawIncludeDeleted === 'true' || rawIncludeDeleted === 1 || rawIncludeDeleted === true;
  const q = sanitizeSearchTerm(query.q);

  const filters = [];
  if (!includeDeleted) filters.push('is_deleted=eq.false');
  if (tag !== 'all') filters.push('tag=eq.' + tag);
  if (q) {
    filters.push(
      'or=(title.ilike.*' + q + '*,body.ilike.*' + q + '*,author_nickname.ilike.*' + q + '*)'
    );
  }
  const listPath =
    'board_posts?' + (filters.length ? filters.join('&') + '&' : '') +
    'select=' + POST_COLUMNS +
    '&order=is_notice.desc,created_at.desc,id.desc' +
    '&limit=' + limit + '&offset=' + offset;

  const listRes = await restGetRows(ctx, listPath, { headers: { Prefer: 'count=exact' } });
  const total = parseTotalFromContentRange(listRes.contentRange);

  /* 열린 신고 건수(게시글별) — board_reports 테이블이 아직 없어도 목록은 그대로 보여 준다 */
  const reportCountByPost = new Map();
  const ids = listRes.rows.map((row) => row && row.id).filter(Boolean);
  if (ids.length > 0) {
    try {
      const reportsRes = await restGetRows(
        ctx,
        'board_reports?status=eq.open&post_id=in.(' + ids.join(',') + ')&select=post_id&limit=1000'
      );
      for (const row of reportsRes.rows) {
        if (!row || !row.post_id) continue;
        reportCountByPost.set(row.post_id, (reportCountByPost.get(row.post_id) || 0) + 1);
      }
    } catch (error) {
      /* 신고 테이블 미생성 → report_count 0 */
    }
  }

  const posts = listRes.rows.map((row) => toAdminPost(row, reportCountByPost.get(row.id) || 0));
  const hasMore = total !== null ? offset + posts.length < total : posts.length === limit;
  res.status(200).json({
    ok: true,
    admin: 'posts',
    limit,
    offset,
    total,
    has_more: hasMore,
    posts
  });
}

async function adminListReports(res, ctx, query) {
  let status = 'open';
  if (query.status !== undefined && query.status !== null && String(query.status).trim() !== '') {
    status = String(query.status).trim().toLowerCase();
  }
  if (status !== 'all' && REPORT_STATUSES.indexOf(status) === -1) {
    sendError(res, 400, 'invalid_status');
    return;
  }
  const limit = parseQueryInt(query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
  if (limit === null) {
    sendError(res, 400, 'invalid_limit');
    return;
  }
  const offset = parseQueryInt(query.offset, 0, 0, MAX_OFFSET);
  if (offset === null) {
    sendError(res, 400, 'invalid_offset');
    return;
  }

  const filters = [];
  if (status !== 'all') filters.push('status=eq.' + status);
  const listPath =
    'board_reports?' + (filters.length ? filters.join('&') + '&' : '') +
    'select=' + REPORT_COLUMNS +
    '&order=created_at.desc,id.desc' +
    '&limit=' + limit + '&offset=' + offset;

  let listRes;
  try {
    listRes = await restGetRows(ctx, listPath, { headers: { Prefer: 'count=exact' } });
  } catch (error) {
    /* board_reports 테이블 미생성(v469-admin-ops.sql 미적용)이면 빈 목록으로 응답 */
    if (error && (error.status === 404 || String(error.code || error.message || '').indexOf('404') !== -1)) {
      res.status(200).json({ ok: true, admin: 'reports', limit, offset, total: 0, has_more: false, reports: [] });
      return;
    }
    throw error;
  }
  const total = parseTotalFromContentRange(listRes.contentRange);
  const rows = listRes.rows;

  const postIds = Array.from(new Set(rows.map((r) => r && r.post_id).filter(Boolean)));
  const commentIds = Array.from(
    new Set(rows.filter((r) => r && r.target_type === 'comment' && r.comment_id).map((r) => r.comment_id))
  );

  const postMap = new Map();
  const commentMap = new Map();
  if (postIds.length > 0) {
    try {
      const postRes = await restGetRows(
        ctx,
        'board_posts?id=in.(' + postIds.join(',') + ')&select=id,title,body,author_nickname,is_admin,is_deleted&limit=500'
      );
      for (const row of postRes.rows) {
        if (row && row.id) postMap.set(row.id, row);
      }
    } catch (error) {
      /* 대상 글 조회 실패 → target 필드를 빈 값으로 */
    }
  }
  if (commentIds.length > 0) {
    try {
      const commentRes = await restGetRows(
        ctx,
        'board_comments?id=in.(' + commentIds.join(',') + ')&select=id,post_id,body,author_nickname,is_admin,is_deleted&limit=500'
      );
      for (const row of commentRes.rows) {
        if (row && row.id) commentMap.set(row.id, row);
      }
    } catch (error) {
      /* 대상 댓글 조회 실패 → target 필드를 빈 값으로 */
    }
  }

  const reports = rows.map((r) => {
    const post = postMap.get(r.post_id) || null;
    const comment = r.target_type === 'comment' ? commentMap.get(r.comment_id) || null : null;
    const source = r.target_type === 'comment' ? comment : post;
    const target = {
      author_nickname: source && source.author_nickname !== undefined ? source.author_nickname : null,
      is_admin: source ? source.is_admin === true : false,
      is_deleted: source ? source.is_deleted === true : false,
      excerpt: source && typeof source.body === 'string' ? makeExcerpt(source.body, 120) : '',
      post_title: post && typeof post.title === 'string' ? post.title : ''
    };
    return {
      id: r.id,
      created_at: r.created_at,
      target_type: r.target_type,
      target_id: r.target_type === 'comment' ? r.comment_id : r.post_id,
      post_id: r.post_id,
      reason: r.reason,
      detail: r.detail || '',
      status: r.status,
      reporter_nickname: r.reporter_nickname || '',
      resolved_at: r.resolved_at || null,
      target
    };
  });

  const hasMore = total !== null ? offset + reports.length < total : reports.length === limit;
  res.status(200).json({
    ok: true,
    admin: 'reports',
    limit,
    offset,
    total,
    has_more: hasMore,
    reports
  });
}

async function handleAdminGet(req, res, ctx, query) {
  if (!isAdminTokenRequest(req, ctx)) {
    sendError(res, 401, 'unauthorized');
    return;
  }
  const admin = String(query.admin).trim().toLowerCase();
  if (admin === 'posts') {
    await adminListPosts(res, ctx, query);
    return;
  }
  if (admin === 'reports') {
    await adminListReports(res, ctx, query);
    return;
  }
  sendError(res, 400, 'invalid_admin_query');
}

async function handleGet(req, res, ctx) {
  const query = parseQuery(req);

  /* 관리자 조회(?admin=posts|reports)는 관리자 토큰 필수 */
  if (query.admin !== undefined && query.admin !== null && String(query.admin).trim() !== '') {
    await handleAdminGet(req, res, ctx, query);
    return;
  }

  const viewerUid = await resolveViewerUid(req, ctx);

  if (typeof query.post_id === 'string' && query.post_id.trim() !== '') {
    const postId = parseUuid(query.post_id);
    if (!postId) {
      sendError(res, 400, 'invalid_post_id');
      return;
    }

    const postRes = await restGetRows(
      ctx,
      'board_posts?id=eq.' + postId + '&is_deleted=eq.false&select=' + POST_COLUMNS + '&limit=1'
    );
    if (postRes.rows.length === 0) {
      sendError(res, 404, 'post_not_found');
      return;
    }
    const postRow = postRes.rows[0];

    const commentsRes = await restGetRows(
      ctx,
      'board_comments?post_id=eq.' + postId +
        '&is_deleted=eq.false&select=' + COMMENT_COLUMNS +
        '&order=created_at.asc,id.asc&limit=' + MAX_COMMENTS_PER_POST
    );

    /* 조회수 +1 (best-effort) */
    let views = toInt(postRow.views);
    try {
      const nextViews = await incrementViewsRpc(ctx, postId);
      if (typeof nextViews === 'number' && nextViews >= 0) views = nextViews;
    } catch (error) {
      /* 실패해도 조회는 그대로 응답 */
    }

    const post = toPublicPost(Object.assign({}, postRow, { views }), viewerUid);
    const comments = commentsRes.rows.map((row) => toPublicComment(row, viewerUid));
    res.status(200).json({ ok: true, post, comments });
    return;
  }

  /* 목록 */
  let tag = 'all';
  if (query.tag !== undefined && query.tag !== null && String(query.tag).trim() !== '') {
    tag = String(query.tag).trim().toLowerCase();
    if (tag !== 'all' && TAGS.indexOf(tag) === -1) {
      sendError(res, 400, 'invalid_tag');
      return;
    }
  }
  const limit = parseQueryInt(query.limit, DEFAULT_LIMIT, 1, MAX_LIMIT);
  if (limit === null) {
    sendError(res, 400, 'invalid_limit');
    return;
  }
  const offset = parseQueryInt(query.offset, 0, 0, MAX_OFFSET);
  if (offset === null) {
    sendError(res, 400, 'invalid_offset');
    return;
  }

  const filters = ['is_deleted=eq.false'];
  if (tag !== 'all') filters.push('tag=eq.' + tag);
  const listPath =
    'board_posts?' + filters.join('&') +
    '&select=' + POST_COLUMNS +
    '&order=is_notice.desc,created_at.desc,id.desc' +
    '&limit=' + limit + '&offset=' + offset;

  const listRes = await restGetRows(ctx, listPath, { headers: { Prefer: 'count=exact' } });
  const total = parseTotalFromContentRange(listRes.contentRange);
  const posts = listRes.rows.map((row) => toPublicPost(row, viewerUid));
  const hasMore = total !== null ? offset + posts.length < total : posts.length === limit;

  res.status(200).json({
    ok: true,
    tag,
    limit,
    offset,
    total,
    has_more: hasMore,
    posts
  });
}

/* ------------------------------------------------------------------ */
/* POST 액션                                                           */
/* ------------------------------------------------------------------ */

async function doCreatePost(ctx, actor, body) {
  const tag = parseTag(body.tag, 'free');
  if (!tag) return { status: 400, body: { ok: false, error: 'invalid_tag' } };

  const isNotice = parseBoolean(body.is_notice, false);
  if (isNotice === null) return { status: 400, body: { ok: false, error: 'invalid_is_notice' } };

  /* 공지 태그·고정 공지는 관리자만 */
  if ((tag === 'notice' || isNotice === true) && !actor.isAdmin) {
    return { status: 403, body: { ok: false, error: 'admin_only' } };
  }

  const title = sanitizeSingleLine(body.title, LIMITS.title);
  if (!title) return { status: 400, body: { ok: false, error: 'invalid_title' } };

  const text = sanitizeMultiline(body.body, LIMITS.body);
  if (!text) return { status: 400, body: { ok: false, error: 'invalid_body' } };

  const duplicate = await findRecentDuplicatePost(ctx, actor, title, text);
  if (duplicate) {
    return {
      status: 200,
      body: { ok: true, type: 'post', post: toPublicPost(duplicate, actor.userId), duplicate: true }
    };
  }

  /* author_id·is_admin·author_nickname 은 클라이언트 값을 쓰지 않는다 */
  const row = await restInsert(ctx, 'board_posts', {
    author_id: actor.userId || null,
    author_nickname: actor.nickname,
    is_admin: actor.isAdmin === true,
    tag,
    is_notice: isNotice,
    title,
    body: text
  });

  return {
    status: 201,
    body: { ok: true, type: 'post', post: toPublicPost(row, actor.userId) }
  };
}

async function doCreateComment(ctx, actor, body) {
  const postId = parseUuid(body.post_id);
  if (!postId) return { status: 400, body: { ok: false, error: 'invalid_post_id' } };

  const text = sanitizeMultiline(body.body, LIMITS.comment);
  if (!text) return { status: 400, body: { ok: false, error: 'invalid_comment_body' } };

  const postRes = await restGetRows(
    ctx,
    'board_posts?id=eq.' + postId + '&is_deleted=eq.false&select=id,comments_count&limit=1'
  );
  if (postRes.rows.length === 0) {
    return { status: 404, body: { ok: false, error: 'post_not_found' } };
  }
  const baseCount = toInt(postRes.rows[0].comments_count);

  const duplicate = await findRecentDuplicateComment(ctx, actor, postId, text);
  if (duplicate) {
    return {
      status: 200,
      body: {
        ok: true,
        type: 'comment',
        comment: toPublicComment(duplicate, actor.userId),
        comments_count: baseCount,
        duplicate: true
      }
    };
  }

  const row = await restInsert(ctx, 'board_comments', {
    post_id: postId,
    author_id: actor.userId || null,
    author_nickname: actor.nickname,
    is_admin: actor.isAdmin === true,
    body: text
  });

  /* comments_count 는 DB 트리거(board_comments_sync_count)가 원자적으로 증감한다. */
  let commentsCount = baseCount + 1;
  const fetched = await fetchCommentsCount(ctx, postId);
  if (fetched !== null) commentsCount = fetched;

  return {
    status: 201,
    body: {
      ok: true,
      type: 'comment',
      comment: toPublicComment(row, actor.userId),
      comments_count: commentsCount
    }
  };
}

async function doDeletePost(ctx, actor, body) {
  const postId = parseUuid(body.post_id);
  if (!postId) return { status: 400, body: { ok: false, error: 'invalid_post_id' } };

  const found = await restGetRows(
    ctx,
    'board_posts?id=eq.' + postId + '&select=id,author_id,is_deleted&limit=1'
  );
  if (found.rows.length === 0) {
    return { status: 404, body: { ok: false, error: 'post_not_found' } };
  }
  const row = found.rows[0];

  /* 소유권은 서버가 아는 author_id 와 JWT user.id 만 비교한다(본문의 author_id 무시) */
  const isOwner = !!(actor.userId && row.author_id && String(row.author_id) === String(actor.userId));
  if (!actor.isAdmin && !isOwner) {
    return { status: 403, body: { ok: false, error: 'forbidden' } };
  }

  if (row.is_deleted === true) {
    return {
      status: 200,
      body: { ok: true, type: 'delete_post', post_id: postId, deleted: true, already_deleted: true }
    };
  }

  const patched = await restPatchRows(
    ctx,
    'board_posts?id=eq.' + postId,
    { is_deleted: true, updated_at: new Date().toISOString() }
  );
  if (patched.length === 0) {
    return {
      status: 200,
      body: { ok: true, type: 'delete_post', post_id: postId, deleted: true, already_deleted: true }
    };
  }

  return {
    status: 200,
    body: { ok: true, type: 'delete_post', post_id: postId, deleted: true, already_deleted: false }
  };
}

async function doDeleteComment(ctx, actor, body) {
  const commentId = parseUuid(body.comment_id);
  if (!commentId) return { status: 400, body: { ok: false, error: 'invalid_comment_id' } };

  const found = await restGetRows(
    ctx,
    'board_comments?id=eq.' + commentId + '&select=id,post_id,author_id,is_deleted&limit=1'
  );
  if (found.rows.length === 0) {
    return { status: 404, body: { ok: false, error: 'comment_not_found' } };
  }
  const row = found.rows[0];

  const isOwner = !!(actor.userId && row.author_id && String(row.author_id) === String(actor.userId));
  if (!actor.isAdmin && !isOwner) {
    return { status: 403, body: { ok: false, error: 'forbidden' } };
  }

  if (row.is_deleted === true) {
    const currentCount = await fetchCommentsCount(ctx, row.post_id);
    return {
      status: 200,
      body: {
        ok: true,
        type: 'delete_comment',
        comment_id: commentId,
        post_id: row.post_id,
        deleted: true,
        already_deleted: true,
        comments_count: currentCount
      }
    };
  }

  await restPatchRows(ctx, 'board_comments?id=eq.' + commentId, { is_deleted: true });
  /* comments_count 감소는 DB 트리거가 처리. 최신 값을 돌려준다. */
  const commentsCount = await fetchCommentsCount(ctx, row.post_id);

  return {
    status: 200,
    body: {
      ok: true,
      type: 'delete_comment',
      comment_id: commentId,
      post_id: row.post_id,
      deleted: true,
      already_deleted: false,
      comments_count: commentsCount
    }
  };
}

/* v4.6.9 · 관리자 전용 글 수정(고정 해제·공지 수정). 관리자 토큰만 허용. */
async function doUpdatePost(ctx, actor, body) {
  if (actor.type !== 'admin_token') {
    return { status: 403, body: { ok: false, error: 'admin_only' } };
  }

  const postId = parseUuid(body.post_id);
  if (!postId) return { status: 400, body: { ok: false, error: 'invalid_post_id' } };

  const hasIsNotice = body.is_notice !== undefined && body.is_notice !== null;
  const hasTag = body.tag !== undefined && body.tag !== null && String(body.tag).trim() !== '';
  const hasTitle = body.title !== undefined && body.title !== null;
  const hasBody = body.body !== undefined && body.body !== null;
  if (!hasIsNotice && !hasTag && !hasTitle && !hasBody) {
    return { status: 400, body: { ok: false, error: 'empty_update' } };
  }

  const patch = {};
  if (hasIsNotice) {
    const value = parseBoolean(body.is_notice, null);
    if (value === null || value === undefined) {
      return { status: 400, body: { ok: false, error: 'invalid_is_notice' } };
    }
    patch.is_notice = value;
  }
  if (hasTag) {
    const value = parseTag(body.tag, null);
    if (!value) return { status: 400, body: { ok: false, error: 'invalid_tag' } };
    patch.tag = value;
  }
  if (hasTitle) {
    const value = sanitizeSingleLine(body.title, LIMITS.title);
    if (!value) return { status: 400, body: { ok: false, error: 'invalid_title' } };
    patch.title = value;
  }
  if (hasBody) {
    const value = sanitizeMultiline(body.body, LIMITS.body);
    if (!value) return { status: 400, body: { ok: false, error: 'invalid_body' } };
    patch.body = value;
  }

  const found = await restGetRows(
    ctx,
    'board_posts?id=eq.' + postId + '&select=' + POST_COLUMNS + '&limit=1'
  );
  if (found.rows.length === 0) {
    return { status: 404, body: { ok: false, error: 'post_not_found' } };
  }

  patch.updated_at = new Date().toISOString();
  const patched = await restPatchRows(ctx, 'board_posts?id=eq.' + postId, patch);
  const row = patched.length > 0 ? patched[0] : Object.assign({}, found.rows[0], patch);
  return {
    status: 200,
    body: { ok: true, type: 'update_post', post: toPublicPost(row, null) }
  };
}

/* v4.6.9 · 회원 신고(소통 게시판). 정회원 JWT 필수(관리자 토큰은 오너 코드의 회원 UID 로 기록). */
async function doReport(ctx, actor, body) {
  let reporterId = null;
  let reporterNickname = actor.nickname;
  if (actor.type === 'user' && actor.userId) {
    reporterId = actor.userId;
  } else if (actor.type === 'admin_token') {
    /* 관리자 토큰에는 Auth UID가 없어서 오너 초대코드의 user_id 를 신고자 UID 로 쓴다 */
    let ownerRows;
    try {
      ownerRows = await restGetRows(
        ctx,
        'invite_codes?code=eq.' + OWNER_INVITE_CODE + '&select=user_id&limit=1'
      );
    } catch (error) {
      ownerRows = { rows: [] };
    }
    const ownerUid = ownerRows.rows.length > 0 ? parseUuid(ownerRows.rows[0].user_id) : null;
    if (!ownerUid) return { status: 401, body: { ok: false, error: 'unauthorized' } };
    reporterId = ownerUid;
    reporterNickname = ADMIN_NICKNAME;
  } else {
    return { status: 401, body: { ok: false, error: 'unauthorized' } };
  }

  const targetType = typeof body.target_type === 'string' ? body.target_type.trim().toLowerCase() : '';
  if (REPORT_TARGET_TYPES.indexOf(targetType) === -1) {
    return { status: 400, body: { ok: false, error: 'invalid_target_type' } };
  }

  const targetId = parseUuid(body.target_id);
  if (!targetId) return { status: 400, body: { ok: false, error: 'invalid_target_id' } };

  const reason = typeof body.reason === 'string' ? body.reason.trim().toLowerCase() : '';
  if (REPORT_REASONS.indexOf(reason) === -1) {
    return { status: 400, body: { ok: false, error: 'invalid_reason' } };
  }

  let detail = '';
  if (body.detail !== undefined && body.detail !== null) {
    if (typeof body.detail !== 'string') {
      return { status: 400, body: { ok: false, error: 'invalid_detail' } };
    }
    const cleaned = body.detail.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
    if (Array.from(cleaned).length > REPORT_DETAIL_MAX) {
      return { status: 400, body: { ok: false, error: 'invalid_detail' } };
    }
    detail = cleaned;
  }

  let postId = null;
  let commentId = null;
  if (targetType === 'post') {
    const postRes = await restGetRows(
      ctx,
      'board_posts?id=eq.' + targetId + '&select=id,is_deleted&limit=1'
    );
    if (postRes.rows.length === 0 || postRes.rows[0].is_deleted === true) {
      return { status: 404, body: { ok: false, error: 'target_not_found' } };
    }
    postId = targetId;
  } else {
    const commentRes = await restGetRows(
      ctx,
      'board_comments?id=eq.' + targetId + '&select=id,post_id,is_deleted&limit=1'
    );
    if (commentRes.rows.length === 0 || commentRes.rows[0].is_deleted === true) {
      return { status: 404, body: { ok: false, error: 'target_not_found' } };
    }
    postId = parseUuid(commentRes.rows[0].post_id);
    commentId = targetId;
    if (!postId) return { status: 404, body: { ok: false, error: 'target_not_found' } };
    const postRes = await restGetRows(
      ctx,
      'board_posts?id=eq.' + postId + '&select=id,is_deleted&limit=1'
    );
    if (postRes.rows.length === 0 || postRes.rows[0].is_deleted === true) {
      return { status: 404, body: { ok: false, error: 'target_not_found' } };
    }
  }

  /* 같은 회원이 같은 대상에 열린 신고를 다시 하면 새로 만들지 않고 duplicate:true */
  const dupFilters = [
    'status=eq.open',
    'target_type=eq.' + targetType,
    'post_id=eq.' + postId,
    'reporter_id=eq.' + encodeURIComponent(reporterId),
    targetType === 'comment' ? 'comment_id=eq.' + commentId : 'comment_id=is.null'
  ];
  const dupRes = await restGetRows(
    ctx,
    'board_reports?' + dupFilters.join('&') + '&select=' + REPORT_COLUMNS + '&limit=1'
  );
  if (dupRes.rows.length > 0) {
    return {
      status: 200,
      body: { ok: true, type: 'report', duplicate: true, report: toPublicReport(dupRes.rows[0]) }
    };
  }

  let inserted;
  try {
    inserted = await restInsert(ctx, 'board_reports', {
      target_type: targetType,
      post_id: postId,
      comment_id: commentId,
      reporter_id: reporterId,
      reporter_nickname: reporterNickname,
      reason,
      detail,
      status: 'open'
    });
  } catch (error) {
    /* 부분 유니크 인덱스 충돌(동시 신고) → 기존 열린 신고를 돌려준다 */
    if (error && error.status === 409) {
      const again = await restGetRows(
        ctx,
        'board_reports?' + dupFilters.join('&') + '&select=' + REPORT_COLUMNS + '&limit=1'
      );
      if (again.rows.length > 0) {
        return {
          status: 200,
          body: { ok: true, type: 'report', duplicate: true, report: toPublicReport(again.rows[0]) }
        };
      }
    }
    throw error;
  }

  return {
    status: 201,
    body: { ok: true, type: 'report', report: toPublicReport(inserted) }
  };
}

/* v4.6.9 · 관리자 전용 신고 처리(resolve_report) */
async function doResolveReport(ctx, actor, body) {
  if (actor.type !== 'admin_token') {
    return { status: 403, body: { ok: false, error: 'admin_only' } };
  }

  const reportId = parseUuid(body.report_id);
  if (!reportId) return { status: 400, body: { ok: false, error: 'invalid_report_id' } };

  const status = typeof body.status === 'string' ? body.status.trim().toLowerCase() : '';
  if (status !== 'resolved' && status !== 'dismissed') {
    return { status: 400, body: { ok: false, error: 'invalid_status' } };
  }

  let note = '';
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') {
      return { status: 400, body: { ok: false, error: 'invalid_note' } };
    }
    note = body.note.replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
    if (Array.from(note).length > RESOLUTION_NOTE_MAX) {
      return { status: 400, body: { ok: false, error: 'invalid_note' } };
    }
  }

  const found = await restGetRows(
    ctx,
    'board_reports?id=eq.' + reportId + '&select=id,status&limit=1'
  );
  if (found.rows.length === 0) {
    return { status: 404, body: { ok: false, error: 'report_not_found' } };
  }

  const resolvedAt = new Date().toISOString();
  const patched = await restPatchRows(ctx, 'board_reports?id=eq.' + reportId, {
    status,
    resolved_at: resolvedAt,
    resolved_by: 'admin_token',
    resolution_note: note
  });
  if (patched.length === 0) {
    return { status: 404, body: { ok: false, error: 'report_not_found' } };
  }

  return {
    status: 200,
    body: {
      ok: true,
      type: 'resolve_report',
      report_id: reportId,
      status,
      resolved_at: resolvedAt
    }
  };
}

async function handlePost(req, res, ctx) {
  /* 인증을 본문 검증보다 먼저: 비로그인 POST 는 항상 401 */
  const actor = await resolveActor(req, ctx);
  if (actor.error) {
    sendError(res, actor.error[0], actor.error[1]);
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

  const action = typeof body.type === 'string' ? body.type.trim() : '';
  if (ACTIONS.indexOf(action) === -1) {
    sendError(res, 400, 'invalid_action');
    return;
  }

  const clientRequestId = parseClientRequestId(body.client_request_id);
  if (clientRequestId === undefined) {
    sendError(res, 400, 'invalid_client_request_id');
    return;
  }

  const scopeKey = actor.userId ? 'u:' + actor.userId : 'admin_token';
  const cacheKey = clientRequestId ? action + '|' + scopeKey + '|' + clientRequestId : null;
  if (cacheKey) {
    const previous = idempotencyGet(cacheKey);
    if (previous) {
      res.status(200).json(Object.assign({}, previous.body, { duplicate: true }));
      return;
    }
  }

  let result;
  if (action === 'post') result = await doCreatePost(ctx, actor, body);
  else if (action === 'comment') result = await doCreateComment(ctx, actor, body);
  else if (action === 'delete_post') result = await doDeletePost(ctx, actor, body);
  else if (action === 'delete_comment') result = await doDeleteComment(ctx, actor, body);
  else if (action === 'update_post') result = await doUpdatePost(ctx, actor, body);
  else if (action === 'report') result = await doReport(ctx, actor, body);
  else result = await doResolveReport(ctx, actor, body);

  if (result.status >= 200 && result.status < 300 && cacheKey) {
    idempotencySet(cacheKey, result);
  }
  res.status(result.status).json(result.body);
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

  const ctx = buildCtx();
  if (!ctx.ok) {
    sendError(res, 500, 'server_misconfigured');
    return;
  }

  try {
    if (req.method === 'GET') {
      await handleGet(req, res, ctx);
      return;
    }
    if (req.method === 'POST') {
      await handlePost(req, res, ctx);
      return;
    }
    res.setHeader('Allow', 'GET, POST, OPTIONS');
    sendError(res, 405, 'method_not_allowed');
  } catch (error) {
    const rawCode =
      error && typeof error.code === 'string'
        ? error.code
        : error && typeof error.message === 'string'
          ? error.message
          : 'unknown';
    const safeCode = String(rawCode).replace(/[^a-z0-9_]/gi, '_').slice(0, 60);
    /* 상태 코드·오류 코드만 남긴다. 스택·업스트림 원문·토큰·키·본문은 남기지 않는다. */
    console.error('board upstream failure error=' + safeCode);
    if (!res.headersSent) sendError(res, 502, 'upstream_failed');
  }
};

module.exports._internal = {
  sanitizeSingleLine,
  sanitizeMultiline,
  sanitizeNickname,
  parseTag,
  parseBoolean,
  parseUuid,
  parseQueryInt,
  parseClientRequestId,
  sanitizeSearchTerm,
  makeExcerpt,
  toPublicPost,
  toPublicComment,
  toPublicReport,
  toAdminPost,
  parseTotalFromContentRange,
  constantTimeEqual,
  idempotencyStore,
  LIMITS,
  TAGS
};
