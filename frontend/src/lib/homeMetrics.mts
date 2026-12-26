import type { EpisodeLogListResponse } from './apiClient';

export function practiceCells(seconds: number): number {
  return seconds > 0 ? Math.min(20, Math.max(1, Math.floor(seconds / 600))) : 0;
}

/** 양쪽 경계를 현지 자정으로 만들어 일광 절약 시간 전환 주도 포함한다. */
export function localWeek(today: string) {
  const start = new Date(today + 'T00:00:00');
  start.setDate(start.getDate() - (start.getDay() + 6) % 7);
  const end = new Date(start);
  end.setDate(end.getDate() + 7);
  return (iso: string) => {
    const time = Date.parse(iso);
    return time >= start.getTime() && time < end.getTime();
  };
}

export function weeklyShares(feed: EpisodeLogListResponse, uid: string, inWeek: (iso: string) => boolean) {
  const count = feed.posts.filter(p => p.owner.id !== uid && inWeek(p.publishedAt)).length;
  const last = feed.posts[feed.posts.length - 1];
  const more = feed.next && last && inWeek(last.publishedAt);
  return { count, value: String(count) + (more ? '+' : '') };
}
