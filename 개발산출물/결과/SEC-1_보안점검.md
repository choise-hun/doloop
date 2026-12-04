# SEC-1 보안 점검 반영 결과

- 날짜: 2026-12-04 / win / Claude 시니어 (사용자 지시: "한번에 고칠 수 있으면 다 고쳐도 돼")
- 입력: 외부 점검 메모 9개 항목(기준 `origin/main` `ce8fc6b`) — 진행 파일 없이 단일 PR로 처리
- 브랜치: `step/SEC-1`

## 항목별 판정과 처리

| # | 지적 | 판정 | 처리 |
|---|---|---|---|
| 1 | 마이그레이션에 RLS·REVOKE 없음 | 코드 사실 맞음. **운영 실제 노출 없음**: Supabase(`vefrfhafmiiivpgjhqiu`) Security Advisor 결과 public 38개 표 전부 RLS 켜짐·정책 0개(대시보드 자동 RLS 이벤트 트리거 `ensure_rls`), RLS 꺼진 표 0개. 다만 anon 표 권한 114개가 남아 있고 `rls_auto_enable()`이 anon·authenticated로 RPC 호출 가능(WARN), 트리거 함수 2개 `search_path` 미고정(WARN) | V21: 모든 표 RLS 켜기(저장소에 기록), Supabase 역할이 있을 때만 anon·authenticated 표·시퀀스·함수·기본 권한 회수, `rls_auto_enable` PUBLIC 실행 회수, 함수 2개 `search_path` 고정. 운영 DB에서 권한 회수 부분을 롤백 전제로 미리 실행 → 오류 없음, 남은 표 권한 0 |
| 2 | pgjdbc 42.7.7 CVE 2건 | 맞음. 42198(SCRAM 반복 횟수, 42.7.11 수정)은 악성 DB 서버 전제, 54291(채널 바인딩 다운그레이드)은 `channelBinding=require` 미사용이라 실영향 작음 | 42.7.15 |
| 3 | Netty 4.2.16 CVE-2026-59903 | 4.2.16 해석 사실 맞음. 다만 이 CVE는 Netty `CorsHandler` 결함이고 doloop은 Ktor CORS 플러그인 사용(`CorsHandler`·`io.netty` 직접 사용 0건) → 해당 없음 | 스캐너 정리 겸 Ktor 3.6.2(Netty 4.2.20) |
| 4 | JWKS 1시간 캐시 | 맞음 | 10분 |
| 5 | 탈퇴 목록 메모리 보관 | 맞음 | `deleted_users` 표(V21). 탈퇴 트랜잭션에서 기록, 인증 때 `users` 행이 없을 때만 조회해 401. 메모리 Set 제거 |
| 6 | 인증 설정 누락도 401 | 맞음 | `503 AUTH_UNAVAILABLE`. Cloud Run(`K_SERVICE` 존재)에서는 인증 설정 없으면 기동 실패 |
| 7 | 요청 형식 오류가 예외 메시지 노출 | **오판**. 처리하는 `BadRequestException`은 Ktor 것이 아니라 `ulevelp.routes.BadRequestException`(코드 계산 공개 API의 고정 검증 문구, `{"error":...}`는 기존 계약·`ChordEngineTest` 고정). `/api/v1` JSON 파싱 오류는 이미 `receiveJsonObject`가 고정 문구 `400 INVALID_INPUT` 표준 형식으로 낸다. API 밖 500도 고정 문구 | 변경 없음 |
| 8 | CORS `allowCredentials=true` | 맞음. 프런트는 Bearer만 사용(`credentials: 'include'` 0건) | `false` |
| 9 | Exposed·Flyway·Hikari 패치 지연 | 맞음 | Exposed 0.61.0, Flyway 10.22.0, Hikari 6.3.3 |

추가 발견(코드 밖, 사용자 확인 필요): Supabase Auth "유출 비밀번호 보호" 꺼짐(WARN). 이메일·비밀번호 로그인을 쓰면 대시보드 Auth 설정에서 켠다.

## 변경 파일
- `build.gradle.kts` — 의존성 버전 5개
- `src/main/resources/db/migration/V21__security_hardening.sql` — 신규
- `src/main/kotlin/ulevelp/db/Tables.kt` — `DeletedUsersTable`
- `src/main/kotlin/ulevelp/service/ProfileService.kt` — 탈퇴 판정 DB화
- `src/main/kotlin/ulevelp/auth/SupabaseJwtVerifier.kt` — JWKS TTL 10분
- `src/main/kotlin/ulevelp/auth/AuthPlugin.kt` — 503 AUTH_UNAVAILABLE
- `src/main/kotlin/ulevelp/Main.kt` — Cloud Run 기동 차단, `allowCredentials=false`
- 테스트: `AuthAndProfileApiTest`(새 ProfileService로도 탈퇴 차단·`deleted_users` 행), `MobileOriginCorsTest`(503·`Access-Control-Allow-Credentials` 없음), `ForwardedHeadersTest`(주석)
- 문서: `docs/03-api-spec.md`(`AUTH_UNAVAILABLE`), `docs/04-db-design.md` §2.3

## 겪은 문제
- V21 첫 판이 `flyway_schema_history`에도 `ALTER TABLE`을 걸어 Flyway와 잠금이 엉켜 멈춤 → 반복문에서 제외(Supabase에선 이미 RLS 켜짐)
- IDE의 Gradle 작업이 `build/`를 동시에 써서 `clean` 실패·증분 컴파일 오류 → `--rerun-tasks`로 재실행
- 이 PC에서 Kotlin 데몬 컴파일이 메모리 부족으로 실패 → `-Pkotlin.compiler.execution.strategy=in-process -Dorg.gradle.jvmargs=-Xmx3g`로 실행

## 검증
- 표적: `MobileOriginCorsTest` 4, `ForwardedHeadersTest` 2, `AuthAndProfileApiTest` 8, `ChordEngineTest` 21 — 전부 통과
- 전체: `./gradlew test --rerun-tasks` 52 suites 464/464 통과(failures 0). 첫 실행 2건 실패는 V21 추가에 따른 `DatabaseMigrationAndIntegrityTest` 기대값(버전 20→21, 표 37→38) → 갱신 + 전 표 RLS 단언 추가
- 해석 버전 확인(`gradlew dependencies`): ktor 3.6.2, netty-codec-http 4.2.20.Final, exposed 0.61.0, flyway 10.22.0, HikariCP 6.3.3

## 배포 시 주의
- V21은 앱 기동 시 Flyway가 운영 DB에 적용한다. 권한 회수 부분은 운영 DB에서 사전 실행(롤백)으로 오류 없음을 확인했다
- 운영에 `SUPABASE_URL`이 빠지면 이제 서버가 뜨지 않는다(의도)

## PR·CI
- [PR #113](https://github.com/choise-hun/doloop/pull/113) `step/SEC-1` → `main`, CI [run 47253837197](https://github.com/choise-hun/doloop/actions/runs/47253837197) 6개 검사 전부 통과(Kotlin test·Docker smoke·E2E XSS·Node test). Codex 코드 리뷰 완료·지적 없음(`f45cb46`), 인라인 코멘트 0건
