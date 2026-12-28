'use strict';

/**
 * 수업모아 — 비식별 운영 집계 API (Vercel Serverless Function)
 *
 * GET /api/admin-summary
 *   - 인증: x-admin-token 헤더 또는 Authorization: Bearer <ADMIN_SUMMARY_TOKEN>
 *   - 응답: 가입자 수·초대 현황·가입 추이(건수/시각)와 최신 가입 50건(마스킹된 이름),
 *     회원별 누적 공유 순위(inviter_ranking, 닉네임·초대 코드·건수·잔여·적립 일수·배지),
 *     홈 화면 설치 현황(pwa_installs, 고유 기기·회원 수와 플랫폼별 수만),
 *     오늘/어제 가입 증감(delta), 정회원 승인 대기(pending_members, 마스킹 이름만),
 *     공고 데이터 신선도(data_freshness), 서비스 상태(service_health),
 *     방문·사용시간 집계(usage_summary — 오늘/최근 7일/누적 방문·고유 방문자·체류 시간,
 *     최근 14일 추이, 많이 본 탭, 로그인 회원별 현황)를 반환.
 *     이메일·UID 등 개인정보는 절대 포함하지 않음. (닉네임은 토큰 인증 관리자 전용 응답에만 포함)
 *     pwa_installs 에는 device_id·user_id 원문을 절대 넣지 않는다.
 *     usage_summary 에는 user_id·device_id·session_id·이메일 원문을 넣지 않는다(마스킹 이름만).
 *     usage_sessions 조회가 실패하거나 테이블이 없으면 usage_summary: null 로 기존 응답은 200 유지.
 *   - 환경변수: ADMIN_SUMMARY_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (서버에서만 읽음)
 */

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const PER_PAGE = 1000;
const MAX_PAGES = 1000;
const OWNER_INVITE_CODE = 'C6N26QL3';
const PWA_EVENT_TYPES = ['appinstalled', 'standalone_open'];
const PWA_PLATFORMS = ['android', 'ios', 'desktop', 'unknown'];
const USAGE_TABS = ['home', 'recommend', 'postings', 'calendar', 'saved', 'board', 'settings', 'other'];
const USAGE_MAX_DURATION_SEC = 14400;
const USAGE_TREND_DAYS = 14;
const USAGE_LAST7_DAYS = 7;
const USAGE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const RANKING_RANGE_MAX_DAYS = 366;
const RETENTION_WINDOW_DAYS = 7;
const ERROR_LOGS_LIMIT = 30;
const ERROR_COUNTS_DAYS = 7;
const AUDIT_LOG_LIMIT = 50;
const DEFAULT_RANKING_PERIOD = {
  period: 'all',
  from: null,
  to: null,
  from_at: null,
  to_at: null
};
const NULL_LAST_MS = 8640000000000000;

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-admin-token',
  'Access-Control-Max-Age': '600'
};
const IDLE_WARN_DAYS = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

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

