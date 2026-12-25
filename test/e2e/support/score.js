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
    [(url) => url.pathname === '/api/v1/note-folders', (route) => json(route, { folders: options.noteFolders || [
      { id: '00000000-0000-4000-8000-000000008801', name: '악보', color: null, sortOrder: 0, docCount: 0, aiNoteCount: 0, createdAt: '', updatedAt: '' },
    ] })],
    [(url) => url.pathname.startsWith('/api/v1/scores') || /\/api\/v1\/songs\/[^/]+\/score/.test(url.pathname), async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const method = req.method();
      const parts = url.pathname.split('/').filter(Boolean).slice(2); // scores, id?, op?
      const record = (extra = {}) => state.calls.push({ method, path: url.pathname, ...extra });
      if (parts[0] === 'songs') {
        const songId = parts[1];
        const link = state.links.get(songId);
        if (parts[3] === 'anchors' && method === 'PUT') {
          const body = req.postDataJSON();
          record({ body });
          if (options.anchorsHook) { const out = await options.anchorsHook(route, body, link); if (out) return out; }
          if (!link) return json(route, { code: 'SCORE_LINK_NOT_FOUND', message: 'no link' }, 404);
          if (body.rev !== link.rev) return json(route, { code: 'SCORE_LINK_REV_CONFLICT', message: 'conflict', detail: { rev: link.rev } }, 409);
          link.anchors = body.anchors; link.rev += 1;
          return json(route, { link });
        }
        if (parts[3] === 'sections' && method === 'PUT') {
          const body = req.postDataJSON();
          record({ body });
          if (options.sectionsHook) { const out = await options.sectionsHook(route, body, link); if (out) return out; }
          if (!link) return json(route, { code: 'SCORE_LINK_NOT_FOUND', message: 'no link' }, 404);
          const score = state.scores.get(link.scoreId);
          if (body.scoreId !== link.scoreId || body.rev !== link.rev) return json(route, { code: 'SCORE_LINK_REV_CONFLICT', message: 'conflict', detail: { rev: link.rev } }, 409);
          if (body.scoreRev !== score.rev) return json(route, { code: 'SCORE_REV_CONFLICT', message: 'conflict', detail: { rev: score.rev } }, 409);
          link.sections = body.sections; link.rev += 1;
          return json(route, { link });
        }
        record();
        if (method === 'GET') return json(route, link ? { link, score: state.scores.get(link.scoreId) } : { link: null });
        if (method === 'DELETE') { state.links.delete(songId); return json(route, { ok: true }); }
        const body = req.postDataJSON();
        const next = { scoreId: body.scoreId, anchors: [], sections: [], rev: 1, updatedAt: '' };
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
        // 서버처럼 사라진 끝점을 moved의 목적지로 옮긴다(DC-S §2.3)
        const to = new Map((body.moved || []).map((m) => [m.from, m.to]));
        let sectionsMoved = 0;
        for (const link of state.links.values()) {
          if (link.scoreId !== score.id || !(link.sections || []).some((s) => to.has(s.startMeasureId) || to.has(s.endMeasureId))) continue;
          link.sections = link.sections.map((s) => ({ ...s, startMeasureId: to.get(s.startMeasureId) || s.startMeasureId, endMeasureId: to.get(s.endMeasureId) || s.endMeasureId }));
          link.rev += 1; sectionsMoved += 1;
        }
        return json(route, { score, relocated: { anchorsMoved: 0, anchorsDropped: 0, tempoMoved: 0, tempoDropped: 0, sectionsMoved, sectionsDropped: 0 } });
      }
      if (parts[2] === 'tempo' && method === 'PUT') {
        const body = req.postDataJSON();
        record({ body });
        if (body.rev !== score.rev) return json(route, { code: 'SCORE_REV_CONFLICT', message: 'conflict', detail: { rev: score.rev } }, 409);
        score.tempo = body.tempo; score.rev += 1;
        return json(route, { score });
      }
      if (parts[2] === 'copy-to-notes' && method === 'POST') {
        const body = req.postDataJSON();
        record({ body });
        if (options.copyError) return json(route, options.copyError.body, options.copyError.status);
        score.noteFileId = '00000000-0000-4000-8000-000000009901';
        return json(route, { docId: '00000000-0000-4000-8000-000000009902', fileId: score.noteFileId }, 201);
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

/** 영상 시험용 YT 스텁: 실제 YouTube처럼 #player를 iframe으로 바꾼다. window.__ytTime으로 영상 시각을 정하고 __ytPauses로 일시정지 횟수를 센다 */
const YT_SCRIPT = `window.__ytTime=0;window.__ytPauses=0;window.YT={PlayerState:{PLAYING:1,PAUSED:2},Player:function(el,opts){
  var node=typeof el==='string'?document.getElementById(el):el;var f=document.createElement('iframe');f.id='player';f.setAttribute('data-stub','1');node.replaceWith(f);
  var api={getCurrentTime:function(){return window.__ytTime},getDuration:function(){return 200},getAvailablePlaybackRates:function(){return [1]},getPlaybackRate:function(){return 1},
  setPlaybackRate:function(){},seekTo:function(t){window.__ytTime=t},playVideo:function(){opts.events.onStateChange({data:1})},
  pauseVideo:function(){window.__ytPauses++;opts.events.onStateChange({data:2})},destroy:function(){},getVideoData:function(){return {title:'T',author:'A'}},
  getPlayerState:function(){return 2},cueVideoById:function(){},loadVideoById:function(){}};
  queueMicrotask(function(){opts.events.onReady({target:api})});return api;}};window.onYouTubeIframeAPIReady&&window.onYouTubeIframeAPIReady();`;
const ytRoute = [(url) => /(^|\.)youtube\.com$/.test(url.hostname), (route) => route.fulfill({ contentType: 'application/javascript', body: YT_SCRIPT })];

module.exports = { SCORE_ID, scorePdf, scoreServer, meScores, openWithScore, storage, ytRoute };

/**
 * 편집 화면 시험용 layout: 2쪽(1쪽 단 2개·마디 3개씩, 2쪽 단 1개 마디 2개), 1쪽 둘째 단에 살펴볼 곳.
 * 단마다 TAB 기준(tab)을 합성 PDF의 TAB 아랫줄·간격에 맞춰 넣는다(없으면 열 때 다시 재며 layout을 한 번 더 저장한다 — SC5-A1이 따로 본다)
 */
function seedLayout() {
  const measures = (prefix, xs) => xs.slice(0, -1).map((x0, i) => ({ id: prefix + (i + 1), x0, x1: xs[i + 1] }));
  return {
    v: 1,
    pages: [
      { page: 1, excluded: false, systems: [
        { id: 's1', box: [0.07, 0.10, 0.92, 0.22], measures: measures('ma', [0.07, 0.35, 0.63, 0.92]), tab: { b: 0.21717, g: 0.00758 } },
        { id: 's2', box: [0.07, 0.40, 0.92, 0.52], measures: measures('mb', [0.07, 0.35, 0.63, 0.92]), tab: { b: 0.49495, g: 0.00758 } },
      ] },
      { page: 2, excluded: false, systems: [{ id: 's3', box: [0.07, 0.10, 0.92, 0.22], measures: measures('mc', [0.07, 0.50, 0.92]), tab: { b: 0.21717, g: 0.00758 } }] },
    ],
    review: [{ systemId: 's2', why: 'narrow-merged', src: 'auto' }],
    nextId: 40, hintDismissed: false,
  };
}

module.exports.seedLayout = seedLayout;
