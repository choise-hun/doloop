// SC-3 악보 화면 시험 장치: 합성 벡터 PDF(오선+TAB+마디선)와 악보 API 가짜 서버
'use strict';
const { DEFAULT_ME, STATES, mockApp } = require('./mock-app');

const storage = 'https://vefrfhafmiiivpgjhqiu.supabase.co';
const SCORE_ID = '00000000-0000-4000-8000-000000007001';
const json = (route, value, status = 200) => route.fulfill({ status, json: value });

/** 쪽마다 단 `systems`개(마디 4개씩)를 그린 PDF. blank = 아무것도 안 그린 쪽(0단 시험) */
function scorePdf({ pages = 2, systems = 2, blank = false } = {}) {
  const W = 612, H = 792;
  const bars = [40, 170, 300, 430, 560];
  const stream = (pageIndex) => {
    if (blank) return '0.9 g 0 0 1 1 re f';
    let ops = '0 G 1 w\n';
    for (let s = 0; s < systems; s++) {
      const staffTop = H - 90 - s * 220;     // 오선(간격 4pt) 5줄
      for (let i = 0; i < 5; i++) ops += `40 ${staffTop - i * 4} m 560 ${staffTop - i * 4} l S\n`;
      const tabTop = staffTop - 16 - 36;      // TAB(간격 6pt) 6줄
      for (let i = 0; i < 6; i++) ops += `40 ${tabTop - i * 6} m 560 ${tabTop - i * 6} l S\n`;
      for (const x of bars) ops += `${x} ${staffTop} m ${x} ${tabTop - 30} l S\n`;
    }
    return ops;
  };
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>'];
  const kids = Array.from({ length: pages }, (_, i) => `${3 + i * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  for (let i = 0; i < pages; i++) {
    const data = stream(i);
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${W} ${H}] /Contents ${4 + i * 2} 0 R >>`);
    objects.push(`<< /Length ${data.length} >>\nstream\n${data}\nendstream`);
  }
  let source = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => { offsets.push(source.length); source += `${index + 1} 0 obj\n${object}\nendobj\n`; });
  const xref = source.length;
  source += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) source += String(offset).padStart(10, '0') + ' 00000 n \n';
  return Buffer.from(source + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
}

const DEFAULT_TEMPO = { base: { bpm: 120, num: 4, den: 4 }, changes: [] };

/**
 * 악보 API 가짜 서버. state = { scores: Map, links: Map, calls: [], pdf }
 * options.layoutFor(score) → 미리 넣어 둘 layout(없으면 null = 아직 안 자른 악보)
 */
