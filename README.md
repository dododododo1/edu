# 수업모아 — 방과후 강사 보드 (v3 · 5탭 PWA 프론트 모듈)

**수업모아 · 매일 일당백하자!**
초·중·고 **외부강사 공고 · 스크랩 · 맞춤 추천 · 내 캘린더** 모바일 웹앱(설치형 PWA).
프레임워크·번들러 없이 **바닐라 HTML/CSS/JS**로 동작하며, `./data/*.json` 3개 파일만 읽습니다.

> 담당 분담: 이 폴더는 **레레(프론트엔드 모듈)** 산출물입니다. 데이터 수집·파싱·배포 파이프라인은 일당백 쪽에서 맡고,
> **배포 시 `./data/*.json` 3개 파일을 파이프라인 산출물로 덮어쓰면** 그대로 동작합니다.
> 폴더의 `./data/*.json`은 브라우저 확인용 **v2 샘플(테스트 픽스처)** 그대로이며(v3 검증에서는 수정하지 않음), v3 검증은 라이브 실데이터(699건 · 4,439교)를 로컬 HTTP 라우트로 주입해 수행했습니다.

---

## 1. v3 변경 요약

### ① 사이트 이름 = `수업모아`
- 헤더 브랜드명 · `<title>` · `manifest.json`(`name: "수업모아 — 방과후 강사 보드"`, `short_name: "수업모아"`) · 설정 푸터 모두 `수업모아`로 통일. (슬로건 `매일 일당백하자!`는 메타·푸터에 유지)
- 아이콘 5종(`icon*.png`, `icon*.svg`)은 일당백 측에서 교체한 **최종 로고(원화 안경 + 하트 뱃지)**를 그대로 유지.

### ② v3 결제선생(Payssam) 실측 디자인 시스템
- **서체**: 본문 **Pretendard** (`cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9` CDN), 페이지 타이틀·헤더 `수업모아`·요약 카드 큰 숫자·하단 CTA는 **GmarketSans** (`@font-face`, noonfonts_2001 jsDelivr).
- **컬러 토큰**: 캔버스 `#F4F7FB`, 헤더·요약 카드 틴트 `#EEF5FD`, 카드 `#FFFFFF` + `1px solid #E2E8F0` + `border-radius: 18px`, 본문 `#2B2B2B`, 보조 `#6A6A6A`
  - Primary CTA: **옐로우 `#FFE03C` + `#000000` Bold + 알약형(`border-radius: 999px`)** — `조건 적용 · 맞춤 공고 보기`, `검색`/`적용`, `+ 일정 추가`, `분석해서 채우기` 등
  - 민트 `#00C49F`(지원 완료·체크·선택 칩), 스카이 블루 `#287FF9`(핵심 강조·요약 숫자·활성 탭), 오늘 마감 코랄 `#FF5A5F`, 마감 배지 옐로우 `#FFE03C`
- **탭별 상단 요약 카드**: `스크랩` → `전체 N건 · 미지원 M건 · 지원완료 K건` / `내 캘린더` → `이번 주 수업 N개 · 오전 X · 오후 Y` / `맞춤 추천` → `추천 N건 · D-3 이내 M건`
- **하단 5탭**: `스크랩 · 맞춤 추천 · 전체 공고 · 내 캘린더 · 설정` (390px·320px에서 줄바꿈/넘침 0)
- 카드: 좌측 제목·핵심 수치 / 우측 D-day·지원 완료·북마크 액션 구조, 얇은 테두리 `#E2E8F0`

### ③ 요구사항 10건 전체 반영
1. **브랜드 = 수업모아** (헤더·타이틀·매니페스트·푸터)
2. **지역 다중 선택(구·시·군)**: `설정`·`전체 공고` 양쪽 모두 시·도(서울/경기/인천) → 하위 구·시·군 다중 선택 + `전체` 토글
   - 서울 25개 구 전체, 경기 31개 시·군(수원시·성남시·용인시·고양시·부천시 등), 인천 11개 구·군(남동구·부평구·연수구 등)
   - 경기 세부구(예: `성남시 분당구`)는 시·군 기준(`성남시`)으로 묶어 매칭
