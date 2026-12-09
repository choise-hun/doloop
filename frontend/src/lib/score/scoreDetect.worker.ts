// SC-3: 마디 검출을 메인 화면과 따로 돌리는 Web Worker. 쪽 하나(회색조)를 받아 검출 결과를 돌려준다.
import { detectPage, type DetectResult } from './measureDetect.mts';

export interface DetectRequest { id: number; width: number; height: number; gray: Uint8Array }
export type DetectReply = { id: number; result: DetectResult } | { id: number; error: string };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<DetectRequest>) => void) | null;
  postMessage(message: DetectReply): void;
};

scope.onmessage = (event) => {
  const { id, width, height, gray } = event.data;
  try {
    scope.postMessage({ id, result: detectPage({ width, height, gray }) });
  } catch (error) {
    scope.postMessage({ id, error: error instanceof Error ? error.message : String(error) });
  }
};
