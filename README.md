# 일당백 — 방과후 강사 보드 (4탭 PWA 프론트 모듈)

**일당백 · 수업모아, 일당백하자!**
초·중·고 **외부강사 공고 · 스케줄 · 맞춤 추천** 모바일 웹앱(설치형 PWA).
프레임워크·CDN·외부 API 없이 **바닐라 HTML/CSS/JS**만 사용하며, `./data/*.json`만 읽어 동작합니다.

> 담당 분담: 이 폴더는 **레레(프론트엔드 모듈)** 산출물입니다. 데이터 파이프라인/수집·파싱·QA·배포는 일당백 쪽에서 맡고,
> **배포 시 `./data/*.json` 3개 파일을 파이프라인 산출물로 덮어쓰면** 그대로 동작합니다.
> 지금 폴더의 `./data/*.json`은 **브라우저 확인용 샘플(테스트 픽스처)**이며 `meta.json`에 `"sample": true`가 표시되어 있습니다.

---

## 1. 파일 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 앱 셸(헤더·본문·하단 탭 컨테이너), meta 태그, manifest 링크, `app.js` 로드. Service Worker 등록은 `app.js`에서 수행 |
| `styles.css` | **v2 미니멀 디자인**(화이트 카드 `#FFFFFF` + 쿨그레이 캔버스 `#F4F5F7` + 차콜/딥네이비 `#191F28` + 보조 `#6B7684` + 토스 블루 `#3182F6`, 헤어라인 `#E5E8EB`), 오전=블루/오후=앰버 도트·파스텔 블록, 터치 타깃 44px+, 하단 4탭 바, 데스크톱 540px 중앙 카드 |
| `app.js` | 전체 로직(바닐라 ES6+, 의존성 0). 데이터 로드·추천 점수·필터·캘린더·`.ics`·설정·백업 |
| `manifest.json` | PWA 매니페스트 (`name: "일당백 — 수업모아, 일당백하자!"`, `short_name: "일당백"`, `start_url: "./"`, `display: "standalone"`, `theme_color: #3182F6`, `background_color: #F4F5F7`) |
| `sw.js` | Service Worker(**v1.1.0**): 앱 셸 **cache-first**, `./data/*.json` **network-first**(온라인 최신, 오프라인 시 마지막 캐시) |
| `icon.svg` / `icon-maskable.svg` | 일당백 확정 로고(딥네이비 100 + 블루 체크) 래퍼(any / maskable) |
| `icon-192.png` · `icon-512.png` · `icon-maskable-512.png` | 확정 로고에서 렌더한 PNG 아이콘(설치 배너/홈 화면용). 배포 시 `app/` 루트·`app/icons/` 어느 쪽이든 기존 `./icon-*.png` 상대 경로 그대로 사용 |
| `data/postings.json` · `data/schools.json` · `data/meta.json` | **샘플 데이터(테스트 전용)** — 배포 시 파이프라인 산출물로 교체 |
| `screenshots/` | 검증용 스크린샷(v2: `v2-01`~`v2-06`, `v2-03b`) |

### 배포 위치
`afterschool-pwa/` 폴더 내용을 웹 루트의 하위 경로(예: `https://dododododo1.github.io/afterschool-jobs-mvp/`)에 그대로 올리면 됩니다.
모든 경로가 **상대 경로(`./data/…`, `./sw.js`, `./icon-*.png`)** 라서 하위 폴더 배포·루트 배포 모두 동작합니다.
(Service Worker는 HTTPS 또는 localhost에서만 등록됩니다.)

---

## 2. 데이터 계약 (`./data/*.json`, 상대 경로 fetch)

### 2-1. `./data/postings.json` — 배열
필수 필드는 기존 합의 스키마 그대로입니다.
`id, src, sn, url, title, school, schoolRaw, schoolId, sido, sidoCode, sgg, level, type, hiddenByDefault, jobField, subject, subjectGroup, subjectGroupName, headcount, payType, payAmount, payText, workStart, workEnd, receiptStart, deadline, deadlinePrecision, address, lat, lng, schedules[], days[], scheduleConfidence, email, phone, docs, descExcerpt, detailParsed, firstSeen`

