// NT-2a: 노트북 목록(961 이상 왼쪽 · 960 이하 위 칩 줄)과 노트북 만들기/고치기 · PRO 안내 대화상자.
// 명세/NT-2_구현명세.md §4.1·§4.5 · V1 B
import React, { useEffect, useRef, useState } from 'react';
import type { NoteFolderDto } from '../../lib/apiClient';
import { auth } from '../../lib/auth';
import { t } from '../../lib/i18n.mts';
import { startRowDrag } from '../../lib/listDrag';
import { applySubsetOrder, moveId } from '../../lib/songOrder.mts';
import { IconButton } from '../common/IconButton';
import { SafeLink } from '../common/SafeLink';
import {
  foldKey,
  formatBytes,
  NOTE_FOLDER_COLORS,
  NOTE_FOLDER_NAME_MAX,
  type FolderPick,
  type NoteFolderColor,
} from '../../lib/noteWorkspace.mts';
import styles from './notes.module.css';

export interface NoteFolderNavProps {
  folders: ReadonlyArray<NoteFolderDto>;
  pick: FolderPick;
  allCount: number;
  noneCount: number;
  /** 노트북 한도(null = 없음 · 0 = 무료) */
  folderLimit: number | null | undefined;
  /** 파일 저장 사용량·한도(한도 null = 관리자 — 막대 없이 숫자만). 사용량을 모르면 null */
  quota: { used: number; limit: number | null } | null;
  busy: boolean;
  locked: boolean;
  onAdd(trigger: HTMLElement): void;
  onPick(pick: FolderPick): void;
  alignHeader: boolean;
  onReorder(ids: string[]): Promise<void>;
}

const folderCount = (f: NoteFolderDto): number => (Number(f.docCount) || 0) + (Number(f.aiNoteCount) || 0);

