import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Sheet } from '../common/Sheet';
import { notePractice } from './notePractice';
import { auth, useAuth, type ApiClientError } from '../../lib/auth';
import { apiClient } from '../../lib/apiClient';
import { fetchNoteFileBytes } from '../../lib/noteFiles';
import { openPdf, openImage } from '../../lib/pdfDoc';
import dc from '../../pages/NotesPage.module.css';
import { NavIcon } from '../common/IconButton';
import { SafeLink } from '../common/SafeLink';
import type { NoteDocSummaryDto, NoteFolderDto, NoteSummaryDto } from '../../lib/apiClient';
import { t } from '../../lib/i18n.mts';
import { documentFormat, foldKey, noteFileLabel, NOTE_TITLE_MAX, type FolderPick } from '../../lib/noteWorkspace.mts';
import styles from './notes.module.css';

export type NoteCardItem =
  | { type: 'ai'; note: NoteSummaryDto }
  | { type: 'doc'; doc: NoteDocSummaryDto };

export interface NoteCardProps {
  item: NoteCardItem;
  folders: ReadonlyArray<NoteFolderDto>;
  /** 노트북으로 옮길 수 있는지(노트북이 하나라도 있으면) */
  canMove: boolean;
  timeText: string;
  tagLabel(tag: string): string;
  onMove(folderId: string | null): Promise<void>;
  onRename(title: string): Promise<void>;
  onDelete(): Promise<void>;
}

type MenuMode = null | 'menu' | 'move' | 'rename';

function FirstPage({ id, fileId, mime }: { id: string; fileId: string; mime: string }) {
  const canvas = React.useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'error' | 'ready'>('loading');
  React.useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    const uid = auth.getUser()?.id;
    const generation = auth.getSessionGeneration();
    const live = () => !signal.aborted && auth.getSessionGeneration() === generation && auth.getUser()?.id === uid;
    async function draw() {
      if (!uid) return;
      const doc = await apiClient.noteWorkspace.getNoteDoc(id, signal);
      if (!live()) return;
      const file = doc?.files.find(f => f.id === fileId && f.mime === mime);
      if (!file) throw new Error('Missing note file');
      const bytes = await fetchNoteFileBytes(uid, file, signal);
      if (!live()) return;
      const surface = mime === 'application/pdf' ? await openPdf(bytes, signal) : await openImage(bytes, mime, signal);
      try {
        const page = await surface.getPage(1);
        if (!live() || !canvas.current) return;
        await page.render(canvas.current, 364, signal);
        if (live()) setStatus('ready');
      } finally {
        surface.close();
      }
    }
    void draw().catch(() => { if (live()) setStatus('error'); });
    return () => controller.abort();
  }, [id, fileId, mime]);
  return <div className={dc.previewPage}>
    <canvas ref={canvas} hidden={status !== 'ready'} />
    {status !== 'ready' && <span role="status">{t(status === 'loading' ? 'notes.ws.loading' : 'notes.viewer.download')}</span>}
  </div>;
}