- `schedules[]`: `{ day: 1~7|null, start: "HH:MM"|null, end: "HH:MM"|null, sessions: number|null, confidence: "high"|"medium"|"low", note: string }`
- **시간 없는 `schedules[]` 처리 (실데이터 대응)**: `start` 또는 `end`가 `null`/빈 문자열이면(예: `{day: 4, start: null, end: null, sessions: 6, note: "화~목요일"}`)
  - 카드: `목 · 시간 확인 필요`로 표시(`day`도 없으면 `시간 확인 필요`), `요일 ~` 같은 빈 시간 표기를 만들지 않음.
  - 상세: 요일 + `시간 확인 필요` + 원래 `note`(예: `화~목요일`)를 함께 표시하고, **오전/오후 배지·색과 겹침 계산에서 제외**합니다.
  - 같은 공고에 유효한 시간표가 하나라도 있으면 그 유효 일정만으로 겹침을 계산합니다.
- **`id`·`src`는 불투명 문자열로만 사용**(하드코딩 없음) → `sen_web_*`에서 `sen_api_*`로 ID가 바뀌어도 코드 수정 없이 그대로 동작.
- **`level` 학교급**: `유치원 / 초등학교 / 중학교 / 고등학교 / 특수학교`를 기본 옵션으로 두고, 실데이터에 `기타` 처럼 다른 값이 있으면 필터 선택지·설정 칩에 **자동으로** 추가됩니다. `level: null` 공고는 '전체'에서만 보입니다.
- **`payText` 처리**: 짧은 표현(`"시급"`)부터 긴 문장(`"다. 봉사활동 실비: ..."`)까지 그대로 표시합니다.
  - 공고 카드: `overflow-wrap: anywhere` + **2줄 말줄임**으로 카드 레이아웃을 깨지 않음(전문은 `title` 툴팁·상세 모달에서 확인).
  - 상세 모달: `overflow-wrap: anywhere`로 **전문 줄바꿈 표시**.
  - `payText`에 숫자가 없고 `payAmount`가 양수면 `"시급 30,000원"`처럼 합쳐 표시, `payText`가 비면 `payType + payAmount + 원`, 둘 다 없으면 `미기재`.
- **null/누락 안전 처리**: `schedules` 없음/`[]`, `schedules[].day: null`("요일 확인 필요"), `schedules[].start/end: null`("시간 확인 필요"), `payAmount: null`("미기재"), `payText: null`, `lat/lng: null`(거리 미계산), `schoolId: null`, `docs: null`, `descExcerpt` 누락, `deadline: null`("마감일 미기재") 모두 정상 처리.
- `deadlinePrecision: "date"` 이면 그날 **23:59:59 KST**까지로 계산.
- `url` 은 `http:`/`https:` 일 때만 원문 링크로 렌더링, 그 외에는 링크 대신 안내 문구.
- `hiddenByDefault: true` 공고는 **전체 공고에서 기본 숨김**(`기간제교원 등 기본 숨김 포함` 토글로 표시), **맞춤 추천에서는 ‘선호 유형’에 해당 유형을 넣었을 때만 포함**.

### 2-2. `./data/schools.json` — 배열 (**학교알리미 지표 9개 필드 포함**)
기본 필드 + 아래 9개 필드(각각 `null` 가능):

| 필드 | 의미 | 표시 |
|---|---|---|
| `students` | 전교생 수 (명) | `650명` |
| `classes` | 학급 수 | `26개` |
| `avgClassSize` | 학급당 평균 학생 수 (명) | `25명` / 소수 1자리 |
| `aslPrograms` | 방과후 강좌 수 (개) | `18개` |
| `aslParticipants` | 방과후 참여 학생 수 (명) | `273명` |
| `aslParticipationRate` | 방과후 참여율 — **비율(ratio)** | `0.48 → 48%`, `1.25 → 125%` (강조 타일) |
| `aslAvgClassSize` | 방과후 강좌당 평균 인원 (명) | `15.2명` |
| `aslBudget` | 방과후 예산 (원) | `48,600,000원` (천단위 콤마, 원 단위) |
| `metricsYear` | 공시연도 (number\|string\|null) | `${metricsYear}년 공시` 캡션 |

**표시 규칙 (구현됨)**
- **`aslParticipationRate`는 백분율이 아니라 비율(ratio) 계약입니다.** 실데이터는 `0.48`, 중복 수강으로 1을 넘는 학교(`1.25`·최대 `5.05`)도 있습니다.
  표시할 때만 **`Math.round(rate * 100) + '%'`**로 변환합니다(`0.48 → 48%`, `1.25 → 125%`, `5.05 → 505%`). 임의 추측(값이 10 이하면 ×100 등) 없이 항상 `rate * 100`을 적용합니다.
