// M3-1a: 앱(네이티브) 화면을 브라우저에서 보기 위한 가짜 Capacitor 브리지. OS 동작의 증거로 쓰지 않는다.
'use strict';
const { mockApp, STATES } = require('./mock-app');

const REMINDER = { v: 1, enabled: true, hour: 20, minute: 30, weekdays: [2, 4, 6] };

/**
 * @param {object} [opts]
 * @param {'ios'|'android'} [opts.platform='android']
 * @param {string} [opts.permission='granted'] checkPermissions 값
 * @param {string} [opts.answer='granted'] 권한 창에서 고를 값
 * @param {number} [opts.importance=3] 연습 알림 채널 중요도(0 = 꺼짐)
 * @param {number[]} [opts.drop] schedule이 성공을 답해도 등록되지 않을 번호
 * @param {object} [opts.reminder] 처음 저장돼 있을 기본 알림
 * @param {object} [opts.state=STATES.guest] mockApp 상태
 */
async function nativeApp(page, opts = {}) {
  await mockApp(page, opts.state || STATES.guest);
  await page.addInitScript(({ platform, permission, answer, importance, drop, reminder }) => {
    // 문서를 옮겨도 OS 쪽 상태는 남는다
    const os = JSON.parse(sessionStorage.getItem('__os') || 'null') || { permission, importance, drop, pending: [], calls: [] };
    if (!sessionStorage.getItem('__os') && reminder) localStorage.setItem('ulp:reminder:basic', JSON.stringify(reminder));
    const keep = () => sessionStorage.setItem('__os', JSON.stringify(os));
    keep();
    window.__os = os;
    window.CapacitorCustomPlatform = { name: platform };
    const listeners = new Map();
    let next = 0;
    window.__emitNative = (plugin, eventName, event) => {
      for (const l of [...listeners.values()]) if (l.plugin === plugin && l.eventName === eventName) l.callback(event);
    };
    const handlers = {
      checkPermissions: () => ({ display: os.permission }),
      requestPermissions: () => { os.permission = answer; return { display: answer }; },
      areEnabled: () => ({ value: os.permission === 'granted' }),
      getPending: () => ({ notifications: os.pending }),
      schedule: ({ notifications }) => {
        const ids = notifications.map(n => n.id);
        os.pending = [...os.pending.filter(n => !ids.includes(n.id)), ...notifications.filter(n => !os.drop.includes(n.id))];
        return { notifications };
      },
      cancel: ({ notifications }) => { os.pending = os.pending.filter(n => !notifications.some(x => x.id === n.id)); },
      listChannels: () => ({ channels: [{ id: 'practice-reminder', importance: os.importance }] }),
    };
    const header = (name, methods) => ({ name, methods: [
      { name: 'addListener', rtype: 'callback' },
      ...['removeListener', ...methods].map(method => ({ name: method, rtype: 'promise' })),
    ] });
    window.Capacitor = {
      PluginHeaders: [
        header('App', ['getLaunchUrl', 'getState']), header('Browser', ['open', 'close']), header('KeepAwake', ['keepAwake', 'allowSleep']),
        header('PracticeSchedule', ['openSettings']),
        header('LocalNotifications', ['checkPermissions', 'requestPermissions', 'areEnabled', 'getPending', 'schedule', 'cancel',
          'removeDeliveredNotificationsById', 'createChannel', 'listChannels']),
      ],
      nativeCallback(plugin, _method, options, callback) {
        const id = String(++next);
        listeners.set(id, { plugin, eventName: options.eventName, callback });
        return id;
      },
      async nativePromise(plugin, method, options) {
        os.calls.push({ plugin, method, options });
        const result = (['LocalNotifications'].includes(plugin) && handlers[method]?.(options)) || {};
        keep();
        if (window.__holdNative === method) await new Promise(resolve => { window.__releaseNative = resolve; });
        return JSON.parse(JSON.stringify(result));
      },
    };
  }, { platform: 'android', permission: 'granted', answer: 'granted', importance: 3, drop: [], reminder: null, ...opts, state: undefined });
}

/** 알림을 눌렀을 때 플러그인이 주는 이벤트 */
const tapReminder = page => page.evaluate(() => window.__emitNative('LocalNotifications', 'localNotificationActionPerformed', {
  actionId: 'tap', notification: { id: 31002, extra: { src: 'reminder', kind: 'basic', rid: 'basic' } },
}));
const osState = page => page.evaluate(() => window.__os);
const savedReminder = page => page.evaluate(() => JSON.parse(localStorage.getItem('ulp:reminder:basic')));

module.exports = { nativeApp, tapReminder, osState, savedReminder, REMINDER };
