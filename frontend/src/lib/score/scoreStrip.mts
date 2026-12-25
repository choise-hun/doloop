// DC-3a: 지금 마디와 다음 마디를 나란히 놓는 폭 계산. DOM 없는 순수 함수라 Node 시험에서 같은 코드를 쓴다.

/** 짧은 마디 두 개가 지나치게 커지지 않게 하는 상한(쪽 한 장의 가로로 환산한 픽셀) */
export const PAIR_MAX_PAGE_PX = 1600;

/** 두 마디를 같은 배율로 컨테이너에 채운다. 마지막 마디(next = null)는 같은 폭의 짝이 있다고 보고 크기가 튀지 않게 한다 */
export function pairWidths(now: number, next: number | null, containerWidth: number): { now: number; next: number } {
  const sum = now + (next ?? now);
  if (!(sum > 0) || containerWidth <= 0) return { now: 0, next: 0 };
  const page = Math.min(PAIR_MAX_PAGE_PX, containerWidth / sum);
  return { now: Math.floor(now * page), next: next === null ? 0 : Math.floor(next * page) };
}