- **샘플 픽스처 주의**: 이 폴더 `data/schools.json`의 `서울연희초등학교`는 백분율 시절 값 `42`를 그대로 둔 테스트 픽스처라(파일 미수정), 계약대로 표시하면 `4,200%`가 됩니다 — 버그가 아니라 픽스처가 구값이기 때문이며 **운영 데이터로 교체하면 정상**입니다.
  `screenshots/v2-*.png`는 화면 확인용으로만 Playwright 라우트에서 `schools.json`의 참여율을 `/100`(예: `42 → 0.42`)으로 주입해 촬영했고, 스모크 테스트는 파일 원본(`42 → 4,200%`)과 비율 데이터(`0.48 → 48%`, `1.25 → 125%`, `5.05 → 505%`)를 **둘 다** 검증합니다.
- **공고 상세 시트 `학교알리미 지표` 카드**: `schoolId`로 `schools.json` 조회(없으면 학교명으로 보조 매칭) →
  값이 있는(null이 아닌) 지표만 **2열 지표 그리드**로 표시, `aslParticipationRate` 타일 강조, 헤더에 `{schoolId} · {metricsYear}년 공시` 캡션.
- 지표가 **모두 null이거나 학교를 찾지 못하면** `학교알리미 지표 수집 중 / 미연동` 문구로 폴백(오류 없음).
- `meta.sample === true`인 샘플 데이터에서는 캡션에 `샘플 데이터`가 함께 붙습니다(운영 데이터에서는 표시 안 됨).
- **공고 카드(맞춤 추천·전체 공고)**: 학교명 아래 한 줄 메타로 `학교명 · 전교생 650명 · 참여율 48%`를 표시합니다(값이 없으면 해당 항목 생략).
- 형식 주의: 숫자는 천단위 콤마, `aslBudget`은 **원 단위**(만 원 변환 없음).

### 2-3. `./data/meta.json` — 객체
`generatedAt, totalPostings, byRegion{}, byType{}, byScheduleConfidence{ high|medium|low|none }, detailParsed, sources[], recentRuns[]`
(+ 샘플에는 `sample: true`).  `meta.json`이 없거나 실패하면 설정 탭의 데이터 상태 카드가 폴백 문구를 보여주고 나머지 기능은 정상 동작합니다.

### 2-4. 샘플 데이터 안내 (테스트 픽스처 — 배포 시 덮어쓰기)
- `data/postings.json`: 실제 샘플 3건(`sen_web_116726`, `sen_web_116688`, `sen_web_116827`).
- `data/schools.json`: 실제 레코드 3건(`B000012529`, `B000002024`, `B000008875`) + **상세 지표 확인용 테스트 레코드 1건(`B000001920 서울연희초등학교`)**.
  - `서울연희초등학교`: 8개 지표 + `metricsYear: 2025` 모두 채움(테스트용 임의 수치, 실제 공시값 아님).
  - `안산고등학교`: 일부 지표만 채움(부분 null → 일부만 표시되는지 확인용).
  - `서울방학초등학교` · `불로중학교`: 지표 전부 null(미수집 폴백 확인용).
- **운영 배포 시 `data/`의 세 JSON을 파이프라인 산출물로 통째로 교체하면 됩니다.** (앱 코드 수정 불필요)

---

## 3. 화면별 기능 (v2)

### 탭 1 · 맞춤 추천 (`recommend`)
- 진행 중(마감 전) 공고만 대상. 점수 = 선호 지역(+30) · 학교급(+20) · 유형(+25) · 과목 키워드(+15/개, 최대 30) · 시간 겹침 없음(+20)/겹침(−25) · 마감 임박(D-DAY +12, D-3 이내 +8, D-7 이내 +4) · 거리(≤3km +15, ≤6km +10, ≤10km +5) · 시간표 신뢰도(high +5, medium +2).
- 선호 지역을 고르면 다른 지역은 제외, `maxDistanceKm` 설정 시 그보다 먼 공고 제외, 학교급/유형/키워드 조건에서 음수 점수가 되면 제외.
- **공고 카드(미니멀)**: 알약 배지를 없애고 6줄 구조로 정리 —
  1) 상단 한 줄 메타(`서울 마포구 · 초등 · 늘봄`) + 우측 D-day(오늘 마감만 연한 레드 칩),
  2) 제목 2줄(16.5px·700),
  3) 학교 한 줄 메타(`서울연희초등학교 · 전교생 650명 · 참여율 48%`),
  4) 강사료(딥네이비 강조, 긴 문장 2줄 말줄임),
  5) 시간 한 줄(`월 09:00~10:20, 월 13:00~14:20` / `목 · 시간 확인 필요`) + 우측 점 상태 1개(`● 지원 가능` / `● 시간 겹침 1` / `● 요일 확인 필요`),
  6) 캡션 한 줄(추천 이유 · 직선거리, 예: `시간 겹침 없음 · 오늘 마감 · 직선 5.1km`).