export function NoteFolderNav({ folders, pick, allCount, noneCount, folderLimit, quota, busy, locked, onAdd, onPick, alignHeader, onReorder }: NoteFolderNavProps): React.ReactElement {
  const [draft, setDraft] = useState<{ id: string; ids: string[] } | null>(null);
  const drag = useRef<(() => void) | null>(null);
  const latest = useRef({ folders, busy, onReorder });
  latest.current = { folders, busy, onReorder };
  const base = folders.map((f) => f.id);
  const visibleFolders = draft ? applySubsetOrder(folders, draft.ids) : folders;
  const canReorder = folders.length > 1;

  useEffect(() => () => drag.current?.(), []);

  const saveOrder = (id: string, ids: string[]) => {
    setDraft({ id, ids });
    void latest.current.onReorder(ids).finally(() => setDraft(null));
  };

  const add = (id: string, mobile = false) => (
    <IconButton id={id} icon="add" size={mobile ? 40 : 32} className={styles.addFolder}
      data-align-group={mobile ? 'noteChipActions:center-y' : `notesFolderCount:center-x@961${alignHeader ? '; notesFolderHead:center-y@961' : ''}`}
      label={t('notes.ws.addFolder')} data-locked={locked || undefined}
      disabled={busy} onClick={(event) => onAdd(event.currentTarget)} />
  );

  // 노트북 줄(모바일 칩) 자체를 끌어 순서를 바꾼다. 누르기만 하면 기존처럼 선택한다.
  const dragProps = (folder: NoteFolderDto | undefined, axis: 'x' | 'y') => {
    if (!folder || !canReorder) return {};
    const previous = axis === 'y' ? 'ArrowUp' : 'ArrowLeft';
    const next = axis === 'y' ? 'ArrowDown' : 'ArrowRight';
    return {
      'data-note-folder-drag': folder.id,
      'aria-keyshortcuts': `Alt+${previous} Alt+${next}`,
      onPointerDown: (event: React.PointerEvent<HTMLButtonElement>) => {
        if (event.button !== 0 || busy || drag.current) return;
        const list = event.currentTarget.closest<HTMLElement>('[data-note-folder-list]');
        if (!list) return;
        drag.current = startRowDrag(event, {
          id: folder.id, base, axis,
          rows: () => Array.from(list.querySelectorAll<HTMLElement>('[data-note-folder-row]')).filter(
            (row) => row.dataset.noteFolderRow !== folder.id
          ),
          scroll: axis === 'x' ? list : null,
          preview: (ids) => setDraft({ id: folder.id, ids }),
          finish: (ids, dragged) => {
            drag.current = null;
            if (!dragged) return;
            const state = latest.current;
            if (ids && !state.busy && base.length === state.folders.length &&
              base.every((id, index) => id === state.folders[index].id)) {
              saveOrder(folder.id, ids);
            } else {
              setDraft(null);
            }
          },
        });
      },
      onKeyDown: (event: React.KeyboardEvent<HTMLButtonElement>) => {
        if (!event.altKey || busy || drag.current || (event.key !== previous && event.key !== next)) return;
        event.preventDefault();
        const from = base.indexOf(folder.id);
        const to = from + (event.key === previous ? -1 : 1);
        if (to >= 0 && to < base.length) saveOrder(folder.id, moveId(base, from, to));
      },
    };
  };

  const item = (key: FolderPick, label: string, count: number, fold: string, folder?: NoteFolderDto) => (
    <div className={styles.sideRow} key={key} data-note-folder-row={folder?.id} data-dragging={draft?.id === key || undefined}>
      <button
        type="button"
        className={styles.sideItem}
        data-fold={fold}
        data-folder-pick={key}
        aria-pressed={pick === key}
        onClick={() => onPick(key)}
        {...dragProps(folder, 'y')}
      >
        <i data-swatch={folder ? fold : undefined} aria-hidden="true" /><span>{label}</span>
        <span className={styles.meta} data-align-group="notesFolderCount:center-x@961">{count}</span>
      </button>
    </div>
  );

  const chip = (key: FolderPick, label: string, count: number, fold: string, folder?: NoteFolderDto) => (
    <div key={key} className={styles.chipRow} data-note-folder-row={folder?.id} data-dragging={draft?.id === key || undefined}>
      <button type="button" className={styles.chip} data-fold={fold} data-folder-chip={key}
        data-align-group={key === 'all' ? 'noteChipActions:center-y' : undefined}
        aria-pressed={pick === key} onClick={() => onPick(key)} {...dragProps(folder, 'x')}>
        {folder && <i data-swatch={fold} aria-hidden="true" />}{label} {count}
      </button>
    </div>
  );

  return (
    <>
      <nav className={styles.side} id="noteFolders" aria-label={t('notes.ws.folders')} data-align-group="notesWs:top@961" data-note-folder-list="">
        <div className={styles.sideTitle}>
          <span data-align-group="notesFolders:left">{t('notes.ws.folders')}</span>
          {typeof folderLimit === 'number' && folderLimit > 0 && (
            <span className={styles.meta}>{folders.length} / {folderLimit}</span>
          )}
          {add('noteFolderAddBtn')}
        </div>
        {item('all', t('notes.ws.all'), allCount, 'none')}
        {visibleFolders.map((f) => item(f.id, f.name, folderCount(f), foldKey(f.color), f))}
        {item('none', t('notes.ws.defaultFolder'), noneCount, 'none')}
        {quota && (
          <div className={styles.quota} id="noteQuota" data-align-group="notesFolders:left">
            {quota.limit !== null ? t('notes.ws.quota', { used: formatBytes(quota.used), limit: formatBytes(quota.limit) }) : t('notes.ws.quotaUsed', { used: formatBytes(quota.used) })}
          </div>
        )}
      </nav>
      <div className={styles.quickLinks}>
        <div className={styles.chips} id="noteFolderChips" role="group" aria-label={t('notes.ws.folders')} data-note-folder-list="">
          {chip('all', t('notes.ws.all'), allCount, 'none')}
          {visibleFolders.map((f) => chip(f.id, f.name, folderCount(f), foldKey(f.color), f))}
          {chip('none', t('notes.ws.defaultFolder'), noneCount, 'none')}
        </div>
        {add('noteFolderAddMobileBtn', true)}
      </div>
    </>
  );
}

/** 모달 열기/닫기 공통: 열릴 때 showModal, 닫힐 때 여는 버튼으로 포커스를 돌려준다 */
function useModal(trigger: HTMLElement | null) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    const generation = auth.getSessionGeneration();
    if (el && !el.open && typeof el.showModal === 'function') el.showModal();
    return () => {
      el?.close();
      if (generation === auth.getSessionGeneration() && trigger && trigger.isConnected) trigger.focus();
    };
  }, [trigger]);
  return ref;
}

