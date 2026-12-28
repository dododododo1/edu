'use strict';

/**
 * 수업모아 — 공개 주간 공유 순위 API (Vercel Serverless Function) · v4.6.9
 *
 * GET /api/share-king
 *   - 로그인 불필요(공개). CORS 허용. Cache-Control: no-store.
 *   - 이번 주(KST 월요일 00:00 ~ 일요일 23:59:59) 초대코드 사용 건수 기준.
 *   - Authorization: Bearer <Supabase access token> 이 유효하면 내 이번 주 순위(my_rank)·사용 건수(my_used_count)를 채운다.
 *     없거나 무효면 my_rank: null, my_used_count: null (익명 · 에러 아님).
 *   - 응답 200:
 *     {
 *       ok: true,
 *       week_start: '2026-12-28', week_end: '2027-01-03',
 *       participants: 3,                 // 이번 주 used_count > 0 인 코드 수
 *       my_rank: 2 | null,               // 이번 주 사용 0건이면 null
 *       my_used_count: 1 | null,
 *       leaders: [ { rank: 1, nickname: '윤미', used_count: 2 } ]   // 상위 3명, 닉네임만(실명·이메일·코드 없음)
 *     }
 *   - 공개 범위: 닉네임·이번 주 사용 건수만. code·UID·이메일은 내려주지 않는다.
 *   - 정렬 규칙(admin-summary 와 동일): used_count DESC → last_used_at ASC(null 맨 뒤) → pro_total_days DESC → code ASC.
 *   - 환경변수(서버 전용): SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY(선택)
 *   - 에러: 405 method_not_allowed · 500 server_misconfigured · 502 upstream_failed
 */

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const PER_PAGE = 1000;
const MAX_PAGES = 50;
const LEADERS_LIMIT = 3;
const NULL_LAST_MS = 8640000000000000;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600'
};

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

