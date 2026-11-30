// NT-3 블록 노트 에디터 가짜 API(상태 보관). 명세 개발산출물/명세/NT-3_구현명세.md §5·§8.1
// spec 파일끼리 함수를 export하지 않는다 — 블록 에디터 spec 두 개(note-editor·layout/note-editor)가 여기만 쓴다
'use strict';
const { DEFAULT_ME, STATES, mockApp } = require('./mock-app');

const docId = '00000000-0000-4000-8000-000000006001';
const path = '/note.html?doc=' + docId;
const storage = 'https://vefrfhafmiiivpgjhqiu.supabase.co';
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', 'base64');
const PRO_ME = {
  ...DEFAULT_ME,
  tier: 'pro',
  billingTier: 'pro',
  limits: { ...DEFAULT_ME.limits, noteFiles: true, noteFolders: 15, noteDocs: 1000, fileBytes: 524288000 },
  usage: { songs: 0, categories: 0, takeBytes: 0, takeSongs: 0, fileBytes: 0 },
};
const FREE_ME = { ...DEFAULT_ME, limits: { ...DEFAULT_ME.limits, noteFiles: false, noteFolders: 0, noteDocs: 30, fileBytes: 20971520 } };
const TAB_SONG = {
  id: '00000000-0000-4000-8000-000000007001', title: 'Autumn Leaves Solo', artist: 'Tester', status: '연습 중', statusCode: 'practicing',
  mediaType: 'tab', videoId: null, tabFileName: 'solo.gp', tabFormat: 'gp', tabFileSize: 1000,
  pos: 0, a: null, b: null, rate: 1, lastDate: null, memo: '', totalSeconds: 0, resumeUrl: '',
};

const fileId = (n) => '00000000-0000-4000-8000-0000000060f' + n;
function imageFile(n, name = `photo-${n}.png`) {
  return { id: fileId(n), docId, storage: 'supabase', fileName: name, mime: 'image/png', sizeBytes: png.length, sortOrder: n, createdAt: '' };
}

/** 9종 블록이 모두 든 본문(E2 왕복 · 레이아웃) */
function fullBody(imageId = fileId(1)) {
  return {
    version: 1,
    blocks: [
      { type: 'heading', text: '1. Cm7 → F7 가이드톤 연결' },
      { type: 'paragraph', text: '4번줄 Bb이 A로 반음 내려갈 때 힘을 뺀다.\n둘째 줄' },
      { type: 'callout', text: '메트로놈 2·4박 클릭 고정' },
      { type: 'toggle', text: '대안 포지션 보기', detail: '6번줄 루트 Shell 보이싱' },
      { type: 'check', text: '72 BPM 무실수 3회', checked: true },
      { type: 'table', rows: [['구간', '템포', '왼손 메모'], ['인트로', '84 BPM', '개방현 뮤트']] },
      { type: 'timestamp', source: 'youtube', target: 'jNQXAC9IVRw', sec: 42, label: '솔로 도입부' },
      { type: 'chord', label: 'G7', notes: [{ s: 0, f: 3 }, { s: 1, f: 2 }, { s: 2, f: 0 }, { s: 3, f: 0 }, { s: 4, f: 0 }, { s: 5, f: 1 }] },
      { type: 'image', fileId: imageId, alt: '검지 바레 각도' },
    ],
  };
}

function blockDoc(over = {}) {
  const files = over.files ?? [];
  return {
    id: docId, kind: 'block', title: '블록 노트 · Autumn Leaves', folderId: null, rev: 1,
    fileCount: files.length, firstFile: files[0] ? { id: files[0].id, mime: files[0].mime } : null,
    createdAt: '2026-11-30T00:00:00Z', updatedAt: '2026-11-30T00:00:00Z', body: {}, files, ...over,
  };
}

const json = (route, body, status = 200) =>
  route.fulfill({ status, contentType: 'application/json; charset=utf-8', body: JSON.stringify(body) });
const bodyOf = (request) => {
  try { return request.postDataJSON(); } catch { return null; }
};

/**
 * 상태를 가진 가짜 API. db.doc이 서버 본문, calls에 [method, path, body]를 남긴다.
 * options.patch(route, body, db)·options.get(route, db)·options.fileUrl(route, id)·options.deleteFile(route, id)로 덮어쓴다
 */
