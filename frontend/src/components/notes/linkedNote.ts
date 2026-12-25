// DCR-1 H03: 본문과 첨부를 한 block 노트에 저장한다. 구현명세 DCR §4.1
// 생성(본문 포함) → 업로드 → 본문에 첨부 블록 연결. 각 단계의 응답이 사라져도 서버 상태를 다시 읽어 이어 간다.
import { apiClient, type NoteDocDetailDto } from '../../lib/apiClient';
import type { ApiClientError } from '../../lib/auth';
import { decodeBody, encodeBody, IMAGE_MIMES, referencedFileIds, type BlockItemV1 } from '../../lib/blockNoteBody.mts';
import { transferZipSelection, type ZipUploadControl, type ZipUploadRow } from './noteZipUpload';
import type { NoteStorage, UploadErrorText } from '../../lib/noteWorkspace.mts';

const api = apiClient.noteWorkspace;

/** check: 업로드 응답을 못 받음 · link: 파일은 올라갔고 본문 연결이 남음 · created: 노트 생성 응답을 못 받음 */
export type LinkedStep = 'check' | 'link' | 'created';

export interface LinkedResult {
  /** 이번에 만든 노트. null이면 서버에 남은 것이 없다(created 제외) */
  doc: NoteDocDetailDto | null;
  rows: ZipUploadRow[];
  /** 본문에서 첨부를 쓸 수 있는 것까지 확인했다 */
  linked: boolean;
  pending: LinkedStep | null;
  error: UploadErrorText | null;
  retryBlocked: boolean;
  /** 노트를 지웠으므로 앞서 올린 파일까지 처음부터 다시 올려야 한다 */
  restart: boolean;
}

/** 서버가 가진 첨부 중 본문이 아직 가리키지 않는 것. 본문을 읽을 수 없으면 null */
function unlinkedBlocks(doc: NoteDocDetailDto): { body: BlockItemV1[]; missing: BlockItemV1[] } | null {
  const decoded = decodeBody(doc.body);
  if (!decoded.ok) return null;
  const used = referencedFileIds(decoded.doc.blocks);
  return {
    body: decoded.doc.blocks,
    missing: doc.files.filter((file) => !used.has(file.id)).map((file) => IMAGE_MIMES.includes(file.mime)
      ? { type: 'image', fileId: file.id, alt: '' } : { type: 'file', fileId: file.id, name: file.fileName }),
  };
}

/** 첨부가 하나 이상이고 모두 본문에 연결됐는가 */
export function isLinked(doc: NoteDocDetailDto | null): boolean {
  return Boolean(doc?.files.length && unlinkedBlocks(doc)?.missing.length === 0);
}

/** 다시 읽기 → 빠진 첨부만 붙이기. rev 충돌이나 응답 유실이면 한 번 더 읽어 확인한다 */
async function link(docId: string, live: () => boolean): Promise<NoteDocDetailDto | null> {
  for (let attempt = 0; attempt < 2 && live(); attempt++) {
    const fresh = await api.getNoteDoc(docId);
    if (!fresh || !live()) return null;
    if (isLinked(fresh)) return fresh;
    const state = unlinkedBlocks(fresh);
    if (!state?.missing.length) return null;
    try {
      const updated = await api.updateNoteDoc(docId, { body: { ...encodeBody([...state.body, ...state.missing]) }, rev: fresh.rev });
      if (isLinked(updated)) return updated;
    } catch (error) {
      const { status } = error as ApiClientError;
      if (status && status !== 409 && status < 500) throw error;
    }
  }
  if (!live()) return null;
  const last = await api.getNoteDoc(docId);
  return isLinked(last) ? last : null;
}

/** 이 저장에서 만든 노트를 지운다. 늦게 끝나는 업로드는 서버의 노트 재검사에서 거절되고 파일도 정리된다 */
export async function discardLinkedNote(docId: string): Promise<boolean> {
  try {
    await api.deleteNoteDoc(docId);
    return true;
  } catch (error) {
    return (error as ApiClientError).status === 404;
  }
}

export async function saveLinkedNote(options: {
  files: File[];
  /** 앞선 시도에서 올린 파일까지 포함한 전체 */
  all: File[];
  /** 앞선 시도에서 만든 노트와 멈춘 단계 */
  doc: NoteDocDetailDto | null;
  pending: LinkedStep | null;
  create: (signal: AbortSignal) => Promise<NoteDocDetailDto>;
  storage: NoteStorage;
  control: ZipUploadControl;
  live: () => boolean;
  driveFolder: (live: () => boolean, signal: AbortSignal) => Promise<string>;
  progress: (i: number, n: number, name: string) => void;
  describe: (error: ApiClientError) => UploadErrorText;
}): Promise<LinkedResult> {
  const { live, describe } = options;
  let { doc, files } = options;
  let rows: ZipUploadRow[] = [];
  let error: UploadErrorText | null = null;
  let retryBlocked = false;
  let restart = false;
  const saved = isLinked(options.doc); // 이미 완성된 노트는 추가 파일이 실패해도 지우지 않는다
  const stop = (pending: LinkedStep | null, linked = false): LinkedResult => ({ doc, rows, linked, pending, error, retryBlocked, restart });

  /** 응답이 없던 업로드 하나가 서버에 있으면 그대로 쓰고, 없으면 노트를 지워 처음부터 다시 할 수 있게 한다 */
  const settle = async (docId: string, known: number): Promise<'added' | 'reset' | 'unknown'> => {
    try {
      const fresh = await api.getNoteDoc(docId);
      if (fresh && fresh.files.length > known) {
        doc = fresh;
        return 'added';
      }
    } catch (failure) {
      if ((failure as ApiClientError).status !== 404) return 'unknown';
    }
    if (saved || !live() || !await discardLinkedNote(docId)) return 'unknown';
    doc = null;
    restart = true;
    return 'reset';
  };

  if (options.pending === 'check' && doc) {
    const outcome = await settle(doc.id, doc.files.length);
    if (!live() || outcome === 'unknown') return stop('check');
    files = outcome === 'added' ? files.slice(1) : options.all; // 결과를 모르던 파일이 맨 앞이다
  }
  // 연결만 남은 재시도에도 아직 못 올린 파일이 있으면 먼저 올린다
  if (files.length) {
    const before = doc?.files ?? [];
    const sent = await transferZipSelection({ ...options, doc, files });
    ({ rows, error, retryBlocked } = sent);
    doc = sent.doc && { ...sent.doc, files: [...before, ...sent.added] };
    if (!live()) return stop(null);
    if (sent.uncertain) {
      if (!doc) return stop('created');
      const unknown = rows.find((row) => row.state === 'unknown');
      const outcome = await settle(doc.id, doc.files.length);
      if (!live()) return stop(null);
      if (outcome === 'unknown') return stop('check');
      if (outcome === 'reset') {
        error = describe({} as ApiClientError);
        return stop(null);
      }
      if (unknown) unknown.state = 'added';
      error = null;
    }
    if (doc && !doc.files.length) {
      if (await discardLinkedNote(doc.id)) doc = null; // 파일이 하나도 없으면 본문만 있는 노트를 남기지 않는다
      return stop(null);
    }
  }
  if (!doc) return stop(null);
  try {
    const complete = await link(doc.id, live);
    if (complete) {
      doc = complete;
      return stop(null, true);
    }
  } catch (failure) {
    error = describe(failure as ApiClientError);
  }
  return stop('link');
}
