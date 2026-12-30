// M03-1: ulevelp://practice?v=<id>[&a][&b][&r][&t] 일반 딥링크.
// 외부 입력이므로 엄격히 검증하고, 받은 문자열이 아니라 새로 만든 주소로만 이동한다.
// 로그인 콜백(ulevelp://auth/callback)은 nativeAuth가 처리하므로 여기서는 무시한다.

export const DEEP_LINK_EVENT = 'ulp:deeplink';
export const PRACTICE_PATH = '/practice.html';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const NUMBER = /^\d+(?:\.\d+)?$/;
const ALLOWED = ['v', 'a', 'b', 'r', 't'];
const TIME_MAX = 86400;
// PracticePage RATES(0.25~1)에 맞춘다.
const RATE_MIN = 0.25;
const RATE_MAX = 1;

function numberIn(raw: string | null, min: number, max: number): number | null {
  if (raw == null || !NUMBER.test(raw)) return null;
  const value = Number(raw);
  return Number.isFinite(value) && value >= min && value <= max ? value : null;
}

/** 유효한 연습 딥링크면 앱 안 이동 주소(`/practice.html?...`)를, 아니면 null을 돌려준다. */
export function parsePracticeDeepLink(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  // 일부 Android WebView는 비표준 스킴의 host를 비우므로 nativeAuth와 같은 방식으로 직접 나눈다.
  const link = /^ulevelp:\/\/([^/?#]+)(.*)$/i.exec(value);
  if (!link || link[1] !== 'practice') return null;
  const rest = link[2];
  // 경로는 없거나 '/' 하나만, 해시는 빈 것도 거부한다.
  if (!/^\/?(?:\?[^#]*)?$/.test(rest)) return null;
  let params: URLSearchParams;
  try { params = new URL(`https://practice${rest}`).searchParams; } catch { return null; }
  const keys = [...params.keys()];
  if (keys.some(key => !ALLOWED.includes(key) || params.getAll(key).length !== 1)) return null;
  const video = params.get('v');
  if (!video || !VIDEO_ID.test(video)) return null;

  let a = numberIn(params.get('a'), 0, TIME_MAX);
  let b = numberIn(params.get('b'), 0, TIME_MAX);
  const r = numberIn(params.get('r'), RATE_MIN, RATE_MAX);
  const t = numberIn(params.get('t'), 0, TIME_MAX);
  if (a != null && b != null && b <= a) { a = null; b = null; }

  const out = new URLSearchParams({ v: video });
  if (a != null) out.set('a', String(a));
  if (b != null) out.set('b', String(b));
  if (r != null) out.set('r', String(r));
  if (t != null) out.set('t', String(t));
  return `${PRACTICE_PATH}?${out.toString()}`;
}

type Listener = { remove: () => Promise<void> };
export type DeepLinkPorts = {
  app: {
    addListener(name: 'appUrlOpen', fn: (event: { url: string }) => void): Promise<Listener>;
    getLaunchUrl(): Promise<{ url?: string } | undefined>;
  };
  /** 로그인 복원·nativeAuth 준비가 끝날 때까지 기다린다. 실패해도 진행한다. */
  whenReady: () => Promise<void>;
  /** 앱 안 이동. 이미 연습 화면이면 구간·배속 갱신까지 맡는다. */
  open: (path: string) => void | Promise<void>;
  debug?: (message: string) => void;
};

export function initNativeDeepLink(ports: DeepLinkPorts) {
  let disposed = false;
  let started = false;
  const early: string[] = [];
  const listeners: Listener[] = [];
  let chain: Promise<void> = Promise.resolve();

  function handle(url: string) {
    const target = parsePracticeDeepLink(url);
    if (!target) {
      // auth 콜백 등 다른 URL은 조용히 버린다.
      if (/^ulevelp:\/\/practice/i.test(url)) ports.debug?.('deeplink rejected');
      return;
    }
    // 이동은 순서대로 한 번에 하나씩.
    chain = chain.then(async () => {
      if (disposed) return;
      try { await ports.open(target); } catch { ports.debug?.('deeplink open failed'); }
    });
  }

  const ready = (async () => {
    // 콜드 시작은 getLaunchUrl과 보존된 appUrlOpen이 같은 URL을 줄 수 있어 시작 구간에 모아 한 번만 처리한다.
    const listener = await ports.app.addListener('appUrlOpen', event => {
      if (disposed) return;
      if (!started) early.push(event.url); else void ports.whenReady().then(() => handle(event.url));
    });
    listeners.push(listener);
    let launch: string | undefined;
    try { launch = (await ports.app.getLaunchUrl())?.url; } catch { launch = undefined; }
    await ports.whenReady().catch(() => undefined);
    started = true;
    if (disposed) return;
    const seen = new Set<string>();
    for (const url of [...(launch ? [launch] : []), ...early]) {
      if (seen.has(url)) continue;
      seen.add(url);
      handle(url);
    }
    early.length = 0;
  })();

  return {
    ready,
    /** 알림 탭처럼 URL이 없는 이동도 같은 순서로 하나씩 처리한다(M3-1a). */
    async enqueue(task: () => void | Promise<void>) {
      await ready.catch(() => undefined);
      chain = chain.then(async () => {
        if (disposed) return;
        try { await task(); } catch { ports.debug?.('queued navigation failed'); }
      });
      await chain;
    },
    async dispose() {
      disposed = true;
      await Promise.all(listeners.map(listener => listener.remove()));
    },
  };
}
