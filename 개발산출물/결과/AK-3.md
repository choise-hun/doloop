# AK-3 결과 — 서버 토큰 검증기를 auth-kit 0.1.0으로 교체

2026-12-26 · Mac · Claude(구현·검증) · `step/AK-3` → `main` · 기준 `f1dd114d`(PR #190 머지).

명세와 진행 상태의 원본은 [auth-kit](https://github.com/choise-hun/auth-kit)의 `AK_구현명세.md`·`진행_AK.md`다.

## 바뀐 것

| 파일 | 내용 |
| --- | --- |
| `auth/SupabaseJwtVerifier.kt` | 삭제(412줄). kit의 같은 이름 형을 쓴다 |
| `build.gradle.kts`, `gradle/verification-metadata.xml` | GitHub Release에서 `authkit:auth-kit-jvm:0.1.0`을 받고 SHA-256을 대조한다 |
| `auth/AuthPlugin.kt` | kit의 `InvalidTokenException`을 `UnauthorizedException`으로 바꾼다. 문구는 그대로다 |
| `auth/CronOidcVerifier.kt`, `Main.kt`, `ProfileService.kt`, `routes/*`, 시험 도구 | import만 교체 |
| `AuthAndProfileApiTest.kt` | 잘못된 클레임 시험 추가, 키 캐시 시험의 실행기 변경 |

DB, 환경변수, API 계약, 라이브러리 버전은 바꾸지 않았다. 전용 Supabase라 `allowedClientIds`는 정하지 않았다.

## 동작 변경

| 토큰 | 전 | 후 |
| --- | --- | --- |
| `alg`·`kid`·`iss`·`exp`·`nbf`·`sub`·`email`·이름이 배열이나 객체 | 500 | 401 |
| `nbf`가 숫자가 아닌 문자열 | 200 | 401 |
| 익명 로그인 | 200 | 401 |
| 서버를 켠 직후 첫 키 조회 중에 들어온 정상 토큰 | 401이 될 수 있음 | 조회가 끝날 때까지 최대 5초 기다린 뒤 통과 |

"전"의 500과 200은 새 시험을 기존 코드에서 돌려 확인했다. 마지막 줄은 kit 저장소의 시험(V3)으로 확인했다.

## 확인(V6)

| 확인 | 결과 |
| --- | --- |
| Kotlin 전체(`./gradlew test`, 58개 클래스를 6묶음으로 나눠 실행) | **559 통과**, 실패·오류·건너뜀 0 |
| cron 검증: 정상 200, 잘못된 `aud`·`email`·만료 401 | 위 전체 시험에 포함, 통과 |
| Node(`npm run build`, `npm test`) | 682 통과, 5 건너뜀(직전 `main`과 같음), 실패 0 |
| 원본 `Dockerfile` 빌드 | 통과. 이미지 안의 kit jar 해시가 Release와 같다 |
| 해시를 틀리게 적은 빌드 | 의도대로 실패 |

키 캐시 시험은 `runTest`에서 `runBlocking`으로 바꿨다. kit은 조회 전체를 코루틴 타이머로 5초 제한하는데, `runTest`의 가상 시간에서는 이 제한이 곧바로 끝난다. 단언은 바꾸지 않았다.

## 미실행

- E2E: 화면 변경이 없어 로컬에서 돌리지 않았다. PR의 스모크로 확인한다.
- V7(운영 확인): 머지와 배포 뒤에 한다.
- 실제 Google 로그인: 자동으로 확인할 수 없다.

## 이번에 고치지 않은 기존 문제

- `CronOidcVerifier`는 클레임이 배열이나 객체면 401이 아니라 500이 될 수 있다(코드로 확인, 시험하지 않음). cron 검증 규칙은 AK-3 범위 밖이다.
- `GeminiClientErrorTest`의 가짜 서버는 모든 주소에 포트를 연다. 같은 포트를 `127.0.0.1`로 쓰는 프로그램이 있으면 멈추거나 실패한다. Mac에서 AdGuard와 겹쳐 한 번 멈췄다.
- `SupabaseStorageClientTest`의 C4·C5·C8은 값을 반환하는 형태라 JUnit이 실행하지 않는다.

## 머지 뒤 할 일

머지가 곧 배포다. 배포 성공과 새 리비전 트래픽 100%를 확인하고 V7(`/api/health`, 무토큰 401, 위조 토큰 401, CORS, 재시작·인증 오류 로그)을 본다. 되돌릴 때는 이 PR을 되돌린다. DB 복구는 필요 없다.