function editorMock(db, options = {}) {
  const calls = db.calls ?? (db.calls = []);
  const routes = [
    [(url) => url.hostname === 'fonts.googleapis.com', (route) => route.fulfill({ contentType: 'text/css', body: '' })],
    [(url) => url.pathname === '/api/v1/note-folders', (route) => json(route, { folders: db.folders ?? [] })],
    [(url) => url.pathname === '/api/v1/songs', (route) => {
      calls.push(['GET', '/api/v1/songs' + new URL(route.request().url()).search, null]);
      const tab = new URL(route.request().url()).searchParams.get('include') === 'tab';
      return json(route, { songs: tab ? db.songs ?? [] : (db.songs ?? []).filter((song) => song.mediaType !== 'tab') });
    }],
    [(url) => url.pathname === '/api/v1/note-docs', (route) => {
      const request = route.request();
      const body = bodyOf(request);
      calls.push([request.method(), '/api/v1/note-docs', body]);
      if (request.method() === 'POST') {
        if (options.create) return options.create(route, body, db);
        db.doc = blockDoc({ title: body.title, folderId: body.folderId, rev: 1, body: {} });
        return json(route, { doc: db.doc }, 201);
      }
      const { body: _b, files: _f, ...summary } = db.doc ?? {};
      return json(route, { docs: [...(db.docs ?? []), ...(db.doc ? [summary] : [])] });
    }],
    [(url) => url.pathname.startsWith('/api/v1/note-docs/'), async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      const body = bodyOf(request);
      calls.push([request.method(), pathname, body]);
      const id = pathname.split('/')[4];
      if (id !== db.doc?.id) return json(route, { code: 'NOT_FOUND', message: 'missing' }, 404);
      if (pathname.endsWith('/files')) {
        if (options.upload) return options.upload(route, db);
        const file = imageFile(db.doc.files.length + 5, 'uploaded.png');
        db.doc.files = [...db.doc.files, file];
        db.doc.fileCount = db.doc.files.length;
        return json(route, { file }, 201);
      }
      if (request.method() === 'GET') {
        if (options.get) return options.get(route, db);
        return json(route, { doc: db.doc });
      }
      if (request.method() === 'PATCH') {
        if (options.patch) return options.patch(route, body, db);
        if (body.body !== undefined) {
          if (body.rev !== db.doc.rev) return json(route, { code: 'NOTE_REV_CONFLICT', message: 'conflict', detail: { rev: db.doc.rev } }, 409);
          db.doc = { ...db.doc, body: body.body, rev: db.doc.rev + 1 };
        } else {
          db.doc = { ...db.doc, ...body };
        }
        return json(route, { doc: db.doc });
      }
      if (request.method() === 'DELETE') {
        db.doc = null;
        return json(route, { ok: true });
      }
      return json(route, {});
    }],
    [(url) => url.pathname.startsWith('/api/v1/note-files/'), async (route) => {
      const request = route.request();
      const pathname = new URL(request.url()).pathname;
      const [id, operation] = pathname.split('/').slice(4);
      calls.push([request.method(), pathname, null]);
      const file = db.doc?.files.find((entry) => entry.id === id);
      if (request.method() === 'DELETE') {
        if (options.deleteFile) return options.deleteFile(route, id, db);
        if (!file) return json(route, { code: 'NOT_FOUND' }, 404);
        db.doc.files = db.doc.files.filter((entry) => entry.id !== id);
        db.doc.fileCount = db.doc.files.length;
        return json(route, { ok: true });
      }
      if (!file) return json(route, { code: 'NOT_FOUND' }, 404);
      if (operation === 'url') {
        if (options.fileUrl) return options.fileUrl(route, id, db);
        return json(route, { ...file, url: storage + '/test-note-file/' + id, expiresIn: 300 });
      }
      return json(route, {});
    }],
    [(url) => url.origin === storage && url.pathname.startsWith('/test-note-file/'), async (route) => {
      calls.push(['DOWNLOAD', new URL(route.request().url()).pathname, null]);
      if (options.holdDownload) await options.holdDownload(route);
      return route.fulfill({ contentType: 'image/png', headers: { 'Access-Control-Allow-Origin': '*' }, body: png });
    }],
  ];
  return { ...STATES.user, me: options.me ?? PRO_ME, routes };
}

async function mockEditor(page, db, options = {}) {
  await mockApp(page, editorMock(db, options));
  return db;
}

module.exports = { docId, path, storage, png, PRO_ME, FREE_ME, TAB_SONG, fileId, imageFile, fullBody, blockDoc, editorMock, mockEditor };
