// M3-1a: 기기 로컬 연습 알림. 저장된 설정을 기준으로 OS 예약을 맞춘다(명세 개발산출물/명세/M3-1_구현명세.md §6).
// 플러그인의 성공 응답은 믿지 않고 getPending으로 확인한다(§2.1 L1). 모든 작업은 한 줄로 실행한다.
import { useSyncExternalStore } from 'react';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { onLangChange, t } from './i18n.mts';

export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7; // 1=일요일(플러그인 값)
export interface ReminderTime { hour: number; minute: number; weekdays: Weekday[] }
export interface BasicReminder extends ReminderTime { v: 1; enabled: boolean }

export const REMINDER_CHANNEL = 'practice-reminder';
const BASIC_KEY = 'ulp:reminder:basic';
const TZ_KEY = 'ulp:reminder:tz';
/** 이 WebView 세션에서 전부 다시 등록했는지. 문서 이동마다 되풀이하지 않는다 */
const BOOT_KEY = 'ulp:reminder:boot';
const ID_MIN = 31000; // 31000 + slot × 10 + weekday, 기본 알림은 slot 0
const ID_MAX = 31099;
const CONFIRM_TRIES = 3;
const CONFIRM_WAIT_MS = 200;

const intIn = (value: unknown, min: number, max: number): value is number =>
  Number.isInteger(value) && (value as number) >= min && (value as number) <= max;

/** 저장된 글을 모든 필드까지 검증한다. 하나라도 틀리면 null */
export function parseBasicReminder(text: string): BasicReminder | null {
  let value: Partial<BasicReminder> | null;
  try { value = JSON.parse(text) as Partial<BasicReminder> | null; } catch { return null; }
  if (!value || typeof value !== 'object' || value.v !== 1 || typeof value.enabled !== 'boolean') return null;
  if (!intIn(value.hour, 0, 23) || !intIn(value.minute, 0, 59)) return null;
  const days = value.weekdays;
  if (!Array.isArray(days) || !days.length || !days.every((day, i) => intIn(day, 1, 7) && (i === 0 || day > days[i - 1]))) return null;
  return { v: 1, enabled: value.enabled, hour: value.hour, minute: value.minute, weekdays: [...days] };
}

type Extra = { src?: unknown; kind?: unknown; rid?: unknown; fp?: unknown };
type Notice = { id: number; extra?: Extra };
export interface ReminderNotification extends Notice {
  title: string;
  body: string;
  schedule: { on: { weekday: number; hour: number; minute: number; second: number }; allowWhileIdle: boolean };
  isExactNotification: boolean;
  foreground: boolean;
  channelId: string;
  smallIcon: string;
}
export type ReminderText = { title: string; body: string; channel: string };

function fingerprint(source: string): string {
  let hash = 5381;
  for (let i = 0; i < source.length; i++) hash = ((hash * 33) ^ source.charCodeAt(i)) >>> 0;
  return hash.toString(16);
}

/** 있어야 할 예약. 잠금 화면과 숨은 데이터에 곡·계정 정보를 넣지 않는다(D3) */
export function basicNotifications(reminder: BasicReminder | null, text: ReminderText): ReminderNotification[] {
  if (!reminder?.enabled) return [];
  const { hour, minute, weekdays } = reminder;
  const fp = fingerprint([hour, minute, weekdays.join(','), text.title, text.body].join('|'));
  return weekdays.map(weekday => ({
    id: ID_MIN + weekday,
    title: text.title,
    body: text.body,
    schedule: { on: { weekday, hour, minute, second: 0 }, allowWhileIdle: true },
    isExactNotification: false,
    foreground: false,
    channelId: REMINDER_CHANNEL,
    smallIcon: 'ic_stat_redo',
    extra: { src: 'reminder', kind: 'basic', rid: 'basic', fp },
  }));
}

export type ReminderPermission = 'unknown' | 'granted' | 'prompt' | 'denied';
export interface ReminderState {
  basic: BasicReminder | null;
  /** 저장된 값이 깨졌거나 저장소를 읽지 못했다 */
  readError: boolean;
  permission: ReminderPermission;
  /** Android에서 연습 알림 채널만 꺼져 있다 */
  channelBlocked: boolean;
  /** 마지막으로 맞춘 결과. 권한이 없으면 null */
  sync: { ok: boolean; expected: number; registered: number } | null;
}
export type SaveResult = { ok: true } | { ok: false; reason: 'storage' | 'schedule'; expected: number; registered: number };

