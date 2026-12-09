const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const ENTRY = ['index.html', 'chords.html', 'practice.html', 'log.html', 'notes.html', 'note.html', 'settings.html', 'privacy.html', 'progressions.html'];

describe('RZ3-1: Ktor·server.js SPA 진입 경로 목록 일치 및 legacy 분기 제거', () => {
  test('Main.kt SPA_ENTRY_PAGES와 server.js SPA_PAGES가 9개 진입 경로로 같고 ULP_UI 분기가 없다', () => {
    const kt = read('src/main/kotlin/ulevelp/Main.kt');
    const js = read('server.js');
    for (const p of ENTRY) {
      assert.ok(new RegExp(`SPA_ENTRY_PAGES[\\s\\S]*"${p.replace('.', '\\.')}"`).test(kt), `Main.kt에 ${p}`);
      assert.ok(js.includes(`'/${p}'`), `server.js에 /${p}`);
    }
    assert.doesNotMatch(kt, /ULP_UI|uiMode/);
    assert.match(kt, /if \(relPath in SPA_ENTRY_PAGES\) "spa\.html" else relPath/);
    assert.doesNotMatch(js, /ULP_UI|SPA_MODE/);
    assert.match(js, /if \(SPA_PAGES\.has\(rel\)\) \{ root = DIST_DIR; rel = '\/index\.html'; \}/);
  });
});

describe('RZ3-2: 엔진은 frontend/src/lib/engine의 ES 모듈 (CH-E에서 public/lib CJS 변환 제거)', () => {
  test('vite.config.ts와 server.js에 public/lib 참조가 없다', () => {
    assert.ok(!/public(\[\\\\\/\]|\/)lib/.test(read('vite.config.ts')));
    assert.ok(!/public(\[\\\\\/\]|\/)lib/.test(read('server.js')));
  });
});

describe('RZ3-3: CI·배포 계약 (LG-1)', () => {
  test('E2E가 단일 React SPA 모드로 돌고 Docker 스모크에 legacy 롤백이 없다', () => {
    const ci = read('.github/workflows/ci.yml');
    assert.match(ci, /name:\s*E2E XSS & CSP \(Playwright, spa\)/);
    assert.doesNotMatch(ci, /ui:\s*\[legacy,\s*spa\]/);
    assert.doesNotMatch(ci, /ULP_UI/);
  });
  test('자동 배포는 서비스와 Job의 이미지만 교체하고 기존 CORS와 SPA 루트를 확인한다', () => {
    const wf = read('.github/workflows/deploy-cloudrun.yml');
    const sh = read('scripts/deploy-cloudrun.sh');
    assert.doesNotMatch(wf, /ULP_UI/);
    assert.doesNotMatch(sh, /ULP_UI/);
    const executable = wf.split(/\r?\n/).filter((line) => !line.trimStart().startsWith('#')).join('\n');
    assert.doesNotMatch(executable, /scripts\/deploy-cloudrun\.sh|ALLOWED_ORIGINS\s*[:=]|gcloud scheduler\b/);
    const deployCommands = executable.match(/^\s*gcloud run deploy .+$/gm);
    assert.deepEqual(deployCommands?.map((line) => line.trim()), [
      'gcloud run deploy "$CLOUD_RUN_SERVICE" --region="$GCP_REGION" --project="$GCP_PROJECT_ID" --image="$IMAGE_DIGEST" --quiet',
    ]);
    assert.match(executable, /^\s*gcloud run jobs update "\$CLOUD_RUN_JOB" --region="\$GCP_REGION" --project="\$GCP_PROJECT_ID" --image="\$IMAGE_DIGEST" --quiet$/m);
    assert.match(executable, /Origin: capacitor:\/\/localhost'[^\n]*= "401"/);
    assert.match(executable, /Origin: https:\/\/evil\.example'[^\n]*= "403"/);
    assert.match(sh, /ALLOWED_ORIGINS="\$\{ALLOWED_ORIGINS:-https:\/\/ulevelp-d5ympfsmfq-du\.a\.run\.app\}"/);
    assert.match(wf, /grep -q 'id="root"'/);
    assert.ok(!/ALLOWED_ORIGINS=[^\n]*(localhost|choise-hun\.github\.io)/.test(sh), 'deploy-cloudrun.sh 기본값에 localhost/Pages 금지');
  });
});

describe('RZ3-4: React 화면 제목·설정 버튼', () => {
  test('5개 React 화면이 초기 document.title을 설정한다', () => {
    const want = {
      ChordsPage: '악기 연습실',
      NotesPage: '학습 노트 · RE:DO',
      NoteDetailPage: '학습 노트 상세 · RE:DO',
      SettingsPage: '설정 · RE:DO',
      PrivacyPage: '개인정보처리방침 · RE:DO',
    };
    for (const [name, title] of Object.entries(want)) {
      assert.ok(read(`frontend/src/pages/${name}.tsx`).includes(`document.title = '${title}'`), name);
    }
  });
  test('SettingsPage에 구 Gemini 모달 버튼이 없다(M1-3c에서 버튼 삭제)', () => {
    assert.doesNotMatch(read('frontend/src/pages/SettingsPage.tsx'), /btnOpenGeminiModal|geminiGuideBtn/);
  });
});
