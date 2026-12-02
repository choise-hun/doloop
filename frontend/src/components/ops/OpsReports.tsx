// frontend/src/components/ops/OpsReports.tsx
// 운영 › 신고 처리 (M2-4c, 개발산출물/명세/WP_구현명세.md §4.2-2). 대기/처리됨/기각 탭, 대기 행에서 폴더 숨김·해제·처리·기각.
// 펼친 뒤(open)에만 조회한다. 늦게 온 응답은 seq ref로 버린다. 409(이미 처리한 신고)는 목록을 다시 부른다.
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { apiClient, type AdminReportDto, type AdminReportStatus } from '../../lib/apiClient';
import { REASON_MAX } from '../../lib/opsForm.mts';
import s from '../../pages/SettingsPage.module.css';
import o from './Ops.module.css';

const TABS: { status: AdminReportStatus; label: string }[] = [
  { status: 'open', label: '대기' },
  { status: 'resolved', label: '처리됨' },
  { status: 'dismissed', label: '기각' },
];

type Msg = { text: string; kind: '' | 'ok' | 'err' };
const NO_MSG: Msg = { text: '', kind: '' };

const KST_MS = 9 * 60 * 60 * 1000;
/** ISO → KST 'MM-DD' */
function kstDay(iso: string): string {
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + KST_MS).toISOString().slice(5, 10) : '';
}

const statusOf = (e: unknown): number | undefined =>
  e instanceof Error && 'status' in e ? (e as Error & { status?: number }).status : undefined;

interface Props {
  open: boolean;
  onForbidden: (error: unknown) => boolean;
}