type Listener = { remove: () => Promise<void> };
type Ids = { notifications: { id: number }[] };
export interface ReminderPorts {
  platform: 'ios' | 'android' | 'web';
  plugin: {
    checkPermissions(): Promise<{ display: string }>;
    requestPermissions(): Promise<{ display: string }>;
    areEnabled(): Promise<{ value: boolean }>;
    getPending(): Promise<{ notifications: Notice[] }>;
    schedule(options: { notifications: ReminderNotification[] }): Promise<unknown>;
    cancel(options: Ids): Promise<void>;
    removeDeliveredNotificationsById(options: { ids: number[] }): Promise<void>;
    createChannel(channel: { id: string; name: string; importance: 3 }): Promise<void>;
    listChannels(): Promise<{ channels: { id: string; importance?: number }[] }>;
  };
  settings: { openSettings(options: { channelId?: string }): Promise<void> };
  app: { addListener(name: 'appStateChange', fn: (state: { isActive: boolean }) => void): Promise<Listener> };
  storage: () => Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  session: () => Pick<Storage, 'getItem' | 'setItem'>;
  timeZone: () => string;
  text: () => ReminderText;
  onTextChange: (fn: () => void) => unknown;
  wait: (ms: number) => Promise<void>;
}

export function createReminders(ports: ReminderPorts) {
  const android = ports.platform === 'android';
  let state: ReminderState = { basic: null, readError: false, permission: 'unknown', channelBlocked: false, sync: null };
  const listeners = new Set<() => void>();
  let chain: Promise<unknown> = Promise.resolve();
  let started = false;

  function patch(next: Partial<ReminderState>) {
    state = { ...state, ...next };
    listeners.forEach(listener => listener());
  }
  function run<T>(job: () => Promise<T>): Promise<T> {
    const result = chain.then(job);
    chain = result.catch(() => undefined);
    return result;
  }

  /** undefined = 저장소를 읽을 수 없음. 이때는 있는 예약을 건드리지 않는다 */
  function readRaw(): string | null | undefined {
    try { return ports.storage().getItem(BASIC_KEY); } catch { return undefined; }
  }
  function load(): BasicReminder | null | undefined {
    const text = readRaw();
    const basic = text ? parseBasicReminder(text) : null;
    patch({ basic, readError: text === undefined || Boolean(text && !basic) });
    return text === undefined ? undefined : basic;
  }
  function writeRaw(text: string | null): boolean {
    try {
      if (text === null) ports.storage().removeItem(BASIC_KEY); else ports.storage().setItem(BASIC_KEY, text);
    } catch { /* 아래에서 실제 값으로 확인 */ }
    return readRaw() === text;
  }

  async function readPermission(ask = false): Promise<ReminderPermission> {
    try {
      let { display } = await ports.plugin.checkPermissions();
      if (ask && display === 'prompt') ({ display } = await ports.plugin.requestPermissions());
      if (display === 'granted') return !android || (await ports.plugin.areEnabled()).value ? 'granted' : 'denied';
      return display === 'prompt' ? 'prompt' : 'denied';
    } catch {
      return 'unknown';
    }
  }

  async function pendingOurs(): Promise<Notice[]> {
    const { notifications } = await ports.plugin.getPending();
    return notifications.filter(item => item.id >= ID_MIN && item.id <= ID_MAX);
  }
  /** 예약 목록이 기대와 맞을 때까지 다시 읽는다. 첫 읽기 + 최대 3회 */
  async function pendingUntil(done: (items: Notice[]) => boolean): Promise<Notice[]> {
    let items = await pendingOurs();
    for (let i = 0; i < CONFIRM_TRIES && !done(items); i++) {
      await ports.wait(CONFIRM_WAIT_MS);
      items = await pendingOurs();
    }
    return items;
  }

  /** 저장된 설정과 OS 예약을 맞춘다. 끄기·삭제는 취소를 확인해야 성공이다 */
  async function sync(force: boolean): Promise<{ ok: boolean; expected: number; registered: number }> {
    const basic = load();
    const permission = await readPermission();
    const text = ports.text();
    const want = basic ? basicNotifications(basic, text) : [];
    const matches = (items: Notice[], item: ReminderNotification) =>
      items.some(other => other.id === item.id && other.extra?.fp === item.extra?.fp);
    const count = (items: Notice[]) => want.filter(item => matches(items, item)).length;
    let result = { ok: false, expected: want.length, registered: 0 };
    let channelBlocked = false;
    if (basic !== undefined) {
      try {
        let items = await pendingOurs();
        const isStale = (item: Notice) => !want.some(other => other.id === item.id);
        const stale = items.filter(isStale).map(({ id }) => ({ id }));
        if (stale.length) {
          // 취소 → 표시 중 알림 제거 순서여야 Android 저장 목록에서도 지워진다
          await ports.plugin.cancel({ notifications: stale });
          await ports.plugin.removeDeliveredNotificationsById({ ids: stale.map(({ id }) => id) });
          items = await pendingUntil(list => !list.some(isStale));
        }
        const cleared = !items.some(isStale);
        // 권한이 없을 때 schedule을 부르면 플러그인이 스스로 권한 창을 띄운다(L3)
        if (permission === 'granted' && want.length) {
          if (android) {
            await ports.plugin.createChannel({ id: REMINDER_CHANNEL, name: text.channel, importance: 3 });
            const { channels } = await ports.plugin.listChannels();
            channelBlocked = channels.some(channel => channel.id === REMINDER_CHANNEL && channel.importance === 0);
          }
          const zone = ports.timeZone();
          let savedZone: string | null = null;
          try { savedZone = ports.storage().getItem(TZ_KEY); } catch { /* 모르면 다시 등록 */ }
          const all = force || savedZone !== zone;
          const due = all ? want : want.filter(item => !matches(items, item));
          if (due.length) {
            await ports.plugin.schedule({ notifications: due });
            items = await pendingUntil(list => count(list) === want.length);
          }
          if (count(items) === want.length) {
            try { ports.storage().setItem(TZ_KEY, zone); } catch { /* 다음 복귀 때 다시 등록 */ }
          }
        }
        const registered = count(items);
        // 권한 상태를 모르면 예약을 확인하지 못한 것이다. 거절은 설정만 저장하고 화면에 꺼짐을 보인다
        const settled = permission === 'granted' ? registered === want.length : permission !== 'unknown' || !want.length;
        result = { ok: cleared && settled, expected: want.length, registered };
      } catch {
        try { result.registered = count(await pendingOurs()); } catch { /* 확인 불가 = 0 */ }
      }
    }
    patch({ permission, channelBlocked, sync: permission === 'granted' || !result.ok ? result : null });
    return result;
  }

  function save(next: BasicReminder | null): Promise<SaveResult> {
    return run(async () => {
      const before = readRaw();
      const failed = (reason: 'storage' | 'schedule', expected = 0, registered = 0): SaveResult => ({ ok: false, reason, expected, registered });
      if (before === undefined) return failed('storage');
      if (!writeRaw(next && JSON.stringify(next))) {
        writeRaw(before);
        load();
        return failed('storage');
      }
      if (next?.enabled) await readPermission(true);
      const result = await sync(false);
      if (result.ok) return { ok: true };
      // 맞추지 못하면 이전 설정으로 되돌린다. 화면에는 되돌린 뒤의 실제 수가 남는다
      writeRaw(before);
      await sync(true);
      return failed('schedule', result.expected, result.registered);
    });
  }

  if (ports.platform !== 'web') load();

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    /** 앱 진입에서 한 번. Android의 예약 목록은 실제 알람이 아니라서 새로 시작하면 전부 다시 등록한다(L2) */
    start(): Promise<unknown> {
      if (started || ports.platform === 'web') return chain;
      started = true;
      const refresh = () => { void run(() => sync(false)); };
      ports.onTextChange(refresh);
      void ports.app.addListener('appStateChange', ({ isActive }) => {
        if (!isActive) return;
        const before = state.permission;
        void run(async () => {
          const permission = await readPermission();
          await sync(permission === 'granted' && before !== 'granted');
        });
      }).catch(() => undefined);
      let first = android;
      try {
        first = android && !ports.session().getItem(BOOT_KEY);
        ports.session().setItem(BOOT_KEY, '1');
      } catch { /* 모르면 다시 등록 */ }
      return run(() => sync(first));
    },
    save,
    retry: () => run(() => sync(true)),
    /** 아직 묻지 않은 권한만 묻는다. 거절된 뒤에는 기기 설정에서 바꾼다 */
    askPermission: () => run(async () => { await readPermission(true); await sync(true); }),
    openSettings: () => ports.settings.openSettings(state.permission === 'granted' && state.channelBlocked ? { channelId: REMINDER_CHANNEL } : {}),
  };
}

