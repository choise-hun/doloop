// M3-1a: 설정의 연습 일정 그룹과 기본 알림 편집 화면. 화면 계약 개발산출물/명세/화면계약_연습일정.md §4.1·§4.2
import React, { useEffect, useRef, useState } from 'react';
import { useBlocker, useLocation, useNavigate } from 'react-router-dom';
import { Capacitor } from '@capacitor/core';
import { AppShell } from '../layout/AppShell';
import { PageHeader, pageBackClass } from '../layout/PageHeader';
import { IconButton, NavIcon } from '../common/IconButton';
import { MoreMenu } from '../common/MoreMenu';
import { Sheet } from '../common/Sheet';
import controls from '../common/controls.module.css';
import { t, type I18nKey } from '../../lib/i18n.mts';
import { useNativeNavigationBlock } from '../../lib/nativeNavigation';
import { reminders, useReminders, type BasicReminder, type SaveResult, type Weekday } from '../../lib/reminders';
import styles from './PracticeSchedule.module.css';

const EDITOR = '/settings.html?schedule=reminder&id=basic';
/** 화면은 월요일부터, 저장은 플러그인 값(1=일요일)으로 한다 */
const DAYS: readonly (readonly [Weekday, I18nKey])[] = [
  [2, 'log.weekdayMon'], [3, 'log.weekdayTue'], [4, 'log.weekdayWed'], [5, 'log.weekdayThu'],
  [6, 'log.weekdayFri'], [7, 'log.weekdaySat'], [1, 'log.weekdaySun'],
];
const DEFAULT_REMINDER: BasicReminder = { v: 1, enabled: true, hour: 20, minute: 30, weekdays: [2, 4, 6] };

/** 편집에서 돌아온 뒤 목록이 한 번 알릴 말 */
let returnNotice: I18nKey | null = null;

const clock = (r: Pick<BasicReminder, 'hour' | 'minute'>) => `${String(r.hour).padStart(2, '0')}:${String(r.minute).padStart(2, '0')}`;
const dayNames = (weekdays: readonly Weekday[], separator: string) =>
  DAYS.filter(([day]) => weekdays.includes(day)).map(([, key]) => t(key)).join(separator);

export function isReminderScreen(params: URLSearchParams): boolean {
  return Capacitor.isNativePlatform() && params.get('schedule') === 'reminder' && params.get('id') === 'basic';
}

export function PracticeSchedule(): React.ReactElement {
  const { basic, readError, permission, channelBlocked, sync } = useReminders();
  const navigate = useNavigate();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<I18nKey | null>(null);
  const [notice, setNotice] = useState<I18nKey | null>(null);

  // 처음부터 글이 든 status는 읽어 주지 않으므로 그린 뒤에 넣는다(S-15)
  useEffect(() => {
    if (!returnNotice) return;
    setNotice(returnNotice);
    returnNotice = null;
  }, []);

  const act = async (work: () => Promise<unknown>, failed: I18nKey) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const result = await work() as SaveResult | undefined;
      if (result && !result.ok) setError(failed);
    } catch {
      setError(failed);
    } finally {
      setBusy(false);
    }
  };
  const open = (event: React.MouseEvent) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    // 돌아올 때 그룹이 펼쳐지고 누른 줄에 포커스가 가도록 지금 기록에 줄 주소를 남긴다
    window.history.replaceState(window.history.state, '', '#reminderBasic');
    navigate(EDITOR);
  };

  let status: { text: string; action: I18nKey; run: () => void } | null = null;
  const openSettings = () => void act(() => reminders.openSettings(), 'schedule.openSettingsFailed');
  if (basic?.enabled) {
    if (permission === 'denied') status = { text: t('schedule.off'), action: 'schedule.openSettings', run: openSettings };
    else if (permission === 'prompt') {
      status = { text: t('schedule.ask'), action: 'schedule.allow', run: () => void act(reminders.askPermission, 'schedule.saveFailed') };
    } else if (channelBlocked) status = { text: t('schedule.channelOff'), action: 'schedule.openSettings', run: openSettings };
  }
  if (!status && sync && !sync.ok) {
    status = {
      text: sync.registered < sync.expected
        ? t('schedule.partial', { expected: sync.expected, registered: sync.registered }) : t('schedule.cancelFailed'),
      action: 'schedule.retry', run: () => void act(reminders.retry, 'schedule.saveFailed'),
    };
  }

  return (
    <div className={styles.list} aria-busy={busy}>
      {readError && <p role="alert" className={styles.error}>{t('schedule.readError')}</p>}
      {basic ? (
        <div className={styles.item}>
          <a id="reminderBasic" className={styles.itemLink} href={EDITOR} onClick={open} data-align-group="reminderRow:center-y">
            <time className={styles.time}>{clock(basic)}</time>
            <span className={styles.itemSub}>{dayNames(basic.weekdays, t('schedule.dayListSep'))}<br />{t('schedule.home')}</span>
          </a>
          <button type="button" role="switch" id="reminderSwitch" className={styles.switch} aria-checked={basic.enabled} disabled={busy}
            aria-label={t('schedule.switch', { days: dayNames(basic.weekdays, ' '), time: clock(basic) })}
            data-align-group="reminderRow:center-y"
            onClick={() => void act(() => reminders.save({ ...basic, enabled: !basic.enabled }),
              basic.enabled ? 'schedule.cancelFailed' : 'schedule.saveFailed')}><i /></button>
        </div>
      ) : (
        <>
          <a id="reminderBasic" className={styles.create} href={EDITOR} onClick={open}>
            <NavIcon icon="add" size={18} />{t('schedule.create')}
          </a>
          <p>{t('schedule.opensHome')}</p>
        </>
      )}
      {status && (
        <div className={styles.status} id="reminderStatus">
          <p>{status.text}</p>
          <button type="button" className={styles.textBtn} disabled={busy} onClick={status.run}>{t(status.action)}</button>
        </div>
      )}
      {error && <p role="alert" className={styles.error}>{t(error)}</p>}
      <p role="status">{notice ? t(notice) : ''}</p>
    </div>
  );
}

