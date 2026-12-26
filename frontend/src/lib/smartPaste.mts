// LB-2 Smart Paste·아티스트별 뷰 순수 함수 — 명세 개발산출물/명세/LB_구현명세.md §2.1
import { t } from './i18n.mts';
import { playlistUrlFrom } from './community.mts';
import { parseYoutubeVideoId } from './youtubeId.mts';

/** 서버 SongService.MAX_BATCH_VIDEO_IDS와 같다 */
export const MAX_BATCH_VIDEO_IDS = 50;

export interface SmartPasteParseResult {
  videoIds: string[];
  duplicateInInput: number;
  invalidTokens: number;
  truncatedCount: number;
}

const SEPARATOR = /[\s,;]+/;

/** 공백·개행·탭·쉼표·세미콜론으로 나눈 토큰마다 영상 ID를 뽑는다. 순서 유지·중복 제거·앞 50개만 */
export function parseMultipleYoutubeUrls(raw: string): SmartPasteParseResult {
  const tokens = String(raw ?? '').split(SEPARATOR).filter((x) => x !== '');
  const seen = new Set<string>();
  const unique: string[] = [];
  let duplicateInInput = 0;
  let invalidTokens = 0;
  for (const token of tokens) {
    const id = parseYoutubeVideoId(token);
    if (!id) {
      invalidTokens++;
      continue;
    }
    if (seen.has(id)) {
      duplicateInInput++;
      continue;
    }
    seen.add(id);
    unique.push(id);
  }
  const videoIds = unique.slice(0, MAX_BATCH_VIDEO_IDS);
  return { videoIds, duplicateInInput, invalidTokens, truncatedCount: unique.length - videoIds.length };
}

/** 단일 재생목록 URL은 기존 가져오기 모달이 맡는다. 고유 영상 2개 이상일 때만 Smart Paste */
export function isMultiYoutubeInput(raw: string): boolean {
  const s = String(raw ?? '').trim();
  if (!s) return false;
  if (!SEPARATOR.test(s) && playlistUrlFrom(s) !== null) return false;
  return parseMultipleYoutubeUrls(s).videoIds.length >= 2;
}

export interface ArtistGroupSong {
  artist?: string | null;
  channel?: string | null;
}

export function songCredit(song: ArtistGroupSong): string {
  const name = song.channel?.trim();
  return song.artist?.trim() || (name ? t('practice.channelLabel', { name }) : '');
}

export interface ArtistGroup<T extends ArtistGroupSong = ArtistGroupSong> {
  key: string;
  name: string;
  songs: T[];
}

/** 아티스트별 가상 폴더 id 접두어(서버 분류 UUID와 겹치지 않는다) */
export const ARTIST_FOLDER_PREFIX = '__artist:';
export const CHANNEL_FOLDER_PREFIX = '__channel:';
/** 아티스트와 채널이 모두 빈 곡 묶음 */
export const UNKNOWN_ARTIST_KEY = '__artist:';

/** 아티스트 우선, 없으면 채널별로 묶는다. 같은 이름도 출처가 다르면 분리한다. 표시명은 첫 등장 원문. 곡 수 내림차순 → 이름순, 미지정은 맨 아래 */
export function buildArtistGroups<T extends ArtistGroupSong>(songs: readonly T[], unknownLabel: string): ArtistGroup<T>[] {
  const byKey = new Map<string, ArtistGroup<T>>();
  for (const song of songs) {
    const artist = song.artist?.trim();
    const channel = song.channel?.trim();
    const name = artist || (channel ? t('practice.channelGroup', { name: channel }) : unknownLabel);
    const key = artist ? ARTIST_FOLDER_PREFIX + artist.toLowerCase()
      : channel ? CHANNEL_FOLDER_PREFIX + channel.toLowerCase() : UNKNOWN_ARTIST_KEY;
    let group = byKey.get(key);
    if (!group) {
      group = { key, name, songs: [] };
      byKey.set(key, group);
    }
    group.songs.push(song);
  }
  return [...byKey.values()].sort((a, b) => {
    const au = a.key === UNKNOWN_ARTIST_KEY;
    const bu = b.key === UNKNOWN_ARTIST_KEY;
    if (au !== bu) return au ? 1 : -1;
    if (b.songs.length !== a.songs.length) return b.songs.length - a.songs.length;
    return a.name.localeCompare(b.name);
  });
}