3. **요일 다중 선택**: `전체 공고` 요일 칩(월~일) + `설정` 선호 요일 칩(추천 점수 반영: 겹치면 +18, 아니면 −8)
4. **방과후 과목 다중 선택**: 실데이터 매칭 빈도 기반 20개 칩(`영어·수학·과학·코딩·로봇·미술·공예·음악·체육·방송댄스·바둑·주산·한자·요리·독서논술·드론·AI·국악·우쿨렐레·바이올린`) — `전체 공고` 필터 + `설정` 관심 과목 양쪽 제공, 직접 키워드 입력(Enter/쉼표) 병행
5. **설정 하단 `조건 적용 · 맞춤 공고 보기`**: 전폭 옐로우 알약 버튼(sticky) → 조건 저장 + `조건이 적용됐어요` 토스트 + `맞춤 추천` 즉시 이동. 키워드 입력창 Enter 즉시 칩 추가·입력창 비움
6. **전체 공고 검색/적용**: 검색창 Enter 또는 `검색` 버튼 즉시 실행, 필터 영역에 `적용` 버튼(sticky) → 목록 갱신 + 결과 위치로 스크롤 + `필터를 적용했어요 · 공고 N건` 토스트
7. **스크랩 + 전용 탭 + 첫 화면 기본값 + 지원 완료**:
   - 카드 우측 상단 북마크(원탭 저장/해제), 상세 시트 북마크, `localStorage` 키 `afterschool.scraps.v1`
   - 첫 화면 기본값 = `스크랩` (`DEFAULT_SETTINGS.startScreen = 'scraps'`, 기존 저장값 `calendar`/`recommend`는 유지)
   - 스크랩 탭: 마감일 빠른 순(D-day 오름차순), 지난 공고는 맨 아래로 분리 + 흐리게(`is-closed`)
   - 0건 빈 화면에 `전체 공고 보기` · `맞춤 추천 보기`
   - 각 카드·상세 시트에 `지원 완료` 체크박스(영구 저장), 체크 시 은은한 회색 처리 + `지원 완료` 배지, 상단 `전체 / 미지원 / 지원 완료` 필터 + `1/3 지원 완료` 카운트
8. **설정 개발자 내부 상태 완전 제거**: 수집 비활성 목록·`disabled_reason`·소스 코드명·최근 실행 로그·신뢰도 분포 모두 삭제. `데이터 현황` 카드는 단 2줄 — `수집 지역: 서울 368 · 경기 321 · 인천 10`, `최종 업데이트: YYYY-MM-DD HH:mm`
9. **기준 위치 3단계**: `구·시·군`(소속 학교 centroid) / `동`(주소·학교명에서 동 이름 검색·후보 선택) / `특정 주소지·학교`(학교 검색 + 주소 입력 → 동일 주소/유사 주소·동 좌표 근사 안내)
   - 위도/경도 직접 입력은 `고급 · 위도·경도 직접 입력` 접기 안에만 숨김
   - 카드 캡션에 출처 표시: `마포구 기준 1.8km` / `연희동 기준 1.2km` / `연희초 기준 0.9km` / `월 13:00 연희초 기준 1.8km`(내 캘린더 같은 요일 수업 기준)
10. **새 수업 추가 개편**:
    - 상단 `간편 자동 입력` 텍스트 붙여넣기 → `분석해서 채우기` (무료 프론트 정규식 파서)로 **요일 다중 · 시간 · 오전/오후 · 학교명 · 과목 · 학기중/방학중** 자동 입력
      - 예: `겨울방학 특강 매주 화,목 오전 10:00~11:30 서울연희초 코딩` → 화·목(2건 저장), 10:00~11:30, 오전, 방학중, 서울연희초, 코딩
      - `2026-12-24T00:00:00Z` 같은 UTC `.ics` 시간도 KST로 변환
    - `학기중 / 방학중` 세그먼트, `오전 / 오후` 세그먼트(시간 입력과 양방향 연동: 시간 → 자동 전환, 세그먼트 → ±12시간 이동)
    - 시간표 블록·목록에 `[방학]` 배지, `.ics` 제목은 `[오후·방학]`
    - 안내문 사진/PDF 첨부는 허위 동작 없이 `이미지·PDF 자동 분석은 추후 연동 예정 · 텍스트를 복사해 붙여넣어 주세요` 안내만 표시

