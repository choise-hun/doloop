// frontend/src/main.tsx
import React from 'react';
import { createRoot } from 'react-dom/client';
import './styles/tokens.css';
import './lib/auth';
import './lib/apiClient';
import './lib/drive';
import { migrateLegacyStorageOnce } from './lib/security';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { App, router } from './App';
import { auth } from './lib/auth';
import { initNativeNavigation, isNativeNavigationBlocked } from './lib/nativeNavigation';
import { LocalNotifications } from '@capacitor/local-notifications';
import { initReminderTap, reminders } from './lib/reminders';
import { DEEP_LINK_EVENT, PRACTICE_PATH, initNativeDeepLink } from './lib/nativeDeepLink';

initNativeNavigation();

migrateLegacyStorageOnce();

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}

// M03-1: 앱에서만 ulevelp://practice 딥링크를 받는다(앱 진입 한 곳, 한 번만 초기화).
if (Capacitor.isNativePlatform()) {
  const links = initNativeDeepLink({
    app: CapacitorApp,
    whenReady: () => auth.getAccessToken().then(() => undefined),
    open: async (path) => {
      const wasPractice = window.location.pathname === PRACTICE_PATH;
      await router.navigate(path);
      // 이미 연습 화면이면 마운트가 다시 일어나지 않으므로 같은 영상의 구간·배속을 갱신하게 알린다.
      if (wasPractice && window.location.pathname === PRACTICE_PATH) window.dispatchEvent(new Event(DEEP_LINK_EVENT));
    },
    debug: (message) => { if (import.meta.env.DEV) console.debug(message); },
  });
  // M3-1a: 연습 알림. 탭은 딥링크와 같은 큐로 이동하고, 예약은 저장된 설정에 맞춘다.
  void initReminderTap({
    plugin: LocalNotifications,
    enqueue: links.enqueue,
    blocked: isNativeNavigationBlocked,
    openHome: () => router.navigate('/', { replace: ['/', '/index.html'].includes(window.location.pathname) }),
  }).catch(() => undefined);
  void reminders.start();
}