- 기준 위치가 없으면 **같은 요일 내 수업 중 가장 가까운 곳** 기준으로 거리 계산(그마저 없으면 거리 미표시).

### 탭 2 · 전체 공고 (`postings`)
- 검색(공고명·학교·과목·분야·지역·유형), 지역/학교급/모집 유형/요일 필터, 정렬(마감임박·최신·강사료 높은순·가까운순), **`기간제교원 등 기본 숨김 포함` 토글**.
- 학교급 필터에는 `특수학교`가 기본 포함되고, 데이터에 `기타` 등 다른 학교급이 있으면 자동 추가됩니다.
- 필터 변경 시 목록만 갱신(입력 포커스 유지). 조건에 맞는 공고가 없으면 빈 상태 + 필터 초기화 버튼.

### 공고 상세 시트 (탭 1·2의 카드 탭)
- 제목·태그·마감 배지·마감 일시·강사료·근무기간·모집분야·과목·지역·주소·거리·접수 시작.
- **겹침 배너**: 내 캘린더 수업과 이동 버퍼 포함 비교해 `시간 겹침`(건수·상세) / `시간 겹침 없음` / `요일 확인 필요`.
- **수업 시간표**: 요일·시간·오전/오후·신뢰도. `day: null`은 `요일 확인 필요`, `start/end: null`은 `시간 확인 필요`로 안전 표시(오전/오후 배지 없음, `note` 함께 표시).
- **제출서류(`docs`)**: `<br>`만 줄바꿈으로 바꾸고 나머지 HTML은 전부 이스케이프해서 표시.
- 공고 요약(`descExcerpt`), 전화(`tel:`)·이메일(`mailto:`) 링크, **원문 공고 새 창 열기**(`target="_blank" rel="noopener noreferrer"`).
- **학교알리미 지표** 카드(위 2-2 규칙).
- **`+ 내 캘린더에 추가`**: 공고 시간표 프리셋 선택 또는 요일·시작/종료·학교·과목·메모 수정 → 추가. 오전/오후 미리보기와 겹침 경고가 입력 중 실시간 표시.

### 탭 3 · 내 캘린더 (`calendar`) — **앱 첫 화면 기본값**
- **시간표 보기**: 월~금(토·일 포함 스위치 시 7열) 주간 그리드, 시간 눈금, 오늘 열 강조, **오전(블루)/오후(앰버) 원형 도트 범례**와 미니멀 파스텔 블록(`#EBF3FE`/`#FEF4E6`)에 `시간 · 학교 · 과목`.
- **목록 보기**: `오전 수업 (12시 전)` / `오후 수업 (12시 이후)` 섹션으로 묶어 `요일 · 시간 · 오전/오후 · 학교 · 과목` 표시.
- 수동 추가·수정·삭제(확인창), 입력 중 **겹침 경고**(이동 버퍼 적용, 저장은 가능하며 토스트로도 안내).
- 버튼은 **딱 2개**: `+ 일정 추가`(primary 블루) + `캘린더·위젯 연동(.ics)`(secondary 화이트).
- **`.ics` 캘린더·위젯 연동**: RFC 5545(CRLF, 75옥텟 폴딩) — `VTIMEZONE Asia/Seoul`, `DTSTART/DTEND;TZID=Asia/Seoul`, `RRULE:FREQ=WEEKLY;BYDAY=MO…`, `SUMMARY`(예: `[오전] 서울연희초등학교 - 방과후`), `LOCATION`, `DESCRIPTION`, 고유 `UID`, `DTSTAMP`. 파일명 `my-schedule.ics`.
  탭하면 다운로드와 함께 1줄 안내 토스트: **“삼성·아이폰·구글 캘린더에 추가하면 홈화면 캘린더 위젯으로 바로 보여요”**.
  (웹앱은 OS 네이티브 홈화면 위젯을 직접 띄울 수 없으므로 위젯 기능을 흉내 내지 않고, `.ics` 내보내기 + 캘린더 앱 가져오기 안내로 연결합니다.)
