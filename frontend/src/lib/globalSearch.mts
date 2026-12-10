// UR2-1 전역 검색 순수 함수 — 개발산출물/명세/UR2_구현명세.md §3.5
// 서버 API는 그대로 두고(Q3), 내 곡·노트북 목록을 클라이언트에서 거르고 묶음 순서를 정한다.

export type SearchGroup = 'songs' | 'community' | 'notes';

/** 묶음당 최대 결과 수(명세 §9-3) */
export const SEARCH_GROUP_LIMIT = 5;

/** 비교용 문자열: NFKC(전각·호환 문자 통일) + 소문자 + 공백 하나 */
export function normalizeSearch(text: unknown): string {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * fields 중 하나라도 검색어를 포함하면 남긴다.
 * 순서: 첫 칸(제목)이 검색어로 시작하는 것 → 그 밖의 포함 → 같으면 원래 목록 순서. limit개까지.
 */
export function filterAndRank<T>(
  items: readonly T[],
  query: string,
  fields: (item: T) => readonly unknown[],
  limit: number = SEARCH_GROUP_LIMIT,
): T[] {
  const q = normalizeSearch(query);
  if (!q) return [];
  const starts: T[] = [];
  const contains: T[] = [];
  for (const item of items) {
    const values = fields(item).map(normalizeSearch);
    if (!values.some((v) => v.includes(q))) continue;
    if ((values[0] ?? '').startsWith(q)) starts.push(item);
    else contains.push(item);
  }
  return [...starts, ...contains].slice(0, limit);
}

/** 묶음 순서(Q3): FEED 화면이면 커뮤니티가 맨 위. 결과 0인 묶음은 counts로 뺀다 */
export function searchGroupOrder(
  onCommunity: boolean,
  counts?: Partial<Record<SearchGroup, number>>,
): SearchGroup[] {
  const order: SearchGroup[] = onCommunity ? ['community', 'songs', 'notes'] : ['songs', 'community', 'notes'];
  if (!counts) return order;
  return order.filter((g) => (counts[g] ?? 0) > 0);
}