export function ReminderEditor(): React.ReactElement {
  const { basic, permission } = useReminders();
  const navigate = useNavigate();
  const location = useLocation();
  const [initial] = useState(() => basic ?? DEFAULT_REMINDER);
  const [exists] = useState(() => Boolean(basic));
  const [time, setTime] = useState(() => clock(initial));
  const [weekdays, setWeekdays] = useState<Weekday[]>(initial.weekdays);
  const [busy, setBusy] = useState(false);
  const [invalid, setInvalid] = useState<'time' | 'days' | null>(null);
  const [error, setError] = useState('');
  const [asking, setAsking] = useState(false);
  const title = useRef<HTMLHeadingElement>(null);
  const timeInput = useRef<HTMLInputElement>(null);
  const firstDay = useRef<HTMLButtonElement>(null);
  const leaving = useRef(false);

  useEffect(() => {
    document.title = `${t('schedule.reminder')} · RE:DO`;
    title.current?.focus();
  }, []);

  const dirty = time !== clock(initial) || weekdays.join() !== initial.weekdays.join();
  const blocker = useBlocker(({ currentLocation, nextLocation }) => (dirty || busy) && !leaving.current
    && (currentLocation.pathname !== nextLocation.pathname || currentLocation.search !== nextLocation.search));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    // 저장·삭제 중에는 결과가 나올 때까지 머문다
    if (!busy && window.confirm(t('schedule.leave'))) {
      leaving.current = true;
      blocker.proceed();
    } else blocker.reset();
  }, [blocker, busy]);
  useNativeNavigationBlock(dirty || busy);
  useEffect(() => {
    if (!dirty) return;
    // 하단 탭처럼 문서를 옮기는 링크도 버릴지 확인한다
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (leaving.current) return;
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  const leave = (hash = 'practiceSchedule') => {
    if (location.key !== 'default') navigate(-1);
    else navigate(`/settings.html#${hash}`, { replace: true });
  };

  const commit = async (next: BasicReminder | null, done: I18nKey) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      const result = await reminders.save(next);
      if (result.ok) {
        leaving.current = true;
        returnNotice = done;
        leave('reminderBasic');
        return;
      }
      setError(result.reason === 'schedule' && result.registered < result.expected
        ? t('schedule.savePartial', { expected: result.expected, registered: result.registered })
        : t(next ? 'schedule.saveFailed' : 'schedule.cancelFailed'));
    } catch {
      setError(t(next ? 'schedule.saveFailed' : 'schedule.cancelFailed'));
    }
    setBusy(false);
  };

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    const match = /^(\d{2}):(\d{2})/.exec(time);
    if (!match) {
      setInvalid('time');
      timeInput.current?.focus();
      return;
    }
    if (!weekdays.length) {
      setInvalid('days');
      firstDay.current?.focus();
      return;
    }
    void commit({ v: 1, enabled: initial.enabled, hour: Number(match[1]), minute: Number(match[2]), weekdays }, 'schedule.saved');
  };
  const toggle = (day: Weekday) => {
    setInvalid(null);
    setWeekdays(now => now.includes(day) ? now.filter(item => item !== day) : [...now, day].sort((a, b) => a - b));
  };

  return (
    <AppShell variant="narrow" activeNav="settings" showThemeToggle={false}>
      <PageHeader title={t('schedule.reminder')} titleId="reminderTitle" titleRef={title} titleTabIndex={-1}
        titleAlignGroup="reminderHead:center-y"
        back={<IconButton id="reminderBack" className={pageBackClass} icon="back" label={t('schedule.back')} data-align-group="reminderHead:center-y" onClick={() => leave()} />}
        actions={exists && <MoreMenu id="reminderMore" label={t('schedule.more')} alignGroup="reminderHead:center-y" size={44}
          items={[{ key: 'delete', label: t('schedule.delete'), danger: true, disabled: busy, onSelect: () => setAsking(true) }]} />} />
      <form className={styles.form} noValidate onSubmit={submit}>
        <div className={styles.field} data-align-group="reminderForm:left,right">
          <div className={styles.timeRow}>
            <label htmlFor="reminderTime" className={styles.label} data-align-group="reminderTime:center-y">{t('schedule.time')}</label>
            <input ref={timeInput} id="reminderTime" type="time" required className={styles.timeInput} value={time} disabled={busy}
              data-align-group="reminderTime:center-y"
              aria-invalid={invalid === 'time'} aria-describedby={invalid === 'time' ? 'reminderTimeError' : 'reminderLate'}
              onChange={event => { setInvalid(null); setTime(event.target.value); }} />
          </div>
          {invalid === 'time' && <p id="reminderTimeError" role="alert" className={styles.error}>{t('schedule.needTime')}</p>}
          <p id="reminderLate" className={styles.hint}>{t('schedule.late')}</p>
        </div>
        <div className={styles.field} data-align-group="reminderForm:left,right">
          <span id="reminderDaysLabel" className={styles.label}>{t('schedule.days')}</span>
          <div className={styles.days} role="group" aria-labelledby="reminderDaysLabel" aria-describedby={invalid === 'days' ? 'reminderDaysError' : undefined}>
            {DAYS.map(([day, key], index) => (
              <button key={day} ref={index === 0 ? firstDay : undefined} type="button" className={styles.day} data-day={day}
                aria-pressed={weekdays.includes(day)} disabled={busy} data-align-group="reminderDays:height" onClick={() => toggle(day)}>{t(key)}</button>
            ))}
          </div>
          {invalid === 'days' && <p id="reminderDaysError" role="alert" className={styles.error}>{t('schedule.needDay')}</p>}
        </div>
        <div className={styles.field} data-align-group="reminderForm:left,right">
          <p className={styles.hint}>{t('schedule.opensHome')}</p>
          <details className={styles.preview}>
            <summary>{t('schedule.lockPreview')}</summary>
            <div className={styles.previewBody}><b>{t('schedule.noticeTitle')}</b><span>{t('schedule.noticeBody')}</span></div>
          </details>
        </div>
        {permission === 'prompt' && initial.enabled && <p id="reminderAsk" className={styles.hint}>{t('schedule.ask')}</p>}
        {error && <p id="reminderError" role="alert" className={styles.error}>{error}</p>}
        <div className={styles.foot}>
          <button type="button" id="reminderCancel" className={styles.cancel} disabled={busy} onClick={() => leave()}>{t('schedule.cancel')}</button>
          <button type="submit" id="reminderSave" className={styles.save} data-primary-cta="true" disabled={busy}>
            {t(busy ? 'schedule.saving' : 'schedule.save')}
          </button>
        </div>
      </form>
      {asking && (
        <Sheet id="reminderDelete" title={t('schedule.deleteAsk')} closeLabel={t('schedule.close')} onClose={() => setAsking(false)}
          footer={<button type="button" id="reminderDeleteOk" className={controls.danger}
            onClick={() => { setAsking(false); void commit(null, 'schedule.deleted'); }}>{t('schedule.delete')}</button>}>
          <p className={styles.hint}>{t('schedule.deleteDesc')}</p>
        </Sheet>
      )}
    </AppShell>
  );
}