export interface FolderDialogProps {
  mode: 'create' | 'rename' | 'color';
  folder?: NoteFolderDto;
  trigger: HTMLElement | null;
  onClose(): void;
  /** 실패하면 문구를 던진다(Error.message) */
  onSubmit(input: { name?: string; color?: string | null }): Promise<void>;
}

export function FolderDialog({ mode, folder, trigger, onClose, onSubmit }: FolderDialogProps): React.ReactElement {
  const ref = useModal(trigger);
  const [name, setName] = useState(folder?.name ?? '');
  const [color, setColor] = useState<NoteFolderColor | null>(() => {
    const k = foldKey(folder?.color);
    return k === 'none' ? null : k;
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const title = mode === 'create' ? t('notes.ws.newFolder') : mode === 'rename' ? t('notes.ws.rename') : t('notes.ws.color');
  const colorLabel = { orange: t('notes.ws.colorOrange'), slate: t('notes.ws.colorSlate'), sage: t('notes.ws.colorSage') };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const trimmed = name.trim();
    if (mode !== 'color' && !trimmed) return;
    setBusy(true);
    setError('');
    try {
      if (mode === 'create') await onSubmit({ name: trimmed, color });
      else if (mode === 'rename') await onSubmit({ name: trimmed });
      else await onSubmit({ color });
      onClose();
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : t('notes.ws.actionError'));
      setBusy(false);
    }
  };

  return (
    <dialog ref={ref} className={styles.dialog} id="noteFolderDialog" aria-labelledby="noteFolderDialogTitle" onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
    }}>
      <form className={styles.dialogForm} onSubmit={(e) => void submit(e)}>
        <div className={styles.dialogHead}>
          <h2 id="noteFolderDialogTitle">{title}</h2>
        </div>
        {mode !== 'color' && (
          <label>
            {t('notes.ws.folderName')}
            <input type="text" id="noteFolderName" value={name} maxLength={NOTE_FOLDER_NAME_MAX} disabled={busy} autoFocus onChange={(e) => setName(e.target.value)} />
          </label>
        )}
        {mode !== 'rename' && (
          <fieldset>
            <legend>{t('notes.ws.color')}</legend>
            <div className={styles.colors}>
              <button type="button" className={styles.colorOpt} data-fold="none" aria-pressed={color === null} onClick={() => setColor(null)}>
                {t('notes.ws.colorNone')}
              </button>
              {NOTE_FOLDER_COLORS.map((c) => (
                <button key={c} type="button" className={styles.colorOpt} data-fold={c} data-color-opt={c} aria-pressed={color === c} onClick={() => setColor(c)}>
                  {colorLabel[c]}
                </button>
              ))}
            </div>
          </fieldset>
        )}
        {error && <p className={styles.error} role="alert">{error}</p>}
        <div className={styles.dialogActs}>
          <button type="button" className="ghostBtn" onClick={onClose}>{t('notes.ws.cancel')}</button>
          <button type="submit" className="ghostBtn" id="noteFolderSubmit" disabled={busy || (mode !== 'color' && !name.trim())}>
            {mode === 'create' ? t('notes.ws.create') : t('notes.ws.save')}
          </button>
        </div>
      </form>
    </dialog>
  );
}

export function ProDialog({ kind, trigger, onClose }: { kind: 'folders' | 'upload' | 'photo'; trigger: HTMLElement | null; onClose(): void }): React.ReactElement {
  const ref = useModal(trigger);
  return (
    <dialog ref={ref} className={styles.dialog} id="noteProDialog" aria-labelledby="noteProDialogTitle" onCancel={(event) => {
      if (event.target !== event.currentTarget) return;
      event.stopPropagation();
      event.preventDefault();
      onClose();
    }}>
      <div className={styles.dialogForm}>
        <div className={styles.dialogHead}>
          <h2 id="noteProDialogTitle">{t('notes.ws.proTitle')}</h2>
        </div>
        <p>{t(kind === 'folders' ? 'notes.ws.proFolders' : kind === 'photo' ? 'notes.block.proPhoto' : 'notes.ws.proUpload')}</p>
        <p>
          <SafeLink href="settings.html#credits">{t('notes.ws.planLink')}</SafeLink>
        </p>
        <div className={styles.dialogActs}>
          <button type="button" className="ghostBtn" onClick={onClose}>{t('notes.ws.close')}</button>
        </div>
      </div>
    </dialog>
  );
}
