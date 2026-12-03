#!/usr/bin/env node
// 검증 명령 FAIL→PASS 궤적 기록기 (로컬 LLM 학습 데이터 수집용, 저장소에는 커밋되지 않음).
//
// 래퍼 모드: node scripts/verify-with-trace.mjs <label> -- <명령 ...>
//   예) node scripts/verify-with-trace.mjs test -- npm test
// 훅 모드:  node scripts/verify-with-trace.mjs --hook   (Claude Code PostToolUse/PostToolUseFailure, stdin JSON)
//
// 같은 label의 FAIL 뒤에 PASS가 오면 `.harness_traces/traces.jsonl`에 1줄을 추가한다.
// 스냅샷은 작업 트리 전체(untracked 포함, .gitignore 제외)의 git tree 해시로 잡고,
// 쌍을 만들 때 FAIL 시점 tree → PASS 시점 tree의 patch를 계산해 저장한다.
// 어떤 경우에도 검증 명령 자체의 종료 코드·출력을 바꾸지 않는다(기록 실패는 stderr 한 줄만).
import { spawn, execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const MAX_LOG_LINES = 200;
const MAX_LOG_BYTES = 20_000;
const MAX_PATCH_BYTES = 200_000;

// 훅 모드에서 검증 명령으로 인정할 패턴 → label
const HOOK_PATTERNS = [
  ['build', /\bnpm\s+run\s+build(?::app)?\b|\btsc\b.*--noEmit/],
  ['e2e', /\bnpm\s+run\s+test:e2e\b|\bplaywright\s+test\b/],
  ['test', /\bnpm\s+(run\s+)?test\b|\bnode\s+--test\b/],
  ['gradle', /\bgradlew(\.bat)?\b.*\b(test|build|check)\b/],
];

function git(args, opts = {}) {
  return execFileSync('git', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'], ...opts });
}

function repoRoot() {
  return git(['rev-parse', '--show-toplevel']).trim();
}

// 작업 트리 전체를 가리키는 tree 해시. 실제 index·작업 트리는 건드리지 않는다.
function snapshotTree(root) {
  const tmp = path.join(os.tmpdir(), `harness-idx-${process.pid}-${Date.now()}`);
  const env = { ...process.env, GIT_INDEX_FILE: tmp };
  try {
    git(['-C', root, 'read-tree', 'HEAD'], { env });
    git(['-C', root, 'add', '-A'], { env });
    return git(['-C', root, 'write-tree'], { env }).trim();
  } finally {
    fs.rmSync(tmp, { force: true });
  }
}

function mask(text) {
  return text
    .replace(/((?:KEY|TOKEN|SECRET|PASSWORD|PASSWD|API_KEY)[A-Z0-9_]*\s*[=:]\s*)\S+/gi, '$1***')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+/=-]{8,}/g, '$1***')
    .replace(/\b(sk-|ghp_|gho_|AIza)[A-Za-z0-9_-]{10,}/g, '$1***');
}

function trimLog(text) {
  const lines = text.replace(/\x1b\[[0-9;]*m/g, '').split(/\r?\n/);
  let out = lines.slice(-MAX_LOG_LINES).join('\n');
  if (out.length > MAX_LOG_BYTES) out = out.slice(-MAX_LOG_BYTES);
  return mask(out);
}

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJsonAtomic(file, data) {
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2));
  fs.renameSync(tmp, file);
}