### ④ 추가 반영 (v3 마무리)
- **내 캘린더 `.ics` 불러오기**: `캘린더 불러오기(.ics)` 버튼 + `<input id="icsFile" accept=".ics,text/calendar">`. 순수 프론트 파서가 `VEVENT`의 `SUMMARY`·`DTSTART`/`DTEND`·`RRULE:BYDAY`(다중 요일) · `LOCATION` · `DESCRIPTION`(줄바꿈 폴딩 포함)을 읽어 `afterschool.events.v1`에 **중복 없이** 추가.
  - 제목에 `방학` 포함 시 `방학중` 자동, 오전/오후는 시간으로 자동 판별
  - 결과 토스트: `캘린더에서 N개 수업을 불러왔어요 · 중복 M개 건너뜀 · 시간 없음 K개 제외` / 재불러오기 시 `이미 있는 수업 N개라 새로 추가할 내용이 없어요`
- **내 보유 서류 체크리스트(설정)**: 11종 체크리스트(`afterschool.docs.v1`) — 서류 원본 업로드·서버 저장 없이 **체크 상태(id 배열)만 기기 보관**
  - 이력서 · 자기소개서 · 프로그램(수업) 운영계획서 · 경력증명서 · 관련 자격증/면허증 · 성범죄·아동학대 전력조회 동의서 · 채용신체검사서/건강진단서 · 잠복결핵확인서 · 주민등록등본/초본 · 통장사본 · 신분증 사본
- **공고 상세 `지원서류 적합성`**: 공고 `docs` 텍스트에서 11종 키워드를 자동 탐지해 보유 체크와 대조 → `✓ 준비 완료` / `! 추가 필요` 배지 + `N/M 준비` 카운트
- **공고 상세 `이메일 지원 바로 열기`**: 연락처(`email`) 또는 본문(`docs`/`descExcerpt`/`title`/`address`)에서 이메일을 찾아 수신처·제목(`[지원] 학교명 - 과목/공고명`)·간단 인사 본문이 채워진 `mailto:` 버튼 표시

---

## 2. 파일 구성

| 파일 | 설명 |
|---|---|
| `index.html` | 앱 셸. Pretendard CDN 링크, `<title>수업모아 — 방과후 강사 보드`, `<meta name="theme-color" content="#287FF9">` |
| `styles.css` | v3 결제선생 스타일 토큰·컴포넌트(요약 카드, 5탭 바, 옐로우 알약 CTA, 북마크·지원 완료 체크, 서류 체크리스트, 자동 분석 카드, `[방학]` 배지, 320px 대응) + GmarketSans `@font-face` |
| `app.js` | 전체 로직(바닐라 ES6+, 의존성 0). 데이터 로드·스크랩·추천·필터·기준 위치 3단계·캘린더·`.ics` 내보내기/불러오기·텍스트 자동 분석·서류 적합성·설정·백업 |
| `manifest.json` | PWA 매니페스트 (`name: "수업모아 — 방과후 강사 보드"`, `short_name: "수업모아"`, `theme_color: #287FF9`, `background_color: #F4F7FB`) |
| `sw.js` | Service Worker **v1.2.0** — 앱 셸 cache-first, `./data/*.json` network-first, 버전 변경 시 이전 캐시 자동 정리 |
| `icon*.svg` · `icon*.png` | 일당백 측 제작 **최종 로고(원화 안경 + 하트 뱃지)** 5종 — v3에서 수정하지 않음 |
| `data/*.json` | v2 샘플 픽스처(미수정). 운영 배포 시 파이프라인 산출물로 교체 |
| `screenshots/v3-*.png` | v3 검증 스크린샷 (아래 6-2 참고) |

배포 위치: `afterschool-pwa/` 내용을 웹 루트 하위 경로에 그대로 올리면 됩니다. 모든 경로가 상대 경로(`./data/…`, `./sw.js`, `./icon-*`)입니다.

---

## 3. 데이터 계약 (`./data/*.json`)

### 3-1. `postings.json` — 배열
`id, src, sn, url, title, school, schoolRaw, schoolId, sido, sidoCode, sgg, level, type, hiddenByDefault, jobField, subject, subjectGroup, subjectGroupName, headcount, payType, payAmount, payText, workStart, workEnd, receiptStart, deadline, deadlinePrecision, address, lat, lng, schedules[], days[], scheduleConfidence, email, phone, docs, descExcerpt, detailParsed, firstSeen`