function toIsoSeconds(value) {
  const ms = Date.parse(value);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function toKstParts(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const kstIso = new Date(ms + KST_OFFSET_MS).toISOString();
  return {
    date: kstIso.slice(0, 10),
    hour: kstIso.slice(0, 13).replace('T', ' ') + ':00'
  };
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

async function fetchAdminUsers(supabaseUrl, serviceRoleKey) {
  const users = [];
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const url =
      supabaseUrl + '/auth/v1/admin/users?page=' + page + '&per_page=' + PER_PAGE;
    const response = await fetch(url, {
      method: 'GET',
      headers: supabaseHeaders(serviceRoleKey)
    });
    if (!response.ok) throw new Error('upstream_auth_' + response.status);
    const body = await response.json();
    const batch = body && Array.isArray(body.users) ? body.users : [];
    for (const user of batch) users.push(user);
    if (batch.length < PER_PAGE) break;
  }
  return users;
}

async function fetchRestRows(supabaseUrl, serviceRoleKey, tableAndQuery) {
  const rows = [];
  for (let from = 0; from < PER_PAGE * MAX_PAGES; from += PER_PAGE) {
    const to = from + PER_PAGE - 1;
    const url = supabaseUrl + '/rest/v1/' + tableAndQuery;
    const response = await fetch(url, {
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

/* pwa_install_events 조회. 테이블이 비어 있거나 아직 없어도 나머지 집계는 그대로 응답한다. */
async function fetchPwaInstallEvents(supabaseUrl, serviceRoleKey) {
  try {
    return await fetchRestRows(
      supabaseUrl,
      serviceRoleKey,
      'pwa_install_events?select=device_id,user_id,event_type,platform,created_at'
    );
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('admin-summary pwa_install_events failure: ' + code.slice(0, 60));
    return [];
  }
}

/* usage_sessions 조회(방문·사용시간). 테이블이 없거나 실패하면 null → usage_summary: null 로 응답 유지. */
async function fetchUsageSessions(supabaseUrl, serviceRoleKey) {
  try {
    return await fetchRestRows(
      supabaseUrl,
      serviceRoleKey,
      'usage_sessions?select=session_id,user_id,device_id,started_at,last_ping_at,ended_at,duration_sec,tab_counts,tab_durations,last_tab,date_kst'
    );
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('admin-summary usage_sessions failure: ' + code.slice(0, 60));
    return null;
  }
}

/* 회원 닉네임(user_profiles). 실패해도 빈 배열 → 메타데이터 닉네임으로 대체. */
async function fetchUserProfiles(supabaseUrl, serviceRoleKey) {
  try {
    return await fetchRestRows(supabaseUrl, serviceRoleKey, 'user_profiles?select=id,nickname');
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('admin-summary user_profiles failure: ' + code.slice(0, 60));
    return [];
  }
}

/* 홈 화면 설치(PWA) 현황: 고유 device_id·user_id 기준 집계 숫자만 반환.
 * device_id·user_id 원문과 이메일은 응답에 넣지 않는다. 행이 0개면 전부 0. */
function buildPwaInstalls(events) {
  const installedDevices = new Set();
  const appinstalledDevices = new Set();
  const standaloneDevices = new Set();
  const installedUsers = new Set();
  const platformByDevice = new Map();

  for (const row of events) {
    if (!row || typeof row.device_id !== 'string' || !row.device_id) continue;
    const eventType = row.event_type;
    if (PWA_EVENT_TYPES.indexOf(eventType) === -1) continue;
    const deviceId = row.device_id;
    installedDevices.add(deviceId);
    if (eventType === 'appinstalled') appinstalledDevices.add(deviceId);
    if (eventType === 'standalone_open') standaloneDevices.add(deviceId);
    if (typeof row.user_id === 'string' && row.user_id) installedUsers.add(row.user_id);

    const platform = PWA_PLATFORMS.indexOf(row.platform) === -1 ? 'unknown' : row.platform;
    const ms = Date.parse(row.created_at);
    const rowMs = Number.isFinite(ms) ? ms : -Infinity;
    const prev = platformByDevice.get(deviceId);
    if (!prev || rowMs >= prev.ms) platformByDevice.set(deviceId, { platform, ms: rowMs });
  }

  const byPlatform = { android: 0, ios: 0, desktop: 0, unknown: 0 };
  for (const item of platformByDevice.values()) byPlatform[item.platform] += 1;

  return {
    installed_devices: installedDevices.size,
    installed_users: installedUsers.size,
    appinstalled_devices: appinstalledDevices.size,
    standalone_devices: standaloneDevices.size,
    by_platform: byPlatform
  };
}

/* 개인정보 원문 노출 금지: 이름은 첫 글자 + '*' + 끝 글자로만 (2자 이하는 첫 글자 + '*'). */
function maskName(raw) {
  if (typeof raw !== 'string') return '';
  const chars = Array.from(raw.trim());
  if (chars.length === 0) return '';
  if (chars.length <= 2) return chars[0] + '*';
  return chars[0] + '*' + chars[chars.length - 1];
}

function kstIsoWithOffset(iso) {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 19) + '+09:00';
}

function userLabel(user, provider) {
  const meta = (user && user.user_metadata) || {};
  const candidates = [meta.name, meta.full_name, meta.nickname];
  for (const candidate of candidates) {
    const masked = maskName(candidate);
    if (masked) return masked;
  }
  return provider === 'kakao' ? '카카오 가입' : '가입자';
}

function buildRecentSignups(users, codes) {
  const memberByUserId = new Map();
  for (const code of codes) {
    if (code && typeof code.user_id === 'string') {
      memberByUserId.set(code.user_id, code.is_member === true);
    }
  }

  const sorted = users
    .filter((user) => user && typeof user.created_at === 'string' && Number.isFinite(Date.parse(user.created_at)))
    .slice()
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));

  return sorted.slice(0, 50).map((user) => {
    const appMeta = user.app_metadata || {};
    const provider =
      typeof appMeta.provider === 'string' && appMeta.provider.trim()
        ? appMeta.provider.trim()
        : 'unknown';
    return {
      at: kstIsoWithOffset(user.created_at),
      provider,
      label: userLabel(user, provider),
      is_member: memberByUserId.get(user.id) === true
    };
  });
}

/* 오너 무제한 초대코드의 누적 사용 건수: invite_codes.total_used_count 우선, invite_uses 사용 건수와 비교해 큰 값. */
function ownerInviteUsedCount(codes, uses) {
  let fromUses = 0;
  for (const use of uses) {
    if (use && use.code === OWNER_INVITE_CODE) fromUses += 1;
  }
  let fromCode = 0;
  for (const code of codes) {
    if (code && code.code === OWNER_INVITE_CODE) {
      const total = Number(code.total_used_count);
      if (Number.isFinite(total) && total > 0) fromCode = Math.trunc(total);
      break;
    }
  }
  return Math.max(fromCode, fromUses);
}

/* 회원별 공유 순위: invite_uses 실제 건수 + invite_codes(+ auth.users 닉네임 조인).
 * 이메일·UID는 응답에 넣지 않는다.
 * fromMs/toMsExcl 이 있으면 그 기간의 invite_uses 만 합산한다(기간 필터).
 * 정렬(확정): used_count DESC → last_used_at ASC(null은 맨 뒤) → pro_total_days DESC → code ASC. */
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

function aggregateUsesByCode(uses, fromMs, toMsExcl) {
  const agg = new Map();
  for (const use of uses) {
    if (!use || typeof use.code !== 'string') continue;
    const ms = Date.parse(use.created_at);
    if (fromMs !== null && fromMs !== undefined) {
      if (!Number.isFinite(ms) || ms < fromMs || ms >= toMsExcl) continue;
    }
    const entry = agg.get(use.code) || { count: 0, lastMs: -Infinity };
    entry.count += 1;
    if (Number.isFinite(ms) && ms > entry.lastMs) entry.lastMs = ms;
    agg.set(use.code, entry);
  }
  return agg;
}

function buildRankingRows(codes, nicknameByUserId, agg) {
  return codes
    .filter((row) => row && typeof row.code === 'string' && row.code)
    .map((row) => {
      const coupons = Number(row.pro_coupons_3d);
      const bonus = Number(row.pro_bonus_days);
      const couponsSafe = Number.isFinite(coupons) ? Math.trunc(coupons) : 0;
      const bonusSafe = Number.isFinite(bonus) ? Math.trunc(bonus) : 0;
      const proTotalDays = couponsSafe * 3 + bonusSafe;
      const remaining = Number(row.remaining_count);
      const badge = typeof row.reward_badge === 'string' && row.reward_badge.trim()
        ? row.reward_badge.trim()
        : null;
      const used = agg.get(row.code) || { count: 0, lastMs: -Infinity };
      const hasLast = used.count > 0 && Number.isFinite(used.lastMs);
      return {
        code: row.code,
        name: nicknameByUserId.get(row.user_id) || '회원',
        used_count: used.count,
        remaining_count: Number.isFinite(remaining) ? Math.trunc(remaining) : 0,
        is_unlimited: row.is_unlimited === true,
        pro_coupons_3d: couponsSafe,
        pro_bonus_days: bonusSafe,
        pro_total_days: proTotalDays,
        reward_badge: badge,
        last_used_at: hasLast ? kstIsoWithOffset(new Date(used.lastMs).toISOString()) : null,
        _lastMs: hasLast ? used.lastMs : NULL_LAST_MS
      };
    })
    .sort(
      (a, b) =>
        b.used_count - a.used_count ||
        a._lastMs - b._lastMs ||
        b.pro_total_days - a.pro_total_days ||
        (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
    )
    .map((item, index) => ({
      rank: index + 1,
      code: item.code,
      name: item.name,
      used_count: item.used_count,
      remaining_count: item.remaining_count,
      is_unlimited: item.is_unlimited,
      pro_coupons_3d: item.pro_coupons_3d,
      pro_bonus_days: item.pro_bonus_days,
      pro_total_days: item.pro_total_days,
      reward_badge: item.reward_badge,
      last_used_at: item.last_used_at
    }));
}

function buildInviterRanking(users, codes, uses, fromMs, toMsExcl) {
  const nicknameByUserId = buildNicknameByUserId(users);
  const agg = aggregateUsesByCode(uses, fromMs === undefined ? null : fromMs, toMsExcl);
  return buildRankingRows(codes, nicknameByUserId, agg);
}

/* ------------------------------------------------------------------ */
/* 기간 필터 (period=all|week, from/to YYYY-MM-DD KST)                  */
/* ------------------------------------------------------------------ */

function parseKstDateStr(value) {
  if (typeof value !== 'string') return null;
  const s = value.trim();
  if (!USAGE_DATE_PATTERN.test(s)) return null;
  const y = Number(s.slice(0, 4));
  const m = Number(s.slice(5, 7));
  const d = Number(s.slice(8, 10));
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null;
  const ms = Date.UTC(y, m - 1, d);
  const dt = new Date(ms);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  return s;
}

function addDaysStr(dateStr, deltaDays) {
  const ms = Date.parse(dateStr + 'T00:00:00Z');
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

function kstDateStartMs(dateStr) {
  return Date.parse(dateStr + 'T00:00:00+09:00');
}

function kstMidnightIso(dateStr) {
  return dateStr + 'T00:00:00+09:00';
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

function resolveRankingPeriod(query, nowMs) {
  const q = query || {};
  const rawFrom = q.from === undefined || q.from === null ? '' : String(q.from).trim();
  const rawTo = q.to === undefined || q.to === null ? '' : String(q.to).trim();
  const rawPeriod = q.period === undefined || q.period === null ? '' : String(q.period).trim().toLowerCase();

  if (rawFrom || rawTo) {
    if (!rawFrom || !rawTo) return { ok: false, error: 'invalid_period' };
    const from = parseKstDateStr(rawFrom);
    const to = parseKstDateStr(rawTo);
    if (!from || !to) return { ok: false, error: 'invalid_period' };
    const fromDayMs = Date.parse(from + 'T00:00:00Z');
    const toDayMs = Date.parse(to + 'T00:00:00Z');
    if (toDayMs < fromDayMs) return { ok: false, error: 'invalid_range' };
    const spanDays = Math.round((toDayMs - fromDayMs) / DAY_MS) + 1;
    if (spanDays > RANKING_RANGE_MAX_DAYS) return { ok: false, error: 'invalid_range' };
    return {
      ok: true,
      fromMs: kstDateStartMs(from),
      toMsExcl: kstDateStartMs(addDaysStr(to, 1)),
      public: {
        period: 'range',
        from,
        to,
        from_at: kstMidnightIso(from),
        to_at: kstMidnightIso(addDaysStr(to, 1))
      }
    };
  }

  if (rawPeriod === '' || rawPeriod === 'all') {
    return { ok: true, fromMs: null, toMsExcl: null, public: Object.assign({}, DEFAULT_RANKING_PERIOD) };
  }
  if (rawPeriod === 'week') {
    const week = currentKstWeekBounds(nowMs);
    const nextStart = addDaysStr(week.start, 7);
    return {
      ok: true,
      fromMs: kstDateStartMs(week.start),
      toMsExcl: kstDateStartMs(nextStart),
      public: {
        period: 'week',
        from: week.start,
        to: week.end,
        from_at: kstMidnightIso(week.start),
        to_at: kstMidnightIso(nextStart)
      }
    };
  }
  return { ok: false, error: 'invalid_period' };
}

/* 이번 주(KST 월~일) 순위 요약 — 항상 현재 주 기준 */
function buildWeeklyShareKing(users, codes, uses, nowMs) {
  const week = currentKstWeekBounds(nowMs);
  const nextStart = addDaysStr(week.start, 7);
  const nicknameByUserId = buildNicknameByUserId(users);
  const agg = aggregateUsesByCode(uses, kstDateStartMs(week.start), kstDateStartMs(nextStart));
  const rows = buildRankingRows(codes, nicknameByUserId, agg);
  const active = rows.filter((row) => row.used_count > 0);
  return {
    week_start: week.start,
    week_end: week.end,
    from_at: kstMidnightIso(week.start),
    to_at: kstMidnightIso(nextStart),
    participants: active.length,
    leaders: active.slice(0, 3).map((row) => ({
      rank: row.rank,
      code: row.code,
      name: row.name,
      used_count: row.used_count,
      last_used_at: row.last_used_at
    }))
  };
}

/* ------------------------------------------------------------------ */
/* 재방문·전환 (usage_sessions 코호트, 최근 7일)                        */
/* ------------------------------------------------------------------ */

function ratePct(numerator, denominator) {
  if (!(denominator > 0)) return null;
  return Math.round((numerator / denominator) * 1000) / 10;
}

function buildRetentionSummary(rows, nowMs) {
  if (!Array.isArray(rows)) return null;
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayKst = kstDateFromMs(now);
  const visitors = new Map();

  for (const row of rows) {
    if (!row || typeof row !== 'object') continue;
    let date = typeof row.date_kst === 'string' && USAGE_DATE_PATTERN.test(row.date_kst) ? row.date_kst : '';
    if (!date) {
      const ms = Date.parse(row.started_at);
      if (!Number.isFinite(ms)) continue;
      date = kstDateFromMs(ms);
    }
    const userId = typeof row.user_id === 'string' && row.user_id ? row.user_id : null;
    const deviceId = typeof row.device_id === 'string' && row.device_id.trim() ? row.device_id.trim() : '';
    const sessionId = typeof row.session_id === 'string' ? row.session_id : '';
    const visitorKey = deviceId ? 'd:' + deviceId : userId ? 'u:' + userId : 's:' + sessionId;
    let v = visitors.get(visitorKey);
    if (!v) {
      v = { firstDate: date, dates: new Set(), converted: false };
      visitors.set(visitorKey, v);
    }
    if (date < v.firstDate) v.firstDate = date;
    v.dates.add(date);
    if (userId) v.converted = true;
  }

  const cohorts = [];
  let totalNew = 0;
  let d1Eligible = 0;
  let d1Returned = 0;
  let d7Eligible = 0;
  let d7Returned = 0;
  let totalConverted = 0;

  /* 코호트 날짜 범위: D+7 성숙 판정(date+7 <= today)이 가능하도록 오늘 포함 오늘-7 ~ 오늘 */
  for (let i = RETENTION_WINDOW_DAYS; i >= 0; i -= 1) {
    const date = addDaysStr(todayKst, -i);
    const d1 = addDaysStr(date, 1);
    const d7 = addDaysStr(date, 7);
    const matured = d7 <= todayKst;
    let newVisitors = 0;
    let d1Count = 0;
    let d7Count = 0;
    let converted = 0;

    for (const v of visitors.values()) {
      if (v.firstDate !== date) continue;
      newVisitors += 1;
      if (v.dates.has(d1)) d1Count += 1;
      if (matured) {
        for (let k = 1; k <= 7; k += 1) {
          if (v.dates.has(addDaysStr(date, k))) {
            d7Count += 1;
            break;
          }
        }
      }
      if (v.converted) converted += 1;
    }

    cohorts.push({
      date,
      new_visitors: newVisitors,
      d1_returned: d1Count,
      d1_rate_pct: ratePct(d1Count, newVisitors),
      d7_returned: matured ? d7Count : null,
      d7_rate_pct: matured ? ratePct(d7Count, newVisitors) : null,
      converted,
      conversion_rate_pct: ratePct(converted, newVisitors),
      d7_matured: matured
    });

    totalNew += newVisitors;
    d1Eligible += newVisitors;
    d1Returned += d1Count;
    totalConverted += converted;
    if (matured) {
      d7Eligible += newVisitors;
      d7Returned += d7Count;
    }
  }

  return {
    today_kst: todayKst,
    window_days: RETENTION_WINDOW_DAYS,
    cohorts,
    overall: {
      cohort_new_visitors: totalNew,
      d1_eligible: d1Eligible,
      d1_returned: d1Returned,
      d1_rate_pct: ratePct(d1Returned, d1Eligible),
      d7_eligible: d7Eligible,
      d7_returned: d7Returned,
      d7_rate_pct: ratePct(d7Returned, d7Eligible),
      converted: totalConverted,
      conversion_rate_pct: ratePct(totalConverted, totalNew)
    }
  };
}

/* ------------------------------------------------------------------ */
/* 수집 실행 현황 (data/meta.json recentRuns + sources)                */
/* ------------------------------------------------------------------ */

function buildCollectionRuns(meta) {
  if (!meta || typeof meta !== 'object') return null;
  const sources = Array.isArray(meta.sources) ? meta.sources : [];
  const sourceByCode = new Map();
  for (const source of sources) {
    if (source && typeof source.code === 'string') sourceByCode.set(source.code, source);
  }
  let enabledSources = 0;
  const disabledSources = [];
  for (const source of sources) {
    if (!source || typeof source.code !== 'string') continue;
    const enabled = source.enabled === 1 || source.enabled === true || source.enabled === '1';
    if (enabled) {
      enabledSources += 1;
    } else {
      disabledSources.push({
        code: source.code,
        name: typeof source.name === 'string' ? source.name : null,
        disabled_reason: typeof source.disabled_reason === 'string' ? source.disabled_reason : null
      });
    }
  }

  const runs = Array.isArray(meta.recentRuns) ? meta.recentRuns : [];
  const recent = runs
    .filter((run) => run && typeof run === 'object' && typeof run.source_code === 'string')
    .map((run) => {
      const source = sourceByCode.get(run.source_code);
      const finishedMs = Date.parse(run.finished_at);
      const errorMessage = typeof run.error_message === 'string' && run.error_message ? run.error_message : null;
      return {
        source_code: run.source_code,
        source_name: source && typeof source.name === 'string' ? source.name : null,
        status: typeof run.status === 'string' ? run.status : 'unknown',
        items_seen: Number.isFinite(Number(run.items_seen)) ? Math.trunc(Number(run.items_seen)) : 0,
        items_new: Number.isFinite(Number(run.items_new)) ? Math.trunc(Number(run.items_new)) : 0,
        items_updated: Number.isFinite(Number(run.items_updated)) ? Math.trunc(Number(run.items_updated)) : 0,
        items_failed: Number.isFinite(Number(run.items_failed)) ? Math.trunc(Number(run.items_failed)) : 0,
        finished_at: typeof run.finished_at === 'string' ? run.finished_at : null,
        error_message: errorMessage,
        _finishedMs: Number.isFinite(finishedMs) ? finishedMs : -Infinity
      };
    })
    .sort((a, b) => b._finishedMs - a._finishedMs)
    .map((item) => {
      const out = Object.assign({}, item);
      delete out._finishedMs;
      return out;
    });

  const failedCount = recent.filter(
    (run) => run.status !== 'ok' || run.items_failed > 0 || run.error_message !== null
  ).length;

  return {
    generated_at: typeof meta.generatedAt === 'string' ? meta.generatedAt : null,
    total_sources: sources.length,
    enabled_sources: enabledSources,
    failed_count: failedCount,
    recent,
    disabled_sources: disabledSources
  };
}

/* ------------------------------------------------------------------ */
/* 프론트 오류 로그 (v43 SQL 적용 후 활성 · 없으면 null)                 */
/* ------------------------------------------------------------------ */

async function fetchErrorLogs(supabaseUrl, serviceRoleKey, nowMs) {
  try {
    const sinceIso = new Date(nowMs - ERROR_COUNTS_DAYS * DAY_MS).toISOString();
    const [reportRows, errorRows, countRows] = await Promise.all([
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'error_reports?select=id,created_at,app_version,tab_name,message,last_error,device_info&order=created_at.desc&limit=' + ERROR_LOGS_LIMIT
      ),
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'app_error_logs?select=id,created_at,app_version,error_code,tab_name&order=created_at.desc&limit=' + ERROR_LOGS_LIMIT
      ),
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'app_error_logs?select=error_code&created_at=gte.' + encodeURIComponent(sinceIso)
      )
    ]);

    const countMap = new Map();
    for (const row of countRows) {
      if (!row || typeof row.error_code !== 'string' || !row.error_code) continue;
      countMap.set(row.error_code, (countMap.get(row.error_code) || 0) + 1);
    }
    const errorCounts7d = Array.from(countMap.entries())
      .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
      .map((entry) => ({ error_code: entry[0], count: entry[1] }));

    return {
      recent_reports: reportRows.map((row) => ({
        id: row.id,
        created_at: kstIsoWithOffset(row.created_at) || row.created_at,
        app_version: row.app_version,
        tab_name: row.tab_name,
        message: row.message,
        last_error: row.last_error,
        device_info: row.device_info
      })),
      recent_errors: errorRows.map((row) => ({
        id: row.id,
        created_at: kstIsoWithOffset(row.created_at) || row.created_at,
        app_version: row.app_version,
        error_code: row.error_code,
        tab_name: row.tab_name
      })),
      error_counts_7d: errorCounts7d
    };
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('admin-summary error_logs failure: ' + code.slice(0, 60));
    return null;
  }
}

/* ------------------------------------------------------------------ */
/* 운영 변경 이력 (admin_audit_logs · 없으면 null)                      */
/* ------------------------------------------------------------------ */

function parseCountFromContentRange(value) {
  if (typeof value !== 'string') return null;
  const slash = value.lastIndexOf('/');
  if (slash === -1) return null;
  const part = value.slice(slash + 1).trim();
  return /^\d+$/.test(part) ? Number(part) : null;
}

async function fetchAuditLog(supabaseUrl, serviceRoleKey) {
  try {
    const url =
      supabaseUrl +
      '/rest/v1/admin_audit_logs?select=id,created_at,actor,action,target_type,target_id,code,reason,before_state,after_state,request_id' +
      '&order=created_at.desc&limit=' + AUDIT_LOG_LIMIT;
    const response = await fetch(url, {
      method: 'GET',
      headers: supabaseHeaders(serviceRoleKey, {
        Prefer: 'count=exact',
        Range: '0-' + (AUDIT_LOG_LIMIT - 1),
        'Range-Unit': 'items'
      })
    });
    if (!response.ok) throw new Error('audit_' + response.status);
    const rows = await response.json();
    if (!Array.isArray(rows)) throw new Error('audit_shape');
    let total = null;
    try {
      total = parseCountFromContentRange(response.headers.get('content-range'));
    } catch (error) {
      total = null;
    }
    return {
      total: total === null ? rows.length : total,
      items: rows.map((row) => ({
        id: row.id,
        created_at: kstIsoWithOffset(row.created_at) || row.created_at,
        actor: row.actor,
        action: row.action,
        target_type: row.target_type,
        target_id: row.target_id,
        code: row.code,
        reason: row.reason,
        before_state: row.before_state,
        after_state: row.after_state,
        request_id: row.request_id
      }))
    };
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    console.error('admin-summary audit_log failure: ' + code.slice(0, 60));
    return null;
  }
}

/* 오늘/어제(KST) 가입 증감·최다 가입 시간대·홈 화면 설치율 */
function buildDelta(signupsByDate, signupsByHourKst, totalUsers, installedUsers, nowMs) {
  const kstIso = new Date(nowMs + KST_OFFSET_MS).toISOString();
  const todayKst = kstIso.slice(0, 10);
  const yesterdayKst = new Date(nowMs + KST_OFFSET_MS - DAY_MS).toISOString().slice(0, 10);

  const countByDate = new Map();
  for (const entry of signupsByDate) countByDate.set(entry.date, entry.count);
  const todaySignups = countByDate.get(todayKst) || 0;
  const yesterdaySignups = countByDate.get(yesterdayKst) || 0;

  let peakHourKst = null;
  let peakHourCount = 0;
  for (const entry of signupsByHourKst) {
    if (entry.count > peakHourCount) {
      peakHourCount = entry.count;
      peakHourKst = entry.hour;
    }
  }

  const installRatePct =
    totalUsers > 0
      ? Math.round((installedUsers / totalUsers) * 1000) / 10
      : null;

  return {
    today_kst: todayKst,
    today_signups: todaySignups,
    yesterday_signups: yesterdaySignups,
    diff_signups: todaySignups - yesterdaySignups,
    peak_hour_kst: peakHourKst,
    peak_hour_count: peakHourCount,
    install_rate_pct: installRatePct
  };
}

/* 정회원 승인 대기(invite_codes.is_member !== true). auth.users 는 마스킹 이름·provider·가입시각만 조인.
 * 이메일·UID 원문은 절대 넣지 않는다. 최신 가입순. */
function buildPendingMembers(users, codes) {
  const userById = new Map();
  for (const user of users) {
    if (user && typeof user.id === 'string') userById.set(user.id, user);
  }

  return codes
    .filter((row) => row && row.is_member !== true && typeof row.code === 'string' && row.code)
    .map((row) => {
      const user = row.user_id ? userById.get(row.user_id) : null;
      const appMeta = (user && user.app_metadata) || {};
      const provider =
        typeof appMeta.provider === 'string' && appMeta.provider.trim()
          ? appMeta.provider.trim()
          : 'unknown';
      const createdAt = user && typeof user.created_at === 'string' ? user.created_at : null;
      const ms = createdAt ? Date.parse(createdAt) : NaN;
      return {
        code: row.code,
        label: user ? userLabel(user, provider) : '가입자',
        provider,
        at: createdAt ? kstIsoWithOffset(createdAt) : null,
        _ms: Number.isFinite(ms) ? ms : -Infinity
      };
    })
    .sort((a, b) => {
      if (b._ms !== a._ms) return b._ms - a._ms;
      return a.code < b.code ? -1 : a.code > b.code ? 1 : 0;
    })
    .map((item) => ({ code: item.code, label: item.label, provider: item.provider, at: item.at }));
}

/* data/meta.json 을 cwd 우선, 없으면 __dirname 상대경로로 읽는다. 실패해도 예외를 내지 않는다. */
function readMetaJson() {
  const candidates = [
    path.join(process.cwd(), 'data', 'meta.json'),
    path.join(__dirname, '..', 'data', 'meta.json')
  ];
  for (const candidate of candidates) {
    try {
      if (!fs.existsSync(candidate)) continue;
      const parsed = JSON.parse(fs.readFileSync(candidate, 'utf8'));
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
    } catch (error) {
      /* 읽기 실패는 다음 후보 경로로 넘어간다. */
    }
  }
  return null;
}

function numberOrNull(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/* meta.json 실제 키 매핑. 없는 필드는 null.
 * visible_postings 는 meta.json 에 별도 키가 없어 null, parse_errors 는 recentRuns.items_failed 합계. */
function buildDataFreshness(meta) {
  if (!meta) {
    return {
      collected_at: null,
      total_postings: null,
      visible_postings: null,
      schools_count: null,
      parse_errors: null
    };
  }
  const schoolMetrics = meta.schoolMetrics && typeof meta.schoolMetrics === 'object' ? meta.schoolMetrics : {};
  const runs = Array.isArray(meta.recentRuns) ? meta.recentRuns : [];
  let parseErrors = null;
  if (runs.length > 0) {
    parseErrors = 0;
    for (const run of runs) {
      const failed = run ? Number(run.items_failed) : NaN;
      if (Number.isFinite(failed) && failed > 0) parseErrors += Math.trunc(failed);
    }
  }
  return {
    collected_at: typeof meta.generatedAt === 'string' ? meta.generatedAt : null,
    total_postings: numberOrNull(meta.totalPostings),
    visible_postings: numberOrNull(meta.visiblePostings),
    schools_count: numberOrNull(schoolMetrics.totalSchools),
    parse_errors: parseErrors
  };
}

/* DB 응답 시간·최근 활동 시각·유휴 일수. last_activity_at 은 가입·초대 사용·PWA 이벤트 중 가장 최근. */
function buildServiceHealth(latestSignupAt, latestInviteUseAt, pwaEvents, nowMs, dbLatencyMs) {
  let lastActivityMs = -Infinity;
  let lastActivityAt = null;

  for (const iso of [latestSignupAt, latestInviteUseAt]) {
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > lastActivityMs) {
      lastActivityMs = ms;
      lastActivityAt = iso;
    }
  }
  for (const event of pwaEvents) {
    const createdAt = event && typeof event.created_at === 'string' ? event.created_at : null;
    if (!createdAt) continue;
    const ms = Date.parse(createdAt);
    if (Number.isFinite(ms) && ms > lastActivityMs) {
      lastActivityMs = ms;
      lastActivityAt = toIsoSeconds(createdAt);
    }
  }

  const idleDays =
    lastActivityAt !== null
      ? Math.round(((nowMs - lastActivityMs) / DAY_MS) * 10) / 10
      : null;

  return {
    db_latency_ms: Math.max(0, Math.round(Number.isFinite(dbLatencyMs) ? dbLatencyMs : 0)),
    db_ok: true,
    last_activity_at: lastActivityAt,
    idle_days: idleDays,
    warn_idle: idleDays !== null && idleDays >= IDLE_WARN_DAYS
  };
}

/* ------------------------------------------------------------------ */
/* 방문·사용시간 집계 (public.usage_sessions)                          */
/*   - 응답에 user_id·device_id·session_id·이메일 원문은 절대 넣지 않는다. */
/* ------------------------------------------------------------------ */

function kstDateFromMs(ms) {
  return new Date(ms + KST_OFFSET_MS).toISOString().slice(0, 10);
}

function shiftDateStr(dateStr, deltaDays) {
  const ms = Date.parse(dateStr + 'T00:00:00Z');
  if (!Number.isFinite(ms)) return dateStr;
  return new Date(ms + deltaDays * DAY_MS).toISOString().slice(0, 10);
}

function normalizeUsageTab(tab) {
  if (typeof tab !== 'string') return null;
  const t = tab.trim().toLowerCase();
  if (!t) return null;
  if (t === 'scraps') return 'saved';
  return USAGE_TABS.indexOf(t) === -1 ? 'other' : t;
}

/* jsonb { 탭: 숫자 } → Map<탭, 합>. 허용 탭만, 숫자 아니면 무시(화이트리스트 밖 키는 'other' 로 합산) */
function readTabNumberMap(value) {
  const out = new Map();
  if (!value || typeof value !== 'object' || Array.isArray(value)) return out;
  for (const key of Object.keys(value)) {
    const tab = normalizeUsageTab(key);
    if (!tab) continue;
    const n = Number(value[key]);
    if (!Number.isFinite(n) || n <= 0) continue;
    out.set(tab, (out.get(tab) || 0) + Math.trunc(n));
  }
  return out;
}

function avgPerVisit(totalSec, visits) {
  return visits > 0 ? Math.round(totalSec / visits) : 0;
}

function pickTopTab(viewMap, durationMap) {
  let topTab = null;
  let topViews = 0;
  let topDuration = 0;
  for (const tab of USAGE_TABS) {
    const views = viewMap.get(tab) || 0;
    const duration = durationMap.get(tab) || 0;
    if (views > topViews || (views === topViews && duration > topDuration)) {
      topTab = tab;
      topViews = views;
      topDuration = duration;
    }
  }
  return topTab;
}

/* rows: usage_sessions 행 배열(null 이면 호출 전에 걸러진다) · users: auth.users · profiles: user_profiles */
function buildUsageSummary(rows, users, profiles, nowMs) {
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  const todayKst = kstDateFromMs(now);
  const last7Start = shiftDateStr(todayKst, -(USAGE_LAST7_DAYS - 1));

  const dayStats = new Map();
  const todayStats = { visits: 0, visitors: new Set(), duration: 0, members: new Set() };
  const last7Stats = { visits: 0, visitors: new Set(), duration: 0 };
  const totalStats = { visits: 0, visitors: new Set(), duration: 0 };
  const tabViews = new Map();
  const tabDurations = new Map();
  const memberStats = new Map();

  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || typeof row !== 'object') continue;
    let date = typeof row.date_kst === 'string' && USAGE_DATE_PATTERN.test(row.date_kst) ? row.date_kst : '';
    if (!date) {
      const ms = Date.parse(row.started_at);
      if (!Number.isFinite(ms)) continue;
      date = kstDateFromMs(ms);
    }
    const userId = typeof row.user_id === 'string' && row.user_id ? row.user_id : null;
    const deviceId = typeof row.device_id === 'string' && row.device_id.trim() ? row.device_id.trim() : '';
    const sessionId = typeof row.session_id === 'string' ? row.session_id : '';
    /* 고유 방문자 키: 기기(device_id) 우선, 없으면 회원, 그다음 세션 (응답에 원문 없음) */
    const visitorKey = deviceId ? 'd:' + deviceId : userId ? 'u:' + userId : 's:' + sessionId;
    const rawDuration = Number(row.duration_sec);
    const duration = Number.isFinite(rawDuration)
      ? Math.max(0, Math.min(USAGE_MAX_DURATION_SEC, Math.trunc(rawDuration)))
      : 0;

    let day = dayStats.get(date);
    if (!day) {
      day = { visits: 0, visitors: new Set(), duration: 0 };
      dayStats.set(date, day);
    }
    day.visits += 1;
    day.visitors.add(visitorKey);
    day.duration += duration;

    totalStats.visits += 1;
    totalStats.visitors.add(visitorKey);
    totalStats.duration += duration;

    const inLast7 = date >= last7Start && date <= todayKst;
    if (inLast7) {
      last7Stats.visits += 1;
      last7Stats.visitors.add(visitorKey);
      last7Stats.duration += duration;
    }
    if (date === todayKst) {
      todayStats.visits += 1;
      todayStats.visitors.add(visitorKey);
      todayStats.duration += duration;
      if (userId) todayStats.members.add(userId);
    }

    const views = readTabNumberMap(row.tab_counts);
    for (const [tab, n] of views) tabViews.set(tab, (tabViews.get(tab) || 0) + n);
    const durations = readTabNumberMap(row.tab_durations);
    for (const [tab, n] of durations) tabDurations.set(tab, (tabDurations.get(tab) || 0) + n);

    if (userId) {
      let m = memberStats.get(userId);
      if (!m) {
        m = {
          today_visits: 0,
          last7d_visits: 0,
          total_visits: 0,
          total_duration_sec: 0,
          tabViews: new Map(),
          tabDurations: new Map(),
          lastSeenMs: -Infinity
        };
        memberStats.set(userId, m);
      }
      m.total_visits += 1;
      m.total_duration_sec += duration;
      if (inLast7) m.last7d_visits += 1;
      if (date === todayKst) m.today_visits += 1;
      for (const [tab, n] of views) m.tabViews.set(tab, (m.tabViews.get(tab) || 0) + n);
      for (const [tab, n] of durations) m.tabDurations.set(tab, (m.tabDurations.get(tab) || 0) + n);
      const seenMs = Date.parse(row.last_ping_at || row.ended_at || row.started_at);
      if (Number.isFinite(seenMs) && seenMs > m.lastSeenMs) m.lastSeenMs = seenMs;
    }
  }

  const dailyTrend = [];
  for (let i = USAGE_TREND_DAYS - 1; i >= 0; i -= 1) {
    const date = shiftDateStr(todayKst, -i);
    const day = dayStats.get(date);
    const visits = day ? day.visits : 0;
    const duration = day ? day.duration : 0;
    dailyTrend.push({
      date,
      visits,
      unique_visitors: day ? day.visitors.size : 0,
      total_duration_sec: duration,
      avg_duration_sec: avgPerVisit(duration, visits)
    });
  }

  const topTabs = USAGE_TABS.map((tab) => ({
    tab,
    views: tabViews.get(tab) || 0,
    duration_sec: tabDurations.get(tab) || 0
  }))
    .filter((item) => item.views > 0 || item.duration_sec > 0)
    .sort(
      (a, b) =>
        b.views - a.views ||
        b.duration_sec - a.duration_sec ||
        USAGE_TABS.indexOf(a.tab) - USAGE_TABS.indexOf(b.tab)
    );

  const userById = new Map();
  for (const user of Array.isArray(users) ? users : []) {
    if (user && typeof user.id === 'string') userById.set(user.id, user);
  }
  const profileNicknameByUserId = new Map();
  for (const profile of Array.isArray(profiles) ? profiles : []) {
    if (!profile || typeof profile.id !== 'string') continue;
    if (typeof profile.nickname !== 'string') continue;
    const nickname = profile.nickname.trim().slice(0, 40);
    if (nickname) profileNicknameByUserId.set(profile.id, nickname);
  }

  const byMember = Array.from(memberStats.entries())
    .map((entry) => {
      const uid = entry[0];
      const m = entry[1];
      const user = userById.get(uid) || null;
      const meta = (user && (user.user_metadata || user.raw_user_meta_data)) || {};
      const appMeta = (user && user.app_metadata) || {};
      const provider =
        typeof appMeta.provider === 'string' && appMeta.provider.trim()
          ? appMeta.provider.trim()
          : 'unknown';
      /* 이름은 마스킹만(첫 글자+*+끝 글자) — 이메일·UID 원문 없음 */
      const maskedName = user ? userLabel(user, provider) : '회원';
      let nickname = profileNicknameByUserId.get(uid) || '';
      if (!nickname && typeof meta.nickname === 'string' && meta.nickname.trim()) {
        /* 프로필 행이 없을 때만 메타데이터의 표시 닉네임으로 대체(실명 후보 name·full_name 은 쓰지 않는다) */
        nickname = meta.nickname.trim().slice(0, 40);
      }
      return {
        masked_name: maskedName,
        nickname,
        provider,
        today_visits: m.today_visits,
        last7d_visits: m.last7d_visits,
        total_visits: m.total_visits,
        total_duration_sec: m.total_duration_sec,
        avg_duration_sec: avgPerVisit(m.total_duration_sec, m.total_visits),
        top_tab: pickTopTab(m.tabViews, m.tabDurations),
        last_seen_at: Number.isFinite(m.lastSeenMs)
          ? kstIsoWithOffset(new Date(m.lastSeenMs).toISOString())
          : null,
        _sortSeenMs: m.lastSeenMs
      };
    })
    .sort(
      (a, b) =>
        b.total_duration_sec - a.total_duration_sec ||
        (a._sortSeenMs === b._sortSeenMs ? 0 : b._sortSeenMs - a._sortSeenMs) ||
        b.total_visits - a.total_visits ||
        (a.masked_name < b.masked_name ? -1 : a.masked_name > b.masked_name ? 1 : 0)
    )
    .map((item) => ({
      masked_name: item.masked_name,
      nickname: item.nickname,
      provider: item.provider,
      today_visits: item.today_visits,
      last7d_visits: item.last7d_visits,
      total_visits: item.total_visits,
      total_duration_sec: item.total_duration_sec,
      avg_duration_sec: item.avg_duration_sec,
      top_tab: item.top_tab,
      last_seen_at: item.last_seen_at
    }));

  return {
    today_kst: todayKst,
    today_visits: todayStats.visits,
    today_unique_visitors: todayStats.visitors.size,
    today_active_members: todayStats.members.size,
    today_avg_duration_sec: avgPerVisit(todayStats.duration, todayStats.visits),
    today_total_duration_sec: todayStats.duration,
    last7d_visits: last7Stats.visits,
    last7d_unique_visitors: last7Stats.visitors.size,
    last7d_total_duration_sec: last7Stats.duration,
    last7d_avg_duration_sec: avgPerVisit(last7Stats.duration, last7Stats.visits),
    total_visits: totalStats.visits,
    total_unique_visitors: totalStats.visitors.size,
    total_total_duration_sec: totalStats.duration,
    total_avg_duration_sec: avgPerVisit(totalStats.duration, totalStats.visits),
    daily_trend: dailyTrend,
    top_tabs: topTabs,
    by_member: byMember
  };
}

