// frontend/src/lib/drive.ts
import { t } from './i18n.mts';
import { auth, MeProfile } from './auth';
import { apiClient, TakeDto, TakeUploadMeta } from './apiClient';

const DRIVE_FOLDER_NAME = 'REDO 녹음'; // i18n-keep: 구글 드라이브 고정 폴더명(D5-4, BR-1)
const LEGACY_DRIVE_FOLDER_NAME = 'ULeveLP 녹음'; // i18n-keep: BR-1 이전 폴더명(기존 사용자 폴더 조회)
export const DRIVE_NOTES_FOLDER_NAME = 'REDO 학습자료'; // i18n-keep: NT-2a 학습 노트 자료 고정 폴더명(명세/NT-2 §4.4)

export interface DriveMigrationProgress {
  current: number;
  total: number;
  take: TakeDto;
}

function createDriveModule() {
  let inMemoryToken: string | null = null;
  let tokenExpiresAt = 0;

  function getAuthRef() {
    const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
    return win.ULAuth || auth;
  }

  function getDataRef() {
    const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
    return win.ULData || apiClient;
  }

  // D14(S3b-3): 진행 중인 토큰 요청은 하나로 합치고 토큰 클라이언트는 client_id마다 한 번만 만든다.
  let tokenClient: any = null;
  let tokenClientId = '';
  let pendingToken: Promise<string> | null = null;
  let pendingHandlers: { uid: string | null; resolve: (token: string) => void; reject: (err: Error) => void } | null = null;

  function clearToken(): void {
    inMemoryToken = null;
    tokenExpiresAt = 0;
    // 계정 전환·로그아웃 뒤 늦게 도착한 팝업 결과를 버린다.
    const handlers = pendingHandlers;
    pendingHandlers = null;
    pendingToken = null;
    // 이전 계정의 팝업 콜백이 다음 계정 요청을 끝내지 못하게 토큰 클라이언트를 새로 만든다.
    tokenClient = null;
    tokenClientId = '';
    handlers?.reject(new Error(t('drive.authFailed')));
  }

  function getCurrentUid(): string | null {
    const A = getAuthRef();
    if (A && typeof A.getUser === 'function') {
      const u = A.getUser();
      return u && u.id ? u.id : null;
    }
    return null;
  }

  let activeUid: string | null = getCurrentUid();

  const AInit = getAuthRef();
  if (AInit && typeof AInit.onChange === 'function') {
    AInit.onChange((state: any) => {
      const nextUid = state && state.user ? state.user.id : null;
      if (!nextUid || (activeUid && activeUid !== nextUid)) {
        clearToken();
      }
      activeUid = nextUid;
    });
  }

  function getClientId(): string {
    const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
    const cfg = win.ULEVELP_CONFIG || {};
    return String(cfg.googleClientId || '').trim();
  }

  function hasCachedToken(): boolean {
    return Boolean(inMemoryToken && getCurrentUid() === activeUid && Date.now() < tokenExpiresAt - 60_000);
  }

  async function requestToken(opts?: { force?: boolean; clientId?: string; prompt?: string }): Promise<string> {
    const options = opts || {};
    const curUid = getCurrentUid();
    if (!curUid || (activeUid && activeUid !== curUid)) {
      clearToken();
    }
    activeUid = curUid;
    if (inMemoryToken && hasCachedToken() && !options.force) {
      return inMemoryToken;
    }

    const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
    if (typeof win.google === 'undefined' || !win.google.accounts || !win.google.accounts.oauth2) {
      throw new Error(t('drive.gisNotLoaded'));
    }

    const clientId = (options.clientId && String(options.clientId).trim()) || getClientId();
    if (!clientId) {
      throw new Error(t('drive.clientIdNotConfigured'));
    }

    if (pendingToken) return pendingToken;

    if (!tokenClient || tokenClientId !== clientId) {
      const created = win.google.accounts.oauth2.initTokenClient({
        client_id: clientId,
        scope: 'https://www.googleapis.com/auth/drive.file',
        callback: (resp: any) => {
          if (tokenClient !== created) return;
          const handlers = pendingHandlers;
          pendingHandlers = null;
          if (!handlers) return;
          if (resp.error) {
            handlers.reject(new Error(resp.error_description || resp.error || t('drive.authFailed')));
            return;
          }
          if (handlers.uid !== getCurrentUid()) {
            handlers.reject(new Error(t('drive.authFailed')));
            return;
          }
          inMemoryToken = resp.access_token;
          const expiresIn = parseInt(String(resp.expires_in), 10) || 3600;
          tokenExpiresAt = Date.now() + expiresIn * 1000;
          handlers.resolve(inMemoryToken as string);
        },
        error_callback: (err: any) => {
          if (tokenClient !== created) return;
          const handlers = pendingHandlers;
          pendingHandlers = null;
          handlers?.reject(new Error((err && (err.message || err.type)) || t('drive.authErrorOccurred')));
        },
      });
      tokenClient = created;
      tokenClientId = clientId;
    }

    const client = tokenClient;
    const request = new Promise<string>((resolve, reject) => {
      pendingHandlers = { uid: curUid, resolve, reject };
      try {
        client.requestAccessToken({ prompt: options.prompt || '' });
      } catch (err) {
        pendingHandlers = null;
        reject(err);
      }
    });
    const settled = request.finally(() => {
      if (pendingToken === settled) pendingToken = null;
    });
    pendingToken = settled;
    return settled;
  }

  const requireLive = (live?: () => boolean) => {
    if (live && !live()) throw new DOMException('Obsolete Drive operation', 'AbortError');
  };

  async function deleteFile(fileId: string, live?: () => boolean, signal?: AbortSignal): Promise<void> {
    if (!fileId) return;
    try {
      const token = await requestToken();
      requireLive(live);
      await fetch('https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId), {
        method: 'DELETE',
        signal,
        headers: {
          Authorization: 'Bearer ' + token,
        },
      });
    } catch {
      /* best-effort cleanup */
    }
  }

  /** NT-2a: [name] 폴더를 찾거나 만든다. 기본값은 녹음 폴더(옛 이름 조회 포함) */
  async function ensureFolder(preferredId?: string | null, name: string = DRIVE_FOLDER_NAME, live?: () => boolean, signal?: AbortSignal): Promise<string> {
    const token = await requestToken();
    requireLive(live);

    if (preferredId) {
      try {
        const checkRes = await fetch(
          'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(preferredId) + '?fields=id,trashed',
          {
            headers: { Authorization: 'Bearer ' + token },
            signal,
          }
        );
        if (checkRes.ok) {
          const file = await checkRes.json();
          if (file && !file.trashed) {
            return file.id;
          }
        }
      } catch {
        signal?.throwIfAborted();
      }
    }

    async function findFolderByName(authToken: string, name: string): Promise<string | null> {
      requireLive(live);
      const query = encodeURIComponent(
        "name = '" + name + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false"
      );
      const searchRes = await fetch(
        'https://www.googleapis.com/drive/v3/files?q=' + query + '&fields=files(id,name)&spaces=drive',
        {
          headers: { Authorization: 'Bearer ' + authToken },
          signal,
        }
      );
      if (!searchRes.ok) {
        throw new Error(t('drive.searchFolderFailed', { status: searchRes.status }));
      }
      const searchData = await searchRes.json();
      if (searchData && Array.isArray(searchData.files) && searchData.files.length > 0) {
        return searchData.files[0].id;
      }
      return null;
    }

    const existingId =
      name === DRIVE_FOLDER_NAME
        ? (await findFolderByName(token, DRIVE_FOLDER_NAME)) ?? (await findFolderByName(token, LEGACY_DRIVE_FOLDER_NAME))
        : await findFolderByName(token, name);
    if (existingId) {
      return existingId;
    }

    requireLive(live);
    const createRes = await fetch('https://www.googleapis.com/drive/v3/files?fields=id', {
      method: 'POST',
      signal,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      // 녹음 폴더는 늘 새 이름으로 만든다(BR-1 D7). 다른 폴더(NT-2a 학습자료)는 받은 이름 그대로
      body: JSON.stringify(
        name === DRIVE_FOLDER_NAME
          ? { name: DRIVE_FOLDER_NAME, mimeType: 'application/vnd.google-apps.folder' }
          : { name, mimeType: 'application/vnd.google-apps.folder' }
      ),
    });
    if (!createRes.ok) {
      throw new Error(t('drive.createFolderFailed', { status: createRes.status }));
    }
    const created = await createRes.json();
    return created.id;
  }

  async function uploadBlob(blob: Blob, name?: string, mime?: string, folderId?: string | null, live?: () => boolean, signal?: AbortSignal): Promise<string> {
    if (!blob) throw new Error(t('drive.noFileToUpload'));
    const token = await requestToken();
    requireLive(live);
    const contentType = mime || 'audio/mp4';
    const fileName = name || 'take-' + Date.now() + '.m4a';
    const size = blob.size;

    if (size <= 5 * 1024 * 1024) {
      const boundary = '-------ulp_boundary_' + Math.random().toString(36).slice(2);
      const meta = JSON.stringify({
        name: fileName,
        parents: folderId ? [folderId] : [],
        mimeType: contentType,
      });

      const body = new Blob(
        [
          '--' + boundary + '\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n' +
            meta +
            '\r\n--' +
            boundary +
            '\r\nContent-Type: ' +
            contentType +
            '\r\n\r\n',
          blob,
          '\r\n--' + boundary + '--',
        ],
        { type: 'multipart/related; boundary=' + boundary }
      );

      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id', {
        method: 'POST',
        signal,
        headers: {
          Authorization: 'Bearer ' + token,
        },
        body,
      });

      if (!res.ok) {
        let errData: any = {};
        try {
          errData = await res.json();
        } catch {
          /* ignore */
        }
        throw new Error((errData.error && errData.error.message) || t('drive.uploadFailed', { status: res.status }));
      }
      const data = await res.json();
      return data.id;
    }

    const initRes = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable', {
      method: 'POST',
      signal,
      headers: {
        Authorization: 'Bearer ' + token,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': contentType,
        'X-Upload-Content-Length': String(size),
      },
      body: JSON.stringify({
        name: fileName,
        parents: folderId ? [folderId] : [],
        mimeType: contentType,
      }),
    });

    if (!initRes.ok) {
      throw new Error(t('drive.sessionStartFailed', { status: initRes.status }));
    }

    const locationUrl = initRes.headers.get('Location');
    if (!locationUrl || !locationUrl.startsWith('https://www.googleapis.com/')) {
      throw new Error(t('drive.invalidUploadUrl'));
    }

    requireLive(live);
    const uploadRes = await fetch(locationUrl, {
      method: 'PUT',
      signal,
      headers: {
        'Content-Type': contentType,
        'Content-Length': String(size),
      },
      body: blob,
    });

    if (!uploadRes.ok) {
      throw new Error(t('drive.fileTransferFailed', { status: uploadRes.status }));
    }
    const uploadedData = await uploadRes.json();
    return uploadedData.id;
  }

  async function uploadTake(meta: TakeUploadMeta, blob: Blob): Promise<TakeDto> {
    const A = getAuthRef();
    const D = getDataRef();
    const me = A && typeof A.getMe === 'function' ? A.getMe() : null;
    const folderId = await ensureFolder(me ? me.driveFolderId : null);
    const ext = meta && meta.mime && meta.mime.includes('webm') ? 'weba' : 'm4a';
    const filename = 'take-' + Date.now() + '.' + ext;
    const driveFileId = await uploadBlob(blob, filename, meta?.mime, folderId);

    try {
      return await D.takes.registerDrive({
        songId: meta.songId,
        date: meta.date,
        recordedAt: meta.recordedAt,
        a: meta.a,
        b: meta.b,
        rate: meta.rate,
        durationSec: meta.durationSec,
        mime: meta.mime,
        sizeBytes: blob.size,
        storageKey: driveFileId,
      });
    } catch (err) {
      await deleteFile(driveFileId);
      throw err;
    }
  }

  async function fetchDriveFile(fileId: string, query: string, signal?: AbortSignal, redirect: RequestRedirect = 'error'): Promise<Response> {
    if (!fileId) throw new Error(t('drive.fileIdReq'));
    const generation = auth.getSessionGeneration();
    const token = await requestToken();
    signal?.throwIfAborted();
    requireLive(() => generation === auth.getSessionGeneration());
    const res = await fetch(
      'https://www.googleapis.com/drive/v3/files/' + encodeURIComponent(fileId) + '?' + query,
      { signal, redirect, headers: { Authorization: 'Bearer ' + token } },
    );
    if (!res.ok) {
      await res.body?.cancel();
      throw Object.assign(new Error(t('drive.loadFileFailed', { status: res.status })), { status: res.status });
    }
    return res;
  }

  async function fetchMediaResponse(fileId: string, signal?: AbortSignal): Promise<Response> {
    return fetchDriveFile(fileId, 'alt=media', signal);
  }

  async function fetchMediaBlob(fileId: string, signal?: AbortSignal): Promise<Blob> {
    return (await fetchDriveFile(fileId, 'alt=media', signal, 'follow')).blob();
  }

  async function getDownloadUrl(fileId: string, signal: AbortSignal): Promise<URL> {
    const response = await fetchDriveFile(fileId, 'fields=trashed,capabilities(canDownload),webContentLink', signal);
    const file = await response.json();
    if (file.trashed) throw Object.assign(new Error('Drive file is in trash'), { status: 404 });
    if (file.capabilities?.canDownload !== true || typeof file.webContentLink !== 'string') {
      throw new Error(t('notes.viewer.saveFileFailed'));
    }
    const url = new URL(file.webContentLink);
    const trusted = (url.origin === 'https://drive.google.com' && url.pathname === '/uc') ||
      (url.origin === 'https://drive.usercontent.google.com' && url.pathname === '/download');
    if (!trusted || url.username || url.password || url.searchParams.getAll('id').length !== 1 ||
        url.searchParams.get('id') !== fileId || [...url.searchParams.keys()].some((key) => /token/i.test(key))) {
      throw new Error(t('notes.viewer.saveFileFailed'));
    }
    return url;
  }

  async function fetchMediaObjectUrl(fileId: string): Promise<string> {
    return URL.createObjectURL(await fetchMediaBlob(fileId));
  }

  async function checkNotionSyncConflict(): Promise<void> {
    const D = getDataRef();
    if (D && D.notionSync && typeof D.notionSync.status === 'function') {
      const sync = await D.notionSync.status();
      if (sync && sync.enabled) {
        throw new Error(t('drive.notionConflict'));
      }
    }
  }

  async function enableDriveStorage(): Promise<MeProfile> {
    await checkNotionSyncConflict();
    const A = getAuthRef();
    const D = getDataRef();
    const me = A && typeof A.getMe === 'function' ? A.getMe() : null;
    const folderId = await ensureFolder(me ? me.driveFolderId : null);
    return await D.me.update({
      storageProvider: 'drive',
      driveFolderId: folderId,
    });
  }

  async function disableDriveStorage(): Promise<MeProfile> {
    const D = getDataRef();
    return await D.me.update({
      storageProvider: 'supabase',
    });
  }

  async function migrateAllToDrive(
    onProgress?: (p: DriveMigrationProgress) => void
  ): Promise<{ migrated: number; skipped: number }> {
    await checkNotionSyncConflict();
    const A = getAuthRef();
    const D = getDataRef();
    const me = A && typeof A.getMe === 'function' ? A.getMe() : null;
    const folderId = await ensureFolder(me ? me.driveFolderId : null);

    const sData = await D.sessions.list({ from: '2000-01-01', to: '2099-12-31' });
    const sessions = sData && Array.isArray(sData.sessions) ? sData.sessions : [];
    const targetTakes: TakeDto[] = [];
    for (let sIdx = 0; sIdx < sessions.length; sIdx++) {
      const sess = sessions[sIdx];
      if (Array.isArray(sess.takes)) {
        for (let tIdx = 0; tIdx < sess.takes.length; tIdx++) {
          const t = sess.takes[tIdx];
          if (t.storage === 'supabase') {
            targetTakes.push(t);
          }
        }
      }
    }

    let migrated = 0;
    let skipped = 0;
    const total = targetTakes.length;

    for (let i = 0; i < total; i++) {
      const take = targetTakes[i];
      if (typeof onProgress === 'function') {
        onProgress({ current: i + 1, total, take });
      }
      let uploadedDriveFileId: string | null = null;
      try {
        const blob = await D.takes.downloadBlob(take.id);
        const ext = take.mime && take.mime.includes('webm') ? 'weba' : 'm4a';
        const name = 'take-' + take.id + '.' + ext;
        uploadedDriveFileId = await uploadBlob(blob, name, take.mime, folderId);
        await D.takes.migrateToDrive(take.id, uploadedDriveFileId);
        migrated++;
      } catch {
        if (uploadedDriveFileId) {
          await deleteFile(uploadedDriveFileId);
        }
        skipped++;
      }
    }

    return { migrated, skipped };
  }

  return {
    requestToken,
    hasCachedToken,
    ensureFolder,
    deleteFile,
    uploadBlob,
    uploadTake,
    fetchMediaBlob,
    fetchMediaResponse,
    getDownloadUrl,
    fetchMediaObjectUrl,
    enableDriveStorage,
    disableDriveStorage,
    migrateAllToDrive,
    clearToken,
  };
}

export const drive = createDriveModule();

if (typeof window !== 'undefined' && !window.ULDrive) {
  window.ULDrive = drive;
}