function kstDateFromMs(ms) {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

function addDaysStr(dateStr, deltaDays) {
  const ms = Date.parse(dateStr + 'T00:00:00Z');
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

function currentKstWeekBounds(nowMs) {
  const todayKst = kstDateFromMs(nowMs);
  const utcMs = Date.parse(todayKst + 'T00:00:00Z');
  const dow = new Date(utcMs).getUTCDay();
  const back = dow === 0 ? 6 : dow - 1;
  const start = addDaysStr(todayKst, -back);
  const end = addDaysStr(start, 6);
  return { start, end };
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

async function fetchRestRows(supabaseUrl, serviceRoleKey, tableAndQuery) {
  const rows = [];
  for (let from = 0; from < PER_PAGE * MAX_PAGES; from += PER_PAGE) {
    const to = from + PER_PAGE - 1;
    const response = await fetch(supabaseUrl + '/rest/v1/' + tableAndQuery, {
      method: 'GET',
      headers: supabaseHeaders(serviceRoleKey, {
        Range: from + '-' + to,
        'Range-Unit': 'items'
      })
    });
    if (!response.ok) throw new Error('upstream_rest_' + response.status);
    const batch = await response.json();
    if (!Array.isArray(batch)) throw new Error('upstream_rest_shape');
    for (const row of batch) rows.push(row);
    if (batch.length < PER_PAGE) break;
  }
  return rows;
}

async function fetchAdminUsers(supabaseUrl, serviceRoleKey) {
  const users = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url = supabaseUrl + '/auth/v1/admin/users?page=' + page + '&per_page=' + PER_PAGE;
    const response = await fetch(url, { method: 'GET', headers: supabaseHeaders(serviceRoleKey) });
    if (!response.ok) throw new Error('upstream_auth_' + response.status);
    const body = await response.json();
    const batch = body && Array.isArray(body.users) ? body.users : [];
    for (const user of batch) users.push(user);
    if (batch.length < PER_PAGE) break;
  }
  return users;
}

async function resolveUserId(req, supabaseUrl, serviceRoleKey) {
  const bearer = extractBearer(req);
  if (!bearer) return null;
  try {
    const response = await fetch(supabaseUrl + '/auth/v1/user', {
      method: 'GET',
      headers: {
        apikey: process.env.SUPABASE_ANON_KEY || serviceRoleKey,
        Authorization: 'Bearer ' + bearer,
        Accept: 'application/json'
      }
    });
    if (!response.ok) return null;
    const data = await response.json();
    if (!data || typeof data.id !== 'string') return null;
    const uid = data.id.trim().toLowerCase();
    return UUID_PATTERN.test(uid) ? uid : null;
  } catch (error) {
    return null;
  }
}

function buildNicknameByUserId(users) {
  const nicknameByUserId = new Map();
  for (const user of users) {
    if (!user || typeof user.id !== 'string') continue;
    const meta = user.user_metadata || user.raw_user_meta_data || {};
    let nickname = '';
    for (const candidate of [meta.full_name, meta.name]) {
      if (typeof candidate === 'string' && candidate.trim()) {
        nickname = candidate.trim();
        break;
      }
    }
    nicknameByUserId.set(user.id, nickname || '회원');
  }
  return nicknameByUserId;
}

/* 이번 주 invite_uses 를 코드별로 집계 후 정렬(admin-summary 와 같은 규칙) */
function buildWeeklyRanking(users, codes, uses) {
  const nicknameByUserId = buildNicknameByUserId(users);
  const agg = new Map();
  for (const use of uses) {
    if (!use || typeof use.code !== 'string') continue;
    const ms = Date.parse(use.created_at);
    const entry = agg.get(use.code) || { count: 0, lastMs: -Infinity };
    entry.count += 1;
    if (Number.isFinite(ms) && ms > entry.lastMs) entry.lastMs = ms;
    agg.set(use.code, entry);
  }

  return codes
    .filter((row) => row && typeof row.code === 'string' && row.code)
    .map((row) => {
      const coupons = Number(row.pro_coupons_3d);
      const bonus = Number(row.pro_bonus_days);
      const proTotalDays =
        (Number.isFinite(coupons) ? Math.trunc(coupons) : 0) * 3 +
        (Number.isFinite(bonus) ? Math.trunc(bonus) : 0);
      const used = agg.get(row.code) || { count: 0, lastMs: -Infinity };
      const hasLast = used.count > 0 && Number.isFinite(used.lastMs);
      return {
        code: row.code,
        userId: typeof row.user_id === 'string' ? row.user_id.toLowerCase() : '',
        nickname: nicknameByUserId.get(row.user_id) || '회원',
        usedCount: used.count,
        proTotalDays,
        lastMs: hasLast ? used.lastMs : NULL_LAST_MS
      };
    })
    .sort(
      (a, b) =>
        b.usedCount - a.usedCount ||
        a.lastMs - b.lastMs ||
        b.proTotalDays - a.proTotalDays ||
        (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
    )
    .map((item, index) => ({
      rank: index + 1,
      code: item.code,
      userId: item.userId,
      nickname: item.nickname,
      usedCount: item.usedCount
    }));
}

function buildShareKing(users, codes, uses, viewerUid) {
  const rows = buildWeeklyRanking(users, codes, uses);
  const active = rows.filter((row) => row.usedCount > 0);
  const leaders = active.slice(0, LEADERS_LIMIT).map((row) => ({
    rank: row.rank,
    nickname: row.nickname,
    used_count: row.usedCount
  }));

  let myRank = null;
  let myUsedCount = null;
  if (viewerUid) {
    let mine = null;
    for (const row of rows) {
      if (row.userId && row.userId === viewerUid) {
        if (!mine || row.usedCount > mine.usedCount) mine = row;
      }
    }
    myUsedCount = mine ? mine.usedCount : 0;
    myRank = mine && mine.usedCount > 0 ? mine.rank : null;
  }

  return { participants: active.length, myRank, myUsedCount, leaders };
}

module.exports = async function handler(req, res) {
  for (const key of Object.keys(CORS_HEADERS)) {
    res.setHeader(key, CORS_HEADERS[key]);
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET, OPTIONS');
    res.status(405).json({ ok: false, error: 'method_not_allowed' });
    return;
  }

  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';
  if (!supabaseUrl || !serviceRoleKey) {
    res.status(500).json({ ok: false, error: 'server_misconfigured' });
    return;
  }

  try {
    const nowMs = Date.now();
    const week = currentKstWeekBounds(nowMs);
    const fromAt = week.start + 'T00:00:00+09:00';
    const nextStart = addDaysStr(week.start, 7);
    const toStringExcl = nextStart + 'T00:00:00+09:00';

    const [users, codes, uses, viewerUid] = await Promise.all([
      fetchAdminUsers(supabaseUrl, serviceRoleKey),
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'invite_codes?select=code,user_id,pro_coupons_3d,pro_bonus_days'
      ),
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'invite_uses?select=code,created_at&created_at=gte.' + encodeURIComponent(fromAt) +
          '&created_at=lt.' + encodeURIComponent(toStringExcl)
      ),
      resolveUserId(req, supabaseUrl, serviceRoleKey)
    ]);

    const built = buildShareKing(users, codes, uses, viewerUid);
    res.status(200).json({
      ok: true,
      week_start: week.start,
      week_end: week.end,
      participants: built.participants,
      my_rank: built.myRank,
      my_used_count: built.myUsedCount,
      leaders: built.leaders
    });
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('share-king upstream failure: ' + code.slice(0, 60));
    res.status(502).json({ ok: false, error: 'upstream_failed' });
  }
};

module.exports._internal = {
  currentKstWeekBounds,
  buildWeeklyRanking,
  buildShareKing
};
