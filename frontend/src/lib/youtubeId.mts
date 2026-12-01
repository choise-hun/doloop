// YouTube 영상 ID 추출(security.ts videoIdFrom의 본체). node 단위 테스트가 직접 import할 수 있게 .mts로 둔다
export function parseYoutubeVideoId(text: unknown): string | null {
  const s = String(text ?? '').trim();
  if (/^[\w-]{11}$/.test(s)) return s;
  const m = s.match(/(?:youtu\.be\/|[?&]v=|\/(?:shorts|embed|live)\/)([\w-]{11})/);
  return m ? m[1] : null;
}
