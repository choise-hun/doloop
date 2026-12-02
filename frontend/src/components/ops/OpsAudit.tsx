// frontend/src/components/ops/OpsAudit.tsx
// 운영 › 감사 기록 (M2-4c, 개발산출물/명세/WP_구현명세.md §4.2-3). 최근 50행, [더 보기] = limit 200, 사용자 관리에서 찾은 사용자만 필터.
// 행을 펼치면(<details>) before/after JSON. 펼친 뒤(open)에만 조회하고 늦게 온 응답은 seq ref로 버린다.
import React, { useEffect, useRef, useState } from 'react';
import { apiClient, type AdminAuditDto } from '../../lib/apiClient';
import s from '../../pages/SettingsPage.module.css';
import o from './Ops.module.css';

const BASE_LIMIT = 50;
const MAX_LIMIT = 200;
const KST_MS = 9 * 60 * 60 * 1000;

/** ISO → KST 'MM-DD HH:mm' */
function kstTime(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '';
  const t = new Date(ms + KST_MS).toISOString();
  return t.slice(5, 10) + ' ' + t.slice(11, 16);
}

const shortId = (id: string): string => id.slice(0, 8) + '…';

function json(v: unknown): string {
  return v === null || v === undefined ? '—' : JSON.stringify(v, null, 2);
}

interface Props {
  open: boolean;
  onForbidden: (error: unknown) => boolean;
  /** 사용자 관리에서 찾은 사용자(없으면 필터 숨김) */
  targetUser: { id: string; email: string } | null;
}

export function OpsAudit({ open, onForbidden, targetUser }: Props): React.ReactElement {
  const [rows, setRows] = useState<AdminAuditDto[] | null>(null);
  const [limit, setLimit] = useState(BASE_LIMIT);
  const [onlyUser, setOnlyUser] = useState(false);
  const [error, setError] = useState('');
  const seq = useRef(0);

  const filterId = onlyUser && targetUser ? targetUser.id : '';

  useEffect(() => {
    if (!open) return;
    const mine = ++seq.current;
    setError('');
    apiClient.admin
      .listAudit({ targetUserId: filterId || undefined, limit })
      .then((list) => {
        if (mine === seq.current) setRows(list);
      })
      .catch((e: unknown) => {
        if (mine !== seq.current || onForbidden(e)) return;
        setError(e instanceof Error && e.message ? e.message : '감사 기록을 불러오지 못했어요.');
      });
    return () => {
      // 접거나 조건이 바뀌면 진행 중 응답을 버린다(다음 조회가 seq를 올린다)
      if (mine === seq.current) seq.current++;
    };
  }, [open, filterId, limit, onForbidden]);

  const targetText = (r: AdminAuditDto): string => {
    if (r.targetUserId && targetUser && r.targetUserId === targetUser.id) return targetUser.email;
    if (r.targetUserId) return '사용자 ' + shortId(r.targetUserId);
    if (r.targetId) return '대상 ' + shortId(r.targetId);
    return '—';
  };

  return (
    <div className={s.panel} id="opsAudit">
      <h3>감사 기록</h3>
      {targetUser ? (
        <label className={s.checkRow}>
          <input type="checkbox" id="opsAuditOnlyUser" checked={onlyUser} onChange={(e) => setOnlyUser(e.target.checked)} />
          이 사용자만
        </label>
      ) : null}
      {rows === null ? (
        <p className="hint" id="opsAuditLoading">
          {error ? '' : '불러오는 중…'}
        </p>
      ) : rows.length === 0 ? (
        <p className="hint" id="opsAuditEmpty">
          기록이 없어요.
        </p>
      ) : (
        <ul className={o.auditList} id="opsAuditList">
          {rows.map((r) => (
            <li key={r.id} className="opsAuditRow" data-audit-id={r.id}>
              <details className={o.auditItem}>
                <summary className={o.auditSummary}>
                  <span className={o.auditTime}>{kstTime(r.createdAt)}</span>
                  <b className="opsAuditAction">{r.action}</b>
                  <span className="opsAuditTarget">{targetText(r)}</span>
                  <span className={`opsAuditReason ${o.auditReason}`}>{r.reason}</span>
                </summary>
                <div className={o.auditDiff}>
                  <div>
                    <span className={s.lab}>before</span>
                    <pre className={o.auditPre}>{json(r.before)}</pre>
                  </div>
                  <div>
                    <span className={s.lab}>after</span>
                    <pre className={o.auditPre}>{json(r.after)}</pre>
                  </div>
                </div>
              </details>
            </li>
          ))}
        </ul>
      )}
      {rows !== null && limit < MAX_LIMIT && rows.length >= BASE_LIMIT ? (
        <div className={s.row}>
          <button className="ghostBtn" type="button" id="opsAuditMore" onClick={() => setLimit(MAX_LIMIT)}>
            더 보기 (최대 {MAX_LIMIT}행)
          </button>
        </div>
      ) : null}
      {error ? (
        <p className="msg err" id="opsAuditMsg" role="status">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export default OpsAudit;
