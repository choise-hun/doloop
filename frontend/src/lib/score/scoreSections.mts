// DC-3b: 저장한 마디 구간의 선택·순환·대조. DOM 없는 순수 함수라 Node 시험에서 같은 코드를 쓴다.
// 서버 계약은 개발산출물/명세/DC-S_구현명세.md §2(배열 순서 = 순환 순서, 0~100개, 이름 1~50자)

export const SECTION_MAX = 100;
export const SECTION_NAME_MAX = 50;

export interface ScoreSection { id: string; name: string; startMeasureId: string; endMeasureId: string }
/** 화면용: 마디 번호는 1부터, 양 끝 포함 */
export interface SectionView { id: string; name: string; from: number; to: number }

/** 지금 악보에 두 끝이 모두 있는 구간만 저장 순서대로 */
export function sectionViews(sections: readonly ScoreSection[], measureIds: readonly string[]): SectionView[] {
  const at = new Map(measureIds.map((id, index) => [id, index + 1]));
  return sections.flatMap(({ id, name, startMeasureId, endMeasureId }) => {
    const from = at.get(startMeasureId), to = at.get(endMeasureId);
    return from && to && from <= to ? [{ id, name, from, to }] : [];
  });
}

/** 범위가 같은 저장 구간. 같은 범위가 여럿이면 고른 것(preferred)을 먼저 본다 */
export function matchSection(views: readonly SectionView[], from: number, to: number, preferred: string | null): SectionView | null {
  const same = views.filter((v) => v.from === from && v.to === to);
  return same.find((v) => v.id === preferred) ?? same[0] ?? null;
}

/** 다음(1)·이전(-1) 구간. 끝에서 처음으로 돈다. 갈 곳이 없으면 null */
export function stepSection(views: readonly SectionView[], current: string | null, step: 1 | -1): SectionView | null {
  const at = views.findIndex((v) => v.id === current);
  if (at < 0) return (step > 0 ? views[0] : views[views.length - 1]) ?? null;
  return views.length > 1 ? views[(at + step + views.length) % views.length] : null;
}

/** 서버가 거절하는 제어 문자(붙여 넣은 탭·줄바꿈 등)는 빈칸으로 바꾼다 */
export function cleanSectionName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f-\u009f]+/g, ' ').trim().slice(0, SECTION_NAME_MAX).trim();
}

/** 응답을 못 받은 저장이 서버에는 됐는지 대조한다(JSONB라 키 순서는 다를 수 있다) */
export function sameSections(a: readonly ScoreSection[], b: readonly ScoreSection[]): boolean {
  return a.length === b.length && a.every((x, i) => x.id === b[i].id && x.name === b[i].name &&
    x.startMeasureId === b[i].startMeasureId && x.endMeasureId === b[i].endMeasureId);
}

/** 마디 목록이 바뀐 뒤에도 같은 자리를 가리킨다. 합치기로 사라진 마디는 바로 앞에 남은 마디가 된다 */
export function followMeasure(before: readonly string[], after: readonly string[], id: string | null): string | null {
  if (id === null || after.includes(id)) return id;
  for (let i = before.indexOf(id) - 1; i >= 0; i--) if (after.includes(before[i])) return before[i];
  return null;
}