export function NoteCard({ item, folders, canMove, timeText, tagLabel, onMove, onRename, onDelete }: NoteCardProps): React.ReactElement {
  const navigate = useNavigate();
  const { me } = useAuth();
  const [open, setOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const request = React.useRef<AbortController>();
  const row = React.useRef<HTMLButtonElement>(null);
  React.useLayoutEffect(() => () => request.current?.abort(), []);
  const [mode, setMode] = useState<MenuMode>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isAi = item.type === 'ai';
  const id = isAi ? item.note.id : item.doc.id;
  const title = (isAi ? item.note.title : item.doc.title) || t('notes.noTitle');
  const folderId = (isAi ? item.note.folderId : item.doc.folderId) ?? null;
  const folder = folderId ? folders.find((f) => f.id === folderId) : undefined;
  const href = isAi ? `note.html?id=${encodeURIComponent(id)}` : `note.html?doc=${encodeURIComponent(id)}`;
  const [moveTo, setMoveTo] = useState<FolderPick>(folderId ?? 'none');
  const [rename, setRename] = useState(title);

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    const uid = auth.getUser()?.id;
    const generation = auth.getSessionGeneration();
    setBusy(true);
    setError('');
    try {
      await fn();
      setMode(null);
      setOpen(false);
      requestAnimationFrame(() => {
        if (!row.current && auth.getUser()?.id === uid && auth.getSessionGeneration() === generation && document.activeElement === document.body) document.getElementById('notesList')?.focus();
      });
    } catch {
      setError(t('notes.ws.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const fmt = !isAi && item.doc.firstFile ? noteFileLabel(item.doc.firstFile.mime) : '';
  const kindLabel = isAi ? t('notes.ws.kindAi') : item.doc.kind === 'block' ? t('notes.ws.kindBlock') : t('notes.ws.kindDoc');
  const subMetaText = isAi ? (item.note.channel || '') : `${fmt ? `${fmt} · ` : ''}${t('notes.ws.files', { n: item.doc.fileCount })}`;
  const format = isAi ? 'video' : documentFormat(item.doc);
  const badge = { video: 'VID', block: 'NOTE', pdf: 'PDF', image: 'IMG', file: 'FILE' }[format];
  const first = !isAi && item.doc.kind === 'document' ? item.doc.firstFile : null;
  const preview = first && ['application/pdf','image/png','image/jpeg','image/webp'].includes(first.mime) ? first : null;
  const folderName = folder?.name ?? t('notes.ws.defaultFolder');
  const start = async () => {
    const uid = auth.getUser()?.id;
    if (!first || !uid || request.current) return;
    const generation = auth.getSessionGeneration();
    const controller = new AbortController();
    request.current = controller;
    const current = () => !controller.signal.aborted && auth.getSessionGeneration() === generation && auth.getUser()?.id === uid;
    setStarting(true);
    setError('');
    try {
      const detail = await apiClient.noteWorkspace.getNoteDoc(id, controller.signal);
      if (!current()) return;
      const target = detail?.files.find(file => file.id === first.id);
      if (!target || target.mime !== first.mime) throw new Error('Missing note file');
      const score = await notePractice(uid, target, controller.signal);
      if (current()) navigate('/practice.html?view=score&score=' + encodeURIComponent(score));
    } catch (e) {
      const failure = e as ApiClientError;
      if (current()) setError(t(failure.status === 403 || failure.code === 'TIER_UPGRADE_REQUIRED' ? 'score.fail.tier'
        : failure.code === 'FILE_QUOTA_EXCEEDED' ? 'score.fail.quota'
        : failure.code === 'SCORE_FILE_TOO_LARGE' ? 'score.fail.size' : 'score.practice.failed'));
    } finally {
      if (current()) { request.current = undefined; setStarting(false); }
    }
  };
  const close = () => {
    if (busy) return;
    request.current?.abort();
    request.current = undefined;
    setStarting(false);
    setError('');
    setMode(null);
    setOpen(false);
  };
  return (
    <article className="note-card" data-note-kind={isAi ? 'ai' : 'doc'} data-note-id={id}>
      <button ref={row} type="button" className={dc.docRow} data-doc-row={id} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <span className={dc.badge} data-align-group={`doc-${id}:center-y`}>{badge}</span>
        <b className="note-card-title" title={title} data-layout-ignore="G3: DC 6.5 single-line title, full text in panel">{title}</b>
        <small title={folderName} data-layout-ignore="G3: DC 6.5 single-line metadata, full text in panel">{folder && <i data-swatch={foldKey(folder.color)} />}{folderName}
          {isAi && item.note.tags?.map(tag => <span key={tag}>{tagLabel(tag)}</span>)}</small>
        <time data-align-group={`doc-${id}:center-y`}>{timeText}</time>
      </button>
      {open && <Sheet closeLabel={t('notes.ws.close')} onClose={close} busy={busy}
        title={<span className={dc.docHead}>{title}
          <button type="button" className={dc.tagToggle} disabled={busy || starting} aria-expanded={mode !== null}
            aria-label={t('notes.ws.cardMenu', { title })} data-card-menu={id}
            onClick={() => { setError(''); setMode(mode ? null : 'menu'); }}>
            <NavIcon icon="more" size={18} />
          </button></span>}
        footer={!mode && <>
          {isAi && item.note.videoId && <SafeLink className={dc.docLink} href={`practice.html?v=${encodeURIComponent(item.note.videoId)}`}>{t('notes.btnPractice')}</SafeLink>}
          {preview &&
            <button type="button" className={dc.practiceKey} disabled={starting || me?.limits?.scores === false}
              onClick={() => void start()}>{t(starting ? 'score.practice.busy' : 'score.practice.start')}</button>}
          <SafeLink className={dc.docLink} href={href}>{t('notes.dc.full')}</SafeLink>
        </>}>
        {preview && <div hidden={!!mode}><FirstPage key={preview.id} id={id} fileId={preview.id} mime={preview.mime} /></div>}
        {!mode && <div className={dc.docInfo}>
          <b>{kindLabel} · {folderName} · {timeText}</b>
          <p>{subMetaText}</p>
          {isAi && <><p className="note-card-desc">{item.note.headline}</p><p>{item.note.tags?.map(tagLabel).join(' · ')}</p></>}
          {error && <p role="alert">{error}</p>}
        </div>}
        {mode === 'menu' && (
          <div className={styles.menu} role="group" aria-label={t('notes.ws.cardMenu', { title })}>
            {canMove && (
              <button type="button" className={styles.textBtn} disabled={busy} data-card-action="move" onClick={() => { setMoveTo(folderId ?? 'none'); setMode('move'); }}>
                {t('notes.ws.moveTo')}
              </button>
            )}
            <button type="button" className={styles.textBtn} disabled={busy} data-card-action="rename" onClick={() => { setRename(title); setMode('rename'); }}>
              {t('notes.ws.rename')}
            </button>
            <button
              type="button"
              className={styles.textBtn}
              data-card-action="delete"
              disabled={busy}
              onClick={() => {
                const ask = isAi ? t('note.confirmDelete') : t('notes.ws.deleteDocConfirm', { title });
                if (window.confirm(ask)) void run(onDelete);
              }}
            >
              {t('notes.ws.delete')}
            </button>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </div>
        )}
        {mode === 'move' && (
          <form
            className={styles.menu}
            onSubmit={(e) => {
              e.preventDefault();
              void run(() => onMove(moveTo === 'none' ? null : moveTo));
            }}
          >
            <label>
              {t('notes.ws.moveTo')}
              <select value={moveTo} data-card-move-select={id} onChange={(e) => setMoveTo(e.target.value)} disabled={busy}>
                <option value="none">{t('notes.ws.defaultFolder')}</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </label>
            <div className={styles.menuActs}>
              <button type="submit" className={styles.textBtn} disabled={busy || moveTo === (folderId ?? 'none')}>{t('notes.ws.move')}</button>
              <button type="button" className={styles.textBtn} disabled={busy} onClick={() => setMode(null)}>{t('notes.ws.cancel')}</button>
            </div>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </form>
        )}
        {mode === 'rename' && (
          <form
            className={styles.menu}
            onSubmit={(e) => {
              e.preventDefault();
              const next = rename.trim();
              if (next && next !== title) void run(() => onRename(next));
            }}
          >
            <label>
              {t('notes.ws.docTitle')}
              <input type="text" value={rename} maxLength={NOTE_TITLE_MAX} disabled={busy} onChange={(e) => setRename(e.target.value)} />
            </label>
            <div className={styles.menuActs}>
              <button type="submit" className={styles.textBtn} disabled={busy || !rename.trim()}>{t('notes.ws.save')}</button>
              <button type="button" className={styles.textBtn} disabled={busy} onClick={() => setMode(null)}>{t('notes.ws.cancel')}</button>
            </div>
            {error && <p className={styles.error} role="alert">{error}</p>}
          </form>
        )}
      </Sheet>}
    </article>
  );
}