- **PNG 시간표 저장은 v2에서 완전히 제거**했습니다(버튼·Canvas 생성 함수·문구·참조 없음).

### 탭 4 · 설정 (`settings`)
- **첫 화면 선택**: `내 캘린더`(기본값) ↔ `맞춤 공고` (저장 후 **다음 페이지 로드부터** 첫 탭으로 적용, 기존 localStorage에 저장된 값은 유지).
- **맞춤 추천 설정**: 선호 지역(서울/경기/인천), 선호 학교급(특수학교 포함, 데이터의 추가 학교급 자동), 선호 모집 유형(칩), 관심 과목·키워드(쉼표 입력·칩 삭제), 기준 위치(`schools.json` 학교 검색 또는 위도/경도 직접 입력), **이동 시간 버퍼(기본 15분)**, 최대 거리(km, 선택). 변경 즉시 자동 저장 + 토스트.
- **데이터 상태 요약**: 생성 시각·전체 공고·상세 파싱 수(비율)·지역별 바·유형별 카운트·시간표 신뢰도·수집 소스 상태·최근 수집 실행. `meta.json` 없으면 폴백 문구.
- **백업/복원**: JSON 내보내기(`afterschool-backup-YYYYMMDD-HHMM.json`), JSON 가져오기(확인 후 덮어쓰기), 일정 초기화, 설정 기본값으로.

---

## 4. localStorage 키

| 키 | 내용 |
|---|---|
| `afterschool.settings.v1` | `{ startScreen: "calendar"\|"recommend" (기본 "calendar"), regions: string[], levels: string[], types: string[], keywords: string[], baseLocation: { label, lat, lng, address }\|null, travelBuffer: number(기본 15), maxDistanceKm: number\|null, showWeekend: boolean }` |
| `afterschool.events.v1` | `[{ id, day: 1~7, start: "HH:MM", end: "HH:MM", school, subject, note, postingId\|null, lat\|null, lng\|null, createdAt }]` |

- 모든 읽기는 형식 검증(`normalizeSettings`, `sanitizeEvents`)을 거치고, 저장 실패(프라이빗 모드·용량) 시 토스트로 알립니다.
- 설정이 없는 **첫 실행**에서는 `startScreen: "calendar"`(내 캘린더)로 열립니다. 사용자가 `recommend`를 저장해 둔 경우 그 값을 그대로 유지합니다.
- 백업 JSON: `{ app: "afterschool-pwa", version: 1, exportedAt, settings, events }`.

---

## 5. 안전 처리 요약

- **XSS**: 데이터의 모든 문자열은 `esc()`(HTML 엔터티 이스케이프)로만 `innerHTML`에 삽입. `docs`의 `<br>`/`<br/>`만 줄바꿈으로 변환하고 나머지 태그는 텍스트로 표시(`textWithBreaks`).
- **URL 검증**: 원문 링크는 `^https?://`만 허용, 전화번호는 숫자·`+`만 남겨 `tel:` 링크, 이메일은 형식 검증 후 `mailto:`.
- **null 안전**: `schedules`, `day: null`, **`start/end: null`(시간 확인 필요)**, `payAmount/payText: null`, `lat/lng: null`, `schoolId: null`, `level: null`, `deadline: null`, `meta.json`/`schools.json` 누락, fetch 실패(재시도 배너) 모두 처리.
- **접근성**: 모든 조작 요소 최소 44px 터치 타깃, `aria-label`/`aria-pressed`/`aria-current`, 모달 `role="dialog"`+ESC 닫기, 키보드 Enter/Space로 카드 열기.

---

## 6. 검증 결과 (2026-12-24, v2)

