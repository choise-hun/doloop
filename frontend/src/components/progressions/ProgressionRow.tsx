// CH-5 → UR-2: 진행 목록 카드 — 제목(노트 링크)·⋯(구간 반복·수정·삭제)·메타·코드·로마숫자·연습
import React, { useEffect, useRef, useState } from 'react';
import { t } from '../../lib/i18n.mts';
import { SafeLink } from '../common/SafeLink';
import type { ProgressionDto, ProgressionInput } from '../../lib/apiClient';
import {
  KIND_LABEL,
  ORIGIN_LABEL,
  chordLine,
  formFromDto,
  loopHref,
  playHref,
  romanLine,
} from './model.mts';
import { MoreMenu } from '../common/MoreMenu';
import { ProgressionEditor } from './ProgressionEditor';
import styles from './Progressions.module.css';

export interface ProgressionRowProps {
  p: ProgressionDto;
  seed?: boolean; // 비로그인 기본 시드: 수정·삭제 없음
  initiallyOpen?: boolean;
  onUpdate?: (id: string, patch: ProgressionInput) => Promise<void>;
  onRemove?: (id: string) => Promise<void>;
}

export function ProgressionRow({ p, seed, initiallyOpen, onUpdate, onRemove }: ProgressionRowProps): React.ReactElement {
  const [editing, setEditing] = useState(false);
  const [err, setErr] = useState('');
  const rowRef = useRef<HTMLLIElement>(null);

  // 주소로 지목한 진행(#p-<id>·?id=)은 펼침 대신 카드를 가운데로 보이고 표시한다
  useEffect(() => {
    if (initiallyOpen && rowRef.current) rowRef.current.scrollIntoView({ block: 'center' });
  }, [initiallyOpen]);

  const roman = romanLine(p);
  const loop = loopHref(p);
  const noteHref = p.noteId ? `note.html?id=${encodeURIComponent(p.noteId)}` : '';
  const meta = [p.part, p.key || t('prog.rowKeyUnknown'), ORIGIN_LABEL[p.origin] || p.origin, p.origin === 'ai' && p.evidence ? t('prog.rowAiEvidence', { evidence: p.evidence }) : '']
    .filter(Boolean)
    .join(' · ');
  const sub = p.artist || p.channel;

  const remove = async () => {
    if (!onRemove) return;
    const extra = p.noteId ? t('prog.rowDeleteExtra') : '';
    if (!window.confirm(t('prog.rowDeleteConfirm', { title: p.title, extra }))) return;
    setErr('');
    try {
      await onRemove(p.id);
    } catch (ex: any) {
      setErr((ex && ex.message) || t('prog.rowDeleteFailed'));
    }
  };

  // UR-2: 노트북 카드와 같은 형태(제목·⋯·메타·코드·연습). 펼침 창 없음, 제목·내용을 누르면 노트(있을 때)
  const menuItems = [
    loop ? { key: 'loop', label: t('prog.rowLoopSection'), href: loop } : null,
    !seed && onUpdate ? { key: 'edit', label: t('prog.rowBtnEdit'), onSelect: () => setEditing(true) } : null,
    !seed && onRemove ? { key: 'delete', label: t('prog.rowBtnDelete'), onSelect: () => void remove() } : null,
  ];

  return (
    <li ref={rowRef} className={styles.row} data-progression={p.id} data-kind={p.kind} id={`p-${p.id}`}
      data-target={initiallyOpen || undefined} data-linked={noteHref ? 'true' : undefined}>
      <p className={styles.rowChords}>{chordLine(p)}</p>
      <div className={styles.rowActs}>
        <SafeLink href={playHref(p)} data-act="play">{t('notes.dc.room')} →</SafeLink>
        {noteHref && <SafeLink href={noteHref} data-act="note">{t('notes.dc.source')}</SafeLink>}
        {menuItems.some(Boolean) && (
          <span className={styles.cardMenu}>
            <MoreMenu size={32} label={t('prog.rowMenu', { title: p.title })} items={menuItems} />
          </span>
        )}
      </div>
      <div className={styles.cardHead}>
        <h3 className={styles.rowTitle}>
          {noteHref ? <SafeLink href={noteHref} data-act="title">{p.title}</SafeLink> : p.title}
        </h3>
        <div className={styles.rowMeta}>
          <span className={styles.kindBadge}>{KIND_LABEL[p.kind]}</span>
          {sub && <span className={styles.rowSub}>{sub}</span>}
          <span>{meta}{seed ? t('prog.rowBadgeBasic') : ''}</span>
        </div>
      </div>
      {roman && <p className={styles.rowRoman}>{roman}</p>}
      {p.memo && <p className={styles.rowMemo}>{p.memo}</p>}

      {editing && onUpdate && (
        <div className={styles.detail} id={`pd-${p.id}`}>
          <ProgressionEditor
            idPrefix={`edit-${p.id.slice(0, 8)}`}
            initial={formFromDto(p)}
            original={p}
            submitLabel={t('prog.rowSaveEdit')}
            onCancel={() => setEditing(false)}
            onSubmit={async (patch) => {
              await onUpdate(p.id, patch);
              setEditing(false);
            }}
          />
        </div>
      )}
      {err && (
        <p className="msg err" role="alert">
          {err}
        </p>
      )}
    </li>
  );
}
