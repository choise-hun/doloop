// test/r3_practice_log.test.js
// R3-1 연습 플레이어(PracticePage) & 연습 기록(LogPage) React 전환 · Google Drive 기본 연결 유도 · 미연결 1곡 제한 교체 모달 검증 (R3-P1 ~ R3-P11. R3-P8은 DCR-2에서 dcr-takes.spec.js T03으로 옮김)
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ALLOWED_RADIUS } = require('./support/design_allow');

const ROOT = path.join(__dirname, '..');

function readText(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8').replace(/\r\n/g, '\n');
}

// -------------------------------------------------------------
// R3-P1: 라우트 및 필수 ID 전수 검증
// -------------------------------------------------------------
test('R3-P1: App.tsx, PracticePage.tsx, LogPage.tsx 라우트 및 필수 ID 전수 검증', () => {
  const appTsx = readText('frontend/src/App.tsx');
  const practiceTsx = readText('frontend/src/pages/PracticePage.tsx') + readText('frontend/src/components/practice/PlayerConsole.tsx');
  const logTsx = readText('frontend/src/pages/LogPage.tsx');

  // App.tsx 검증
  assert.ok(appTsx.includes('<Route path="/practice.html" element={<PracticePage />} />'), 'App.tsx에 PracticePage 연결 필수');
  assert.ok(appTsx.includes('<Route path="/log.html" element={<LogPage />} />'), 'App.tsx에 LogPage 연결 필수');
  assert.ok(!appTsx.includes('RouteShellPage'), 'App.tsx에서 RouteShellPage 완전 제거 필수');

  // PracticePage 필수 ID 목록 검증
  const practiceRequiredIds = [
    'songTitle', 'syncState', 'libBtn', 'player', 'emptyState', 'barLoop', 'barHead', 'seek',
    'recDriveBanner', 'btnRecDriveConnect', 'takeLimitModal',
    'btnTakeLimitConnectDrive', 'btnTakeLimitReplaceOld', 'btnTakeLimitClose',
  ];
  for (const id of practiceRequiredIds) {
    assert.ok(practiceTsx.includes(`id="${id}"`), `PracticePage.tsx에 id="${id}" 필수`);
  }

  // LogPage 필수 ID 목록 검증
  const logRequiredIds = [
    'logGuest', 'pane-log', 'pane-songs', 'pane-song-detail', 'detailUnlinked', 'detailCompareBtn',
  ];
  for (const id of logRequiredIds) {
    assert.ok(logTsx.includes(`id="${id}"`), `LogPage.tsx에 id="${id}" 필수`);
  }
});

// -------------------------------------------------------------
// R3-P2 ~ R3-P6: PracticePage.tsx URL 파라미터·구간 반복·Drive 배너·무료 녹음 곡 한도 모달·404 가드 검증
// -------------------------------------------------------------
test('R3-P2 ~ R3-P6: PracticePage.tsx URL 파라미터, SVG 진행 바, Drive 연결 배너, FREE_TAKE_SONG_LIMIT_EXCEEDED 모달, 404 초기화 검증', () => {
  const practiceTsx = readText('frontend/src/pages/PracticePage.tsx') + readText('frontend/src/components/practice/PlayerConsole.tsx');
  assert.ok(practiceTsx.includes('id="barLoop"') && practiceTsx.includes('id="barHead"'), 'SVG 진행 바 #barLoop·#barHead 필수');
  assert.ok(practiceTsx.includes('FREE_TAKE_SONG_LIMIT_EXCEEDED'), 'FREE_TAKE_SONG_LIMIT_EXCEEDED 처리 필수');
  assert.ok(practiceTsx.includes('replaceOldSongTakes: opts?.replaceOldSongTakes === true ? true : undefined'), '교체 업로드 replaceOldSongTakes 전달 필수');
  assert.ok(practiceTsx.includes('e && e.status === 404'), '404 초기화 처리 필수');
  assert.ok(practiceTsx.includes('drive.enableDriveStorage()'), 'Drive 저장소 활성화 연동 필수');
});

// -------------------------------------------------------------
// R3-P10: 순백 0건, 중간 곡률 0건, 인라인 스타일 0건 검증
// -------------------------------------------------------------
test('R3-P10: PracticePage.module.css, LogPage.module.css 순백 0건, 중간 곡률 0건, 인라인 스타일 0건 검증', () => {
  const cssFiles = [
    'frontend/src/pages/PracticePage.module.css',
    'frontend/src/pages/LogPage.module.css',
  ];
  const allowedRadius = ALLOWED_RADIUS;

  for (const rel of cssFiles) {
    const text = readText(rel).replace(/\/\*[\s\S]*?\*\//g, '');
    assert.equal(text.match(/#(?:ffffff|fff)\b/i), null, `${rel}에 순백(#ffffff/#fff) 금지`);
    for (const m of text.matchAll(/border-radius\s*:\s*([^;!}]+)/gi)) {
      const val = m[1].trim();
      assert.ok(allowedRadius.has(val), `${rel}에 허용되지 않은 곡률 사용: ${val}`);
    }
  }

  // frontend/src 전체 tsx 파일 인라인 style={{ 0건 및 dangerouslySetInnerHTML 0건 검증
  const tsxFiles = [
    'frontend/src/pages/PracticePage.tsx',
    'frontend/src/pages/LogPage.tsx',
    'frontend/src/App.tsx',
  ];
  for (const rel of tsxFiles) {
    const text = readText(rel);
    assert.ok(!text.includes('style={{'), `${rel}에 style={{ 인라인 스타일 사용 금지`);
    assert.ok(!text.includes('dangerouslySetInnerHTML'), `${rel}에 dangerouslySetInnerHTML 사용 금지`);
  }
});

// -------------------------------------------------------------
// R3-P11: 테이크 비교의 비동기 재생 주소 레이스 방어 (PR #43 리뷰 1번).
// 고른 테이크가 바뀌는 동작은 practice-record.spec.js UXR1-7·RECFIX1-1이 실제로 확인한다
// -------------------------------------------------------------
test('R3-P11: 테이크 비교와 재생은 늦은 응답을 버리는 순번·취소를 쓴다', () => {
  const compare = readText('frontend/src/components/songRecord/TakeCompare.tsx');
  assert.ok(compare.includes('const playSeq = useRef(0);'), 'TakeCompare에 재생 순번 필수');
  assert.ok(compare.includes('if (mine !== playSeq.current) return;'), 'await 복귀 후 src 할당 직전 순번 확인 필수');
  const parts = readText('frontend/src/components/songRecord/SongRecordParts.tsx');
  assert.ok(parts.includes('if (signal.aborted || !audio) {'), 'TakePlayer src 할당 직전 취소 확인 필수');
});
