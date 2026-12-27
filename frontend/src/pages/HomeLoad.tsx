import React, { useEffect, useRef, useState } from 'react';
import { NavIcon } from '../components/common/IconButton';
import { NoteUploadDialog } from '../components/notes/NoteUploadDialog';
import { SafeLink } from '../components/common/SafeLink';
import { auth, useAuth } from '../lib/auth';
import { apiClient, type NoteFolderDto } from '../lib/apiClient';
import { t } from '../lib/i18n.mts';
import { encodeBody } from '../lib/blockNoteBody.mts';
import { clipNoteTitle } from '../lib/noteWorkspace.mts';
import { thumb, videoIdFrom } from '../lib/security';
import { playlistUrlFrom } from '../lib/community.mts';
import styles from './HomePage.module.css';

export function useHomeLoad(session: ReturnType<typeof useAuth>, onPlaylist: (url: string) => void, phrase: string) {
  const [text, setText] = useState('');
  const [file, setFile] = useState<File>();
  const [folders, setFolders] = useState<NoteFolderDto[]>();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [uncertain, setUncertain] = useState<string>();
  const field = useRef<HTMLInputElement>(null);
  const uploaded = useRef<string>();
  const picker = useRef<HTMLInputElement>(null);
  const request = useRef<AbortController>();
  const pasteSeq = useRef(0);
  const uid = session.user?.id;
  const ownerGeneration = auth.getSessionGeneration();
  const video = !file && videoIdFrom(text.trim());
  const playlist = !file && playlistUrlFrom(text);
  const note = !file && !video && !playlist && !!text.trim();
  // 같은 내용을 두 번 만들지 않게 결과를 모르는 입력을 기억한다
  const entry = file ? JSON.stringify([text, file.name, file.size, file.lastModified]) : text;
  const unsure = Boolean(file || note) && uncertain === entry;
  useEffect(() => () => {
    request.current?.abort();
    pasteSeq.current++;
  }, []);
  useEffect(() => {
    const el = field.current;
    if (!el) return;
    const input = () => {
      pasteSeq.current++;
      setText(el.value);
      setMessage('');
    };
    el.addEventListener('input', input);
    return () => el.removeEventListener('input', input);
  }, []);

  const sameOwner = () => uid === auth.getUser()?.id && ownerGeneration === auth.getSessionGeneration();
  async function paste() {
    const seq = ++pasteSeq.current;
    const current = () => seq === pasteSeq.current && sameOwner();
    try {
      const value = await navigator.clipboard.readText();
      if (!current()) return;
      setText(value);
      setMessage('');
    } catch {
      if (!current()) return;
      setMessage(t('home.dcr.denied'));
    }
    field.current?.focus();
  }
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    pasteSeq.current++;
    if (request.current || folders || unsure) return;
    if (!file && !note) {
      if (!video && playlist) return onPlaylist(playlist);
      window.location.href = 'practice.html' + (video ? '?v=' + encodeURIComponent(video) : '');
      return;
    }
    if (!uid || !sameOwner()) return setMessage(t('home.playerLoginPrompt'));
    if (!session.me) return setMessage(t('home.loading'));
    if (file && text.trim() && session.me.limits?.noteFiles === false) return setMessage(t('home.dcr.attachPro'));
    const ctl = new AbortController();
    request.current = ctl;
    const live = () => !ctl.signal.aborted && sameOwner();
    setBusy(true);
    setMessage('');
    try {
      if (file) {
        const list = await apiClient.noteWorkspace.listNoteFolders(ctl.signal);
        if (live()) { uploaded.current = undefined; setFolders(list); }
      } else {
        const doc = await apiClient.noteWorkspace.createNoteDoc({
          kind: 'block', title: clipNoteTitle(text),
          body: { ...encodeBody([{ type: 'paragraph', text }]) },
        }, ctl.signal);
        if (live()) window.location.href = 'note.html?doc=' + encodeURIComponent(doc.id);
        return;
      }
    } catch (error) {
      if (!live()) return;
      const status = (error as { status?: number }).status;
      if (!file && (!status || status >= 500)) setUncertain(text);
      else setMessage((error as Error).message || t('notes.block.createFailed'));
    }
    request.current = undefined;
    setBusy(false);
  }
  const practice = !file && !note && (!playlist || !!video);
  const hint = file ? t('home.hint.file') : video ? t('home.hint.video') : playlist ? t('home.hint.list')
    : note ? t('home.hint.note') : t('home.hint.empty');
  const form = <form id="go" className={styles.load} onSubmit={submit} onKeyDown={e => {
    if (e.nativeEvent.isComposing || e.keyCode === 229) {
      if (e.key === 'Enter' || e.key === 'Escape') e.preventDefault();
      return;
    }
    if (e.key === 'Escape' && !folders) {
      pasteSeq.current++;
      (e.target as HTMLElement).blur();
    }
  }}>
    <div className={styles.entry}>
      <div className={styles.field} data-filled={text.length > 0 || undefined} data-dim={file ? true : undefined} data-align-group="homeEntry:center-y@1000">
        <span id="goPhrase" className={styles.phrase} aria-hidden="true"
          data-layout-ignore="G2: decorative prompt overlays its own transparent input">
          {file ? 'Add a line' : phrase}
          {(file || phrase) && <i/>}
        </span>
        <input id="goUrl" ref={field} value={text} disabled={busy} autoComplete="off"
          onChange={e => setText(e.target.value)} aria-label={t('home.dcr.input')} aria-describedby="goHelp"/>
      </div>
      <input type="file" hidden disabled={busy} ref={picker} onChange={e => {
        pasteSeq.current++;
        if (e.target.files?.[0]) setFile(e.target.files[0]);
        e.target.value = '';
        setMessage('');
      }}/>
      <button type="button" disabled={busy} aria-label={t('home.dcr.attach')} title={t('home.dcr.attach')}
        data-align-group="homeActions:center-y" onClick={() => picker.current?.click()}><NavIcon icon="attach" size={22}/></button>
      <button type="button" disabled={busy} aria-label={t('home.dcr.paste')} title={t('home.dcr.paste')}
        data-align-group="homeActions:center-y" onClick={paste}><NavIcon icon="paste" size={22}/></button>
      <button id={playlist && !video ? 'goImport' : 'goPlay'} disabled={busy || unsure} className={styles.start}
        data-align-group="homeActions:center-y; homeEntry:center-y@1000">
        <span>{file ? t('home.dcr.upload') : note ? t('home.dcr.save') : playlist && !video ? t('playlist.open') : t('home.dcr.practice')}</span>
        {practice && <NavIcon icon="go" size={20}/>}
      </button>
    </div>
    <div className={styles.helpRow}>
      <div id="goHelp" className={styles.help}>
        {unsure ? <SafeLink href="notes.html">{t('home.dcr.check')}</SafeLink> :
          message ? <p role="status" id="goMsg">{message} {!uid && <SafeLink href="settings.html#account">{t('home.linkGoLogin')}</SafeLink>}</p> : hint}
      </div>
      {file && <button type="button" disabled={busy} onClick={() => { pasteSeq.current++; setFile(undefined); setMessage(''); }}>
        {file.name} · {t('home.dcr.remove')}</button>}
      {video && <div id="goPick" className={styles.preview}>
        <img key={video} id="goThumb" width="72" height="40" onError={e => { e.currentTarget.hidden = true; }} src={thumb(video)} alt=""/>
        <SafeLink id="goNote" href={'notes.html?url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + video)}>{t('home.dcr.videoNote')}</SafeLink>
        {playlist && <button type="button" id="goImport" onClick={() => { pasteSeq.current++; onPlaylist(playlist); }}>{t('playlist.open')}</button>}
      </div>}
    </div>
  </form>;
  const dialog = folders && uid && file && <NoteUploadDialog uid={uid} me={session.me} folders={folders}
    folder="none" initialFile={file} memo={text.trim() ? text : undefined} onUnconfirmed={() => setUncertain(entry)} trigger={field.current} onClose={() => {
      setFolders(undefined);
      if (uploaded.current && sameOwner()) {
        setFile(undefined);
        window.location.href = 'note.html?doc=' + encodeURIComponent(uploaded.current);
      }
    }}
    onUploaded={doc => { if (doc.fileCount > 0) uploaded.current = doc.id; }}/>;
  return { form, dialog };
}