function scoreServer(options = {}) {
  const state = { scores: new Map(), links: new Map(), calls: [], pdf: options.pdf || scorePdf(), nextId: 7100 };
  const make = (over = {}) => {
    const id = over.id || '00000000-0000-4000-8000-00000000' + String(state.nextId++);
    const score = {
      id, title: over.title || 'sample', mime: 'application/pdf', sizeBytes: state.pdf.length, pageCount: null,
      status: 'cutting', layout: null, tempo: DEFAULT_TEMPO, noteFileId: null, rev: 1,
      createdAt: '2026-12-09T00:00:00Z', updatedAt: '2026-12-09T00:00:00Z', ...over,
    };
    state.scores.set(id, score);
    return score;
  };
  state.make = make;
  const routes = [
    [(url) => url.origin === storage && url.pathname.startsWith('/test-score/'), (route) => route.fulfill({
      contentType: 'application/pdf', headers: { 'Access-Control-Allow-Origin': '*' }, body: state.pdf,
    })],
    [(url) => url.pathname.startsWith('/api/v1/scores') || /\/api\/v1\/songs\/[^/]+\/score/.test(url.pathname), async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const method = req.method();
      const parts = url.pathname.split('/').filter(Boolean).slice(2); // scores, id?, op?
      const record = (extra = {}) => state.calls.push({ method, path: url.pathname, ...extra });
      if (parts[0] === 'songs') {
        const songId = parts[1];
        const link = state.links.get(songId);
        record();
        if (method === 'GET') return json(route, link ? { link, score: state.scores.get(link.scoreId) } : { link: null });
        if (method === 'DELETE') { state.links.delete(songId); return json(route, { ok: true }); }
        const body = req.postDataJSON();
        const next = { scoreId: body.scoreId, anchors: [], rev: 1, updatedAt: '' };
        state.links.set(songId, next);
        return json(route, { link: next, score: state.scores.get(body.scoreId) });
      }
      if (parts.length === 1 && method === 'POST') {
        record();
        if (options.uploadError) return json(route, options.uploadError.body, options.uploadError.status);
        return json(route, { score: make({ title: 'uploaded' }) }, 201);
      }
      if (parts[1] === 'from-note-file') {
        record({ body: req.postDataJSON() });
        if (options.fromNoteError) return json(route, options.fromNoteError.body, options.fromNoteError.status);
        return json(route, { score: make({ title: 'from-note', noteFileId: req.postDataJSON().noteFileId }) }, 201);
      }
      const score = state.scores.get(parts[1]);
      if (!score) return json(route, { code: 'SCORE_NOT_FOUND', message: 'not found' }, 404);
      if (parts[2] === 'url') return json(route, { url: storage + '/test-score/' + score.id, expiresIn: 300, mime: score.mime, sizeBytes: score.sizeBytes });
      if (parts[2] === 'layout' && method === 'PUT') {
        const body = req.postDataJSON();
        record({ body });
        if (options.putLayoutHook) { const out = await options.putLayoutHook(route, body, score); if (out) return out; }
        if (body.rev !== score.rev) return json(route, { code: 'SCORE_REV_CONFLICT', message: 'conflict', detail: { rev: score.rev } }, 409);
        score.layout = body.layout; score.rev += 1; score.status = body.status || score.status;
        score.pageCount = body.layout.pages.length;
        return json(route, { score, relocated: { anchorsMoved: 0, anchorsDropped: 0, tempoMoved: 0, tempoDropped: 0 } });
      }
      if (parts[2] === 'tempo' && method === 'PUT') {
        const body = req.postDataJSON();
        record({ body });
        if (body.rev !== score.rev) return json(route, { code: 'SCORE_REV_CONFLICT', message: 'conflict', detail: { rev: score.rev } }, 409);
        score.tempo = body.tempo; score.rev += 1;
        return json(route, { score });
      }
      if (method === 'PATCH') { const body = req.postDataJSON(); record({ body }); score.title = body.title; return json(route, { score }); }
      record();
      return json(route, { score });
    }],
  ];
  return { state, routes };
}

/** 유료 계정(악보 가능) / 무료 계정(악보 불가) */
const meScores = (scores) => ({ ...DEFAULT_ME, limits: { ...DEFAULT_ME.limits, scores, noteFiles: scores } });

async function openWithScore(page, { server, me = meScores(true), extra = [], ...rest } = {}) {
  await mockApp(page, {
    ...STATES.user, me,
    routes: [
      [(url) => url.hostname === 'fonts.googleapis.com', (route) => route.fulfill({ contentType: 'text/css', body: '' })],
      ...server.routes, ...extra,
    ],
    ...rest,
  });
}

module.exports = { SCORE_ID, scorePdf, scoreServer, meScores, openWithScore, storage };

/** 편집 화면 시험용 layout: 2쪽(1쪽 단 2개·마디 3개씩, 2쪽 단 1개 마디 2개), 1쪽 둘째 단에 살펴볼 곳 */
function seedLayout() {
  const measures = (prefix, xs) => xs.slice(0, -1).map((x0, i) => ({ id: prefix + (i + 1), x0, x1: xs[i + 1] }));
  return {
    v: 1,
    pages: [
      { page: 1, excluded: false, systems: [
        { id: 's1', box: [0.07, 0.10, 0.92, 0.22], measures: measures('ma', [0.07, 0.35, 0.63, 0.92]) },
        { id: 's2', box: [0.07, 0.40, 0.92, 0.52], measures: measures('mb', [0.07, 0.35, 0.63, 0.92]) },
      ] },
      { page: 2, excluded: false, systems: [{ id: 's3', box: [0.07, 0.10, 0.92, 0.22], measures: measures('mc', [0.07, 0.50, 0.92]) }] },
    ],
    review: [{ systemId: 's2', why: 'narrow-merged', src: 'auto' }],
    nextId: 40, hintDismissed: false,
  };
}

module.exports.seedLayout = seedLayout;
