// frontend/src/components/ops/OpsPanel.tsx
// 설정 맨 아래 "운영 (owner 전용)" 접힘 섹션 (M2-4a 크리에이터 지정, M2-4b 큐레이션·이달의 곡 = OpsFolders.tsx, 개발산출물/진행_운영화면.md §2 O1~O4).
// M2-4c(WP-3, 개발산출물/명세/WP_구현명세.md §4): 사용자 관리(티어 override·크레딧·공개 이름) + 신고 처리(OpsReports) + 감사 기록(OpsAudit).
// 보일지는 /me role로 정하지만 권한 판정은 서버(/admin OwnerOnlyPlugin)다. 펼치기 전에는 /admin 요청을 보내지 않는다.
// 문구는 한국어 고정(O2 — owner 혼자 쓴다). L1-2a 하드코딩 한글 검사에서 components/ops/는 예외
import React, { useCallback, useRef, useState } from 'react';
import { apiClient, AdminTier, AdminUserDto } from '../../lib/apiClient';
import { AppSelect } from '../common/AppSelect';
import { tierLabel } from '../../lib/jobError.mts';
import { t } from '../../lib/i18n.mts';
import s from '../../pages/SettingsPage.module.css';
import o from './Ops.module.css';
import { OpsAudit } from './OpsAudit';
import { OpsFolders } from './OpsFolders';
import { OpsReports } from './OpsReports';
import { FORBIDDEN_TEXT, isOpsForbidden, OpsVerifiedChannels, useVerifiedChannels } from './OpsVerifiedChannels';

const BADGE_MAX = 20;
const BIO_MAX = 200;
const REASON_MAX = 200;

function defaultCreatorReason(wasCreator: boolean, isCreator: boolean): string {
  if (!isCreator) return wasCreator ? '크리에이터 해제' : '크리에이터 정보 변경';
  return wasCreator ? '크리에이터 정보 변경' : '크리에이터 지정';
}
const DEFAULT_REASONS = ['크리에이터 지정', '크리에이터 해제', '크리에이터 정보 변경'];

const TIER_NONE = 'none';
const TIER_OPTIONS = [
  { value: TIER_NONE, label: '해제' },
  { value: 'free', label: 'free' },
  { value: 'pro', label: 'pro' },
  { value: 'pro_plus', label: 'pro_plus' },
];
const KST_MS = 9 * 60 * 60 * 1000;

/** ISO 시각 → KST 날짜 'YYYY-MM-DD'(date 입력 값) */
function kstDate(iso: string | null): string {
  if (!iso) return '';
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? new Date(ms + KST_MS).toISOString().slice(0, 10) : '';
}

/** date 입력 'YYYY-MM-DD' → 그날 KST 23:59:59의 ISO(UTC) */
function kstEndOfDay(date: string): string {
  return new Date(date + 'T23:59:59+09:00').toISOString();
}

/** 크레딧 delta: 0이 아닌 정수만(음수 = 차감) */
function parseDelta(text: string): number | null {
  const v = text.trim();
  if (!/^-?\d+$/.test(v)) return null;
  const n = Number(v);
  return Number.isSafeInteger(n) && n !== 0 ? n : null;
}

function errText(e: any, fallback: string): string {
  return (e && e.message) || fallback;
}