- `schedules[]`: `{ day: 1~7|null, start: "HH:MM"|null, end: "HH:MM"|null, sessions, confidence, note }`
- **시간 없는 일정**: `start`/`end`가 없으면 `시간 확인 필요`로 표시(오전/오후 배지·겹침 계산 제외, `note` 병기)
- **`hiddenByDefault: true`**: 전체 공고 기본 숨김(토글 시 포함), 맞춤 추천은 `선호 유형`에 해당 유형을 넣은 경우에만 포함
- `deadlinePrecision: "date"` → 그날 23:59:59 KST까지로 계산
- `url`은 `http(s)`만 링크, `phone`/`email`은 형식 검증 후 `tel:`/`mailto:`
- `docs`: `<br>`만 줄바꿈으로 변환하고 나머지 HTML은 전부 이스케이프. `지원서류 적합성` 키워드 매칭 원문으로 사용

### 3-2. `schools.json` — 배열 (학교알리미 지표 9개 포함)
`id, name, level, sido, sgg, address, lat, lng, students, classes, avgClassSize, aslPrograms, aslParticipants, aslParticipationRate, aslAvgClassSize, aslBudget, metricsYear`

- **`aslParticipationRate`는 비율(ratio)** — 표시할 때만 `Math.round(rate * 100) + '%'` (`0.48 → 48%`, `1.25 → 125%`, `5.05 → 505%`)
- 상세 시트 `학교알리미 지표` 카드: 값이 있는 항목만 2열 그리드, 참여율 강조, `metricsYear년 공시` 캡션. 지표 없음 → 폴백 문구
- 카드 학교 한 줄: `학교명 · 전교생 650명 · 참여율 48%`(값이 있을 때만)

### 3-3. `meta.json` — 객체
`generatedAt, totalPostings, byRegion{}, byType{}, byScheduleConfidence{}, detailParsed, sources[], recentRuns[]` 등.
- **UI에는 `byRegion`과 `generatedAt`만 사용** —
  - `수집 지역: 서울 368 · 경기 321 · 인천 10`
  - `최종 업데이트: YYYY-MM-DD HH:mm` (KST)
- `sources`·`recentRuns`·`byScheduleConfidence`·`detailParsed` 등 내부 상태는 설정 화면에 노출하지 않음

---

## 4. 화면별 기능 (v3)

### 탭 1 · 스크랩 (`scraps`) — **앱 첫 화면 기본값**
- 상단 요약 카드 `전체 N건 · 미지원 M건 · 지원완료 K건`
- `전체 / 미지원 / 지원 완료` 필터 + `K/N 지원 완료`
- 카드: 마감일 빠른 순 정렬(D-day 오름차순), 마감 지난 공고는 맨 아래 + `is-closed`(opacity 0.55)
- 카드별 `지원 완료` 체크박스, 카드 우측 상단 북마크로 바로 해제
- 0건: `아직 스크랩한 공고가 없어요` + `전체 공고 보기` · `맞춤 추천 보기`

### 탭 2 · 맞춤 추천 (`recommend`)
- 요약 카드 `추천 N건 · D-3 이내 M건`
- 점수 = 선호 지역(+30/+35 구·시·군 일치) · 선호 학교급(+20) · 유형(+25) · 선호 요일(+18/−8) · 관심 과목(+15/개, 최대 30) · 키워드(+15/개, 최대 30) · 시간 겹침 없음(+20)/겹침(−25) · 마감(D-DAY +12, D-3 +8, D-7 +4) · 거리(≤3km +15, ≤6km +10, ≤10km +5) · 신뢰도(high +5, medium +2)
- 조건은 `설정`에서 바꾸며, 카드 캡션에 추천 이유와 기준 출처 거리(`마포구 기준 1.8km`, `월 13:00 연희초 기준 1.8km`) 표시

### 탭 3 · 전체 공고 (`postings`)
- 검색창 Enter / `검색` 버튼 즉시 검색(디바운스 자동 검색도 병행)
- 필터: 시·도 → 구·시·군 다중(서울 25개 구 전체 + `전체` 토글, 경기 31개 시·군, 인천 11개 구·군) · 학교급 · 모집 유형 · 정렬 · 요일 다중(월~일) · 방과후 과목 다중(20개) + 직접 입력 키워드(Enter/추가) · 기본 숨김 포함 토글
- 하단 `적용` 버튼(sticky) → 목록 갱신 + 결과 위치 스크롤 + 건수 토스트

