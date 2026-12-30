// M1A-2: Capacitor 앱 껍데기. 앱 번들은 scripts/build-app-web.mjs가 만든 dist-app/을 쓴다(npm run build:app).
// server.* 는 지정하지 않는다 — iOS capacitor://localhost, Android https://localhost 기본값(명세 §2 P8).
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.ulevelp.redo',
  appName: 'RE:DO',
  webDir: 'dist-app',
  // UXN: retain user pinch zoom, including recovery after iOS input focus.
  ios: { zoomEnabled: true },
  // M3-1a: iOS에서 앱을 보는 중에는 알림을 띄우지 않는다. 알림마다 주는 foreground 값은 앱을 다시 켜면 사라진다.
  plugins: { LocalNotifications: { presentationOptions: [] } },
};

export default config;