function buildSummary(users, codes, uses, pwaEvents, options) {
  const opts = options || {};
  const nowMs = Number.isFinite(opts.nowMs) ? opts.nowMs : Date.now();
  const dbLatencyMs = Number.isFinite(opts.dbLatencyMs) ? opts.dbLatencyMs : 0;
  const meta = opts.meta || null;
  const dateCounts = new Map();
  const hourCounts = new Map();
  let latestSignupMs = -Infinity;
  let latestSignupAt = null;

  for (const user of users) {
    const createdAt = user && typeof user.created_at === 'string' ? user.created_at : null;
    if (!createdAt) continue;
    const ms = Date.parse(createdAt);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestSignupMs) {
      latestSignupMs = ms;
      latestSignupAt = toIsoSeconds(createdAt);
    }
    const kst = toKstParts(createdAt);
    if (!kst) continue;
    dateCounts.set(kst.date, (dateCounts.get(kst.date) || 0) + 1);
    hourCounts.set(kst.hour, (hourCounts.get(kst.hour) || 0) + 1);
  }

  const signupsByDate = Array.from(dateCounts.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map((entry) => ({ date: entry[0], count: entry[1] }));

  const signupsByHourKst = Array.from(hourCounts.entries())
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0))
    .map((entry) => ({ hour: entry[0], count: entry[1] }));

  let members = 0;
  let nonMembers = 0;
  let usedCodes = 0;
  for (const code of codes) {
    if (code && code.is_member === true) members += 1;
    else nonMembers += 1;
    const remaining = code ? Number(code.remaining_count) : NaN;
    if (Number.isFinite(remaining) && remaining < 5) usedCodes += 1;
  }

  let latestInviteUseMs = -Infinity;
  let latestInviteUseAt = null;
  for (const use of uses) {
    const createdAt = use && typeof use.created_at === 'string' ? use.created_at : null;
    if (!createdAt) continue;
    const ms = Date.parse(createdAt);
    if (!Number.isFinite(ms)) continue;
    if (ms > latestInviteUseMs) {
      latestInviteUseMs = ms;
      latestInviteUseAt = toIsoSeconds(createdAt);
    }
  }

  const pwaInstalls = buildPwaInstalls(Array.isArray(pwaEvents) ? pwaEvents : []);

  /* usage_sessions 조회 실패(null) → usage_summary: null. 빈 배열 → 0 기본값. */
  const usageRows = opts.usageRows;
  const usageSummary =
    usageRows === null || usageRows === undefined
      ? null
      : buildUsageSummary(usageRows, users, opts.userProfiles || [], nowMs);

  /* 기간 필터(period) 미지정이면 기존과 같은 누적(all) 순위. */
  const periodInfo = opts.periodInfo && opts.periodInfo.ok ? opts.periodInfo : null;
  const rankingPeriod = periodInfo ? periodInfo.public : Object.assign({}, DEFAULT_RANKING_PERIOD);
  const inviterRanking = periodInfo
    ? buildInviterRanking(users, codes, uses, periodInfo.fromMs, periodInfo.toMsExcl)
    : buildInviterRanking(users, codes, uses);

  return {
    ok: true,
    generated_at: new Date(nowMs).toISOString(),
    total_users: users.length,
    members,
    non_members: nonMembers,
    total_codes: codes.length,
    used_codes: usedCodes,
    total_invite_uses: uses.length,
    owner_invite_code: OWNER_INVITE_CODE,
    owner_invite_used_count: ownerInviteUsedCount(codes, uses),
    latest_signup_at: latestSignupAt,
    latest_invite_use_at: latestInviteUseAt,
    signups_by_date: signupsByDate,
    signups_by_hour_kst: signupsByHourKst,
    recent_signups: buildRecentSignups(users, codes),
    inviter_ranking: inviterRanking,
    pwa_installs: pwaInstalls,
    delta: buildDelta(signupsByDate, signupsByHourKst, users.length, pwaInstalls.installed_users, nowMs),
    pending_members: buildPendingMembers(users, codes),
    data_freshness: buildDataFreshness(meta),
    service_health: buildServiceHealth(latestSignupAt, latestInviteUseAt, pwaEvents, nowMs, dbLatencyMs),
    usage_summary: usageSummary,
    ranking_period: rankingPeriod,
    weekly_share_king: buildWeeklyShareKing(users, codes, uses, nowMs),
    retention_summary: buildRetentionSummary(usageRows, nowMs),
    collection_runs: buildCollectionRuns(meta),
    error_logs: opts.errorLogs === undefined ? null : opts.errorLogs,
    audit_log: opts.auditLog === undefined ? null : opts.auditLog
  };
}