### 탭 4 · 내 캘린더 (`calendar`)
- 요약 카드 `이번 주 수업 N개 · 오전 X · 오후 Y`
- `+ 일정 추가` · `캘린더 불러오기(.ics)` · `캘린더·위젯 연동(.ics)`
- 시간표(월~금/토·일 토글, 오전 블루/오후 앰버) / 목록(오전·오후 섹션), 방학 수업 `[방학]` 배지
- `.ics` 내보내기(RFC 5545, CRLF, 75옥텟 폴딩, `VTIMEZONE Asia/Seoul`, `RRULE:FREQ=WEEKLY;BYDAY=…`) + 위젯 1줄 안내 토스트, **PNG 시간표 저장 없음**
- `.ics` 불러오기: `SUMMARY`·`DTSTART/DTEND`·`RRULE:BYDAY`·`LOCATION`·`DESCRIPTION` 파싱, 줄바꿈 폴딩·UTC Z 변환, 다중 BYDAY 전개, 중복(요일+시작+종료+학교) 차단
- 새 수업 추가 모달: 자동 분석 텍스트(요일 다중·시간·오전/오후·학기·학교·과목·방학중) + `학기중/방학중`·`오전/오후` 세그먼트 양방향 연동 + 사진/PDF 첨부는 안내만

### 탭 5 · 설정 (`settings`)
- 첫 화면 선택 3종: `스크랩`(기본) / `내 캘린더` / `맞춤 추천`
- 선호 지역(시·도 + 구·시·군 다중) · 선호 요일 · 선호 학교급 · 선호 모집 유형 · 관심 방과후 과목(20개 칩) · 직접 키워드(Enter/추가·삭제)
- 기준 위치 3단계: `구·시·군` / `동` / `특정 주소지·학교`(+주소 검색). 위도·경도 직접 입력은 `고급` 접기 안
- 이동 시간 버퍼(기본 15분) · 최대 거리(km)
- **데이터 현황(2줄만)** — `수집 지역: …`, `최종 업데이트: …`
- **내 보유 서류 체크리스트(11종)** — 체크 상태만 `afterschool.docs.v1`에 보관
- 백업/복원(JSON 내보내기/가져오기 — 일정·스크랩·보유 서류·설정), 일정 초기화, 설정 기본값으로
- 하단 전폭 옐로우 알약 CTA `조건 적용 · 맞춤 공고 보기` → 저장 + `조건이 적용됐어요` + 맞춤 추천 이동

### 공고 상세 시트 (모든 탭의 카드 탭)
- 상단: 태그·D-day·제목·학교·모집인원 + 지원 완료 체크 + 북마크(헤더)
- 겹침 배너 · 핵심 정보(마감·강사료·근무기간·분야·과목·지역·주소·거리(기준 출처)·접수 시작) · 시간표(오전/오후, 신뢰도, `시간 확인 필요`) · **지원서류 적합성** · 제출서류 · 요약 · 문의 · **이메일 지원 바로 열기(`mailto:`)** · 원문 링크 · 학교알리미 지표 → `+ 내 캘린더에 추가`

---

## 5. localStorage 키 · 백업

| 키 | 내용 |
|---|---|
| `afterschool.settings.v1` | `{ startScreen: "scraps"\|"calendar"\|"recommend"(기본 "scraps"), regions: string[], subRegions: string[]("서울\|마포구"), levels: string[], types: string[], subjects: string[], days: number[1~7], keywords: string[], baseLocation: { mode:"sgg"\|"dong"\|"school"\|"address", label, ref, lat, lng, address, sido?, sgg?, dong?, query? }\|null, travelBuffer: number(기본 15), maxDistanceKm: number\|null, showWeekend: boolean }` |
| `afterschool.events.v1` | `[{ id, day: 1~7, start: "HH:MM", end: "HH:MM", school, subject, note, term: "semester"\|"vacation", postingId\|null, lat\|null, lng\|null, createdAt }]` |
| `afterschool.scraps.v1` | `[{ id, applied: boolean, savedAt }]` |
| `afterschool.docs.v1` | 보유 서류 체크 id 배열 (예: `["resume","career"]`, 원본 파일·민감정보 저장 없음) |

