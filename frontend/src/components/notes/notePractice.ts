import { apiClient, type NoteFileDto } from '../../lib/apiClient';
import type { ApiClientError } from '../../lib/auth';
import { fetchNoteFileBytes } from '../../lib/noteFiles';

export async function notePractice(uid: string, target: NoteFileDto, signal: AbortSignal): Promise<string> {
  let scoreId: string;
  try {
    if (target.storage === 'drive') throw Object.assign(new Error('drive'), { code: 'SCORE_SOURCE_DRIVE' });
    scoreId = (await apiClient.scores.fromNoteFile(target.id, signal)).id;
  } catch (error) {
    const failure = error as ApiClientError;
    if (failure.code !== 'SCORE_SOURCE_DRIVE') throw error;
    // Drive에 있는 파일은 서버가 읽을 수 없으니 브라우저가 받아 올린다(A1 + noteFileId)
    const bytes = await fetchNoteFileBytes(uid, target, signal);
    signal.throwIfAborted();
    const upload = new File([bytes], target.fileName, { type: target.mime });
    try {
      scoreId = (await apiClient.scores.upload(upload, signal, { noteFileId: target.id })).id;
    } catch (uploadError) {
      const known = uploadError as ApiClientError & { data?: { detail?: { scoreId?: string } } };
      const existing = known.code === 'SCORE_ALREADY_EXISTS' ? known.data?.detail?.scoreId : undefined;
      if (!existing) throw uploadError;
      scoreId = existing;
    }
  }
  return scoreId;
}
