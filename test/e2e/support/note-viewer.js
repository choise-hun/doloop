'use strict';
const { DEFAULT_ME, STATES, mockApp } = require('./mock-app');

const docId = '00000000-0000-4000-8000-000000005009';
const storage = 'https://vefrfhafmiiivpgjhqiu.supabase.co';
const path = '/note.html?doc=' + docId;
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4//8/AAX+Av4N70a4AAAAAElFTkSuQmCC', 'base64');
const jpx = Buffer.from('/0//UQAvAAAAAAACAAAAAgAAAAAAAAAAAAAAAgAAAAIAAAAAAAAAAAADBwEBBwEBBwEB/1IADAAAAAEAAQQEAAH/XAAHQEBISFD/ZAAlAAFDcmVhdGVkIGJ5IE9wZW5KUEVHIHZlcnNpb24gMi41LjT/kAAKAAAAAAAaAAH/k9+ACAeA34AIB4CAgP/Z', 'base64');

// Self-contained 2-page PDF with standard font text and a green JPEG 2000 patch.
const pdf = (() => {
  const stream = (data) => `<< /Length ${data.length} >>\nstream\n${data}\nendstream`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 420] /Resources << /Font << /F1 7 0 R >> /XObject << /Patch 8 0 R >> >> /Contents 5 0 R >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 420] /Resources << /Font << /F1 7 0 R >> >> /Contents 6 0 R >>',
    stream('1 0 0 rg 0 0 300 420 re f 0 0 0 rg BT /F1 14 Tf 50 40 Td (Page One) Tj ET q 32 0 0 32 40 80 cm /Patch Do Q'),
    stream('0 0 1 rg 0 0 300 420 re f 0 0 0 rg BT /F1 14 Tf 50 40 Td (Page Two) Tj ET'),
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    `<< /Type /XObject /Subtype /Image /Width 2 /Height 2 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /JPXDecode /Length ${jpx.length} >>\nstream\n${jpx.toString('latin1')}\nendstream`,
  ];
  let source = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index, object] of objects.entries()) {
    offsets.push(source.length);
    source += `${index + 1} 0 obj\n${object}\nendobj\n`;
  }
  const xref = source.length;
  source += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1)) source += String(offset).padStart(10, '0') + ' 00000 n \n';
  return Buffer.from(source + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`, 'latin1');
})();

function fixture() {
  const sizes = [pdf.length, png.length];
  const files = ['score.pdf', 'photo.png'].map((fileName, index) => ({
    id: '00000000-0000-4000-8000-00000000501' + index,
    docId, fileName, mime: index ? 'image/png' : 'application/pdf',
    sizeBytes: sizes[index], sortOrder: index, storage: 'supabase', createdAt: '',
  }));
  return { id: docId, title: '학습 자료', folderId: null, kind: 'document', files, fileCount: files.length };
}

const json = (route, value, status = 200) => route.fulfill({ status, json: value });

function viewerMock(doc = fixture(), options = {}) {
  return {
    ...STATES.user,
    me: { ...DEFAULT_ME, limits: { ...DEFAULT_ME.limits, noteFiles: true } },
    routes: [
      [(url) => url.hostname === 'fonts.googleapis.com', (route) => route.fulfill({ contentType: 'text/css', body: '' })],
      [(url) => url.pathname === '/api/v1/note-docs/' + docId, (route) => json(route, { doc })],
      [(url) => url.pathname.startsWith('/api/v1/note-files/'), async (route) => {
        const [id, operation, number] = new URL(route.request().url()).pathname.split('/').slice(4);
        const file = doc.files.find((entry) => entry.id === id);
        if (!file) return json(route, { code: 'NOT_FOUND' }, 404);
        if (route.request().method() === 'DELETE') {
          doc.files = doc.files.filter((entry) => entry.id !== id);
          return json(route, { ok: true });
        }
        if (operation === 'download' && options.save) return options.save(route, file);
        if (operation === 'url') {
          options.urls?.push(id);
          return json(route, { ...file, url: storage + '/test-note-file/' + id, expiresIn: 300 });
        }
        if (options.annotations) return options.annotations(route, id, number);
        return json(route, { pages: [] });
      }],
      [(url) => url.origin === storage && url.pathname.startsWith('/test-note-file/'), async (route) => {
        const id = new URL(route.request().url()).pathname.split('/').pop();
        const file = doc.files.find((entry) => entry.id === id);
        options.downloads?.push(id);
        await options.holdDownload?.(id);
        return route.fulfill({
          contentType: file.mime,
          headers: { 'Access-Control-Allow-Origin': '*' },
          body: options.body?.(file) ?? (file.mime === 'application/pdf' ? pdf : png),
        });
      }],
    ],
  };
}

async function mockViewer(page, options = {}) {
  const doc = options.doc ?? fixture();
  await mockApp(page, viewerMock(doc, options));
  return doc;
}

module.exports = { fixture, mockViewer, viewerMock, path, storage, pdf, png };
