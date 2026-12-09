# UX0-T 결과 — TAB 존폐·PDF 변환 경로 검토

- 작성 2026-12-02 / win / Claude 시니어. **검토 문서만**(코드·테스트·빌드 변경·실행 없음)
- 입력: [UIUX_전면재검토.md](../UIUX_전면재검토.md) §1 P1~P3·§6 D3, [완료/진행_UX0_기반정리.md](../완료/진행_UX0_기반정리.md) §UX0-T, [완료/진행_TB_악보플레이어.md](../완료/진행_TB_악보플레이어.md)(R1·R3·R4 관문)
- 기준 main: `6ad00a1`(PR #108 머지 후)
- 사용자 결정 D3(2026-12-02): **PDF를 재생과 연동할 방법이 어떤 식으로도 없으면 TAB 기능 전부 폐기.** 지금 쓰는 형식(alphaTab이 읽는 GP·MusicXML 등)으로 바꿀 수 있으면 그 방향 검토. 폐기 시 남겨 두기만 해도 자원을 쓰면 코드 삭제까지 고려

## 0. 결론 요약

| 질문 | 판정 | 근거 절 |
| --- | --- | --- |
| PDF 기타 TAB → GP/MusicXML **자동 변환**을 서버(Cloud Run)에서 돌릴 검증된 경로가 있나 | **없음** | §2.1~2.2 |
| 사용자가 외부 도구로 직접 변환해 올리는 경로 | 있음(현재 `.gp .xml .mxl` 업로드 그대로). 단 앱이 PDF를 받는 것은 아님 | §2.3 |
| 미검증이지만 시도 가능한 경로 | AI 비전 모델로 PDF 쪽 이미지 → alphaTex 글자 악보. 정확도·비용 **실측 0건** | §2.4 |
| 현재 TAB은 운영에서 재생되나 | **안 됨.** 운영 빌드에 사운드폰트가 빠져 있어 재생 시작 시 `tab.audio` 오류(R3 관문 미해결) | §1.2 |
| 남겨 두기만 해도 자원을 쓰나 | 씀. 정적 자원 6.2MB·전용 코드 약 2,650줄(테스트 포함)·`PracticePage` 분기 124곳·CI e2e | §1.3 |
| **추천** | **안 A — TAB 폐기, PDF 악보는 NOTES PDF 보기로 대체.** 자동 변환 경로가 없고 운영에서 재생조차 안 되는 상태라 D3의 폐기 조건을 충족한다 | §3 |

**사용자 결정(2026-12-02): 안 A — TAB 기능 폐기.** PDF 악보는 NOTES의 PDF 보기로 본다. 함께 요청: NOTES가 md·hwp 등 웬만한 문서 파일과 이미지 zip(안의 여러 이미지를 한도 내에서 한 번에)을 받게 한다. 실행은 [진행_TX_TAB폐기_NOTES형식.md](../완료/진행_TX_TAB폐기_NOTES형식.md). 결정 과정은 §6.

## 1. 현재 TAB 자원 사용 (main `6ad00a1` 기준, 파일 읽기로 확인)

### 1.1 로딩 방식

- `frontend/src/lib/tabEngine.ts`는 `import type * as AlphaTab`만 하고, 실제 라이브러리는 `TabEngine.open()`에서 `import('/at/alphaTab.mjs')`로 **TAB 곡을 열 때만 동적 로드**한다. 따라서 alphaTab 본체(약 2.6MB)는 첫 화면 번들에 들어가지 않는다
- 다만 `TabEngine` 클래스(363줄)·`tabFiles.ts`(165줄, IndexedDB 캐시)·`TabPlayerView`·`TabUploadDialog`는 `PracticePage`가 정적 import하므로 **메인 번들에 항상 포함**된다
- `vite.config.ts` `tabAssets()` 플러그인이 `alphaTab.mjs`·`alphaTab.core.mjs`(워크릿 패치 적용)·worker·worklet·`font/`·라이선스 4개를 `dist/at/`로 내보낸다. `server.js:274`가 `/at/`를 정적 제공

### 1.2 운영에서 재생 불가(새로 확인한 사실)

- `vite.config.ts` 23~24행: `// The test sample bank stays out of release and Capacitor bundles.` — `sonivox.sf2`는 **개발 서버 미들웨어에서만** 제공되고 `generateBundle()`에는 없다
- 로컬 `dist/at/` 확인: `soundfont/` 폴더 없음(`ls dist/at/soundfont` → No such file)
- `tabEngine.ts:61`은 `soundFont: '/at/soundfont/sonivox.sf2'`를 요청한다. 운영에서는 404 → `soundFontLoaded` 미발생 → 재생 시 `TabPlaybackError('audio')` → 화면 문구 `tab.audio` "악보 재생용 음원을 불러올 수 없습니다."
- 원인은 TB 출시 전 관문 **R3**(SONiVOX SF2 출처 근거 미확보 — LICENSE Apache-2.0과 README의 Samsung·Creative 뱅크 서술 불일치, [결과/TB-0](TB-0_스파이크.md) LIC-02)이 아직 열려 있기 때문이다. R1(iPad·저사양 실측)·R4(`.gp3/4/5/.gpx` 검증)도 대기 중
- 즉 **지금 운영의 TAB은 악보 보기만 되고 재생·구간 반복·속도 조절(이 앱의 핵심 과업)은 안 된다.** e2e(`tab-player.spec.js`)는 `page.route`로 sf2를 넣어 주므로 이 차이를 잡지 못한다(`test/e2e/support/tab-fixtures.js:47`)
- 운영 배포본에서 직접 확인하지는 않았다(이 세션은 실행 금지). "운영 미확인, 빌드 설정·로컬 dist로 판정"

### 1.3 남겨 두기만 해도 드는 자원

| 구분 | 대상 | 크기·양 |
| --- | --- | --- |
| 정적 자원 | `dist/at/`(alphaTab 4개 mjs + font + 라이선스) | **6.2MB**(로컬 `du -sh dist/at`) — 도커 이미지·Capacitor 번들에 포함 |
| 의존성 | `@coderline/alphatab` 1.9.0(정확 고정) | 업그레이드 시 워크릿 패치(`frontend/vendor/alphaTabWorklet.ts` 73줄) 재검증 필요 |
| 프런트 전용 코드 | `tabEngine.ts` 363 · `tabFiles.ts` 165 · `TabPlayerView.tsx` 75 · `TabUploadDialog.tsx` 105 · `alphaTabWorklet.ts` 73 | 약 780줄 |
| 프런트 분기 | `PracticePage.tsx` `tab`/`Tab` 언급 124줄, `BlockEditor.tsx`(TAB 곡 링크 소스), `LogPage.tsx`(TAB 표시·재개 링크), `episode.mts`(`tabSongId`), `apiClient.ts`(`TabFormat`·`TabSongDto`·`includeTab`), `blockNoteBody.mts` `isTabTarget` | 곡 종류가 둘이라 PLAYER 상태 관리가 갈라짐(UX1-2 시안 작업량에 직접 영향) |
| i18n | ko·en·ja 각 `tab.*` 32키 + `notes.ws.quotaHint`("TAB 악보 포함") | 3언어 × 33 |
| 서버 | `TabFileValidator.kt` 200 · `TabSongService.kt` 184 · `SongRoutes.kt` `POST /songs/tab`·`GET /songs/{id}/tab-file` · `SongService` media 분기 · `TierService` `tabSongs`/`tabBytes` 한도 · `Main.kt` 주입 | 약 450줄 + 분기 |
| DB | `V15__song_media_type_and_tabs.sql`: `songs.media_type`·`tab_storage_key`·`tab_file_name`·`tab_file_size`·`tab_format` + `songs_media_shape_check` + `video_id` NULL 허용 + 부분 유일 인덱스 2개 | 스키마 결합 |
| 저장소 | Supabase private 버킷 `takes`의 `tabs/{userId}/{songId}.{ext}` | 사용량은 미조회(§4) |
| 테스트 | `tab-player.spec.js` 417 · `support/tab-fixtures.js` 187 · `support/tab-memory.js` 193 · `TabFileValidatorTest.kt` 125 · `TabSongApiTest.kt` 558 + `note-editor.spec.js` 13곳·Community/Curation/NoteFile/ExportImport/Song API 테스트 일부 | 약 1,480줄 + 일부, CI 시간 |

## 2. PDF → 재생 가능한 형식 변환 경로 조사

조사 방법: 웹 검색(공식 저장소·제품 페이지·벤더 문서). **실제 샘플 PDF로 돌려 본 것은 0건**이다. 벤더 주장은 "주장"으로만 적는다.

### 2.1 오픈소스 OMR (서버 실행 가능 후보) — 기타 TAB 불가

| 도구 | TAB 보표 | 판정 |
| --- | --- | --- |
| Audiveris(Java, AGPL) | 5.3부터 "TAB"으로 시작하는 보표를 **인식해서 제외**만 한다(이후 처리에서 무시). 5.1 한계 문서는 "TAB 보표 미지원". 사용자 이슈 #742에서 6줄 설정으로 돌려도 음 0개, 2024 토론 #754에서 메인테이너가 "TAB 인식을 다시 시도할 때가 됐다" 정도 | **TAB 전사 불가** |
| homr 등 딥러닝 OMR | 오선 악보 대상. TAB 전사 근거 못 찾음 | 불가로 본다 |
| `transcribe-music`(GitHub 개인 프로젝트) | PDF는 Audiveris/homr 대체 경로로 래스터화 후 OMR. "TAB 정보 포함 MusicXML"은 GP 입력(pyguitarpro)에서 오는 것 | PDF TAB 해결 아님 |

결론: Cloud Run 컨테이너로 돌릴 수 있는 오픈소스 중 **기타 TAB 보표를 음으로 바꾸는 것은 없다.** 오선 악보만 있는 PDF라면 Audiveris → MusicXML이 가능하지만, 이 앱 사용자가 올리려는 것은 TAB 악보(재검토 P1)이고 Audiveris는 AGPL이라 서버 결합 시 라이선스 검토도 필요하다.

### 2.2 상용 서비스 — 자동화 가능한 API 없음

| 서비스 | 주장 | API | 판정 |
| --- | --- | --- | --- |
| Klangio Scan2Notes | PDF·사진 → 편집 가능 악보, "guitar TAB 스캔" 주장. Pro 내보내기는 PDF·MIDI·MusicXML(GP는 오디오 제품 쪽) | Klangio API는 **오디오 입력**용. Scan2Notes API 문서 없음, 2차 자료상 API는 구독에 미포함 | 서버 연동 불가 |
| Soundslice 스캐너 | PDF·사진 스캔, MusicXML 내보내기 | 데이터 API는 Teacher·Licensing 유료 고객만. **스캐너가 TAB을 읽는다는 공식 근거 못 찾음** | 미확인·연동 비용 큼 |
| Tabtify 등 AI 도구 | PDF·사진 → 기타 TAB, GP·MusicXML 내보내기 주장 | 공개 API 근거 없음 | 정확도·약관 미확인 |
| Guitar Pro 8 | PDF **내보내기**만. 가져오기는 오디오·MIDI·MusicXML | — | PDF 입력 불가 |
| PlayScore 2 · PDFtoMusic Pro | 오선 PDF → MusicXML(사용자 PC 앱) | — | 사용자 수동 경로 |

결론: 앱이 PDF를 받아 **서버에서 자동으로** GP/MusicXML로 바꾸는 검증된 상용 경로는 없다. 있어도 사용자 1명당 외부 구독 비용 구조라 이 앱 요금제(`TierService`)와 맞지 않는다.

### 2.3 사용자 수동 경로 — 이미 가능

사용자가 Scan2Notes·PlayScore 등에서 직접 변환해 `.xml`/`.mxl`을 받은 뒤 지금 업로드 창으로 올리는 것은 현재 계약 그대로 된다. 하지만 이것은 "앱이 PDF를 재생과 연동"하는 것이 아니며, 변환 품질 책임이 사용자에게 간다. D3의 조건("PDF를 재생 연동할 방법")을 충족한다고 보기 어렵다.

### 2.4 AI 비전 → alphaTex (미검증 후보)

- alphaTab은 GP·MusicXML 외에 **alphaTex**(글자 악보, `api.tex(string)`)를 읽는다(공식 문서 `alphatab.net/docs/alphatex/introduction`). 즉 PDF 쪽 이미지를 AI 비전 모델에 넣어 alphaTex 글자로 받으면 **새 파서 없이** 기존 엔진으로 재생할 수 있다
- 막히는 점:
  1. **정확도 실측 0건.** 기타 TAB은 리듬 표기가 생략되거나(숫자만 있는 TAB) 보표 위 오선과 겹쳐 있는 경우가 많아, 박자를 추측해야 한다. 틀린 리듬으로 재생되면 연습 도구로서 해가 된다
  2. 쪽당 AI 호출 비용·지연(여러 쪽 악보는 수십 초), 실패 시 부분 결과 처리
  3. 계약 변경: `tab_format` CHECK(`gp`,`xml`,`mxl`)에 `tex` 추가 = DB 마이그레이션 + API 응답 값 확대 + 업로드 검사(`TabFileValidator`) 변경 → 승인 필요
  4. §1.2의 사운드폰트 R3가 먼저 풀려야 운영에서 재생된다(변환과 무관하게 선행)
- 확인 방법(안 B 선택 시): 권리 문제 없는 TAB PDF 5종(숫자만 TAB / TAB+오선 / 여러 성부 / 스캔 사진 / 손글씨)을 모델에 넣어 alphaTex를 받고, 마디 수·음 위치·리듬 일치율을 사람이 대조. 합격선 예: 5종 중 4종이 마디·음 95% 이상 일치, 쪽당 응답 15초 이하

## 3. 선택지

| 안 | 내용 | 장점 | 단점·위험 | 비용 |
| --- | --- | --- | --- | --- |
| **A. 폐기 (추천)** | TAB 업로드·재생 전체 삭제. PDF 악보는 NOTES의 기존 PDF 보기(`lib/pdfDoc.ts`·`DocViewer`, `pdfjs-dist` 6.5.438 이미 있음)에 첨부해 유튜브 곡 옆에서 **보기 전용**으로 쓴다 | 운영에서 안 되는 기능 제거, PLAYER 상태 단순화(UX1-2 시안 작업 축소), 6.2MB·약 2,650줄·CI 시간 절감, R1·R3·R4 관문 소멸 | 기존 TAB 곡 데이터 처리 필요(§4), 오선·TAB 재생 연습 수요가 있으면 잃음 | 삭제 Step 2개(§4) |
| B. 스파이크 후 재판정 | §2.4 5종 실측(코드 없이 수작업 프롬프트 + 로컬 alphaTab 데모) → 합격이면 변환 기능 명세, 불합격이면 A | D3의 "어떤 식으로도"를 마지막 후보까지 확인 | 합격해도 R3(사운드폰트)·계약 변경·AI 비용 설계가 따로 남음. 불합격 확률이 높다고 본다(리듬 추측 문제) | 스파이크 1세션 + AI 호출 소액 |
| C. 유지 + 결함만 수정 | PDF 연동 포기, TAB은 GP/MusicXML 전용으로 남기고 업로드 창 P2·P3만 수정 | 작업 최소 | 운영에서 재생 안 되는 상태 그대로(R3 해결 전까지), 자원 계속 소비. D3 결정문과 어긋남 | 작은 Step 1개 + R3 별도 |

**추천 이유(A):** D3의 폐기 조건은 "PDF를 재생 연동할 방법이 없으면"이다. 자동 경로는 오픈소스·상용 모두 근거가 없고(§2.1·2.2), 유일한 후보(§2.4)는 실측 0건에 리듬 추측이라는 구조적 약점이 있다. 게다가 현재 TAB은 운영에서 재생 자체가 안 되므로(§1.2) 폐기해도 실사용자가 잃는 기능은 "악보 보기"뿐이고, 이는 NOTES PDF 보기로 대체된다. B를 원하면 A를 미루고 스파이크를 먼저 한다.

## 4. 폐기(안 A) 시 삭제 범위와 순서

### 4.1 먼저 확인할 것 (삭제 Step 착수 전, 이 세션에서 미실행)

- 운영 DB `SELECT count(*), count(DISTINCT user_id), sum(tab_file_size) FROM songs WHERE media_type='tab'` — 실제 TAB 곡 수·사용자 수·용량. **이 세션은 운영 조회를 하지 않았다(미확인)**
- `takes` 버킷 `tabs/` 접두 객체 수가 DB와 맞는지
- 결과가 0건이면 데이터 처리 없이 바로 삭제, 1건 이상이면 아래 4.3 정책을 먼저 확정

### 4.2 Step 분할 (대기능 1개, Step 2개)

| Step | 내용 | 계약 영향 |
| --- | --- | --- |
| TX-1 프런트·자원 제거 | `PracticePage` TAB 분기·`tabEngine`·`tabFiles`·`TabPlayerView`·`TabUploadDialog`·업로드 진입 버튼 삭제, `vite.config.ts` `tabAssets()`·`server.js` `/at/` 제공·`frontend/vendor/alphaTabWorklet.ts`·`frontend/licenses/alphaTab-*` 삭제, `@coderline/alphatab` 의존성 제거, `BlockEditor` TAB 링크 소스·`isTabTarget`·`LogPage` TAB 표시·`episode.mts` `tabSongId` 정리, i18n `tab.*` 32키×3·`notes.ws.quotaHint` 문구, `frontend/index.html` CSP 중 alphaTab 때문에 들어간 항목이 있으면(`style-src` 해시·`worker-src` 등 — TB-2 명세 CSP diff로 대조, 이 검토에서는 항목별 출처 미확인) 회수, e2e `tab-player.spec.js`·`support/tab-*.js` 삭제·`note-editor.spec.js` TAB 부분 정리. **기존 TAB 곡은 목록에서 숨김**(이미 `includeTab` 없이 조회하면 서버가 빼 준다 — `SongService` T4) | 프런트가 `includeTab`을 더 보내지 않음(서버 계약은 그대로) |
| TX-2 서버·DB·저장소 정리 | `POST /songs/tab` 제거(또는 410), `GET /songs/{id}/tab-file`은 4.3 정책에 따라 유지 기간 후 제거, `TabFileValidator`·`TabSongService`·`TierService` `tabSongs`/`tabBytes`, 관련 Kotlin 테스트. DB는 새 마이그레이션으로 TAB 행 처리 후 `tab_*` 칸·CHECK·인덱스 제거, `video_id NOT NULL` 복구 여부 결정. 버킷 `tabs/` 객체 삭제 | **API 경로 삭제·DB 스키마 변경 = 승인 필요.** `include=tab` 쿼리·응답 `mediaType` 필드 처리 방식 결정 |

- TX-1만 먼저 해도 사용자 화면·번들·CI 자원은 대부분 줄어든다. TX-2는 데이터 정책 확정 뒤
- 업로드 창 결함 P2·P3는 **고치지 않고 TX-1에서 창째 삭제**한다

### 4.3 기존 사용자 TAB 데이터 정책 (TX-2 전에 사용자 결정)

| 정책 | 내용 |
| --- | --- |
| ① 다운로드 기간 후 삭제(권장, 데이터 있을 때) | 공지 + 30일간 설정/곡 목록에서 원본 파일 다운로드만 제공(`tab-file` 서명 URL 재사용) → 기간 후 행·객체 삭제 |
| ② 즉시 삭제 | 4.1 결과가 0건 또는 개발·테스트 계정뿐일 때 |
| ③ NOTES로 이관 | 원본 GP/XML을 NOTES 파일로 옮김. NOTES는 GP/XML을 보여 주지 못하므로 실익 작음 — 비추천 |

- 개인정보·약관: 저장 파일 삭제가 들어가므로 `privacy.*` 문구에 TAB 언급이 있으면 함께 고친다(TX-2에서 검색)

## 5. 이 문서가 다루지 않은 것

- 운영 배포본에서 TAB 재생 실패를 직접 재현하지 않았다(빌드 설정·로컬 `dist/at` 근거)
- 운영 DB·버킷 사용량 조회 안 함(§4.1)
- 웹 검색 결과는 대부분 벤더 페이지라 TAB 인식 정확도의 독립 검증 자료가 없다. 안 B를 고르면 실측으로 대체한다

## 6. 결정 과정 (2026-12-02 사용자 대화)

1. 사용자 질문: 이전에 만든 "영상 → 프레임 캡처 → TAB" 도구(`tab_app.py`·`tab_capture.py`·`tab2pdf.py`, 저장소 밖 개인 도구)의 원리로 PDF를 변환할 수 없나
   - 코드 확인 결과: 이 도구는 AI 음 인식이 아니라 OpenCV 규칙(화면 변화 감지 → 간격이 일정한 6줄 묶음 검출 → 자르기 → 이미지 PDF)이다. 결과 PDF에 음 데이터는 없다
   - 6줄 검출은 음 단위 변환의 앞단(줄 번호 = y좌표)을 풀어 주지만, 프렛 숫자 인식과 **리듬**은 남는다 → 안 B의 정확도는 올라가도 구조 문제는 그대로
2. 시니어가 제안한 안 D(유튜브 곡에 캡처한 TAB 조각 + 시각표 연동)는 **철회.** 남의 TAB 영상 화면(채보 저작물)을 복제해 서비스에 쌓는 셈이라 저작권·유튜브 약관 위험이 크다. 영상 캡처 도구는 서비스 기능으로 넣지 않는다
3. 시니어가 제안한 안 E(GP 재생 유지 + 사운드폰트 교체 + PDF 보기 추가)는 사용자가 "과하게 복잡해진다"며 채택하지 않음
4. **확정: 안 A.** 구매 악보 PDF는 NOTES에서 본다(비공개·본인 열람). NOTES 첨부 형식 확대와 이미지 zip 일괄 추가를 새 작업으로 등록

## 7. 출처

- Audiveris: [Issue #742 — six-line tablature](https://github.com/Audiveris/audiveris/issues/742), [Discussion #754 — Tabulature reading](https://github.com/Audiveris/audiveris/discussions/754), [Audiveris 5.1 Limitations](https://bacchushlg.gitbooks.io/audiveris-5-1/content/main/limitations.html), [Audiveris Handbook](https://www.scribd.com/document/868091441/Audiveris-Handbook)
- [transcribe-music (GitHub)](https://github.com/NewGuy012/transcribe-music)
- Klangio: [Scan2Notes](https://klang.io/scan2notes/), [Klangio API](https://klang.io/api/), [Products](https://klang.io/products/), [Scan2Notes 요금](https://klang.io/?p=26647)
- Soundslice: [Sheet music scanner](https://soundslice.com/sheet-music-scanner), [Data API](https://soundslice.com/help/data-api)
- [Tabtify PDF to Guitar Tab](https://tabtify.com/convert/pdf-to-guitar-tab)
- Guitar Pro 8: [Guitar World 출시 기사](https://guitarworld.com/news/guitar-pro-8), [Guitar Pro 악보 편집기 페이지](https://www.guitar-pro.com/pages/p/53763-lp-piano-sheet-music-editor)
- alphaTab: [alphaTex 소개](https://alphatab.net/docs/alphatex/introduction)
