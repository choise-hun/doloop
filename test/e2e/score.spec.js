// SC-3 악보 올리기·자동 자르기·마디 확인 화면 흐름(화면 계약 T1·T5·F1~F5) — 가짜 API, 합성 PDF
'use strict';
const { test, expect } = require('@playwright/test');
const { scorePdf, scoreServer, meScores, openWithScore } = require('./support/score');
const { viewerMock, path: viewerPath } = require('./support/note-viewer');
const { mockApp } = require('./support/mock-app');

const pdfFile = (pdf) => ({ name: 'sample.pdf', mimeType: 'application/pdf', buffer: pdf });
const ID = /^[sm][0-9a-z]{1,15}$/;

test.describe('PLAYER SCORES 탭·악보 카드', () => {
  test('SC3-E1 탭 모양과 무료 계정 잠금(D10): 눌러도 바뀌지 않고 이유를 알려 준다', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server, me: meScores(false) });
    await page.goto('/practice.html');
    const tabs = page.locator('#playerViewTabs');
    await expect(tabs).toHaveAttribute('role', 'tablist');
    await expect(page.locator('#playerTab-video')).toHaveText('YOUTUBE');
    await expect(page.locator('#playerTab-video')).toHaveAttribute('aria-selected', 'true');
    const scores = page.locator('#playerTab-score');
    await expect(scores).toHaveText('SCORES');
    await expect(scores).toHaveAttribute('aria-disabled', 'true');
    await expect(scores).toHaveAttribute('title', /유료/);
    await scores.click({ force: true }); // aria-disabled 탭: 눌러도 바뀌지 않는다
    await expect(page.locator('#scorePanel')).toHaveCount(0);
    await expect(page).not.toHaveURL(/view=score/);
  });

  test('SC3-E2 T1: SCORES 탭 → 악보 올리기 → 마디 찾기 → 카드(쪽·마디 수) → 템포', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server });
    await page.goto('/practice.html');
    await page.locator('#playerTab-score').click();
    await expect(page).toHaveURL(/view=score/);
    await expect(page.locator('#scoreUploadBtn')).toBeVisible();
    await page.locator('#scoreFileInput').setInputFiles(pdfFile(scorePdf({ pages: 2, systems: 2 })));
    await expect(page.locator('#scoreMeasureCell b')).toHaveText('1/16', { timeout: 20000 });
    await page.locator('#scoreMoreBtn').click();
    await expect(page.locator('#scoreMeta')).toContainText('2쪽 · 16마디');
    await page.keyboard.press('Escape');
    // 서버에는 한 번 올리고, 자른 결과가 status ready로 저장된다(F2 결과 표시)
    const put = server.state.calls.find((c) => c.path.endsWith('/layout'));
    expect(put.body.status).toBe('ready');
    expect(put.body.rev).toBe(1);
    const layout = put.body.layout;
    expect(layout.v).toBe(1);
    expect(layout.pages).toHaveLength(2);
    expect(layout.pages.flatMap((p) => p.systems)).toHaveLength(4);
    for (const s of layout.pages.flatMap((p) => p.systems)) {
      expect(s.id).toMatch(ID);
      expect(s.measures).toHaveLength(4);
      for (const m of s.measures) { expect(m.id).toMatch(ID); expect(m.x0).toBeGreaterThanOrEqual(0); expect(m.x1).toBeLessThanOrEqual(1); expect(m.x0).toBeLessThan(m.x1); }
    }
    expect(layout.review).toEqual([]);
    // 막 자른 뒤 안내: 살펴보기 + 닫기, 닫으면 서버에 hintDismissed
    await expect(page.locator('#scoreHint')).toContainText('마디 16개');
    await page.getByRole('button', { name: '안내 닫기' }).click();
    await expect(page.locator('#scoreHint')).toHaveCount(0);
    expect(server.state.calls.filter((c) => c.path.endsWith('/layout')).at(-1).body.layout.hintDismissed).toBe(true);
    // 템포: ♩ → BPM 입력 → 적용(F1 다음 행동)
    await page.locator('#scoreTempoBtn').click();
    await page.getByLabel('BPM', { exact: true }).fill('96');
    await page.getByRole('button', { name: '적용' }).click();
    await expect(page.locator('#scoreTempoBtn')).toHaveText('♩ = 96 · 4/4');
    const tempoCall = server.state.calls.find((c) => c.path.endsWith('/tempo'));
    expect(tempoCall.body.tempo.base).toEqual({ bpm: 96, num: 4, den: 4 });
  });

  test('SC3-E3 탭 전환·새로고침 뒤에도 보기·악보가 유지된다(?view=score&score=)', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server });
    await page.goto('/practice.html');
    await page.locator('#playerTab-score').click();
    await page.locator('#scoreFileInput').setInputFiles(pdfFile(scorePdf()));
    await expect(page.locator('#scoreMeasureCell b')).toHaveText('1/16', { timeout: 20000 });
    await expect(page).toHaveURL(/score=0000/);
    const uploadedId = new URL(page.url()).searchParams.get('score');
    await page.locator('#playerTab-video').click();
    await expect(page.locator('#scorePanel')).toHaveCount(0);
    await page.locator('#playerTab-score').click();
    await expect(page).toHaveURL((url) => url.searchParams.get('score') === uploadedId && url.searchParams.get('view') === 'score');
    await expect(page.locator('#scoreMeasureCell b')).toHaveText('1/16');
    await page.reload();
    await expect(page.locator('#playerTab-score')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator('#scoreMeasureCell b')).toHaveText('1/16');
  });

  test('SC3-E4 실패(F5): 형식·용량·권한 문구와 다시 선택, 0단은 직접 자르기', async ({ page }) => {
    const server = scoreServer();
    await openWithScore(page, { server });
    await page.goto('/practice.html?view=score');
    await page.locator('#scoreFileInput').setInputFiles({ name: 'notes.txt', mimeType: 'text/plain', buffer: Buffer.from('x') });
    await expect(page.locator('#scoreError')).toContainText('PDF나 이미지');
    expect(server.state.calls).toHaveLength(0);
    await page.getByRole('button', { name: '다시 선택' }).click({ trial: true });
    await page.locator('#scoreFileInput').setInputFiles({ name: 'big.pdf', mimeType: 'application/pdf', buffer: Buffer.alloc(20 * 1024 * 1024 + 1) });
    await expect(page.locator('#scoreError')).toContainText('20MB');
    // 마디가 하나도 없는 쪽 → 0단 안내
    const blank = scoreServer({ pdf: scorePdf({ pages: 1, blank: true }) });
    const page2 = await page.context().newPage();
    await openWithScore(page2, { server: blank });
    await page2.goto('/practice.html?view=score');
    await page2.locator('#scoreFileInput').setInputFiles(pdfFile(blank.state.pdf));
    await expect(page2.getByText('마디를 찾지 못했어요')).toBeVisible({ timeout: 20000 });
    await expect(page2.locator('#scoreManualCut')).toHaveAttribute('href', /\/score\.html\?id=/);
  });

  test('SC3-E5 올리기 403 → 유료 안내, 413 → 저장 공간 안내', async ({ page }) => {
    const server = scoreServer({ uploadError: { status: 403, body: { code: 'TIER_UPGRADE_REQUIRED', message: 'x', detail: { feature: 'scores' } } } });
    await openWithScore(page, { server });
    await page.goto('/practice.html?view=score');
    await page.locator('#scoreFileInput').setInputFiles(pdfFile(scorePdf()));
    await expect(page.locator('#scoreError')).toContainText('유료');
    const full = scoreServer({ uploadError: { status: 413, body: { code: 'FILE_QUOTA_EXCEEDED', message: 'x' } } });
    const p2 = await page.context().newPage();
    await openWithScore(p2, { server: full });
    await p2.goto('/practice.html?view=score');
    await p2.locator('#scoreFileInput').setInputFiles(pdfFile(scorePdf()));
    await expect(p2.locator('#scoreError')).toContainText('저장 공간');
  });

  test('SC3-E6 비로그인: 카드에 로그인 안내 한 줄', async ({ page }) => {
    await mockApp(page, { auth: 'guest', routes: [[(url) => url.hostname === 'fonts.googleapis.com', (route) => route.fulfill({ contentType: 'text/css', body: '' })]] });
    await page.goto('/practice.html?view=score');
    await expect(page.locator('#scorePanel')).toContainText('로그인');
    await expect(page.locator('#scoreUploadBtn')).toHaveCount(0);
  });
});