function parseQueryParams(req) {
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

  const expectedToken = process.env.ADMIN_SUMMARY_TOKEN || '';
  const supabaseUrl = (process.env.SUPABASE_URL || '').replace(/\/+$/, '');
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY || '';

  if (!expectedToken || !supabaseUrl || !serviceRoleKey) {
    res.status(500).json({ ok: false, error: 'server_misconfigured' });
    return;
  }

  const providedToken = extractToken(req);
  if (!constantTimeEqual(providedToken, expectedToken)) {
    res.status(401).json({ ok: false, error: 'unauthorized' });
    return;
  }

  /* 기간 필터 검증은 DB 조회 전에 끝낸다. */
  const nowMsForPeriod = Date.now();
  const periodInfo = resolveRankingPeriod(parseQueryParams(req), nowMsForPeriod);
  if (!periodInfo.ok) {
    res.status(400).json({ ok: false, error: periodInfo.error });
    return;
  }

  try {
    const dbStartedAt = Date.now();
    const [users, codes, uses, pwaEvents, usageRows, userProfiles, errorLogs, auditLog] = await Promise.all([
      fetchAdminUsers(supabaseUrl, serviceRoleKey),
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'invite_codes?select=is_member,remaining_count,created_at,user_id,code,total_used_count,is_unlimited,pro_coupons_3d,pro_bonus_days,reward_badge'
      ),
      fetchRestRows(supabaseUrl, serviceRoleKey, 'invite_uses?select=created_at,code'),
      fetchPwaInstallEvents(supabaseUrl, serviceRoleKey),
      fetchUsageSessions(supabaseUrl, serviceRoleKey),
      fetchUserProfiles(supabaseUrl, serviceRoleKey),
      fetchErrorLogs(supabaseUrl, serviceRoleKey, nowMsForPeriod),
      fetchAuditLog(supabaseUrl, serviceRoleKey)
    ]);
    const dbLatencyMs = Date.now() - dbStartedAt;

    /* data/meta.json 읽기는 실패해도 null 기본값으로 응답한다. */
    let meta = null;
    try {
      meta = readMetaJson();
    } catch (error) {
      meta = null;
    }

    res.status(200).json(
      buildSummary(users, codes, uses, pwaEvents, {
        nowMs: nowMsForPeriod,
        dbLatencyMs,
        meta,
        usageRows,
        userProfiles,
        periodInfo,
        errorLogs,
        auditLog
      })
    );
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    // 상태 코드만 남긴다. 토큰·키·업스트림 응답 원문은 로그에 남기지 않는다.
    console.error('admin-summary upstream failure: ' + code.slice(0, 60));
    res.status(502).json({ ok: false, error: 'upstream_failed' });
  }
};

module.exports._internal = {
  buildSummary,
  buildUsageSummary,
  buildInviterRanking,
  buildWeeklyShareKing,
  buildRetentionSummary,
  buildCollectionRuns,
  resolveRankingPeriod,
  currentKstWeekBounds,
  maskName,
  kstIsoWithOffset
};