export function OpsPanel(): React.ReactElement {
  const [open, setOpen] = useState(false);
  const [forbidden, setForbidden] = useState(false);

  // 크리에이터 지정
  const [email, setEmail] = useState('');
  const [searching, setSearching] = useState(false);
  const [searched, setSearched] = useState(false);
  const [target, setTarget] = useState<AdminUserDto | null>(null);
  const selectedUserIdRef = useRef<string | null>(null);
  const [isCreator, setIsCreator] = useState(false);
  const [badge, setBadge] = useState('');
  const [bio, setBio] = useState('');
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: '' | 'ok' | 'err' }>({ text: '', kind: '' });
  // M2-4c 티어 override·크레딧
  const [tierSel, setTierSel] = useState(TIER_NONE);
  const [tierUntil, setTierUntil] = useState('');
  const [creditDelta, setCreditDelta] = useState('');
  const [creditBucket, setCreditBucket] = useState<'purchased' | 'monthly'>('purchased');

  // /admin 403 = 역할이 바뀐 경우 → 폼을 숨기고 안내 한 줄(폴더 편집 OpsFolders도 같은 판정을 쓴다)
  const isForbidden = useCallback((e: unknown): boolean => {
    if (isOpsForbidden(e)) {
      setForbidden(true);
      return true;
    }
    return false;
  }, []);
  const channelCatalog = useVerifiedChannels(open && !forbidden, isForbidden);
  const handleError = (e: any, fallback: string): void => {
    if (isForbidden(e)) return;
    setMsg({ text: errText(e, fallback), kind: 'err' });
  };

  const pickUser = (u: AdminUserDto | null): void => {
    selectedUserIdRef.current = u?.id ?? null;
    setTarget(u);
    setIsCreator(u ? u.isCreator : false);
    setBadge(u && u.creatorBadge ? u.creatorBadge : '');
    setBio(u ? u.creatorBio || '' : '');
    setReason(u ? defaultCreatorReason(u.isCreator, true) : '');
    syncTier(u);
    setCreditDelta('');
    setCreditBucket('purchased');
  };

  const syncTier = (u: AdminUserDto | null): void => {
    setTierSel(u && u.tierOverride ? u.tierOverride : TIER_NONE);
    setTierUntil(u ? kstDate(u.tierOverrideUntil) : '');
  };

  // 크리에이터 기본 사유가 남은 채 다른 항목을 고치면 사유를 비워 새로 적게 한다(감사 기록에 엉뚱한 사유가 남지 않게)
  const clearCreatorReason = (): void => {
    if (DEFAULT_REASONS.includes(reason.trim())) setReason('');
  };

  /** 사용자 관리 쓰기 공통: 사유·중복 확인 → 실행 → 성공 문구 */
  const runWrite = async (work: (who: AdminUserDto, why: string) => Promise<string>, fallback: string): Promise<void> => {
    const why = reason.trim();
    if (!target || !why || saving) return;
    setSaving(true);
    setMsg({ text: '', kind: '' });
    try {
      setMsg({ text: await work(target, why), kind: 'ok' });
    } catch (e: any) {
      handleError(e, fallback);
    } finally {
      setSaving(false);
    }
  };

  const saveTier = (): Promise<void> =>
    runWrite(async (who, why) => {
      const tier = tierSel === TIER_NONE ? null : (tierSel as AdminTier);
      const updated = await apiClient.admin.setTierOverride(who.id, {
        tier,
        until: tier && tierUntil ? kstEndOfDay(tierUntil) : null,
        reason: why,
      });
      if (selectedUserIdRef.current === who.id) {
        setTarget(updated);
        syncTier(updated);
      }
      return tier ? '✓ 티어 override를 저장했어요' : '✓ 티어 override를 해제했어요';
    }, '티어를 저장하지 못했어요.');

  const delta = parseDelta(creditDelta);
  const saveCredits = (): Promise<void> =>
    runWrite(async (who, why) => {
      if (delta === null) throw new Error('0이 아닌 정수를 넣어 주세요.');
      const res = await apiClient.admin.adjustCredits(who.id, { delta, bucket: creditBucket, reason: why });
      setTarget((prev) => (prev && prev.id === who.id ? { ...prev, credits: res.credits } : prev));
      setCreditDelta('');
      return '✓ 크레딧을 ' + (delta > 0 ? '지급' : '차감') + '했어요';
    }, '크레딧을 바꾸지 못했어요.');

  const resetPublicName = (): Promise<void> => {
    if (!target || !reason.trim() || saving) return Promise.resolve();
    if (!window.confirm(target.email + '의 공개 이름을 초기화할까요?\n사유: ' + reason.trim())) return Promise.resolve();
    return runWrite(async (who, why) => {
      await apiClient.admin.resetPublicName(who.id, why);
      return '✓ 공개 이름을 초기화했어요';
    }, '공개 이름을 초기화하지 못했어요.');
  };

  const search = async (): Promise<void> => {
    const q = email.trim();
    if (!q || searching) return;
    setSearching(true);
    setMsg({ text: '', kind: '' });
    try {
      const users = await apiClient.admin.findUsers(q);
      pickUser(users[0] || null);
      setSearched(true);
    } catch (e: any) {
      handleError(e, '계정을 찾지 못했어요.');
    } finally {
      setSearching(false);
    }
  };

  const toggleCreator = (next: boolean): void => {
    setIsCreator(next);
    if (target && DEFAULT_REASONS.includes(reason.trim())) setReason(defaultCreatorReason(target.isCreator, next));
  };

  const save = async (): Promise<void> => {
    if (!target || !reason.trim() || saving) return;
    setSaving(true);
    setMsg({ text: '', kind: '' });
    try {
      const badgeText = badge.trim();
      const updated = await apiClient.admin.setCreator(target.id, {
        isCreator,
        creatorBadge: badgeText ? badgeText : null,
        creatorBio: bio.trim(),
        reason: reason.trim(),
      });
      setTarget(updated);
      setMsg({ text: '✓ 저장했어요', kind: 'ok' });
    } catch (e: any) {
      handleError(e, '저장하지 못했어요.');
    } finally {
      setSaving(false);
    }
  };

  const creatorText = (u: AdminUserDto): string =>
    u.isCreator ? '크리에이터' + (u.creatorBadge ? ' · ' + u.creatorBadge : '') : '일반';
  const tierText = (u: AdminUserDto): string => {
    const override = u.tierOverride
      ? ' · override ' + tierLabel(u.tierOverride) + (u.tierOverrideUntil ? ' ~' + kstDate(u.tierOverrideUntil) : '')
      : '';
    return 'tier ' + tierLabel(u.tier) + ' (billing ' + tierLabel(u.billingTier) + override + ')';
  };
  const noReason = !reason.trim();

  return (
    <section className={`set-sec ${s.setSec} ${s.serviceSection}`} data-align-group="col: left; secs: right" id="ops" aria-labelledby="hOps">
      <details className={`${s.advanced} ${s.serviceDisclosure}`} id="opsDetails" data-setting-disclosure="operations" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
        <summary className={s.serviceSummary} data-align-group="operationsDisclosure: left,right" id="hOps"><strong className={s.sumTitle}>{t('settings.groups.operations')}</strong></summary>
        <div className={`${s.advBody} ${s.serviceBody}`} data-align-group="operationsDisclosure: left,right">
          <p className="hint">모든 변경은 사유와 함께 감사 기록에 남아요.</p>
          {forbidden ? (
            <p className="msg err" id="opsForbidden" role="status">
              {FORBIDDEN_TEXT}
            </p>
          ) : (
            <>
              <div className={s.panel} id="opsCreator">
                <h3>사용자 관리</h3>
                <form
                  className={s.field}
                  data-align-group="opsForm: left"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void search();
                  }}
                >
                  <label className={s.lab} htmlFor="opsEmail">
                    가입 이메일
                  </label>
                  <div className={o.searchRow}>
                    <input
                      className="inpField"
                      id="opsEmail"
                      type="email"
                      autoComplete="off"
                      maxLength={320}
                      placeholder="name@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                    />
                    <button className="ghostBtn" type="submit" id="opsSearch" disabled={searching || !email.trim()}>
                      찾기
                    </button>
                  </div>
                </form>

                {searched && !target ? (
                  <p className="hint" id="opsNoUser">
                    그 이메일로 가입한 계정이 없어요.
                  </p>
                ) : null}

                {target ? (
                  <div className={o.userBox} id="opsCreatorForm">
                    <p className={o.userInfo} id="opsUserInfo">
                      <b>{target.displayName || '(이름 없음)'}</b>
                      <span>
                        {target.email} · {tierText(target)} · 지금 {creatorText(target)}
                      </span>
                      <span id="opsUserCredits">
                        크레딧 구매 {target.credits.purchased} / 월 {target.credits.monthly}
                      </span>
                    </p>
                    <h4 className={o.h4}>크리에이터</h4>
                    <label className={s.checkRow}>
                      <input type="checkbox" id="opsIsCreator" checked={isCreator} onChange={(e) => toggleCreator(e.target.checked)} />
                      크리에이터로 지정
                    </label>
                    <label className={s.field} data-align-group="opsForm: left">
                      <span className={s.lab}>배지 ({BADGE_MAX}자까지, 비우면 지워요)</span>
                      <input
                        className="inpField"
                        id="opsBadge"
                        autoComplete="off"
                        maxLength={BADGE_MAX}
                        placeholder="예: 재즈 기타"
                        value={badge}
                        onChange={(e) => setBadge(e.target.value)}
                      />
                    </label>
                    <label className={s.field} data-align-group="opsForm: left">
                      <span className={s.lab}>소개 ({BIO_MAX}자까지)</span>
                      <textarea className="inpField" id="opsBio" maxLength={BIO_MAX} value={bio} onChange={(e) => setBio(e.target.value)} />
                    </label>
                    <div className={s.row}>
                      <button
                        className="pillBtn"
                        type="button"
                        id="opsCreatorSave"
                        disabled={saving || noReason}
                        onClick={() => void save()}
                      >
                        저장
                      </button>
                    </div>

                    <h4 className={o.h4}>티어 override</h4>
                    <div className={o.inlineForm} id="opsTierForm">
                      <label className={s.field}>
                        <span className={s.lab} id="opsTierSel-lab">티어</span>
                        <AppSelect
                          id="opsTierSel"
                          value={tierSel}
                          ariaLabelledBy="opsTierSel-lab"
                          options={TIER_OPTIONS}
                          onChange={(v) => {
                            setTierSel(v);
                            clearCreatorReason();
                          }}
                        />
                      </label>
                      <label className={s.field}>
                        <span className={s.lab}>만료일 (비우면 무기한)</span>
                        <input
                          className="inpField"
                          id="opsTierUntil"
                          type="date"
                          value={tierUntil}
                          disabled={tierSel === TIER_NONE}
                          onChange={(e) => {
                            setTierUntil(e.target.value);
                            clearCreatorReason();
                          }}
                        />
                      </label>
                      <button className="ghostBtn" type="button" id="opsTierSave" disabled={saving || noReason} onClick={() => void saveTier()}>
                        티어 저장
                      </button>
                    </div>

                    <h4 className={o.h4}>크레딧</h4>
                    <div className={o.inlineForm} id="opsCreditForm">
                      <label className={s.field}>
                        <span className={s.lab}>지급(+)·차감(−)</span>
                        <input
                          className="inpField"
                          id="opsCreditDelta"
                          type="number"
                          step={1}
                          inputMode="numeric"
                          autoComplete="off"
                          placeholder="예: 5 또는 -3"
                          value={creditDelta}
                          onChange={(e) => {
                            setCreditDelta(e.target.value);
                            clearCreatorReason();
                          }}
                        />
                      </label>
                      <label className={s.field}>
                        <span className={s.lab} id="opsCreditBucket-lab">구분</span>
                        <AppSelect
                          id="opsCreditBucket"
                          value={creditBucket}
                          ariaLabelledBy="opsCreditBucket-lab"
                          options={[
                            { value: 'purchased', label: '구매분 (소멸 없음)' },
                            { value: 'monthly', label: '월 지급분' },
                          ]}
                          onChange={(v) => {
                            setCreditBucket(v as 'purchased' | 'monthly');
                            clearCreatorReason();
                          }}
                        />
                      </label>
                      <button
                        className="ghostBtn"
                        type="button"
                        id="opsCreditSave"
                        disabled={saving || noReason || delta === null}
                        onClick={() => void saveCredits()}
                      >
                        크레딧 반영
                      </button>
                    </div>
                    {creditDelta.trim() && delta === null ? (
                      <p className="hint" id="opsCreditHint">
                        0이 아닌 정수만 넣을 수 있어요.
                      </p>
                    ) : null}

                    <h4 className={o.h4}>공개 이름</h4>
                    <div className={s.row}>
                      <button
                        className="ghostBtn"
                        type="button"
                        id="opsPublicNameReset"
                        disabled={saving || noReason}
                        onClick={() => void resetPublicName()}
                      >
                        공개 이름 초기화
                      </button>
                    </div>

                    <label className={s.field} data-align-group="opsForm: left">
                      <span className={s.lab}>사유 (감사 기록 · 위 모든 저장에 쓰여요)</span>
                      <input
                        className="inpField"
                        id="opsReason"
                        autoComplete="off"
                        maxLength={REASON_MAX}
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                      />
                    </label>
                  </div>
                ) : null}

                <p className={`msg${msg.kind ? ' ' + msg.kind : ''}`} id="opsMsg" role="status">
                  {msg.text}
                </p>
              </div>
              <OpsReports open={open} onForbidden={isForbidden} />
              <OpsAudit open={open} onForbidden={isForbidden} targetUser={target ? { id: target.id, email: target.email } : null} />
              <OpsVerifiedChannels open={open} onForbidden={isForbidden} catalog={channelCatalog} />
              <OpsFolders open={open} onForbidden={isForbidden} sharedChannels={channelCatalog.channels} />
            </>
          )}
        </div>
      </details>
    </section>
  );
}

export default OpsPanel;
