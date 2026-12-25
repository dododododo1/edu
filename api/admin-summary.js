'use strict';

/**
 * 수업모아 — 비식별 운영 집계 API (Vercel Serverless Function)
 *
 * GET /api/admin-summary
 *   - 인증: x-admin-token 헤더 또는 Authorization: Bearer <ADMIN_SUMMARY_TOKEN>
 *   - 응답: 가입자 수·초대 현황·가입 추이(건수/시각)와 최신 가입 50건(마스킹된 이름),
 *     회원별 누적 공유 순위(inviter_ranking, 닉네임·초대 코드·건수·잔여·적립 일수·배지),
 *     홈 화면 설치 현황(pwa_installs, 고유 기기·회원 수와 플랫폼별 수만)을 반환.
 *     이메일·UID 등 개인정보는 절대 포함하지 않음. (닉네임은 토큰 인증 관리자 전용 응답에만 포함)
 *     pwa_installs 에는 device_id·user_id 원문을 절대 넣지 않는다.
 *   - 환경변수: ADMIN_SUMMARY_TOKEN, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (서버에서만 읽음)
 */

const crypto = require('crypto');

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;
const PER_PAGE = 1000;
const MAX_PAGES = 1000;
const OWNER_INVITE_CODE = 'C6N26QL3';
const PWA_EVENT_TYPES = ['appinstalled', 'standalone_open'];
const PWA_PLATFORMS = ['android', 'ios', 'desktop', 'unknown'];

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type, x-admin-token',
  'Access-Control-Max-Age': '600'
};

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

/* 회원별 누적 공유 순위: invite_uses 실제 건수 + invite_codes(+ auth.users 닉네임 조인).
 * 이메일·UID는 응답에 넣지 않는다. */
function buildInviterRanking(users, codes, uses) {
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

  const usedByCode = new Map();
  for (const use of uses) {
    if (!use || typeof use.code !== 'string') continue;
    usedByCode.set(use.code, (usedByCode.get(use.code) || 0) + 1);
  }

  const ranking = codes
    .filter((row) => row && typeof row.code === 'string' && row.code)
    .map((row) => {
      const coupons = Number(row.pro_coupons_3d);
      const bonus = Number(row.pro_bonus_days);
      const proTotalDays =
        (Number.isFinite(coupons) ? Math.trunc(coupons) : 0) * 3 +
        (Number.isFinite(bonus) ? Math.trunc(bonus) : 0);
      const remaining = Number(row.remaining_count);
      const createdMs = Date.parse(row.created_at);
      const badge = typeof row.reward_badge === 'string' && row.reward_badge.trim()
        ? row.reward_badge.trim()
        : null;
      return {
        code: row.code,
        name: nicknameByUserId.get(row.user_id) || '회원',
        used_count: Math.trunc(usedByCode.get(row.code) || 0),
        remaining_count: Number.isFinite(remaining) ? Math.trunc(remaining) : 0,
        is_unlimited: row.is_unlimited === true,
        pro_total_days: proTotalDays,
        reward_badge: badge,
        _createdMs: Number.isFinite(createdMs) ? createdMs : Infinity
      };
    })
    .sort(
      (a, b) =>
        b.used_count - a.used_count ||
        b.pro_total_days - a.pro_total_days ||
        (a._createdMs - b._createdMs) ||
        (a.code < b.code ? -1 : a.code > b.code ? 1 : 0)
    )
    .map((item) => ({
      code: item.code,
      name: item.name,
      used_count: item.used_count,
      remaining_count: item.remaining_count,
      is_unlimited: item.is_unlimited,
      pro_total_days: item.pro_total_days,
      reward_badge: item.reward_badge
    }));

  return ranking;
}

function buildSummary(users, codes, uses, pwaEvents) {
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

  return {
    ok: true,
    generated_at: new Date().toISOString(),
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
    inviter_ranking: buildInviterRanking(users, codes, uses),
    pwa_installs: buildPwaInstalls(Array.isArray(pwaEvents) ? pwaEvents : [])
  };
}

module.exports = async function handler(req, res) {
  for (const key of Object.keys(CORS_HEADERS)) {
    res.setHeader(key, CORS_HEADERS[key]);
  }
  res.setHeader('Cache-Control', 'no-store');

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

  try {
    const [users, codes, uses, pwaEvents] = await Promise.all([
      fetchAdminUsers(supabaseUrl, serviceRoleKey),
      fetchRestRows(
        supabaseUrl,
        serviceRoleKey,
        'invite_codes?select=is_member,remaining_count,created_at,user_id,code,total_used_count,is_unlimited,pro_coupons_3d,pro_bonus_days,reward_badge'
      ),
      fetchRestRows(supabaseUrl, serviceRoleKey, 'invite_uses?select=created_at,code'),
      fetchPwaInstallEvents(supabaseUrl, serviceRoleKey)
    ]);

    res.status(200).json(buildSummary(users, codes, uses, pwaEvents));
  } catch (error) {
    const code = error && typeof error.message === 'string' ? error.message : 'unknown';
    // 상태 코드만 남긴다. 토큰·키·업스트림 응답 원문은 로그에 남기지 않는다.
    console.error('admin-summary upstream failure: ' + code.slice(0, 60));
    res.status(502).json({ ok: false, error: 'upstream_failed' });
  }
};