test.describe('NOTES 연습 모드(T5)', () => {
  test('SC3-E7 PDF 문서의 연습 모드 → 악보로 복사 → PLAYER SCORES 탭에서 자르기까지', async ({ page }) => {
    const server = scoreServer();
    const base = viewerMock();
    await mockApp(page, {
      ...base, me: meScores(true),
      routes: [...base.routes, ...server.routes],
    });
    await page.goto(viewerPath);
    await page.locator('#docMoreBtn').click(); // UR-2: 연습 모드는 머리 ⋯ 안
    const button = page.locator('#docPracticeMode');
    await expect(button).toBeVisible();
    await button.click();
    await expect(page).toHaveURL(/practice\.html\?view=score&score=/);
    const call = server.state.calls.find((c) => c.path.endsWith('/from-note-file'));
    expect(call.body.noteFileId).toMatch(/^0000/);
    // 복사된 악보는 아직 자르기 결과가 없어서 PLAYER가 내려받아 자른다
    await expect(page.locator('#scoreMeasureCell b')).toHaveText('1/16', { timeout: 20000 });
    expect(server.state.calls.some((c) => c.path.endsWith('/layout'))).toBe(true);
  });

  test('SC3-E8 무료 계정은 연습 모드 버튼이 잠기고 서버 403도 문구로 보여 준다', async ({ page }) => {
    const server = scoreServer({ fromNoteError: { status: 403, body: { code: 'TIER_UPGRADE_REQUIRED', message: 'x' } } });
    const base = viewerMock();
    await mockApp(page, { ...base, me: { ...base.me, limits: { ...base.me.limits, scores: false } }, routes: [...base.routes, ...server.routes] });
    await page.goto(viewerPath);
    await page.locator('#docMoreBtn').click();
    await expect(page.locator('#docPracticeMode')).toBeDisabled();
    const paid = scoreServer({ fromNoteError: { status: 403, body: { code: 'TIER_UPGRADE_REQUIRED', message: 'x' } } });
    const p2 = await page.context().newPage();
    const base2 = viewerMock();
    await mockApp(p2, { ...base2, me: meScores(true), routes: [...base2.routes, ...paid.routes] });
    await p2.goto(viewerPath);
    await p2.locator('#docMoreBtn').click();
    await p2.locator('#docPracticeMode').click();
    await expect(p2.locator('#docPracticeError')).toContainText('유료');
    await expect(p2).toHaveURL(/note\.html/);
  });
});
