# UR-5 결과 — SETTING 중복 정리

> UR-4 "남겨 둔 것" 두 건을 사용자 승인(2026-12-10)으로 처리. 서버·API 변경 없음.

## 바꾼 것
- **바닥 `라이트 | 다크` 꼬리 제거(SETTING만)**: `SettingsPage`의 `AppShell`에 `showThemeToggle={false}`. 같은 전환이 `화면·언어 > 화면`(시스템·라이트·다크)에 있어 중복이었다. 다른 화면의 꼬리는 그대로다.
- **노션 템플릿·노션 연동 카드(키 저장·확인·해제·실시간 동기화) 제거**: 고급 그룹에서 두 패널과 쓰던 상태·`integrations.list` 호출·`notionDbIdFromInput`·i18n 키 72개(언어당)를 삭제했다. 노션 ZIP 가져오기와 `노션 바로가기`(홈 화면이 읽음)는 남겼다.
- 남긴 것: `syncState`(노션 동기화 상태 조회) — Drive 저장소 전환 잠금이 아직 이 값을 쓴다. 서버·`apiClient.notionSync`/`integrations`는 그대로.
- 레지스트리 `advanced` alias·descendantIds에서 삭제된 id를 뺐다.

## 테스트 변경
- `theme-footer.spec`: SETTING은 꼬리 없음 + `화면` 전환 적용으로 교체(나머지 화면 꼬리 검사 유지).
- `settings.spec`·`ui-polish.spec`·`r1_settings_notes.test.js`: 삭제된 id·필 기대 갱신, R1-S10(노션 DB ID 추출) 삭제. `xss.spec` E9(노션 키 상태 XSS) 삭제 — 화면에서 값을 그리지 않는다.

## 검증
- `npx tsc --noEmit` 통과, 루트 `npx vite build` 통과.
- `node --test test/`: 661 통과·3 실패(변경 전에도 같은 3건, 기존 CRLF).
- E2E: settings·ui-polish·theme-footer·xss 139/139, 설정이 들어간 나머지 spec 319/319, `LAYOUT_SHOTS=1 layout/settings` 102/102.
- 스크린샷 1280·390(`test-results/layout-shots/settings-open-userPro-*.png`) 직접 확인.

## 후속 결정(2026-12-10 사용자)
- 고급 그룹 제목·설명을 `노션 가져오기` / `노션에서 내보낸 ZIP으로 곡과 연습 기록을 추가해보세요…`로 바꿨다(ko·en·ja). 사용자 문구는 "노트에 추가"였으나 ZIP 가져오기는 노트가 아니라 곡·연습 기록·녹음을 만들므로 실제 동작에 맞췄다.
- 노션 동기화를 켠 계정은 없다. 끄기 경로와 노션 export는 계획 §4 `노션 연동 기능 추가(예정)`에만 남겼다.
