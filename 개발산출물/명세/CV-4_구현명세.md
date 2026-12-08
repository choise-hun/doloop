# CV-4 구현 명세 — 커뮤니티 ‘담기 Top 5’ (집계 API · 이달의 곡 선반 탭 UI)

> 최신 기준: 이 문서의 왼쪽 색 띠(스파인)는 SB-1에서 폐지됐다. `SB-1_구현명세.md` §2.1을 따른다.

- **작성:** 시니어(Claude), 2026-12-02 · 기준 main `6a5d5f9`(PR #97 머지)
- **근거:** [웹 완성 계획 §3](../../계획/웹_완성_계획.md#3단계-wp-기능--cv-4-ui-코드-웹-마무리-기능--담기-top-5-구현), [커뮤니티 부활 명세](커뮤니티_부활_구현명세.md) D2·§3.2(`community_song_pick_logs` 기록 불변식), [진행 파일](../진행_웹완성3단계_WP_CV4.md)
- **화면 시안:** [WP_CV4_시안.html](WP_CV4_시안.html) §4
- **상태:** **사용자 확정 2026-12-02** (C1~C4). 짝 명세: [WP_구현명세.md](WP_구현명세.md)
- **범위:** 3단계는 API·UI 코드까지만 한다. 운영 `YOUTUBE_DATA_API_KEY` 배포, `ulevelp-video-titles-refresh` 스케줄러 등록, 실연동 스모크는 4단계로 넘긴다.

## 1. 확정 결정

| # | 질문 | 결정 (2026-12-02 사용자) |
|---|---|---|
| C1 | 집계 기간 | **최근 30일 롤링**(`created_at >= now - 30일`, UTC 순간 기준) |
| C2 | 배치 | **이달의 곡 선반 안 탭** `[이달의 곡 | 담기 Top 5]`. 커뮤니티 페이지(`variant !== 'home'`)에만 둔다. 홈 ‘발견’ 섹션은 바꾸지 않는다 |
| C3 | 카드 | **순위 숫자 + 정사각 표지**: 기존 이달의 곡 `SongCard`에 순위 숫자 오버레이와 `N명 담음`을 더한다 |
| C4 | 0곡 | **탭 숨김**: Top 5가 0곡이면 지금과 같은 ‘이달의 곡’ 단일 선반을 보인다. 이달의 곡이 없고 Top 5만 있으면 ‘담기 Top 5’ 단일 제목. 기본 탭은 이달의 곡이며 선택은 기억하지 않는다 |

### 시니어 결정 (질문 아님, 기록)

| # | 결정 | 이유 |
|---|---|---|
| S1 | 집계는 `GET /api/v1/curation/home` 응답에 `topPicks` 필드를 **추가**한다(별도 경로 없음). 기존 필드는 그대로이고 새 필드 기본값은 `[]`이다 | 탭을 보일지(C4) 첫 응답에서 알아야 하고, 요청이 1회로 끝난다. 필드만 추가하므로 하위 호환이 유지된다 |
| S2 | Top 5 후보는 **지금 공개 폴더에 실제로 들어 있는 곡**만이다. 곡마다 대표 출처 폴더 `(sourceKind, folderId)`를 붙여 내려 준다 | 기존 `POST /community/songs/pick`의 출처 검증(`requirePickSource`)을 바꾸지 않고 담기를 재사용한다. 숨김·비공개·비가용 곡을 자동으로 뺀다 |
| S3 | `pickCount`는 기간 안의 기록 행 수다 = 담은 사람 수(`UNIQUE(user_id, video_id)`, 자기 담기·기존 보유곡 제외는 CV-1 D2가 이미 보장) | 추가 중복 제거가 필요 없다 |
| S4 | 결과는 보는 사람과 무관하므로 서버 메모리에 **10분** 캐시한다. DB에는 `created_at` 인덱스를 V19로 추가한다 | 홈·커뮤니티를 열 때마다 GROUP BY 하지 않게 한다. 기존 인덱스는 `(video_id, created_at)`뿐이라 기간 필터에 맞지 않는다 |
| S5 | 출처 우선순위: `monthly_pick`(지금 보이는 이달의 곡) → `curated`(`sort_order`·`created_at`·`id` 순) → `user`(`like_count DESC`·`published_at DESC NULLS LAST`·`id`) | 운영자 출처의 구간·설명을 먼저 보여 준다 |

## 2. 계약

### 2.1 DB — `src/main/resources/db/migration/V19__community_pick_logs_created_idx.sql`

```sql
-- CV-4: '담기 Top 5' 30일 롤링 집계용 (WHERE created_at >= ? GROUP BY video_id)
CREATE INDEX community_song_pick_logs_created_idx
  ON community_song_pick_logs (created_at DESC);
```

테이블·컬럼은 바꾸지 않는다(`ALL_TABLES` 개수 그대로).

### 2.2 서버 DTO (`CommunityService.kt`)

```kotlin
@Serializable
data class TopPickDto(
    val rank: Int,              // 1..5
    val pickCount: Int,         // 기간 안 담은 사람 수 (>= 1)
    val sourceKind: String,     // 'monthly_pick' | 'curated' | 'user_folder'  (pick API 값 그대로)
    val folderId: String,       // 대표 출처 폴더
    val item: PublicFolderItemDto // 대표 폴더의 항목(구간·배속·제목·설명)
)

data class CurationHomeResponse(
    val curated: List<PublicFolderSummaryDto>,
    val monthlyPick: MonthlyPickDto?,
    val showcase: List<PublicFolderSummaryDto>,
    val following: List<PublicFolderSummaryDto>,
    val topPicks: List<TopPickDto> = emptyList()   // CV-4 추가
)
```

### 2.3 집계 규칙 (`CommunityService.topPicks(now)`)

1. **자격 있는 폴더 집합 `F`를 먼저 정한다**(PR #98 Codex P2 반영 — 순위를 자르기 전에 자격을 거른다). `F`는 다음 중 하나다.
   - `monthlyPickRow(now)`의 폴더 1개(지금 보이는 이달의 곡)
   - `visibleOperatorFolders(KIND_CURATED)`
   - `visibleUserFolders()` 그리고 `owner_id in paidOwners(...)`
2. `since = now - 30일`. 집계 대상은 `community_song_pick_logs` 행 가운데 다음 조건을 모두 만족하는 것이다.
   - `created_at >= since`
   - `coalesce(video_titles.is_available, true) = true`(`video_titles` LEFT JOIN)
   - `EXISTS (SELECT 1 FROM shared_folder_items i WHERE i.video_id = logs.video_id AND i.folder_id IN F)`
   이 행들을 `video_id`로 묶어 `count(*) DESC, max(created_at) DESC, video_id ASC`로 정렬하고 **LIMIT 5**로 자른다. 자격 검사가 LIMIT보다 앞에 있으므로 상위 곡이 비가용이 되거나 폴더에서 빠져도 그 아래의 자격 있는 곡이 올라온다.
3. 남은 곡(최대 5개)마다 `F` 가운데 그 곡을 담은 폴더에서 S5 우선순위로 대표 폴더 1개를 고른다.
4. `rank` 1..n을 매긴다. 5개보다 적으면 있는 만큼만, 0개면 `[]`이다.
5. `item`은 대표 폴더의 `publicFolderItems(folderId, includeUnavailable = false)`에서 같은 `videoId` 항목이다. 제목이 없으면 `title = null`로 두고, 화면은 기존처럼 `videoId`로 대신 보인다. 이 경로에서는 YouTube 제목을 새로 조회하지 않는다.
- 트랜잭션: 1~5를 `DatabaseFactory.dbQuery` 안 한 번에 읽기 전용으로 한다. 외부 HTTP는 없다.
- 캐시(S4): `AtomicReference<Pair<Instant, List<TopPickDto>>?>`에 둔다. `now - computedAt < 10분`이면 재사용한다. 테스트용으로 `internal fun clearTopPicksCache()`를 둔다. 캐시 때문에 최대 10분 동안 숨긴 폴더 출처가 남을 수 있다. 이때 담기는 기존 pick API가 `404`로 막고, 화면은 기존 담기 오류 문구를 보인다.
- `curationHome`은 기존 4개 필드를 만든 뒤 `topPicks = topPicks(now)`를 채운다.

### 2.4 프론트 타입 (`apiClient.ts`)

```ts
export interface TopPickDto {
  rank: number;
  pickCount: number;
  sourceKind: 'monthly_pick' | 'curated' | 'user_folder';
  folderId: string;
  item: PublicFolderItemDto;
}
export interface CurationHomeDto { /* 기존 4개 */ topPicks?: TopPickDto[] }  // 옛 서버 대비: `?? []`
```

- **응답 정규화(PR #98 Codex P2 반영):** `CurationRows.tsx:76`은 응답을 `normalizeCurationHome`(`frontend/src/lib/community.mts:139`)으로 통과시킨다. 이 함수는 지금 기존 4개 필드만 다시 만들어 `topPicks`를 버리므로 반드시 함께 고친다.
  - 반환 타입에 `topPicks: TopPickDto[]`를 넣는다.
  - 배열이 아니면 `[]`로 둔다.
  - 항목은 다음을 모두 만족할 때만 남긴다: 객체, `rank`·`pickCount`가 유한 정수 ≥ 1, `sourceKind`가 세 값 중 하나, `folderId`가 비어 있지 않은 문자열, `item.videoId`가 문자열.
  - 남은 항목을 `rank` 오름차순으로 정렬하고 앞 5개만 쓴다.

## 3. 화면 (커뮤니티 페이지만)

### 3.1 선반 구성 (`CurationRows.tsx` community 변형)

| `monthlyItems` | `topPicks` | 표시 |
|---|---|---|
| 있음 | 0 | 지금과 같다(`FolderRow rowKey="monthly"`, 제목 `discover.monthly`) |
| 있음 | 1~5 | 탭 2개. 기본은 `monthly` |
| 없음 | 1~5 | 제목 `discover.topPicks` 단일 선반. 탭은 없다 |
| 없음 | 0 | 선반 없음(지금과 같음) |

- 선반 `<section data-row="monthly">`와 스파인 색 `--fill2`는 그대로 둔다. 탭이 있으면 제목 `h3` 자리에 `div role="tablist"`를 둔다.
  - `#monthlyTab`·`#topPicksTab`: `role="tab"`, `aria-selected`, `aria-controls="monthlyPanel"`.
  - 선택된 탭은 `--ink` 700 + 2px 밑줄이고, 안 고른 탭은 `--muted` 300이다. 크기는 기존 줄 제목과 같다.
  - ←/→ 키로 탭을 옮긴다(roving tabindex).
- 부제(`rowSubtitle`): monthly 탭은 `discover.monthlySub`(기존), Top 5 탭은 `discover.topPicksSub`다.
- `전체 보기` 토글과 글래스 `<` `>` 레일(`RailScroller`)은 기존 그대로 쓴다. 탭을 바꾸면 레일 스크롤을 0으로 되돌리고 `expanded`를 유지한다.
- 구현은 `FolderRow`에 선택 prop `tabs?: { key: string; label: string }[]`, `activeTab`, `onTabChange`를 추가한다. prop이 없을 때 DOM은 지금 그대로다(기존 셀렉터 보존).

### 3.2 Top 5 카드 (`SongCard` 확장)

- prop 추가: `rank?: number`, `pickCount?: number`, `sourceKind?: 'monthly_pick' | 'curated' | 'user_folder'`(기본 `'monthly_pick'`, 현재 하드코딩 대체). 각 카드에는 항목별 `folderId`를 넘긴다.
- `rank`가 있으면:
  - 표지(`.cardCoverWrap`) 왼쪽 위에 `<span className={styles.rankNum} aria-hidden="true">{rank}</span>`를 둔다. 스타일은 `--font-display` 32px 700, 글자 `--surface` + `text-shadow`(`--shadow-ambient`)다.
  - 카드 `<a>`에 `data-rank`를 붙이고, 접근성 이름 앞에 `t('discover.rankLabel', { rank })`를 넣는다.
- `pickCount`가 있으면 `cardFooter`의 구간 배지 대신 `<span className={styles.pickCount}>{t('discover.pickCount', { count })}</span>`를 보인다. 스타일은 mono 12px 500, `letter-spacing .08em`, `--muted`다. 카드 높이는 바뀌지 않는다.
- 빠른 추가(+·꾹 누르기)는 `{ kind: 'song', item, sourceKind, folderId }`로 기존 `QuickAddSheet` → `apiClient.community.pickSong`을 그대로 탄다. `alreadyInLibrary` 등 응답 처리는 기존과 같다.
- 카드 클릭은 기존과 같이 `itemPracticeHref(item)`(대표 폴더의 구간·배속)로 간다.

### 3.3 i18n (`ko` / `en` / `ja`)

| 키 | ko | en | ja |
|---|---|---|---|
| `discover.topPicks` | 담기 Top 5 | Top 5 Picks | 人気 Top 5 |
| `discover.topPicksSub` | 최근 30일 동안 가장 많이 담긴 곡 | Most-added songs in the last 30 days | 直近30日でいちばん追加された曲 |
| `discover.pickCount` | {count}명 담음 | {count} added | {count}人が追加 |
| `discover.rankLabel` | {rank}위 | No. {rank} | {rank}位 |

`ja` 문구는 4단계 `ja` 일괄 개편 때 다시 다듬는다.

## 4. 검증 조건

### 4.1 서버 (`src/test/kotlin/ulevelp/community/CommunityTopPicksTest.kt` 신규, 기존 `CommunityRevivalApiTest` 픽스처 재사용)

| ID | 확인 |
|---|---|
| CV4-T1 | 담은 수 내림차순 → 같은 수는 최근 기록 순 → `video_id` 순. `rank` 1..n |
| CV4-T2 | 30일 경계: `now-30일`은 포함, `now-30일-1초`는 제외 |
| CV4-T3 | `video_titles.is_available = false` 곡 제외, 6위 곡이 올라와 5개 채움 |
| CV4-T4 | 공개 폴더에 없는 곡(숨김·비공개·무료 소유자 user 폴더·미래 달 monthly_pick만 있는 경우) 제외 |
| CV4-T5 | 대표 출처 우선순위 monthly_pick > curated > user, `sourceKind`·`folderId`·`item` 구간 일치 |
| CV4-T6 | 캐시: 10분 안에는 새 기록이 반영되지 않고, `now + 10분 1초`에는 반영됨 |
| CV4-T7 | 기록 0건 → `topPicks: []`, 기존 4개 필드 값·순서 변화 없음(`GET /curation/home` JSON) |
| CV4-T8 | `topPicks` 항목으로 `POST /community/songs/pick` 200(출처 검증 통과) |
| CV4-T9 | 담은 수 상위 60곡이 모두 자격 없음(비가용·숨김 폴더)이고 그 아래 담은 수 1인 자격 있는 곡 3개 → `topPicks` 3개(LIMIT 전에 거르는지 확인) |
| 회귀 | `DatabaseMigrationAndIntegrityTest`(V19 적용), `./gradlew test` 전체 |

### 4.2 화면

| ID | 파일 | 확인 |
|---|---|---|
| CV4-U1 | `test/m223_community.test.js` | `CM-U5` 빈 결과에 `topPicks: []` 추가, `topPicks` 정상 통과·비정상 항목 제거·rank 정렬·5개 상한 |
| CV4-E1 | `test/e2e/community.spec.js` (+ `support/community-fixtures.js`에 `topPicks` 픽스처) | 두 탭 표시, 기본 monthly, Top 5 탭 → 카드 5개·`data-rank` 1~5·`N명 담음` |
| CV4-E2 | 〃 | `topPicks: []` 또는 필드 없음 → 탭 없음, 기존 `CMR3-*` 단언 그대로 |
| CV4-E3 | 〃 | monthly 없음 + Top 5만 → 단일 제목 `담기 Top 5` |
| CV4-E4 | 〃 | Top 5 카드 빠른 추가 → `POST /api/v1/community/songs/pick` 본문 `sourceKind`·`folderId`가 항목 값 |
| CV4-E5 | 〃 | 키보드 ←/→ 탭 전환·`aria-selected` |
| CV4-E6 | 〃 | 홈 ‘발견’ 섹션에는 탭이 없음 |
| CV4-L1 | `test/e2e/layout/community.spec.js` | 4폭+다크 Top 5 탭 G0~G8, 레일 스크롤바 숨김·`<` `>` 방향별 표시, 카드 윗선(`railCards-monthly:top`) 일치 |
| 공통 | — | `npm test`·`npm run build` 오류 0, 4폭 스크린샷 Q1~Q9 |

## 5. Step 분할 (대기능 CV-4 — 3단계 2 Step, 운영 연동은 4단계)

| Step | 담당 | 입력 → 결과 | 범위 | 완료 기준 | 권장 effort |
|---|---|---|---|---|---|
| **CV4-1** 집계 API | 시니어 직접 구현 → 주니어 4단계 | 이 명세 §1·§2·§4.1 → `결과/CV4-1.md` | V19 SQL, `CommunityService.kt`, `CommunityTopPicksTest.kt`(신규), 필요 시 `DatabaseMigrationAndIntegrityTest.kt` — 4개 | CV4-T1~T9, `./gradlew test`, CI | high |
| **CV4-2** 탭 UI | 시니어 직접 구현 → 주니어 4단계 | §1·§3·§4.2, 시안 §4, `결과/CV4-1.md` → `결과/CV4-2.md` | `apiClient.ts`, `community.mts`(`normalizeCurationHome`), `CurationRows.tsx`, `CommunityParts.tsx`, `Community.module.css`, i18n 3개, `m223_community.test.js`, `community-fixtures.js`, `community.spec.js`, `layout/community.spec.js` — 12개(핵심 로직 4개 + CSS, i18n·테스트 7개) | CV4-U1·E1~E6·L1, 공통, 로컬 앱 확인 | high |

- 배정 판정: CV4-1은 기존 `curationHome` 응답과 캐시(③)를 건드린다. CV4-2는 공용 `FolderRow`·`SongCard` DOM과 기존 `CMR3-*`·`AS-3` 셀렉터(①)를 건드린다. 따라서 둘 다 **[시니어 직접 구현]**이다.
- CV4-2는 CV4-1 PR이 머지된 뒤 시작한다. 파일 수가 7개를 넘지만 i18n 3개와 테스트 4개는 기계적 변경이다. 핵심 로직 파일은 4개로 상한(5개) 안이다(CV-1·CV-3 표기 관례와 같음).
- 4단계에 남길 일: 운영 키 배포, 스케줄러 등록, owner 계정 실연동 스모크. 운영 DB에 실제 담기 기록이 쌓였을 때 Top 5가 나타나는지는 운영 배포 뒤 확인한다.

## 6. 범위 밖·미확인

- 홈 ‘발견’ 섹션의 Top 5, 기간 선택(7일/전체), 장르별 순위, 순위 변동 표시.
- 연습 게시물(`episode`) 출처로만 담긴 곡은 공개 폴더에 없으면 Top 5에서 빠진다(S2). 게시물 출처 담기 버튼은 이후 후보다.
- Top 5에서 다시 담으면 기록이 늘어나 인기곡이 더 위로 가는 되먹임이 생긴다. 사용자·곡당 1회 기록(D2)으로 크기는 제한된다.
- 운영 데이터 규모에서의 집계 쿼리 시간은 미측정이다(현재 기록 수가 적고, 인덱스와 10분 캐시로 대비).
