import { BODY_MAX_BYTES, MAX_BLOCKS, TABLE_MAX_COLS, TABLE_MAX_ROWS, bodyUtf8Bytes, encodeBody, type BlockItemV1 } from './blockNoteBody.mts';

export type TextNoteError = 'sourceLimit' | 'bodyLimit' | 'invalidText' | 'structureLimit';

export class TextNoteImportError extends Error {
  readonly reason: TextNoteError;

  constructor(reason: TextNoteError) {
    super(reason);
    this.reason = reason;
  }
}

export const isTextNoteFile = (name: string) => /\.(?:md|txt)$/i.test(name);

function tableCells(line: string): string[] | null {
  const cells = [''];
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '\\' && line[i + 1] === '|') {
      cells[cells.length - 1] += '|';
      i++;
    } else if (ch === '|') cells.push('');
    else cells[cells.length - 1] += ch;
  }
  if (cells.length === 1) return null;
  if (!cells[0].trim()) cells.shift();
  if (cells.length && !cells[cells.length - 1].trim()) cells.pop();
  return cells.length ? cells.map((cell) => cell.trim()) : null;
}

function markdownBlocks(text: string): BlockItemV1[] {
  const lines = text.split('\n');
  const blocks: BlockItemV1[] = [];
  let index = 0;
  while (index < lines.length) {
    if (blocks.length >= MAX_BLOCKS) throw new TextNoteImportError('structureLimit');
    const line = lines[index++];
    const fence = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      const close = new RegExp('^ {0,3}' + fence[1][0] + '{' + fence[1].length + ',}[ \\t]*$');
      const start = index;
      while (index < lines.length && !close.test(lines[index])) index++;
      if (index === lines.length) {
        blocks.push({ type: 'paragraph', text: lines.slice(start - 1).join('\n') });
      } else {
        const language = fence[2].trim();
        const text = lines.slice(start, index++).join('\n');
        blocks.push(language ? { type: 'code', text, language } : { type: 'code', text });
      }
      continue;
    }
    const header = tableCells(line);
    const separator = header && index < lines.length ? tableCells(lines[index]) : null;
    if (header && separator?.length === header.length && separator.every((cell) => /^:?-{3,}:?$/.test(cell))) {
      const rows = [header];
      let next = index + 1;
      let incomplete = false;
      for (; next < lines.length; next++) {
        const row = tableCells(lines[next]);
        if (!row) break;
        if (row.length !== header.length) { incomplete = true; break; }
        rows.push(row);
      }
      if (!incomplete) {
        if (rows.length > TABLE_MAX_ROWS || header.length > TABLE_MAX_COLS) throw new TextNoteImportError('structureLimit');
        blocks.push({ type: 'table', rows });
        index = next;
        continue;
      }
    }
    const heading = /^#{1,6}[ \t]+(.*)$/.exec(line);
    const check = /^- \[([ xX])\][ \t]+(.*)$/.exec(line);
    if (heading) blocks.push({ type: 'heading', text: heading[1], format: 'markdown' });
    else if (check) blocks.push({ type: 'check', text: check[2], checked: check[1] !== ' ', format: 'markdown' });
    else if (line.startsWith('> ')) blocks.push({ type: 'callout', text: line.slice(2), format: 'markdown' });
    else blocks.push({ type: 'paragraph', text: line, format: 'markdown' });
  }
  return blocks;
}

export function textFileToBlocks(bytes: ArrayBuffer, name: string) {
  if (bytes.byteLength > BODY_MAX_BYTES) throw new TextNoteImportError('sourceLimit');
  let text: string;
  try {
    text = new TextDecoder('utf-8', { fatal: true }).decode(bytes).replace(/\r\n?/g, '\n');
  } catch {
    throw new TextNoteImportError('invalidText');
  }
  if (!text.trim() || text.includes('\0')) throw new TextNoteImportError('invalidText');
  const body = encodeBody(/\.md$/i.test(name) ? markdownBlocks(text) : [{ type: 'paragraph', text }]);
  if (bodyUtf8Bytes(body) > BODY_MAX_BYTES) throw new TextNoteImportError('bodyLimit');
  return body;
}