- 모든 읽기는 형식 검증(`normalizeSettings`, `sanitizeEvents`, `normalizeScraps`, `normalizeDocs`)을 거치고 저장 실패 시 토스트로 알림
- 첫 실행 및 `startScreen` 미지정 설정은 `스크랩`으로 열림, 기존에 저장된 `calendar`/`recommend`는 그대로 유지
- 백업 JSON: `{ app: "afterschool-pwa", version: 2, exportedAt, settings, events, scraps, docs }`

---

## 6. 검증 결과 (2026-12-24, v3)

### 6-1. 방법 · 결과
- 구문 검사: **esprima 4.0.1 파싱 통과** (`app.js`, `sw.js`), `manifest.json`·`data/*.json` JSON 파싱 통과. (이 환경에 `node` 바이너리가 없어 `node --check` 대신 esprima 파싱 + Playwright 런타임 pageerror 0으로 검증)
- 실데이터 라이브 파일을 `/workspace/tmp-v3-data/`에 내려받아(`postings.json` 699건 · `schools.json` 4,439교 · `meta.json`, 폴더 `data/`는 미수정) Playwright 로컬 HTTP 라우트로 주입
- **Playwright(Chromium, 390×844 DPR 2 · 320px 포함, Asia/Seoul) 스모크 — 213/213 체크 통과** (`tmp-pw/v3_smoke.py`, 결과 `tmp-pw/v3-smoke-results.json`)
  - 5탭 렌더링·320px/390px 가로 스크롤 0·5탭 라벨 줄바꿈 0
  - 브랜드 `수업모아`(헤더 `일당백` 타이틀 제거)·manifest·Pretendard/GmarketSans 로드·확정 로고 노출·실측 컬러 토큰
  - 첫 화면 기본 `스크랩`(0건 빈 화면 바로가기 2개)·전체 공고 699건 중 기본 숨김 제외 421건
  - 검색 Enter(연희초 1건)/`검색` 버튼(코딩 12건)·서울 25개 구 패널·강남+서대문 28건·서울/경기/인천 70건·요일+과목 다중 4건·직접 키워드 Enter·적용·기본 숨김 포함 699건
  - 스크랩 3건 저장·마감일 빠른 순·지원 완료 체크(1/3)·필터·새로고침 유지·상세 시트 북마크/체크·미래 날짜 시뮬레이션으로 마감 공고 맨 아래+흐림 확인
  - 설정 개발자 내부 상태(`phase2_not_built`, `datacenter_ip_blocked`, `수집 비활성`, `최근 실행` 등) DOM 0건·데이터 현황 2줄 정확 일치·키워드 Enter·구/시/군 다중·요일·과목 다중
  - 기준 위치 3단계(`구·시·군`→`동` 연희동→`특정 주소지·학교`→주소 동일 매칭)·좌표 고급 접기 비노출·카드 캡션 `마포구 기준`/`월 13:00 연희초 기준`·`연희초 기준`
  - 조건 적용 버튼(옐로우 `rgb(255,224,60)`·알약 `999px`·높이 `52px`·sticky) → 토스트 + 맞춤 추천 이동·추천 요약 카드·첫 화면 저장/유지/기본값
  - 새 수업 추가: `"겨울방학 특강 매주 화,목 오전 10:00~11:30 서울연희초 코딩"` → 화·목 2건·10:00~11:30·오전·방학중·서울연희초·코딩, 오전/오후 ±12시간 연동, 시간 입력→자동 전환, 학기중/방학중, `[방학]` 배지(시간표·목록)
  - `.ics` 실제 파일 업로드: `v3-import.ics`(월·수 10:00~11:30, 화 13:30~15:00 방학, 목 UTC 14:00~15:30, 중복 1건) → **4개 추가·중복 1건 건너뜀**, 시간표 4블록 반영, 재업로드 중복 차단, 내보내기 라운드트립 4건 재현
  - 보유 서류 체크리스트 11종(`afterschool.docs.v1` 체크 id만 저장) · 상세 `지원서류 적합성`(실데이터 `goe_web_B_69528`: 4종 탐지 → 보유 2종 `✓ 준비 완료`·2종 `! 추가 필요` → 자기소개서 추가 체크 후 3/4) · `mailto:` 수신처·`[지원] 학교명 - 과목`·인사 본문
  - XSS 미실행·시간 없는 시간표 `시간 확인 필요`·`aslParticipationRate * 100` 반올림 표시
  - 전 컨텍스트 **콘솔 error 0 · pageerror 0 · 404/4xx 0 · requestfailed 0**