export function OpsReports({ open, onForbidden }: Props): React.ReactElement {
  const [tab, setTab] = useState<AdminReportStatus>('open');
  const [lists, setLists] = useState<Partial<Record<AdminReportStatus, AdminReportDto[]>>>({});
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<Msg>(NO_MSG);
  const seq = useRef(0);

  const load = useCallback(
    async (status: AdminReportStatus, after?: Msg): Promise<void> => {
      const mine = ++seq.current;
      try {
        const rows = await apiClient.admin.listReports(status);
        if (mine !== seq.current) return;
        setLists((prev) => ({ ...prev, [status]: rows }));
        if (after) setMsg(after);
      } catch (e) {
        if (mine !== seq.current || onForbidden(e)) return;
        setMsg({ text: e instanceof Error && e.message ? e.message : '신고 목록을 불러오지 못했어요.', kind: 'err' });
      }
    },
    [onForbidden]
  );

  // 처리 후 대기 목록 재조회가 공용 seq를 쓰므로, 그 조회까지 끝난 뒤 선택한 미조회 탭을 불러온다.
  const loaded = lists[tab] !== undefined;
  useEffect(() => {
    if (open && !busy && !loaded) void load(tab);
  }, [open, busy, loaded, tab, load]);

  const why = reason.trim();
  const rows = lists[tab];

  // 지금 탭은 남겨 둔다(비우면 effect가 한 번 더 조회해 성공 문구가 담긴 응답을 seq로 버린다)
  const dropOtherTabs = (): void => setLists((prev) => ({ [tab]: prev[tab] }));

  /** 쓰기 공통: 성공하면 대기 목록을 다시 부르고 다른 탭은 다음에 열 때 새로 부른다 */
  const act = async (work: () => Promise<unknown>, ok: string, fallback: string): Promise<void> => {
    if (!why || busy) return;
    setBusy(true);
    setMsg(NO_MSG);
    try {
      await work();
      dropOtherTabs();
      await load(tab, { text: ok, kind: 'ok' });
    } catch (e) {
      if (onForbidden(e)) return;
      if (statusOf(e) === 409) {
        dropOtherTabs();
        await load(tab, { text: '이미 처리한 신고예요. 목록을 새로 불러왔어요.', kind: 'err' });
        return;
      }
      setMsg({ text: e instanceof Error && e.message ? e.message : fallback, kind: 'err' });
    } finally {
      setBusy(false);
    }
  };

  const toggleHidden = (r: AdminReportDto): Promise<void> =>
    act(
      () =>
        apiClient.admin.updateFolder(
          r.folderId,
          r.folderHidden ? { hidden: false, reason: why } : { hidden: true, hiddenReason: why, reason: why }
        ),
      r.folderHidden ? '✓ 폴더 숨김을 풀었어요' : '✓ 폴더를 숨겼어요',
      '폴더 숨김을 바꾸지 못했어요.'
    );

  const resolve = (r: AdminReportDto, status: 'resolved' | 'dismissed'): Promise<void> =>
    act(
      () => apiClient.admin.resolveReport(r.id, status, why),
      status === 'resolved' ? '✓ 처리했어요' : '✓ 기각했어요',
      '신고를 처리하지 못했어요.'
    );

  const openCount = lists.open ? lists.open.length : null;

  return (
    <div className={s.panel} id="opsReports">
      <h3>신고 처리</h3>
      <div className={o.segRow} role="tablist" aria-label="신고 상태">
        {TABS.map((x) => (
          <button
            key={x.status}
            className={`ghostBtn ${o.segBtn}`}
            type="button"
            role="tab"
            id={'opsReportTab-' + x.status}
            aria-selected={tab === x.status}
            onClick={() => {
              setTab(x.status);
              setMsg(NO_MSG);
            }}
          >
            {x.label}
            {x.status === 'open' && openCount !== null ? ' ' + openCount : ''}
          </button>
        ))}
      </div>
      {rows === undefined ? (
        <p className="hint" id="opsReportsLoading">
          불러오는 중…
        </p>
      ) : rows.length === 0 ? (
        <p className="hint" id="opsReportsEmpty">
          신고가 없어요.
        </p>
      ) : (
        <ul className={o.folderList} id="opsReportList" role="tabpanel" aria-labelledby={'opsReportTab-' + tab}>
          {rows.map((r) => (
            <li key={r.id} className={`opsReportRow ${o.folderRow} ${o.reportRow}`} data-report-id={r.id}>
              <div className={o.folderInfo}>
                <b>
                  {r.folderTitle || '(제목 없음)'}
                  {r.folderHidden ? <span className={`opsReportHidden ${o.tagBad}`}>숨김</span> : null}
                </b>
                <span>
                  by {r.ownerPublicName || '(공개 이름 없음)'} · {kstDay(r.createdAt)}
                  {r.resolvedAt ? ' → ' + kstDay(r.resolvedAt) : ''}
                </span>
                <span className="opsReportReason">
                  {r.reason}
                  {r.detail ? ' — ' + r.detail : ''}
                </span>
              </div>
              {tab === 'open' ? (
                <div className={o.rowActions}>
                  <button className="ghostBtn opsReportHide" type="button" disabled={busy || !why} onClick={() => void toggleHidden(r)}>
                    {r.folderHidden ? '숨김 해제' : '폴더 숨김'}
                  </button>
                  <button className="ghostBtn opsReportResolve" type="button" disabled={busy || !why} onClick={() => void resolve(r, 'resolved')}>
                    처리
                  </button>
                  <button className="ghostBtn opsReportDismiss" type="button" disabled={busy || !why} onClick={() => void resolve(r, 'dismissed')}>
                    기각
                  </button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {tab === 'open' ? (
        <label className={s.field}>
          <span className={s.lab}>사유 (감사 기록 · 숨김·처리·기각에 쓰여요)</span>
          <input
            className="inpField"
            id="opsReportReason"
            autoComplete="off"
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
      ) : null}
      <p className={`msg${msg.kind ? ' ' + msg.kind : ''}`} id="opsReportMsg" role="status">
        {msg.text}
      </p>
    </div>
  );
}

export default OpsReports;