// 학습에 해로운 쌍을 표시한다(제외는 하지 않고 플래그만 남겨 추출 단계에서 거른다).
function analyzePatch(patch) {
  const files = [...patch.matchAll(/^diff --git a\/(.+?) b\//gm)].map(m => m[1]);
  const touchesTests = files.some(f => /(^|\/)(test|tests|__tests__)\/|\.(test|spec)\.[cm]?[jt]sx?$|Test\.kt$/.test(f));
  const removed = (patch.match(/^-(?!--).*\b(assert|expect|should)\b/gm) || []).length;
  const added = (patch.match(/^\+(?!\+\+).*\b(assert|expect|should)\b/gm) || []).length;
  return { files, touchesTests, assertionWeakeningSuspect: removed > added };
}

function record({ label, command, exitCode, output }) {
  const root = repoRoot();
  const dir = path.join(root, '.harness_traces');
  fs.mkdirSync(dir, { recursive: true });
  const pendingFile = path.join(dir, 'pending.json');
  const pending = readJson(pendingFile, {});
  const tree = snapshotTree(root);
  const head = git(['-C', root, 'rev-parse', 'HEAD']).trim();
  const now = new Date().toISOString();

  if (exitCode !== 0) {
    const prev = pending[label];
    pending[label] = {
      label, command, head, tree, at: now,
      log: trimLog(output),
      failCount: (prev?.failCount ?? 0) + 1,
      firstFailAt: prev?.firstFailAt ?? now,
    };
    writeJsonAtomic(pendingFile, pending);
    return;
  }

  const fail = pending[label];
  if (!fail) return; // 처음부터 통과: 기록할 궤적 없음
  delete pending[label];
  writeJsonAtomic(pendingFile, pending);

  let patch = '';
  try { patch = git(['-C', root, 'diff', '--no-color', fail.tree, tree]); } catch { return; }
  if (!patch.trim()) return; // 코드 변경 없이 통과(flaky·환경) → 학습 가치 없음
  patch = mask(patch);
  const truncated = patch.length > MAX_PATCH_BYTES;
  const meta = analyzePatch(patch);
  const line = {
    label, command,
    base_head: fail.head,
    fail_count: fail.failCount,
    fail_at: fail.at,
    pass_at: now,
    error_log: fail.log,
    patch: truncated ? patch.slice(0, MAX_PATCH_BYTES) : patch,
    patch_truncated: truncated,
    changed_files: meta.files,
    touches_tests: meta.touchesTests,
    assertion_weakening_suspect: meta.assertionWeakeningSuspect,
  };
  fs.appendFileSync(path.join(dir, 'traces.jsonl'), JSON.stringify(line) + '\n');
}

function safeRecord(args) {
  try { record(args); } catch (e) { console.error(`[verify-with-trace] 기록 실패(무시): ${e.message}`); }
}

async function runWrapper(argv) {
  const sep = argv.indexOf('--');
  if (sep < 1 || sep === argv.length - 1) {
    console.error('사용법: node scripts/verify-with-trace.mjs <label> -- <명령 ...>');
    process.exit(2);
  }
  const label = argv[0];
  const cmd = argv.slice(sep + 1);
  let output = '';
  // Windows에서 npm 등 .cmd 실행을 위해 shell을 쓰되, 인자 배열 대신 한 문자열로 넘긴다(DEP0190 회피).
  const win = process.platform === 'win32';
  const child = win
    ? spawn(cmd.map(a => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a)).join(' '), { stdio: ['inherit', 'pipe', 'pipe'], shell: true })
    : spawn(cmd[0], cmd.slice(1), { stdio: ['inherit', 'pipe', 'pipe'] });
  const keep = chunk => { output += chunk.toString('utf8'); if (output.length > 4 * MAX_LOG_BYTES) output = output.slice(-2 * MAX_LOG_BYTES); };
  child.stdout.on('data', c => { process.stdout.write(c); keep(c); });
  child.stderr.on('data', c => { process.stderr.write(c); keep(c); });
  child.on('error', e => { console.error(e.message); safeRecord({ label, command: cmd.join(' '), exitCode: 127, output: e.message }); process.exit(127); });
  child.on('close', code => {
    safeRecord({ label, command: cmd.join(' '), exitCode: code ?? 1, output });
    process.exit(code ?? 1);
  });
}

async function runHook() {
  let raw = '';
  for await (const c of process.stdin) raw += c;
  let ev;
  try { ev = JSON.parse(raw); } catch { return; }
  if (ev.tool_name !== 'Bash') return;
  const command = String(ev.tool_input?.command ?? '');
  if (command.includes('verify-with-trace.mjs')) return; // 래퍼가 이미 기록함(중복 방지)
  const hit = HOOK_PATTERNS.find(([, re]) => re.test(command));
  if (!hit) return;
  const failed = ev.hook_event_name === 'PostToolUseFailure';
  const r = ev.tool_response ?? {};
  const output = [r.stdout, r.stderr, r.output, ev.error, typeof r === 'string' ? r : '']
    .filter(Boolean).join('\n');
  try { if (ev.cwd) process.chdir(ev.cwd); } catch {}
  safeRecord({ label: hit[0], command, exitCode: failed ? 1 : 0, output });
}

const argv = process.argv.slice(2);
if (argv[0] === '--hook') {
  runHook().finally(() => process.exit(0)); // 훅은 어떤 경우에도 조용히 0으로 끝낸다
} else {
  runWrapper(argv);
}