type TapAction = { actionId: string; notification?: Notice };
export type ReminderTapPorts = {
  plugin: { addListener(name: 'localNotificationActionPerformed', fn: (action: TapAction) => void): Promise<Listener> };
  /** 딥링크와 같은 이동 큐 */
  enqueue: (task: () => void | Promise<void>) => Promise<void>;
  /** 녹음·미저장 편집처럼 화면을 떠나면 안 되는 상태 */
  blocked: () => boolean;
  openHome: () => void | Promise<void>;
};

/** 알림을 누르면 HOME으로 간다. 이동이 잠겨 있으면 지금 화면에 남는다(§6.4) */
export function initReminderTap(ports: ReminderTapPorts): Promise<Listener> {
  const busy = new Set<number>();
  return ports.plugin.addListener('localNotificationActionPerformed', ({ actionId, notification }) => {
    const extra = notification?.extra;
    if (actionId !== 'tap' || !notification || extra?.src !== 'reminder' || extra.kind !== 'basic' || busy.has(notification.id)) return;
    busy.add(notification.id);
    void ports.enqueue(async () => {
      if (!ports.blocked()) await ports.openHome();
    }).finally(() => busy.delete(notification.id));
  });
}

const settings = registerPlugin<ReminderPorts['settings']>('PracticeSchedule');

export const reminders = createReminders({
  platform: Capacitor.isNativePlatform() ? Capacitor.getPlatform() as 'ios' | 'android' : 'web',
  plugin: LocalNotifications,
  settings,
  app: App,
  storage: () => localStorage,
  session: () => sessionStorage,
  timeZone: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  text: () => ({ title: t('schedule.noticeTitle'), body: t('schedule.noticeBody'), channel: t('schedule.channel') }),
  onTextChange: onLangChange,
  wait: ms => new Promise(resolve => setTimeout(resolve, ms)),
});

export function useReminders(): ReminderState {
  return useSyncExternalStore(reminders.subscribe, reminders.get);
}