- `node --check app.js` / `sw.js` 통과, `esprima` 파싱 통과, `manifest.json`·`data/*.json` JSON 유효성 통과.
- Playwright(Chromium, 390×844 DPR 2, Asia/Seoul) 로컬 HTTP 서버 스모크 — **76/76 체크 통과**(`v2_smoke.py`, 결과 `tmp-pw/v2-smoke-results.json`):
  - (A) 기본 흐름: 빈 localStorage 첫 화면 `내 캘린더`, **PNG 텍스트·버튼 DOM 0건**(4탭·상세·일정 추가 폼) + `app.js`에 Canvas/PNG 잔재 0, `sw.js v1.1.0`, 첫 화면 기본 선택 `calendar`, `recommend` 저장·유지, 카드 6줄 미니멀 구조(알약 배지 0), `.ics` 다운로드(`my-schedule.ics`)·RFC 5545 구조·위젯 1줄 토스트, 목록 보기 도트 헤더·반원 아이콘 0, 특수학교 칩, 콘솔 에러 0, 390px 가로 스크롤 0.
  - (B) **실데이터 계약**: `aslParticipationRate` 비율 변환(`0.48→48%`, `1.25→125%`, `5.05→505%` 카드·상세) 및 픽스처 `42→4,200%`, 시간 없는 `schedules[]`(`목 · 시간 확인 필요`, 빈 문자열, 혼합 시간표, 상세 note·오전/오후 배지 없음·겹침 제외), 학교급 필터 `특수학교`·동적 `기타`, `payText` 긴 문장 2줄 말줄임·`"시급"` 결합, XSS 미실행, 콘솔 에러 0.
  - (C) 320px 가로 스크롤 0(캘린더·설정·추천), Service Worker 등록·캐시 `v1.1.0`·오프라인 새로고침 정상, 아이콘 상대 경로 5종 존재.
- **스크린샷 (`screenshots/`)**: `v2-01-recommend.png`, `v2-02-postings.png`, `v2-03-detail.png`(학교알리미 지표 상세 · 비율 계약), `v2-03a-detail-top.png`(상세 상단), `v2-04-calendar-timetable.png`(PNG 버튼 없음), `v2-05-calendar-list.png`, `v2-06-settings.png`(첫 화면 기본 `내 캘린더` 선택).
  v2 스크린샷은 비율 계약 확인용으로 `schools.json` 참여율을 Playwright 라우트에서 `/100` 주입해 촬영했습니다(위 2-2 참고).
- 이전 v1 스위트 177체크는 v2 개편(카드 마크업·PNG 제거·기본 탭 변경) 이전 기준이며, v2는 위 스모크로 대체 검증했습니다.

## 7. 알려진 캐비앳 / 후속 작업

- `data/`는 샘플(테스트 픽스처)입니다. 특히 `서울연희초등학교`의 학교알리미 지표와 `안산고등학교`의 일부 수치는 **화면 확인용 임의 값**이며 실제 공시값이 아닙니다 → 운영 배포 시 파이프라인 산출물로 교체.
  (샘플의 `aslParticipationRate: 42`는 백분율 시절 값 → 계약대로 `4,200%`로 표시됨. 운영 데이터는 비율 `0.48` 형식.)
- 샘플 공고의 마감은 `2026-12-24 09:00/10:00 KST`라서 **그 시각 이후에는 샘플 공고가 `마감됨`으로 표시되고 맞춤 추천(진행 중 공고만)에서는 빠집니다** — 정상 동작이며, 운영 데이터로 교체하면 무관합니다.
- `meta.json`에 `"sample": true`가 있으면 앱바·설정·지표 캡션에 `샘플 데이터` 표시가 붙습니다(운영 `meta.json`에는 이 필드를 넣지 않으면 표시 안 됨).
- `data/postings.json` 샘플의 ID는 이전 규격(`sen_web_*`)을 그대로 둔 테스트 픽스처입니다. 앱은 `id`·`src`를 불투명 문자열로만 다루므로 **`sen_api_*`로 바뀐 실제 데이터에 별도 수정 없이 그대로 동작**합니다.
- 학교알리미 지표가 아직 없는 학교(또는 `schools.json` 미매칭)는 상세 시트에 `학교알리미 지표 수집 중 / 미연동`으로 표시됩니다.
- `sw.js`의 `VERSION`을 올리면 이전 캐시가 자동 정리됩니다. 파일 내용을 바꿔 재배포할 때는 `VERSION`(현재 `v1.1.0`)을 올려 주세요.
- 브랜드: 서비스 이름 `일당백`, 슬로건 `수업모아, 일당백하자!`, 로고는 확정 로고(딥네이비 100 + 블루 체크) 기반 아이콘 5종입니다. 일당백이 배포 시 아이콘을 교체해도 앱 코드 수정은 필요 없습니다.
- `screenshots/`는 문서용이며 배포에 꼭 필요하지 않습니다(용량 절약 시 제외 가능). 이전 v1 스크린샷(`01-*.png`~`21-*.png`)은 기록용으로 남겨 두었습니다.
