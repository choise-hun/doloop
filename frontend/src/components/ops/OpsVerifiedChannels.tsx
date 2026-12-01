import React, { useEffect, useState } from 'react';
import { apiClient, type VerifiedChannelDto } from '../../lib/apiClient';
import { auth } from '../../lib/auth';
import { defaultChannelReason, REASON_MAX } from '../../lib/opsForm.mts';
import s from '../../pages/SettingsPage.module.css';
import o from './Ops.module.css';

export const FORBIDDEN_TEXT = 'owner 권한이 없어요. 계정 역할이 바뀌었으면 다시 로그인해 주세요.';
export const isOpsForbidden = (error: unknown): boolean =>
  error instanceof Error && 'status' in error && error.status === 403;

export function useVerifiedChannels(active: boolean, onForbidden: (error: unknown) => boolean) {
  const [channels, setChannels] = useState<VerifiedChannelDto[] | null>(null);
  const [error, setError] = useState('');
  const loaded = channels !== null;

  useEffect(() => {
    if (!active || loaded) return;
    const controller = new AbortController();
    setError('');
    apiClient.admin.listVerifiedChannels(controller.signal).then(list => {
      if (!controller.signal.aborted) setChannels(list);
    }).catch((error: unknown) => {
      if (controller.signal.aborted || onForbidden(error)) return;
      setError(error instanceof Error ? error.message : '검증 채널을 불러오지 못했어요.');
    });
    return () => controller.abort();
  }, [active, loaded, onForbidden]);

  return { channels, setChannels, error };
}

interface Props {
  open: boolean;
  onForbidden: (error: unknown) => boolean;
  catalog: ReturnType<typeof useVerifiedChannels>;
}

export function OpsVerifiedChannels({ open, onForbidden, catalog }: Props): React.ReactElement {
  const { channels, setChannels, error } = catalog;
  const [url, setUrl] = useState('');
  const [label, setLabel] = useState('');
  const [reason, setReason] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; kind: 'ok' | 'err' } | null>(null);
  const canEdit = open && !busy && channels !== null;
  const shownReason = reason ?? (url.trim() ? defaultChannelReason('create', label.trim() || url) : '');

  async function change(run: (isCurrent: () => boolean) => Promise<void>, success: string) {
    const generation = auth.getSessionGeneration();
    const isCurrent = () => auth.getSessionGeneration() === generation;
    setBusy(true);
    setMessage(null);
    try {
      await run(isCurrent);
      if (isCurrent()) setMessage({ text: success, kind: 'ok' });
    } catch (error: unknown) {
      if (isCurrent() && !onForbidden(error)) {
        setMessage({ text: error instanceof Error ? error.message : '검증 채널을 변경하지 못했어요.', kind: 'err' });
      }
    } finally {
      if (isCurrent()) setBusy(false);
    }
  }

  function add(event: React.FormEvent) {
    event.preventDefault();
    if (!canEdit || !url.trim() || !shownReason.trim()) return;
    const input = { url: url.trim(), label: label.trim() || undefined, reason: shownReason.trim() };
    void change(async isCurrent => {
      const added = await apiClient.admin.createVerifiedChannel(input);
      if (!isCurrent()) return;
      setChannels(list => [...(list ?? []).filter(channel => channel.id !== added.id), added]);
      setUrl('');
      setLabel('');
      setReason(null);
    }, '검증 채널을 추가했어요.');
  }

  function remove(channel: VerifiedChannelDto) {
    if (!canEdit || !window.confirm(`'${channel.title}' 검증 채널을 삭제할까요?`)) return;
    void change(async isCurrent => {
      const result = await apiClient.admin.deleteVerifiedChannel(channel.id, defaultChannelReason('delete', channel.title));
      if (!result.deleted) throw new Error('검증 채널을 삭제하지 못했어요.');
      if (isCurrent()) setChannels(list => list?.filter(item => item.id !== channel.id) ?? null);
    }, '검증 채널을 삭제했어요.');
  }

  return (
    <div className={s.panel} id="opsVerifiedChannels" tabIndex={-1}>
      <div className={o.wrapRow}>
        <h3>검증 채널 관리</h3>
        <a className="ghostBtn" id="opsToCommunityOps" href="community.html#ops">운영자 등록으로 →</a>
      </div>
      <form className={o.group} onSubmit={add} data-align-group="opsForm:left">
        <div className={o.channelAddRow}>
          <label className={s.field}>
            <span className={s.lab}>채널 URL 또는 핸들</span>
            <input id="opsChUrl" className="inpField" maxLength={500} placeholder="https://www.youtube.com/@…" value={url}
              disabled={busy} onChange={event => setUrl(event.target.value)} />
          </label>
          <label className={s.field}>
            <span className={s.lab}>표시 이름 (선택)</span>
            <input id="opsChLabel" className="inpField" maxLength={200} value={label}
              disabled={busy} onChange={event => setLabel(event.target.value)} />
          </label>
          <button id="opsChAdd" className={`ghostBtn ${o.primaryBtn}`} type="submit" data-align-group="opsBtns:height"
            disabled={!canEdit || !url.trim() || !shownReason.trim()}>
            검증 채널 추가
          </button>
        </div>
        <label className={s.field} data-align-group="opsForm:left">
          <span className={s.lab}>사유 (감사 기록)</span>
          <input id="opsChReason" className="inpField" maxLength={REASON_MAX} value={shownReason}
            disabled={busy} onChange={event => setReason(event.target.value)} />
        </label>
      </form>
      <ul id="opsChList" className={o.folderList}>
        {channels?.map(channel => (
          <li key={channel.id} className={`opsChRow ${o.folderRow}`} data-channel-id={channel.channelId}>
            <div className={o.folderInfo}>
              <b>{channel.title}</b>
              <span>{channel.channelUrl}</span>
            </div>
            <button type="button" className="ghostBtn opsChDelete" disabled={!canEdit} onClick={() => remove(channel)}
              aria-label={`${channel.title} 삭제`}>삭제</button>
          </li>
        ))}
      </ul>
      {channels?.length === 0 && <p className="hint">등록된 검증 채널이 없어요.</p>}
      <p id="opsChMsg" className={`msg ${message?.kind ?? (error ? 'err' : '')}`} role="status">
        {message?.text ?? (error || (open && channels === null ? '검증 채널을 불러오는 중…' : ''))}
      </p>
    </div>
  );
}
