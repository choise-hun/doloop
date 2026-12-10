// M03-2: 재생·녹음·루프 카운트다운 중 화면 꺼짐 방지(네이티브 앱 전용, 웹 동작은 바꾸지 않는다).
// 훅이 계산한 불리언 하나만 플러그인에 넘긴다. 호출은 합쳐서 직렬로 보내고 실패는 무시한다.
import { useEffect } from 'react';
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { KeepAwake } from '@capacitor-community/keep-awake';

type Listener = { remove: () => Promise<void> };
export type KeepAwakePorts = {
  native: boolean;
  plugin: { keepAwake(): Promise<void>; allowSleep(): Promise<void> };
  app: { addListener(name: 'appStateChange', fn: (state: { isActive: boolean }) => void): Promise<Listener> };
};

export function createKeepAwake(ports: KeepAwakePorts) {
  let wanted = false;     // 화면(훅)이 원하는 상태
  let foreground = true;  // 앱이 앞에 있는가
  let held = false;       // 플러그인에 실제로 켠 상태
  let scheduled = false;
  let chain: Promise<void> = Promise.resolve();
  let listener: Promise<Listener | null> | null = null;

  function flush() {
    scheduled = false;
    chain = chain.then(async () => {
      // 직렬화 중 상태가 바뀌었을 수 있으므로 실행 시점의 목표를 다시 계산한다.
      const goal = wanted && foreground;
      if (goal === held) return;
      try {
        if (goal) await ports.plugin.keepAwake(); else await ports.plugin.allowSleep();
        held = goal;
      } catch {
        // 화면 유지 실패는 재생·녹음에 영향을 주지 않는다. 다음 전이에 다시 시도한다.
      }
    });
  }
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    // 같은 틱의 해제→설정(React 정리·재설정)을 합쳐 깜빡임을 없앤다.
    queueMicrotask(flush);
  }
  function watchApp() {
    if (listener) return;
    listener = ports.app.addListener('appStateChange', state => {
      foreground = state.isActive;
      schedule();
    }).catch(() => null);
  }

  return {
    set(active: boolean) {
      if (!ports.native) return;
      wanted = active;
      if (active) watchApp();
      schedule();
    },
    /** 시험·정리용: 대기 중인 호출이 끝날 때까지 기다린다. */
    settled: () => chain,
    async dispose() {
      wanted = false;
      schedule();
      await chain;
      const attached = await listener;
      await attached?.remove().catch(() => undefined);
      listener = null;
    },
  };
}

let shared: ReturnType<typeof createKeepAwake> | null = null;
function sharedKeepAwake() {
  return shared ??= createKeepAwake({ native: Capacitor.isNativePlatform(), plugin: KeepAwake, app: App });
}

/** active가 true인 동안 화면을 켜 둔다. 언마운트하면 해제한다. 비네이티브에서는 아무 일도 하지 않는다. */
export function useKeepAwake(active: boolean): void {
  useEffect(() => {
    const controller = sharedKeepAwake();
    controller.set(active);
    return () => controller.set(false);
  }, [active]);
}