### 6-2. 스크린샷 (`screenshots/`)
| 파일 | 내용 |
|---|---|
| `v3-01-scraps-empty.png` | 첫 화면 스크랩(0건) — 요약 카드·빈 화면 바로가기 2개·5탭 |
| `v3-02-scraps-list.png` | 스크랩 3건 + 지원 완료 1건 체크 상태(요약 `전체 3 · 미지원 2 · 지원완료 1`, `1/3 지원 완료`) |
| `v3-03-all-filters.png` | 전체 공고 — 서울 강남구·서대문구 다중 / 월·수·금 요일 / 과목 칩 + `검색`·`적용` 버튼 |
| `v3-04-settings.png` | 설정 — 기준 위치 3단계·기준 박스·고급 접기·데이터 현황 2줄·하단 `조건 적용 · 맞춤 공고 보기` |
| `v3-05-add-class.png` | 새 수업 추가 — 자동 분석 결과·화·목 선택·10:00~11:30·오전/오후·학기중/방학중 |
| `v3-06-calendar-ics-imported.png` | 보너스: `.ics` 불러오기 후 캘린더 목록(오전 2·오후 2, `[방학]` 배지) |
| `v3-07-detail-docs-fit.png` | 보너스: 공고 상세 — `지원서류 적합성`(2/4 준비, ✓ 준비 완료 / ! 추가 필요) |
| `v3-08-detail-mailto.png` | 보너스: 공고 상세 — `이메일 지원 바로 열기`(수신처·`[지원] 학교명 - 과목` 제목·인사 본문) |

재현: `LD_LIBRARY_PATH=/workspace/tmp-pw/sysroot/usr/lib/x86_64-linux-gnu python3 tmp-pw/v3_smoke.py` / `... python3 tmp-pw/v3_shots.py`

---

## 7. 안전 처리 · 알려진 캐비앳

- **XSS**: 데이터 문자열은 모두 `esc()`로 이스케이프해 `innerHTML`에 삽입. `docs`의 `<br>`만 줄바꿈 변환. 사용자 입력(검색어·키워드·자동 분석 결과)도 텍스트/이스케이프 처리. `parse-result`는 `textContent`
- **URL 검증**: 원문 링크 `^https?://`만, 전화 `tel:`·이메일 `mailto:`는 형식 검증 후
- **null 안전**: `schedules` 없음/`day:null`/`start·end:null`, `payAmount/payText:null`, `lat/lng:null`, `schoolId:null`, `level:null`, `deadline:null`, `docs:null`, `meta.json`/`schools.json` 누락, fetch 실패 배너
- **민감정보**: 보유 서류는 체크 id 배열만 기기 `localStorage`에 저장. 파일 업로드·서버 전송 없음. `.ics`·백업 JSON도 로컬에서만 읽고 처리
- **외부 CDN**: Pretendard CSS(jsDelivr)·GmarketSans woff(fastly/jsDelivr)만 사용. 오프라인에서는 시스템 폰트로 폴백되며 앱 기능은 그대로 동작(PWA 셸 캐시는 `sw.js` v1.2.0)
- **동(洞) 기준 위치**: `schools.json` 주소가 도로명 주소라 `동` 토큰이 직접 없어, 학교명·도로명에서 동 이름 후보를 만들어 검색·선택하고 선택한 동 이름이 주소·학교명에 포함된 학교들의 centroid를 기준 좌표로 사용(근사). `특정 주소지·학교`의 주소 입력도 정확 일치가 없으면 유사 주소/동 이름 학교 좌표로 근사하고 그 사실을 주소 박스·토스트에 표시
- **지원서류 적합성**은 공고 `docs` 텍스트의 키워드 매칭 기반 자동 분류이므로, 공고 원문 서류 명칭이 다른 표현이면 누락될 수 있음(아래 제출서류 원문 병기)
- `data/` 샘플 픽스처(특히 `서울연희초등학교` 지표)는 v2 그대로이며 실제 공시값이 아닙니다. 운영 배포 시 파이프라인 산출물로 교체하면 `가상 연희초` 값·샘플 표시도 사라집니다
- `sw.js` `VERSION`은 현재 `v1.2.0` — 파일 내용을 바꿔 재배포할 때 올려 주세요
