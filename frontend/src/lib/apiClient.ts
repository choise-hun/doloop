// frontend/src/lib/apiClient.ts
import { t, getLang } from './i18n.mts';
import { resolveApiUrl } from './apiUrl';
import { auth, ApiClientError, KeySummaryDto, MeProfile, ProfilePatchInput } from './auth';
import type { MovedMeasure, ScoreLayout, ScoreTempo } from './score/scoreLayout.mts';
import type { ScoreSection } from './score/scoreSections.mts';

// TX-1: TAB 곡은 폐기됐다. 목록 요청에 include=tab을 보내지 않으므로 서버는 유튜브 곡만 준다
type SongMedia = { mediaType: 'youtube'; videoId: string };

export type SongDto = SongFields & SongMedia;

interface SongFields {
  id: string;
  title: string;
  artist: string;
  channel: string;
  status: string;
  statusCode: string;
  pos: number | null;
  a: number | null;
  b: number | null;
  rate: number;
  lastDate: string | null;
  memo: string;
  categoryIds: string[];
  totalSeconds: number;
  resumeUrl: string;
  durationSec: number;
  createdAt?: string;
}

export interface CategoryDto {
  id: string;
  name: string;
  sortOrder: number;
  onHome: boolean;
  songCount: number;
}

export interface SongPresetDto {
  id: string;
  songId: string;
  name: string;
  a: number;
  b: number;
  rate: number;
  completed: boolean;
  /** 반복 사이에 기다리는 초(0 또는 3) */
  waitSec: number;
  createdAt: string;
  updatedAt: string;
}

export interface PresetListResponse {
  presets: SongPresetDto[];
}

export interface PresetEnvelope {
  ok: boolean;
  preset: SongPresetDto;
}

export interface UpsertPresetInput {
  name: string;
  a: number;
  b: number;
  rate?: number;
  completed?: boolean;
  merge?: boolean;
  /** 0 또는 3. 생략하면 서버에 있던 값이 남는다 */
  waitSec?: number;
}

export interface TakeDto {
  id: string;
  sessionId: string;
  recordedAt: string;
  a: number | null;
  b: number | null;
  rate: number | null;
  durationSec: number;
  mime: string;
  sizeBytes: number;
  storage: 'supabase' | 'drive' | string;
  storageKey: string;
  memo: string;
  partName?: string;
  completed?: boolean;
}

export interface SongSessionDto {
  lastPracticedAt?: string | null;
  id: string;
  date: string;
  seconds: number;
  minutes: number;
  loops: number;
  a: number | null;
  b: number | null;
  segment: string;
  rate: number | null;
  memo: string;
  partStats?: unknown;
  coveragePct?: number;
}

export interface SongDetailResponse {
  song: SongDto;
  sessions: SongSessionDto[];
  takes: TakeDto[];
  presets?: SongPresetDto[];
}

export interface SessionSummaryDto {
  thisWeekSeconds: number;
  thisMonthSeconds: number;
}

export interface CalendarDayDto {
  date: string;
  totalSeconds: number;
  level: number;
}

export type SessionWithSongDto = Omit<SongSessionDto, 'lastPracticedAt'> & SongMedia & {
  songId: string;
  songTitle: string;
  songArtist: string;
  takes: TakeDto[];
};

export interface SessionListResponse {
  summary: SessionSummaryDto;
  calendar: CalendarDayDto[];
  sessions: SessionWithSongDto[];
}

export interface SaveProgressInput {
  songId: string;
  pos?: number | null;
  a?: number | null;
  b?: number | null;
  rate?: number | null;
  date: string;
  addSeconds?: number;
  addLoops?: number;
}

export interface SaveProgressResponse {
  ok: boolean;
  keep: boolean;
  sessionId?: string | null;
  totalSeconds?: number | null;
  minutes?: number | null;
  pendingSeconds?: number | null;
}

export interface TakeUploadMeta {
  songId: string;
  date: string;
  recordedAt: string;
  a?: number | null;
  b?: number | null;
  rate?: number | null;
  durationSec: number;
  mime: string;
  replaceOldSongTakes?: boolean;
}

export interface DriveTakeRegisterMeta extends TakeUploadMeta {
  sizeBytes: number;
  storageKey?: string;
  driveFileId?: string;
}

export interface IntegrationDto {
  provider: 'notion' | string;
  hint: string;
  config: Record<string, any>;
  updatedAt: string;
  verified?: boolean;
  displayName?: string | null;
}

export interface SaveNotionInput {
  token?: string | null;
  songsDb: string;
  sessionsDb: string;
  notesDb?: string | null;
}

/**
 * GET /api/v1/credits (M1-3b) — nextGrantAt: 다음 월 지급 시각(ISO), 다음 지급이 없으면 null.
 * monthlyExpiresAt(M1-3e): 유료 → 무료 전환 뒤 주기가 남은 유예 계정만 — 이 시각에 무료가 되고 남은 월 지급분이 소멸
 */
export interface CreditsSummaryDto {
  monthly: number;
  purchased: number;
  total: number;
  monthlyGrant: number;
  nextGrantAt: string | null;
  monthlyExpiresAt?: string | null;
}

/** POST /credits/estimate 응답 (M1-3b `CreditEstimateResponse`, CreditService.kt:101) — 예상 소모·요청 때 잡아 두는 예약액 */
export interface CreditEstimateDto {
  estimatedCredits: number;
  reserveCredits: number;
}

export interface NotionSyncStatusDto {
  enabled: boolean;
  pending: number;
  failed: number;
  lastPushAt?: string | null;
  lastPullAt?: string | null;
  lastError?: string | null;
}

export interface AnalysisJobDto {
  id: string;
  kind?: 'note' | 'progression' | string;
  url: string;
  tags: string[];
  status: 'queued' | 'running' | 'done' | 'failed' | string;
  error?: string | null;
  noteId?: string | null;
  /** 요청 때 메모(M2-1s — 원탭 재시도에서 복원). 없으면 "" */
  memo?: string;
  /** 분석 구간(초, 노트·코드 진행 — 없으면 null)·속도(코드 진행만, 노트는 null) (GA-2, M2-1s) */
  startSec?: number | null;
  endSec?: number | null;
  pace?: 'slow' | 'normal' | 'fast' | string | null;
  /** M1-3b 크레딧: 예약량, 정산량(null = 미정산, 실패 = 0) */
  reservedCredits?: number;
  chargedCredits?: number | null;
  createdAt: string;
  startedAt?: string | null;
  finishedAt?: string | null;
}

export interface NoteSummaryDto {
  id: string;
  videoId: string;
  url: string;
  title: string;
  channel: string;
  tags: string[];
  memo: string;
  headline: string;
  points: string[];
  keywords: string[];
  difficulty?: string | null;
  model: string;
  collectProgressions?: boolean;
  /** NT-1: 노트북. null = 기본 노트북 */
  folderId?: string | null;
  createdAt: string;
  updatedAt: string;
}

// NT-2a: 학습 노트 워크스페이스(NT-1 서버 DTO — NoteFolderService.kt·NoteDocService.kt·NoteFileService.kt)
export interface NoteFolderDto {
  id: string;
  name: string;
  color: string | null;
  sortOrder: number;
  docCount: number;
  aiNoteCount: number;
  createdAt: string;
  updatedAt: string;
}

export type NoteDocKind = 'document' | 'block';

export interface NoteFileBriefDto {
  id: string;
  mime: string;
}

export interface NoteDocSummaryDto {
  id: string;
  kind: NoteDocKind | string;
  title: string;
  folderId: string | null;
  rev: number;
  fileCount: number;
  firstFile: NoteFileBriefDto | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteFileDto {
  id: string;
  docId: string;
  storage: 'supabase' | 'drive' | string;
  fileName: string;
  mime: string;
  sizeBytes: number;
  sortOrder: number;
  createdAt: string;
}

export interface NoteDocDetailDto extends NoteDocSummaryDto {
  body: Record<string, unknown>;
  files: NoteFileDto[];
}

/** `GET /note-files/{id}/url` — supabase면 서명 주소, drive면 파일 ID(합집합) */
export interface NoteFileUrlDto {
  storage: 'supabase' | 'drive' | string;
  url?: string | null;
  expiresIn?: number | null;
  storageKey?: string | null;
  fileName: string;
  mime: string;
  sizeBytes: number;
}

export interface NoteAnnotationDto {
  page: number;
  data: Record<string, unknown>;
  rev: number;
  updatedAt: string;
}

export interface NoteDriveFileInput {
  storageKey: string;
  fileName: string;
  mime: string;
  sizeBytes: number;
}

export interface NoteDetailDto extends NoteSummaryDto {
  analysis: Record<string, any>;
  diagramsSvg: string[];
}

// 코드 진행 모음 (docs/03-api-spec.md 8.5, 결과/CH-1b_설계.md §3)
export interface ProgressionChordDto {
  symbol: string;
  roman: string;
  source?: '화면' | '말함' | '추정' | string; // i18n-keep: 서버 타입 유니언(D5-1)
  timestamp?: string;
}

export interface ProgressionDto {
  id: string;
  kind: 'reference' | 'analysis';
  origin: 'ai' | 'manual';
  route: 'video' | 'note' | 'manual';
  evidence: '화면' | '말함' | '추정' | null; // i18n-keep: 서버 타입 유니언(D5-1)
  title: string;
  part: string;
  artist: string;
  album: string;
  channel: string;
  releaseDate: string | null;
  key: string | null;
  instrument: '건반' | '기타' | null; // i18n-keep: 서버 타입 유니언(D5-1)
  chords: ProgressionChordDto[];
  moods: string[];
  genres: string[];
  tags: string[];
  url: string;
  videoId: string | null;
  startSec: number | null;
  endSec: number | null;
  memo: string;
  noteId: string | null;
  createdAt: string;
  updatedAt: string;
}

export type ProgressionScope = 'reference' | 'analysis' | 'all';

// POST 본문(kind·title·chords 필수) / PATCH 본문(보낸 필드만)
export interface ProgressionInput {
  kind?: 'reference' | 'analysis';
  title?: string;
  chords?: ProgressionChordDto[];
  part?: string;
  artist?: string;
  album?: string;
  channel?: string;
  releaseDate?: string | null;
  key?: string | null;
  moods?: string[];
  genres?: string[];
  tags?: string[];
  url?: string;
  startSec?: number | null;
  endSec?: number | null;
  memo?: string;
}

export interface NoteCollectResult {
  noteId: string;
  collect: boolean;
  progressions: ProgressionDto[];
}

export interface LocalMigrationResult {
  status: 'skipped' | 'done' | 'failed';
  created: number;
  skipped: number;
  message: string;
}

export interface LocalSongRecord {
  videoId: string;
  pos: number | null;
  a: number | null;
  b: number | null;
  rate: number | null;
  date: string | null;
}

// ---- owner 관리 (/admin — 서버 OwnerOnlyPlugin이 판정, 비 owner는 403). M2-4 운영 화면이 쓴다 ----

/** 번역 칸 — 키는 ko·en·ja만(M1-4b E9). 빈 값은 서버가 뺀다 */
export type I18nText = { ko?: string; en?: string; ja?: string };

export interface AdminUserDto {
  id: string;
  email: string;
  displayName: string;
  role: string;
  tier: string;
  billingTier: string;
  tierOverride: string | null;
  tierOverrideUntil: string | null;
  credits: { monthly: number; purchased: number };
  isCreator: boolean;
  creatorBadge: string | null;
  creatorBio: string;
}

/** PUT /admin/users/{id}/creator — creatorBadge: 키 없음 = 그대로, null = 지움, 문자열 1~20자. creatorBio ≤ 200 */
export interface AdminCreatorInput {
  isCreator: boolean;
  creatorBadge?: string | null;
  creatorBio?: string;
  reason: string;
}

export type AdminFolderKind = 'curated' | 'monthly_pick';

export interface AdminFolderDto {
  id: string;
  kind: string;
  ownerId: string | null;
  title: string;
  isPublic: boolean;
  autoSync: boolean;
  hidden: boolean;
  hiddenAt: string | null;
  hiddenReason: string | null;
  titleI18n: I18nText;
  descriptionI18n: I18nText;
  month: string | null;
  sortOrder: number;
  itemCount: number;
  likeCount: number;
  cloneCount: number;
  publishedAt: string | null;
  createdAt: string;
}

export interface AdminFolderItemDto {
  videoId: string;
  position: number;
  title: string | null;
  artist: string | null;
  a: number | null;
  b: number | null;
  rate: number;
  noteI18n: I18nText;
}

export interface AdminFolderDetail {
  folder: AdminFolderDto;
  items: AdminFolderItemDto[];
}

export interface AdminFolderCreateInput {
  kind: AdminFolderKind;
  titleI18n: I18nText;
  descriptionI18n?: I18nText;
  month?: string;
  sortOrder?: number;
  reason: string;
}

/** PATCH는 titleI18n·descriptionI18n을 통째로 바꾼다 — ko만 고쳐도 기존 en·ja를 같이 보낸다 */
export interface AdminFolderPatch {
  titleI18n?: I18nText;
  descriptionI18n?: I18nText;
  isPublic?: boolean;
  sortOrder?: number;
  /** user 폴더는 hidden만 바꿀 수 있다(서버 AdminFolderPatch). hiddenReason ≤ 200 */
  hidden?: boolean;
  hiddenReason?: string;
  reason: string;
}

export type AdminTier = 'free' | 'pro' | 'pro_plus';
export type AdminReportStatus = 'open' | 'resolved' | 'dismissed';

/** PUT /admin/users/{id}/tier-override — tier null = 해제, until null = 무기한(ISO-8601) */
export interface AdminTierOverrideInput {
  tier: AdminTier | null;
  until: string | null;
  reason: string;
}

/** POST /admin/users/{id}/credits — delta는 0이 아닌 정수(음수 = 차감) */
export interface AdminCreditInput {
  delta: number;
  bucket: 'purchased' | 'monthly';
  reason: string;
}

/** 서버 AdminReportDto(AdminService.kt) 그대로 */
export interface AdminReportDto {
  id: number;
  folderId: string;
  folderTitle: string;
  folderHidden: boolean;
  ownerId: string | null;
  ownerPublicName: string | null;
  reporterId: string;
  reason: string;
  detail: string;
  status: string;
  createdAt: string;
  resolvedAt: string | null;
}

/** 서버 AdminAuditDto(AdminService.kt) 그대로 — before/after는 임의 JSON */
export interface AdminAuditDto {
  id: number;
  actorId: string;
  action: string;
  targetUserId: string | null;
  targetId: string | null;
  before: unknown;
  after: unknown;
  reason: string;
  createdAt: string;
}

export interface VerifiedChannelDto {
  id: string;
  channelId: string;
  uploadsPlaylistId: string;
  title: string;
  channelUrl: string;
  handle: string | null;
  createdAt: string;
}

export interface ChannelCandidateItemDto {
  videoId: string;
  title: string;
  channelId: string;
  channelTitle: string;
  priorityRank: number;
  songKey: string;
  sourceLabel: string;
  isUploadFallback: boolean;
  isDuplicateSong: boolean;
  winnerChannelId: string | null;
  winnerChannelTitle: string | null;
}

export interface ChannelScanStatDto {
  channelId: string;
  channelTitle: string;
  matchedPlaylists: number;
  scannedUploadPages: number;
  uploadsTruncated: boolean;
}

export interface ChannelCandidateResponse {
  candidates: ChannelCandidateItemDto[];
  channelStats: ChannelScanStatDto[];
  selectedCount: number;
  duplicateSongCount: number;
}

export interface ResolvedYoutubeItem {
  videoId: string;
  title: string;
  artist: string;
}

export interface AdminFolderItemInput {
  videoId: string;
  a?: number | null;
  b?: number | null;
  rate?: number;
  noteI18n?: I18nText;
}

// ---- M2-23 커뮤니티 · 큐레이션 · 재생목록 가져오기 DTO (M1-2b §2 · M1-4a §3 · M1-4b §3-1) ----

export interface PublicOwnerDto {
  id: string;
  publicName: string | null;
  isCreator: boolean;
  creatorBadge: string | null;
}

export interface PublicFolderDto {
  id: string;
  kind: string;
  title: string;
  titleI18n: I18nText;
  descriptionI18n: I18nText;
  month: string | null;
  owner: PublicOwnerDto | null;
  itemCount: number;
  coverVideoId: string | null;
  coverVideoIds: string[];
  artists: string[];
  likeCount: number;
  likedByMe: boolean;
  cloneCount: number;
  autoSync: boolean;
  publishedAt: string | null;
  /** LB-1: 내가 이 폴더를 참조(핀)했는지. 옛 서버 응답에는 없을 수 있다 */
  pinnedByMe?: boolean;
}

/** LB-1 GET /api/v1/pinned-folders 항목(PinnedFolderService.kt PinnedFolderDto) */
export interface PinnedFolderDto {
  folderId: string;
  available: boolean;
  /** 'deleted' | 'hidden' | 'private' | 'owner_downgraded' */
  unavailableReason: string | null;
  title: string;
  titleI18n: I18nText;
  kind: string | null;
  owner: PublicOwnerDto | null;
  itemCount: number;
  coverVideoId: string | null;
  autoSync: boolean;
  sortOrder: number;
  pinnedAt: string;
}

export interface PinnedFolderToggleDto {
  pinned: boolean;
  folderId: string;
  pinnedCount: number;
}

export interface PublicFolderSearchResponse {
  results: { folder: PublicFolderDto; matchedTrackCount: number; firstMatchedTrackTitle: string | null }[];
  next: string | null;
}

export type CommunitySongPickInput = {
  videoId: string;
  a?: number | null;
  b?: number | null;
  rate?: number | null;
} & (
  | { sourceKind: 'curated' | 'monthly_pick' | 'user_folder'; folderId: string; postId?: null }
  | { sourceKind: 'episode'; postId: string; folderId?: null }
);

export interface PublicFolderItemDto {
  videoId: string;
  position: number;
  title: string | null;
  artist: string | null;
  a: number | null;
  b: number | null;
  rate: number;
  noteI18n: I18nText;
}

/** CV-4: 최근 30일 '담기 Top 5' 항목. sourceKind·folderId는 pick API 출처 그대로 */
export interface TopPickDto {
  rank: number;
  pickCount: number;
  sourceKind: 'monthly_pick' | 'curated' | 'user_folder';
  folderId: string;
  item: PublicFolderItemDto;
}

export interface CurationHomeDto {
  curated: PublicFolderDto[];
  monthlyPick: { folder: PublicFolderDto; items: PublicFolderItemDto[] } | null;
  showcase: PublicFolderDto[];
  following: PublicFolderDto[];
  /** CV-4 추가 필드. 옛 서버 응답에는 없을 수 있다(`?? []`) */
  topPicks?: TopPickDto[];
}

export interface PracticeDayDto {
  date: string;
  seconds: number;
}

export interface PracticeTodaySongDto {
  videoId: string;
  title: string | null;
  artist: string | null;
  seconds: number;
  loops: number;
}

export interface PracticeLogDto {
  user: PublicOwnerDto;
  days: PracticeDayDto[];
  streakDays: number;
  thisWeekSeconds: number;
  today: PracticeTodaySongDto[];
}

export interface CommunityUserDto {
  id: string;
  publicName: string | null;
  isCreator: boolean;
  creatorBadge: string | null;
  creatorBio: string;
  followerCount: number;
  followingByMe: boolean;
  folders: PublicFolderDto[];
  practiceLog: PracticeLogDto | null;
}

export interface ShareSummaryDto {
  folderId: string;
  categoryId: string;
  title: string;
  isPublic: boolean;
  autoSync: boolean;
  hidden: boolean;
  itemCount: number;
  likeCount: number;
  cloneCount: number;
  publishedAt: string | null;
  publicName: string | null;
}

export interface PlaylistPreviewDto {
  playlistId: string;
  title: string;
  itemCount: number;
  remainingSongSlots: number | null;
  remainingCategorySlots: number | null;
}

export interface PlaylistLinkDto {
  expired: boolean;
  id: string;
  categoryId: string;
  playlistId: string;
  status: 'ok' | 'limit' | 'shared' | 'not_found' | 'too_large' | 'error';
  pendingCount: number;
  lastCheckedAt: string | null;
}

export interface PlaylistImportResultDto {
  notRead: number;
  link: PlaylistLinkDto | null;
  categoryId: string;
  categoryCreated: boolean;
  playlistTitle: string;
  imported: number;
  alreadyInLibrary: number;
  skippedLimit: number;
  skippedUnavailable: number;
}

/** LB-1 POST /api/v1/songs/batch 응답 */
export interface SongBatchResultDto {
  categoryId: string | null;
  categoryCreated: boolean;
  imported: number;
  alreadyInLibrary: number;
  skippedLimit: number;
  /** 새로 만든 곡 + 분류에 연결된 기존 곡(요청 순서) */
  songs: SongDto[];
}

export type SongBatchBody =
  | { videoIds: string[] }
  | { videoIds: string[]; categoryId: string }
  | { videoIds: string[]; newCategory: true; categoryName: string };

export interface PublicPartStatDto {
  name: string;
  a: number;
  b: number;
  rate: number;
  completed: boolean;
  seconds: number;
  loops: number;
}

export interface PublicEpisodeLogDto {
  postId: string;
  sessionId: string;
  owner: PublicOwnerDto;
  videoId: string;
  youtubeTitle: string | null;
  youtubeArtist: string | null;
  title: string;
  comment: string;
  publishedAt: string;
  date: string;
  seconds: number;
  loops: number;
  a: number | null;
  b: number | null;
  rate: number | null;
  coveragePct: number;
  partStats: PublicPartStatDto[];
  likeCount: number;
  likedByMe: boolean;
  /** S3b-1 §4.3: 서버는 항상 배열을 준다(청취 UI는 S3b-4). */
  attachments?: PublicCardAttachmentDto[];
}

export interface PublicCardAttachmentDto {
  attachmentId: string;
  kind: string;
  mime: string;
  durationSec: number;
}

export interface MyCardAttachmentDto {
  attachmentId: string;
  sourceTakeId: string;
  mime: string;
  durationSec: number;
  readyAt: string;
}

export interface ShareConsentDto {
  noticeVersion: number;
  requiredVersion: number;
  cardShareAllowed: boolean;
  recordingAllowed: boolean;
  consentedVersion: number | null;
  consentedAt: string | null;
  recordingWithdrawnAt: string | null;
}

/** S3b-1 §4.4 공유 요청의 attachment. 키 생략 = 유지. */
export type ShareAttachmentInput =
  | { mode: 'keep' }
  | { mode: 'none' }
  | { mode: 'replace'; takeId: string; originalConfirmed: true; uploadId?: string };

export interface EpisodeLogListResponse {
  posts: PublicEpisodeLogDto[];
  next: string | null;
}

export interface EpisodeReportCountsDto {
  open: number;
  resolved: number;
  dismissed: number;
}

export interface MyEpisodeLogDto {
  postId: string;
  sessionId: string;
  title: string;
  comment: string;
  publishedAt: string;
  status: 'published' | 'tier_paused' | 'moderation_hidden' | string;
  hiddenAt: string | null;
  hiddenReason: string | null;
  tierPausedAt: string | null;
  withdrawnAt: string | null;
  createdAt: string;
  updatedAt: string;
  canRepublish: boolean;
  reportCounts: EpisodeReportCountsDto;
  card: PublicEpisodeLogDto | null;
  /** ready 첨부만, 없으면 null(S3b-1 §4.3). */
  attachment?: MyCardAttachmentDto | null;
}

export interface MyEpisodeLogListResponse {
  posts: MyEpisodeLogDto[];
  next: string | null;
}

export interface ShareEpisodeResponse {
  post: MyEpisodeLogDto;
}

export interface WithdrawEpisodeResponse {
  ok: boolean;
}

export interface ReportEpisodeResponse {
  reportId: string;
}

const EXT: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/webm': 'weba',
  'audio/ogg': 'ogg',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/aac': 'aac',
};

function getAuthRef() {
  const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
  return win.ULAuth || auth;
}

function captureSession(A: typeof auth): () => void {
  const uid = A.getSession()?.user?.id;
  const generation = typeof A.getSessionGeneration === 'function' ? A.getSessionGeneration() : null;
  return () => {
    if (uid !== A.getSession()?.user?.id ||
        generation !== (typeof A.getSessionGeneration === 'function' ? A.getSessionGeneration() : null)) {
      const error = new Error('Request is no longer current');
      error.name = 'AbortError';
      throw error;
    }
  };
}

let migrating = false;

function isLoggedIn(): boolean {
  const A = getAuthRef();
  const sess = A && typeof A.getSession === 'function' ? A.getSession() : null;
  return !!(sess && sess.access_token);
}

function requireLogin(): void {
  if (!isLoggedIn()) {
    const err: ApiClientError = new Error(t('api.loginReq'));
    err.code = 'NOT_LOGGED_IN';
    err.status = 401;
    throw err;
  }
}

function parseMedia<T extends Partial<{ mediaType: unknown; videoId: unknown }>>(
  dto: T,
  allowLegacyEmptyVideo = false,
): T & SongMedia {
  if ((dto?.mediaType === undefined || dto.mediaType === 'youtube') &&
      typeof dto?.videoId === 'string' && dto.videoId.trim().length > 0) {
    return { ...dto, mediaType: 'youtube', videoId: dto.videoId };
  }
  if (allowLegacyEmptyVideo && dto?.mediaType === undefined && (dto?.videoId === undefined || dto?.videoId === '')) {
    return { ...dto, mediaType: 'youtube', videoId: '' };
  }
  throw new Error(t('practice.songsLoadFailed'));
}

function parseSong(dto: SongDto): SongDto {
  return parseMedia(dto);
}

function songListPath(path: string, status?: string): string {
  const qs = new URLSearchParams();
  if (status) qs.set('status', status);
  return qs.size ? path + '?' + qs.toString() : path;
}

async function listSongs(status?: string): Promise<SongDto[]> {
  requireLogin();
  const path = songListPath('/api/v1/songs', status);
  const r = await getAuthRef().apiFetch(path);
  // 응답 형태가 다르면 빈 목록으로 숨기지 않고 오류로 올린다(UXR-3: 성공 0곡과 구분)
  if (!r || !Array.isArray(r.songs)) throw new Error(t('practice.songsLoadFailed'));
  return r.songs.map(parseSong);
}

async function byVideo(videoId: string): Promise<SongDto | null> {
  requireLogin();
  const path = '/api/v1/songs/by-video/' + encodeURIComponent(videoId);
  const r = await getAuthRef().apiFetch(path);
  return r?.song == null ? null : parseSong(r.song);
}

async function createSong(input: { videoId: string; title?: string; artist?: string; rate?: number; a?: number; b?: number }): Promise<SongDto | null> {
  requireLogin();
  const body = JSON.stringify({
    videoId: input?.videoId,
    title: input?.title,
    artist: input?.artist,
    rate: input?.rate,
    a: input?.a,
    b: input?.b,
  });
  const r = await getAuthRef().apiFetch('/api/v1/songs', {
    method: 'POST',
    body,
  });
  return r?.song == null ? null : parseSong(r.song);
}

async function getSong(songId: string, signal?: AbortSignal): Promise<SongDetailResponse> {
  requireLogin();
  const path = '/api/v1/songs/' + encodeURIComponent(songId);
  const r = await getAuthRef().apiFetch(path, { signal });
  return { ...r, song: parseSong(r?.song) };
}

async function updateSong(
  songId: string,
  patch: { status?: string; memo?: string; title?: string; artist?: string; categoryIds?: string[] }
): Promise<SongDto | null> {
  requireLogin();
  const body: Record<string, unknown> = {};
  if (patch && typeof patch === 'object') {
    if (patch.status !== undefined) body.status = patch.status;
    if (patch.memo !== undefined) body.memo = patch.memo;
    if (patch.title !== undefined) body.title = patch.title;
    if (patch.artist !== undefined) body.artist = patch.artist;
    if (patch.categoryIds !== undefined) body.categoryIds = patch.categoryIds;
  }
  const path = '/api/v1/songs/' + encodeURIComponent(songId);
  const r = await getAuthRef().apiFetch(path, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return r ? r.song : null;
}

// 곡 분류 (docs/03-api-spec.md 3.7). 응답 모양이 다르면 오류(올바른 []만 빈 목록)
function categoryList(r: any): CategoryDto[] {
  if (!r || !Array.isArray(r.categories)) throw new Error(t('practice.songsLoadFailed'));
  return r.categories;
}

async function listCategories(signal?: AbortSignal): Promise<CategoryDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/categories', { signal });
  return categoryList(r);
}

async function createCategory(name: string): Promise<CategoryDto | null> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/categories', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return r ? r.category : null;
}

async function updateCategory(
  categoryId: string,
  patch: { name?: string; onHome?: boolean }
): Promise<CategoryDto | null> {
  requireLogin();
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.onHome !== undefined) body.onHome = patch.onHome;
  const r = await getAuthRef().apiFetch('/api/v1/categories/' + encodeURIComponent(categoryId), {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return r ? r.category : null;
}

async function reorderCategories(ids: string[]): Promise<CategoryDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/categories/order', {
    method: 'PUT',
    body: JSON.stringify({ ids }),
  });
  return categoryList(r);
}

async function removeCategory(categoryId: string): Promise<{ ok: boolean }> {
  requireLogin();
  await getAuthRef().apiFetch('/api/v1/categories/' + encodeURIComponent(categoryId), {
    method: 'DELETE',
  });
  return { ok: true };
}

// SL-2 ⑥: 보이는 폴더의 곡 id를 새 순서대로 보낸다. 응답 = GET /songs와 같은 전체 목록·순서
async function reorderSongs(ids: string[]): Promise<SongDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch(songListPath('/api/v1/songs/order'), {
    method: 'PUT',
    body: JSON.stringify({ ids }),
  });
  if (!r || !Array.isArray(r.songs)) throw new Error(t('practice.orderSaveFailed'));
  return r.songs.map(parseSong);
}

// UXP: 곡 제목 일괄 변경. 응답 = GET /songs와 같은 전체 목록
async function batchUpdateSongTitles(items: Array<{ id: string; title: string }>): Promise<SongDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch(songListPath('/api/v1/songs/titles'), {
    method: 'PATCH',
    body: JSON.stringify({ items }),
  });
  if (!r || !Array.isArray(r.songs)) throw new Error(t('practice.songSaveFailed'));
  return r.songs.map(parseSong);
}

async function removeSong(songId: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path = '/api/v1/songs/' + encodeURIComponent(songId);
  await getAuthRef().apiFetch(path, {
    method: 'DELETE',
  });
  return { ok: true };
}

async function listPresets(songId: string): Promise<PresetListResponse> {
  requireLogin();
  const path = '/api/v1/songs/' + encodeURIComponent(songId) + '/presets';
  return await getAuthRef().apiFetch(path);
}

async function putPreset(
  songId: string,
  input: UpsertPresetInput
): Promise<PresetEnvelope> {
  requireLogin();
  const path = '/api/v1/songs/' + encodeURIComponent(songId) + '/presets';
  return await getAuthRef().apiFetch(path, {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

async function deletePreset(songId: string, presetId: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path =
    '/api/v1/songs/' +
    encodeURIComponent(songId) +
    '/presets/' +
    encodeURIComponent(presetId);
  return await getAuthRef().apiFetch(path, {
    method: 'DELETE',
  });
}

function saveProgress(
  body: SaveProgressInput,
  opts?: { keepalive?: boolean }
): Promise<SaveProgressResponse> {
  try {
    requireLogin();
  } catch (e) {
    return Promise.reject(e);
  }
  const input = body || ({} as SaveProgressInput);
  const options = opts || {};
  const payload = {
    songId: input.songId,
    pos: input.pos,
    a: input.a,
    b: input.b,
    rate: input.rate,
    date: input.date,
    addSeconds: input.addSeconds,
    addLoops: input.addLoops,
  };
  const jsonBody = JSON.stringify(payload);
  const A = getAuthRef();

  if (options.keepalive === true) {
    const sess = A.getSession();
    const token = sess ? sess.access_token : '';
    if (!token) return Promise.reject(Object.assign(new Error(t('api.loginReq')), { status: 401, code: 'NOT_LOGGED_IN' }));
    const current = captureSession(A);
    let url: string;
    try { url = resolveApiUrl('/api/v1/practice/save'); }
    catch (error) { return Promise.reject(error); }
    return fetch(url, {
      method: 'POST',
      keepalive: true,
      headers: {
        Authorization: 'Bearer ' + token,
        'Accept-Language': getLang(),
        'Content-Type': 'application/json; charset=utf-8',
      },
      body: jsonBody,
    }).then(async (res) => {
      const data = res.status === 204 ? null : await res.json().catch(() => null);
      current();
      if (!res.ok) {
        const msg = (data && (data.message || data.error)) || t('api.reqFailedStatus', { status: res.status });
        const err: ApiClientError = new Error(msg);
        err.status = res.status;
        err.code = data && data.code ? data.code : '';
        err.data = data;
        throw err;
      }
      return data as SaveProgressResponse;
    }).catch(error => { current(); throw error; });
  }

  return A.apiFetch('/api/v1/practice/save', {
    method: 'POST',
    body: jsonBody,
  });
}

async function uploadTake(meta: TakeUploadMeta, blob: Blob): Promise<TakeDto | null> {
  const A = getAuthRef();
  const win: Record<string, any> = typeof window !== 'undefined' ? (window as any) : {};
  const me = A && typeof A.getMe === 'function' ? A.getMe() : null;
  if (me && me.storageProvider === 'drive' && win.ULDrive && typeof win.ULDrive.uploadTake === 'function') {
    requireLogin();
    return await win.ULDrive.uploadTake(meta, blob);
  }
  requireLogin();
  const m = meta || ({} as TakeUploadMeta);
  const metaPayload: Record<string, unknown> = {
    songId: m.songId,
    date: m.date,
    recordedAt: m.recordedAt,
    a: m.a,
    b: m.b,
    rate: m.rate,
    durationSec: m.durationSec,
    mime: m.mime,
  };
  if (m.replaceOldSongTakes === true) {
    metaPayload.replaceOldSongTakes = true;
  }
  const ext = EXT[m.mime] || 'webm';
  const filename = 'take.' + ext;
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metaPayload)], { type: 'application/json' }));
  form.append('file', blob, filename);
  const r = await A.apiFetch('/api/v1/takes', {
    method: 'POST',
    body: form,
  });
  return r ? r.take : null;
}

function readLocal(prefix: string): LocalSongRecord[] {
  const out: LocalSongRecord[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(prefix)) continue;
      const vid = k.slice(prefix.length);
      if (!/^[\w-]{11}$/.test(vid)) continue;
      let parsed: any = null;
      try {
        const raw = localStorage.getItem(k);
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        continue;
      }
      if (!parsed || typeof parsed !== 'object') continue;
      const pos = typeof parsed.pos === 'number' && isFinite(parsed.pos) ? parsed.pos : null;
      const a = typeof parsed.a === 'number' && isFinite(parsed.a) ? parsed.a : null;
      const b = typeof parsed.b === 'number' && isFinite(parsed.b) ? parsed.b : null;
      const rate = typeof parsed.rate === 'number' && isFinite(parsed.rate) ? parsed.rate : null;
      const date = typeof parsed.date === 'string' ? parsed.date : null;
      out.push({ videoId: vid, pos, a, b, rate, date });
    }
  } catch {
    return [];
  }
  return out;
}

export function listLocalSongs(): LocalSongRecord[] {
  const items = readLocal('ulp:v:');
  items.sort((x, y) => {
    if (x.date && y.date) return y.date.localeCompare(x.date);
    if (x.date) return -1;
    if (y.date) return 1;
    return 0;
  });
  return items;
}

async function listSessions(params?: { from?: string; to?: string; today?: string }): Promise<SessionListResponse> {
  requireLogin();
  const p = params || {};
  const qs = new URLSearchParams();
  if (p.from) qs.set('from', p.from);
  if (p.to) qs.set('to', p.to);
  if (p.today) qs.set('today', p.today);
  const queryString = qs.toString();
  const path = '/api/v1/sessions' + (queryString ? '?' + queryString : '');
  const r = await getAuthRef().apiFetch(path);
  return { ...r, sessions: r.sessions.map((item: SessionWithSongDto) => parseMedia(item, true)) };
}

async function updateMemo(sessionId: string, memo: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path = '/api/v1/sessions/' + encodeURIComponent(sessionId);
  return await getAuthRef().apiFetch(path, {
    method: 'PATCH',
    body: JSON.stringify({ memo: String(memo ?? '') }),
  });
}

// SL-2 ⑩: 세션 하나 삭제(녹음 기록·공유 카드 함께). 없는·남의 세션은 404
async function deleteSession(sessionId: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path = '/api/v1/sessions/' + encodeURIComponent(sessionId);
  await getAuthRef().apiFetch(path, { method: 'DELETE' });
  return { ok: true };
}

async function shareEpisode(
  sessionId: string,
  input: { title?: string; comment?: string; attachment?: ShareAttachmentInput },
  signal?: AbortSignal
): Promise<ShareEpisodeResponse> {
  requireLogin();
  const path = '/api/v1/sessions/' + encodeURIComponent(sessionId) + '/share';
  const body: Record<string, unknown> = {
    title: String(input?.title ?? ''),
    comment: String(input?.comment ?? ''),
  };
  // 키 생략 = 유지(S3b-1 §4.4). 녹음 없는 첫 게시에는 attachment 키를 보내지 않는다.
  if (input?.attachment) body.attachment = input.attachment;
  return await getAuthRef().apiFetch(path, { method: 'POST', body: JSON.stringify(body), signal });
}

/** S3b-2 D4: Drive 녹음 사본을 서버에 올린다(multipart takeId + file). */
async function uploadShareAttachment(
  sessionId: string,
  takeId: string,
  file: Blob,
  signal?: AbortSignal
): Promise<{ uploadId: string; expiresAt: string }> {
  requireLogin();
  const path = '/api/v1/sessions/' + encodeURIComponent(sessionId) + '/share/uploads';
  const form = new FormData();
  form.append('takeId', takeId);
  form.append('file', file, 'recording.' + (EXT[file.type] || 'webm'));
  const r = await getAuthRef().apiFetch(path, { method: 'POST', body: form, signal });
  if (!r || typeof r.uploadId !== 'string' || !r.uploadId || typeof r.expiresAt !== 'string') {
    throw new Error(t('episode.err.attachInvalid'));
  }
  return { uploadId: r.uploadId, expiresAt: r.expiresAt };
}

async function removeShareAttachment(sessionId: string, signal?: AbortSignal): Promise<{ ok: true; removed: number }> {
  requireLogin();
  const path = '/api/v1/sessions/' + encodeURIComponent(sessionId) + '/share/attachment';
  const r = await getAuthRef().apiFetch(path, { method: 'DELETE', signal });
  if (!r || r.ok !== true || typeof r.removed !== 'number') throw new Error(t('episode.err.generic'));
  return { ok: true, removed: r.removed };
}

function readShareConsent(r: any): ShareConsentDto {
  // 모르는 응답({} 등)을 "동의됨/안 됨"으로 추측하지 않는다.
  if (!r || typeof r.cardShareAllowed !== 'boolean' || typeof r.recordingAllowed !== 'boolean' ||
      typeof r.noticeVersion !== 'number' || typeof r.requiredVersion !== 'number') {
    throw new Error(t('episode.err.generic'));
  }
  return {
    noticeVersion: r.noticeVersion,
    requiredVersion: r.requiredVersion,
    cardShareAllowed: r.cardShareAllowed,
    recordingAllowed: r.recordingAllowed,
    consentedVersion: typeof r.consentedVersion === 'number' ? r.consentedVersion : null,
    consentedAt: typeof r.consentedAt === 'string' ? r.consentedAt : null,
    recordingWithdrawnAt: typeof r.recordingWithdrawnAt === 'string' ? r.recordingWithdrawnAt : null,
  };
}

async function getShareConsent(signal?: AbortSignal): Promise<ShareConsentDto> {
  requireLogin();
  return readShareConsent(await getAuthRef().apiFetch('/api/v1/community/me/share-consent', { signal }));
}

async function agreeShareConsent(noticeVersion: number, signal?: AbortSignal): Promise<ShareConsentDto> {
  requireLogin();
  return readShareConsent(await getAuthRef().apiFetch('/api/v1/community/me/share-consent', {
    method: 'POST',
    body: JSON.stringify({ noticeVersion }),
    signal,
  }));
}

/** S3b-4 D3: 카드 첨부 재생 주소(5분 서명). 매번 새로 받고 캐시하지 않는다. */
async function communityAttachmentUrl(
  postId: string,
  attachmentId: string,
  signal?: AbortSignal
): Promise<{ url: string; expiresIn: number }> {
  requireLogin();
  const path = '/api/v1/community/episode-logs/' + encodeURIComponent(postId) +
    '/attachments/' + encodeURIComponent(attachmentId) + '/url';
  const r = await getAuthRef().apiFetch(path, { signal });
  if (!r || typeof r.url !== 'string' || !r.url) throw new Error(t('episode.recordingError'));
  return { url: r.url, expiresIn: typeof r.expiresIn === 'number' ? r.expiresIn : 0 };
}

export interface ShareImpactDto { cards: number; attachments: number }

/** S3b-2 D11: 삭제 전 공유 영향 개수. songId·takeId 중 하나만. */
async function communityShareImpact(
  query: { songId: string } | { takeId: string },
  signal?: AbortSignal
): Promise<ShareImpactDto> {
  requireLogin();
  const qs = 'songId' in query
    ? 'songId=' + encodeURIComponent(query.songId)
    : 'takeId=' + encodeURIComponent(query.takeId);
  const r = await getAuthRef().apiFetch('/api/v1/community/me/share-impact?' + qs, { signal });
  if (!r || typeof r.cards !== 'number' || typeof r.attachments !== 'number') throw new Error(t('episode.err.generic'));
  return { cards: r.cards, attachments: r.attachments };
}

/** S3b-4 D7: 영향 조회를 최대 timeoutMs 기다린다. 실패·시간 초과면 null(삭제 확인은 기본 문구로 진행). */
async function shareImpactOrNull(
  query: { songId: string } | { takeId: string },
  timeoutMs = 3000
): Promise<ShareImpactDto | null> {
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      communityShareImpact(query, ctrl.signal),
      new Promise<null>((resolve) => { timer = setTimeout(() => { ctrl.abort(); resolve(null); }, timeoutMs); }),
    ]);
  } catch {
    return null;
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

/** S3b-1 §4.2: 녹음 첨부 동의 철회. removeExisting=true면 기존 첨부도 모두 삭제. */
async function withdrawRecordingConsent(
  removeExisting: boolean,
  signal?: AbortSignal
): Promise<{ consent: ShareConsentDto; removedAttachments: number }> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/community/me/share-consent/withdraw-recording', {
    method: 'POST',
    body: JSON.stringify({ removeExisting: removeExisting === true }),
    signal,
  });
  if (!r || typeof r.removedAttachments !== 'number') throw new Error(t('episode.err.generic'));
  return { consent: readShareConsent(r.consent), removedAttachments: r.removedAttachments };
}

async function withdrawShareEpisode(sessionId: string, signal?: AbortSignal): Promise<WithdrawEpisodeResponse> {
  requireLogin();
  const path = '/api/v1/sessions/' + encodeURIComponent(sessionId) + '/share';
  return await getAuthRef().apiFetch(path, {
    method: 'DELETE', signal,
  });
}

async function getTakeUrl(takeId: string): Promise<{ url: string; expiresIn: number }> {
  requireLogin();
  const path = '/api/v1/takes/' + encodeURIComponent(takeId) + '/url';
  return await getAuthRef().apiFetch(path);
}

async function removeTake(takeId: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path = '/api/v1/takes/' + encodeURIComponent(takeId);
  return await getAuthRef().apiFetch(path, {
    method: 'DELETE',
  });
}

async function toggleTakeComplete(
  takeId: string,
  completed: boolean
): Promise<{ ok: boolean; take: TakeDto }> {
  requireLogin();
  const path = '/api/v1/takes/' + encodeURIComponent(takeId) + '/complete';
  return await getAuthRef().apiFetch(path, {
    method: 'PATCH',
    body: JSON.stringify({ completed }),
  });
}

async function runLocalMigration(): Promise<LocalMigrationResult> {
  if (!isLoggedIn()) {
    return { status: 'skipped', created: 0, skipped: 0, message: '' };
  }
  const A = getAuthRef();
  const me = A && typeof A.getMe === 'function' ? A.getMe() : null;
  if (!me || me.migratedLocalAt != null || migrating) {
    return { status: 'skipped', created: 0, skipped: 0, message: '' };
  }

  const own = readLocal('ulp:v:');
  const sister = readLocal('pp:v:');
  const ownVids = new Set(own.map((it) => it.videoId));
  const filteredSister = sister.filter((it) => !ownVids.has(it.videoId));

  if (own.length === 0 && filteredSister.length === 0) {
    return { status: 'skipped', created: 0, skipped: 0, message: '' };
  }

  migrating = true;
  try {
    const items: typeof own = [];
    const confirmFn = typeof window !== 'undefined' && typeof window.confirm === 'function' ? window.confirm : () => true;
    if (own.length > 0) {
      const ok = confirmFn(t('api.confirmMigrateOwn', { count: own.length }));
      if (ok) items.push(...own);
    }
    if (filteredSister.length > 0) {
      const ok = confirmFn(
        t('api.confirmMigrateSister', { count: filteredSister.length })
      );
      if (ok) items.push(...filteredSister);
    }

    items.sort((x, y) => {
      if (x.date && y.date) return y.date.localeCompare(x.date);
      if (x.date) return -1;
      if (y.date) return 1;
      return 0;
    });
    const topItems = items.slice(0, 100);

    const r = await A.apiFetch('/api/v1/songs/migrate-local', {
      method: 'POST',
      body: JSON.stringify({ items: topItems, markMigrated: true }),
    });

    if (A && typeof A.fetchMe === 'function') {
      await A.fetchMe();
    }
    return {
      status: 'done',
      created: r && typeof r.created === 'number' ? r.created : 0,
      skipped: r && typeof r.skipped === 'number' ? r.skipped : 0,
      message: '',
    };
  } catch (e: any) {
    return {
      status: 'failed',
      created: 0,
      skipped: 0,
      message: (e && e.message) || t('api.migrateFailed'),
    };
  } finally {
    migrating = false;
  }
}

async function exportZip(includeAudio?: boolean): Promise<{ blob: Blob; filename: string }> {
  requireLogin();
  const A = getAuthRef();
  const current = captureSession(A);
  const token = await A.getAccessToken();
  current();
  const qs = '?includeAudio=' + (includeAudio !== false);
  const res = await fetch(resolveApiUrl('/api/v1/export/zip' + qs), {
    headers: {
      Authorization: 'Bearer ' + token,
      'Accept-Language': getLang(),
    },
  }).catch(error => { current(); throw error; });
  current();
  if (!res.ok) {
    let errData: any = {};
    try {
      errData = await res.json();
    } catch {
      /* ignore */
    }
    current();
    const msg = (errData && (errData.message || errData.error)) || t('api.exportFailedStatus', { status: res.status });
    const err: ApiClientError = new Error(msg);
    err.status = res.status;
    err.code = (errData && errData.code) || 'EXPORT_ERROR';
    err.data = errData;
    throw err;
  }
  const cd = res.headers.get('content-disposition') || '';
  let filename = 'REDO-export.zip';
  const match = cd.match(/filename="?([^"]+)"?/);
  if (match && match[1]) {
    filename = match[1];
  }
  const blob = await res.blob().catch(error => { current(); throw error; });
  current();
  return { blob, filename };
}

async function previewNotionZip(file: Blob & { name?: string }) {
  requireLogin();
  const form = new FormData();
  form.append('file', file, (file && file.name) || 'backup.zip');
  return await getAuthRef().apiFetch('/api/v1/import/notion/preview', {
    method: 'POST',
    body: form,
  });
}

async function confirmNotionZip(previewToken: string) {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/import/notion/confirm', {
    method: 'POST',
    body: JSON.stringify({ previewToken: String(previewToken || '') }),
  });
}

function getCachedKeys(): { notion: KeySummaryDto | null } {
  try {
    const raw = localStorage.getItem('ulp:keys');
    if (!raw) return { notion: null };
    const parsed = JSON.parse(raw);
    const A = getAuthRef();
    const user = A && typeof A.getUser === 'function' ? A.getUser() : null;
    if (user && user.id && parsed && parsed.uid === user.id) {
      return {
        notion: parsed.notion || null,
      };
    }
  } catch {
    /* ignore */
  }
  return { notion: null };
}

async function listIntegrations(): Promise<IntegrationDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/integrations?appId=ulevelp');
  return r && Array.isArray(r.integrations) ? r.integrations : [];
}

async function saveNotionIntegration(input: SaveNotionInput): Promise<IntegrationDto> {
  requireLogin();
  const A = getAuthRef();
  const body = JSON.stringify({
    appId: 'ulevelp',
    token: input?.token,
    songsDb: input?.songsDb,
    sessionsDb: input?.sessionsDb,
    notesDb: input?.notesDb,
  });
  const r = await A.apiFetch('/api/v1/integrations/notion', {
    method: 'PUT',
    body,
  });
  if (A && typeof A.fetchMe === 'function') {
    await A.fetchMe();
  }
  return r;
}

async function checkIntegration(provider: 'notion' | string) {
  requireLogin();
  const path = '/api/v1/integrations/' + encodeURIComponent(provider) + '/check?appId=ulevelp';
  return await getAuthRef().apiFetch(path, {
    method: 'POST',
  });
}

async function removeIntegration(provider: 'notion' | string): Promise<{ ok: boolean }> {
  requireLogin();
  const A = getAuthRef();
  const path = '/api/v1/integrations/' + encodeURIComponent(provider) + '?appId=ulevelp';
  const r = await A.apiFetch(path, {
    method: 'DELETE',
  });
  if (A && typeof A.fetchMe === 'function') {
    await A.fetchMe();
  }
  return r && r.ok ? r : { ok: true };
}

async function syncStatus(): Promise<NotionSyncStatusDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/notion/sync/status');
}

async function syncEnable() {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/notion/sync/enable', {
    method: 'POST',
  });
}

async function syncDisable() {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/notion/sync/disable', {
    method: 'POST',
  });
}

async function syncPull() {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/notion/sync/pull', {
    method: 'POST',
  });
}

async function syncPush() {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/notion/sync/push', {
    method: 'POST',
  });
}

/** M1-3b: 티어 부족(403)·크레딧 부족(402)이면 /me(limits·credits)를 다시 받아 화면의 분석 버튼 판단을 맞춘다 */
async function refreshMeAfterAnalyzeError(err: any): Promise<void> {
  if (!err || !(err.status === 402 || err.code === 'TIER_UPGRADE_REQUIRED')) return;
  const A = getAuthRef();
  try {
    if (A && typeof A.fetchMe === 'function') await A.fetchMe();
  } catch {
    /* 원래 오류를 그대로 보여 준다 */
  }
}

/** M2-1c: startSec·endSec는 숫자일 때만 보낸다(구간 없는 요청 본문은 전과 같음 — 결과/M2-1s_노트구간서버.md §2) */
async function noteAnalyze(input: {
  url: string;
  tags: string[];
  memo?: string;
  startSec?: number | null;
  endSec?: number | null;
}): Promise<{ jobId: string; status: string; reservedCredits?: number }> {
  requireLogin();
  try {
    const body: Record<string, unknown> = { url: input?.url, tags: input?.tags, memo: input?.memo };
    if (typeof input?.startSec === 'number') body.startSec = input.startSec;
    if (typeof input?.endSec === 'number') body.endSec = input.endSec;
    const r = await getAuthRef().apiFetch('/api/v1/notes/analyze', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return { jobId: r.jobId, status: r.status, reservedCredits: r.reservedCredits };
  } catch (err: any) {
    await refreshMeAfterAnalyzeError(err);
    throw err;
  }
}

async function creditsSummary(): Promise<CreditsSummaryDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/credits');
}

/** M2-1b: 분석 전 예상 크레딧. 노트(kind 'note')도 구간을 반영한다(M2-1s), 속도는 코드 진행만 */
async function estimateCredits(input: {
  kind: 'note' | 'progression';
  url: string;
  startSec?: number | null;
  endSec?: number | null;
  pace?: 'slow' | 'normal' | 'fast';
}): Promise<CreditEstimateDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/credits/estimate', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

async function listNoteJobs(): Promise<AnalysisJobDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/notes/jobs');
  return r && Array.isArray(r.jobs) ? r.jobs : [];
}

async function getNoteJob(jobId: string): Promise<AnalysisJobDto> {
  requireLogin();
  const path = '/api/v1/notes/jobs/' + encodeURIComponent(jobId);
  return await getAuthRef().apiFetch(path);
}

async function listNotes(tag?: string, strict?: boolean): Promise<NoteSummaryDto[]> {
  requireLogin();
  let path = '/api/v1/notes';
  if (tag) path += '?tag=' + encodeURIComponent(tag);
  const r = await getAuthRef().apiFetch(path);
  if (strict && !Array.isArray(r?.notes)) throw new Error(t('home.invalidList'));
  return r && Array.isArray(r.notes) ? r.notes : [];
}

async function getNote(noteId: string): Promise<NoteDetailDto | null> {
  requireLogin();
  const path = '/api/v1/notes/' + encodeURIComponent(noteId);
  const r = await getAuthRef().apiFetch(path);
  return r && r.note ? r.note : null;
}

async function updateNote(
  noteId: string,
  patch: { memo?: string; tags?: string[]; title?: string }
): Promise<NoteDetailDto | null> {
  requireLogin();
  const body: Record<string, unknown> = {};
  if (patch) {
    if (patch.memo !== undefined) body.memo = patch.memo;
    if (patch.tags !== undefined) body.tags = patch.tags;
    if (patch.title !== undefined) body.title = patch.title;
  }
  const path = '/api/v1/notes/' + encodeURIComponent(noteId);
  const r = await getAuthRef().apiFetch(path, {
    method: 'PATCH',
    body: JSON.stringify(body),
  });
  return r && r.note ? r.note : null;
}

async function removeNote(noteId: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path = '/api/v1/notes/' + encodeURIComponent(noteId);
  await getAuthRef().apiFetch(path, {
    method: 'DELETE',
  });
  return { ok: true };
}

async function setNoteCollect(noteId: string, collect: boolean): Promise<NoteCollectResult> {
  requireLogin();
  const path = '/api/v1/notes/' + encodeURIComponent(noteId) + '/collect';
  const r = await getAuthRef().apiFetch(path, {
    method: 'PUT',
    body: JSON.stringify({ collect }),
  });
  return {
    noteId: r && r.noteId ? r.noteId : noteId,
    collect: Boolean(r && r.collect),
    progressions: r && Array.isArray(r.progressions) ? r.progressions : [],
  };
}

// ---- NT-2a: 학습 노트 워크스페이스 (NT-1 NoteWorkspaceRoutes.kt · NoteRoutes.kt PUT /notes/{id}/folder) ----

const enc = encodeURIComponent;

async function listNoteFolders(signal?: AbortSignal): Promise<NoteFolderDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/note-folders', { signal, cache: 'no-store' });
  return r && Array.isArray(r.folders) ? r.folders : [];
}

async function createNoteFolder(input: { name: string; color?: string | null }): Promise<NoteFolderDto | null> {
  requireLogin();
  const body: Record<string, unknown> = { name: input.name };
  if (input.color) body.color = input.color;
  const r = await getAuthRef().apiFetch('/api/v1/note-folders', { method: 'POST', body: JSON.stringify(body) });
  return r && r.folder ? r.folder : null;
}

async function updateNoteFolder(folderId: string, patch: { name?: string; color?: string | null }): Promise<NoteFolderDto | null> {
  requireLogin();
  const body: Record<string, unknown> = {};
  if (patch.name !== undefined) body.name = patch.name;
  if (patch.color !== undefined) body.color = patch.color;
  const r = await getAuthRef().apiFetch('/api/v1/note-folders/' + enc(folderId), { method: 'PATCH', body: JSON.stringify(body) });
  return r && r.folder ? r.folder : null;
}

async function reorderNoteFolders(ids: string[]): Promise<NoteFolderDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/note-folders/order', { method: 'PUT', body: JSON.stringify({ ids }) });
  return r && Array.isArray(r.folders) ? r.folders : [];
}

async function deleteNoteFolder(folderId: string): Promise<{ ok: boolean }> {
  requireLogin();
  await getAuthRef().apiFetch('/api/v1/note-folders/' + enc(folderId), { method: 'DELETE' });
  return { ok: true };
}

/** folder: 없으면 전부, 'none'이면 기본 노트북, uuid면 그 노트북 */
async function listNoteDocs(folder?: string, signal?: AbortSignal, strict?: boolean): Promise<NoteDocSummaryDto[]> {
  requireLogin();
  const path = '/api/v1/note-docs' + (folder ? '?folder=' + enc(folder) : '');
  const r = await getAuthRef().apiFetch(path, { signal, cache: 'no-store' });
  if (strict && !Array.isArray(r?.docs)) throw new Error(t('home.invalidList'));
  return r && Array.isArray(r.docs) ? r.docs : [];
}

async function createNoteDoc(
  input: { kind: NoteDocKind; title: string; folderId?: string | null; body?: Record<string, unknown> },
  signal?: AbortSignal,
): Promise<NoteDocDetailDto> {
  requireLogin();
  const body: Record<string, unknown> = { kind: input.kind, title: input.title, folderId: input.folderId ?? null };
  if (input.body !== undefined) body.body = input.body;
  const r = await getAuthRef().apiFetch('/api/v1/note-docs', { method: 'POST', body: JSON.stringify(body), signal },
    input.body === undefined ? undefined : 201);
  if (!r || !r.doc) throw new Error(t('notes.upload.err.storage'));
  return r.doc;
}

async function getNoteDoc(docId: string, signal?: AbortSignal): Promise<NoteDocDetailDto | null> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/note-docs/' + enc(docId), { signal, cache: 'no-store' });
  return r && r.doc ? r.doc : null;
}

async function updateNoteDoc(
  docId: string,
  patch: { title?: string; folderId?: string | null; body?: Record<string, unknown>; rev?: number },
): Promise<NoteDocDetailDto | null> {
  requireLogin();
  const body: Record<string, unknown> = {};
  if (patch.title !== undefined) body.title = patch.title;
  if (patch.folderId !== undefined) body.folderId = patch.folderId;
  if (patch.body !== undefined) body.body = patch.body;
  if (patch.rev !== undefined) body.rev = patch.rev;
  const r = await getAuthRef().apiFetch('/api/v1/note-docs/' + enc(docId), { method: 'PATCH', body: JSON.stringify(body) });
  return r && r.doc ? r.doc : null;
}

async function deleteNoteDoc(docId: string): Promise<{ ok: boolean }> {
  requireLogin();
  await getAuthRef().apiFetch('/api/v1/note-docs/' + enc(docId), { method: 'DELETE' });
  return { ok: true };
}

/** RE:DO 저장공간 업로드(multipart 파트 `file` — 진행률 없음) */
async function uploadNoteFile(docId: string, file: File, signal: AbortSignal): Promise<NoteFileDto> {
  requireLogin();
  const account = getAuthRef();
  const checkSession = captureSession(account);
  const body = new FormData();
  body.set('file', file);
  const r = await account.apiFetch('/api/v1/note-docs/' + enc(docId) + '/files', { method: 'POST', body, signal });
  checkSession();
  signal.throwIfAborted();
  if (!r || !r.file) throw new Error(t('notes.upload.err.storage'));
  return r.file;
}

/** Drive에 올린 파일을 노트 첨부로 등록(JSON, storage = drive) */
async function registerDriveNoteFile(docId: string, input: NoteDriveFileInput, signal: AbortSignal): Promise<NoteFileDto> {
  requireLogin();
  const account = getAuthRef();
  const checkSession = captureSession(account);
  const r = await account.apiFetch('/api/v1/note-docs/' + enc(docId) + '/files', {
    method: 'POST',
    body: JSON.stringify({ storage: 'drive', ...input }),
    signal,
  });
  checkSession();
  signal.throwIfAborted();
  if (!r || !r.file) throw new Error(t('notes.upload.err.storage'));
  return r.file;
}

async function getNoteFileUrl(fileId: string, signal?: AbortSignal): Promise<NoteFileUrlDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/note-files/' + enc(fileId) + '/url', { signal, cache: 'no-store' });
}

async function downloadNoteFile(fileId: string, signal: AbortSignal): Promise<Response> {
  requireLogin();
  const account = getAuthRef();
  const checkSession = captureSession(account);
  const token = await account.getAccessToken();
  checkSession();
  signal.throwIfAborted();
  if (!token) throw new Error(t('notes.errLoginRequired'));
  return fetch(resolveApiUrl('/api/v1/note-files/' + enc(fileId) + '/download'), {
    headers: { Authorization: 'Bearer ' + token, 'Accept-Language': getLang() },
    cache: 'no-store', credentials: 'omit', redirect: 'error', signal,
  });
}

async function deleteNoteFile(fileId: string): Promise<{ ok: boolean }> {
  requireLogin();
  await getAuthRef().apiFetch('/api/v1/note-files/' + enc(fileId), { method: 'DELETE' });
  return { ok: true };
}

/** AI 영상 노트를 노트북에 넣기/빼기(null = 기본 노트북) */
async function setNoteFolder(noteId: string, folderId: string | null): Promise<NoteDetailDto | null> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/notes/' + enc(noteId) + '/folder', {
    method: 'PUT',
    body: JSON.stringify({ folderId }),
  });
  return r && r.note ? r.note : null;
}

async function listNoteAnnotations(fileId: string, signal?: AbortSignal): Promise<NoteAnnotationDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/note-files/' + enc(fileId) + '/annotations', { signal, cache: 'no-store' });
  return r && Array.isArray(r.pages) ? r.pages : [];
}

/** rev = 마지막으로 받은 쪽 rev(새 쪽은 0). 다르면 409(NT-1 N9) */
async function putNoteAnnotation(
  fileId: string,
  page: number,
  data: Record<string, unknown>,
  rev: number,
  signal?: AbortSignal,
): Promise<NoteAnnotationDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/note-files/' + enc(fileId) + '/annotations/' + enc(String(page)), {
    method: 'PUT',
    body: JSON.stringify({ data, rev }),
    signal,
  });
}

async function deleteNoteAnnotation(fileId: string, page: number): Promise<{ ok: boolean }> {
  requireLogin();
  await getAuthRef().apiFetch('/api/v1/note-files/' + enc(fileId) + '/annotations/' + enc(String(page)), { method: 'DELETE' });
  return { ok: true };
}

async function listProgressions(scope?: ProgressionScope): Promise<ProgressionDto[]> {
  requireLogin();
  let path = '/api/v1/progressions';
  if (scope) path += '?scope=' + encodeURIComponent(scope);
  const r = await getAuthRef().apiFetch(path);
  return r && Array.isArray(r.progressions) ? r.progressions : [];
}

async function createProgression(input: ProgressionInput): Promise<ProgressionDto | null> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/progressions', {
    method: 'POST',
    body: JSON.stringify(input || {}),
  });
  return r && r.progression ? r.progression : null;
}

async function updateProgression(progressionId: string, patch: ProgressionInput): Promise<ProgressionDto | null> {
  requireLogin();
  const path = '/api/v1/progressions/' + encodeURIComponent(progressionId);
  const r = await getAuthRef().apiFetch(path, {
    method: 'PATCH',
    body: JSON.stringify(patch || {}),
  });
  return r && r.progression ? r.progression : null;
}

async function removeProgression(progressionId: string): Promise<{ ok: boolean }> {
  requireLogin();
  const path = '/api/v1/progressions/' + encodeURIComponent(progressionId);
  await getAuthRef().apiFetch(path, {
    method: 'DELETE',
  });
  return { ok: true };
}

async function analyzeProgression(input: {
  url: string;
  memo?: string;
  startSec?: number | null;
  endSec?: number | null;
  pace?: 'slow' | 'normal' | 'fast';
  /** GA-4: 24시간 안 같은 분석(409 DUPLICATE_ANALYSIS)을 일부러 다시 할 때 */
  force?: boolean;
}): Promise<{ jobId: string; status: string; reservedCredits?: number }> {
  requireLogin();
  try {
    const body: Record<string, unknown> = { url: input?.url, memo: input?.memo };
    if (typeof input?.startSec === 'number') body.startSec = input.startSec;
    if (typeof input?.endSec === 'number') body.endSec = input.endSec;
    if (input?.pace) body.pace = input.pace;
    if (input?.force === true) body.force = true;
    const r = await getAuthRef().apiFetch('/api/v1/progressions/analyze', {
      method: 'POST',
      body: JSON.stringify(body),
    });
    return { jobId: r.jobId, status: r.status, reservedCredits: r.reservedCredits };
  } catch (err: any) {
    await refreshMeAfterAnalyzeError(err);
    throw err;
  }
}

async function updateMe(patch: ProfilePatchInput): Promise<MeProfile> {
  requireLogin();
  const A = getAuthRef();
  if (A && typeof A.updateProfile === 'function') {
    return await A.updateProfile(patch);
  }
  const updated = await A.apiFetch('/api/v1/me', {
    method: 'PATCH',
    body: JSON.stringify(patch || {}),
  });
  if (A && typeof A.fetchMe === 'function') {
    await A.fetchMe();
  }
  return updated;
}

async function registerDriveTake(meta: DriveTakeRegisterMeta): Promise<TakeDto> {
  requireLogin();
  const payload = {
    songId: meta?.songId,
    date: meta?.date,
    recordedAt: meta?.recordedAt,
    a: meta?.a,
    b: meta?.b,
    rate: meta?.rate,
    durationSec: meta?.durationSec,
    mime: meta?.mime,
    sizeBytes: meta?.sizeBytes,
    storage: 'drive',
    storageKey: meta?.storageKey || meta?.driveFileId,
  };
  const r = await getAuthRef().apiFetch('/api/v1/takes', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return r && r.take ? r.take : r;
}

async function downloadTakeBlob(takeId: string): Promise<Blob> {
  requireLogin();
  const A = getAuthRef();
  const current = captureSession(A);
  const token =
    A && typeof A.getAccessToken === 'function'
      ? await A.getAccessToken()
      : (A && typeof A.getSession === 'function' && A.getSession()?.access_token) || '';
  current();
  const res = await fetch(resolveApiUrl('/api/v1/takes/' + encodeURIComponent(takeId) + '/download'), {
    headers: {
      Authorization: 'Bearer ' + token,
      'Accept-Language': getLang(),
    },
  }).catch(error => { current(); throw error; });
  current();
  if (!res.ok) {
    let errData: any = {};
    try {
      errData = await res.json();
    } catch {
      /* ignore */
    }
    current();
    const msg = (errData && (errData.message || errData.error)) || t('api.downloadFailedStatus', { status: res.status });
    const err: ApiClientError = new Error(msg);
    err.status = res.status;
    err.code = (errData && errData.code) || 'DOWNLOAD_ERROR';
    throw err;
  }
  const blob = await res.blob().catch(error => { current(); throw error; });
  current();
  return blob;
}

async function migrateTakeToDrive(takeId: string, driveFileId: string): Promise<TakeDto> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/takes/' + encodeURIComponent(takeId) + '/migrate-drive', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ driveFileId }),
  });
  return r && r.take ? r.take : r;
}

// owner 관리 API (계획/상용_서비스_계획.md §3-1: role은 DB에서만, 모든 쓰기에 reason 1~200자 → admin_audit)
async function adminFindUsers(email: string): Promise<AdminUserDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/admin/users?email=' + encodeURIComponent(email.trim()));
  return r && Array.isArray(r.users) ? r.users : [];
}

async function adminSetCreator(userId: string, input: AdminCreatorInput): Promise<AdminUserDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/admin/users/' + encodeURIComponent(userId) + '/creator', {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

const adminUserPath = (userId: string, tail: string): string => '/api/v1/admin/users/' + encodeURIComponent(userId) + tail;

async function adminSetTierOverride(userId: string, input: AdminTierOverrideInput): Promise<AdminUserDto> {
  requireLogin();
  return await getAuthRef().apiFetch(adminUserPath(userId, '/tier-override'), {
    method: 'PUT',
    body: JSON.stringify(input),
  });
}

async function adminAdjustCredits(userId: string, input: AdminCreditInput): Promise<{ credits: AdminUserDto['credits']; ledgerId: number }> {
  requireLogin();
  return await getAuthRef().apiFetch(adminUserPath(userId, '/credits'), {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

async function adminResetPublicName(userId: string, reason: string): Promise<{ userId: string; publicName: string | null }> {
  requireLogin();
  return await getAuthRef().apiFetch(adminUserPath(userId, '/public-name'), {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

async function adminListReports(status: AdminReportStatus, limit = 50): Promise<AdminReportDto[]> {
  requireLogin();
  const q = '?status=' + encodeURIComponent(status) + '&limit=' + encodeURIComponent(String(limit));
  const r = await getAuthRef().apiFetch('/api/v1/admin/reports' + q);
  return r && Array.isArray(r.rows) ? r.rows : [];
}

async function adminResolveReport(reportId: number, status: 'resolved' | 'dismissed', reason: string): Promise<AdminReportDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/admin/reports/' + encodeURIComponent(String(reportId)), {
    method: 'PATCH',
    body: JSON.stringify({ status, reason }),
  });
}

async function adminListAudit(opts: { targetUserId?: string; limit?: number } = {}): Promise<AdminAuditDto[]> {
  requireLogin();
  const params = new URLSearchParams();
  if (opts.targetUserId) params.set('targetUserId', opts.targetUserId);
  params.set('limit', String(opts.limit ?? 50));
  const r = await getAuthRef().apiFetch('/api/v1/admin/audit?' + params.toString());
  return r && Array.isArray(r.rows) ? r.rows : [];
}

async function adminListFolders(kind?: AdminFolderKind): Promise<AdminFolderDetail[]> {
  requireLogin();
  const q = kind ? '?kind=' + encodeURIComponent(kind) : '';
  const r = await getAuthRef().apiFetch('/api/v1/admin/shared-folders' + q);
  return r && Array.isArray(r.folders) ? r.folders : [];
}

async function adminCreateFolder(input: AdminFolderCreateInput): Promise<AdminFolderDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/admin/shared-folders', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

async function adminUpdateFolder(folderId: string, patch: AdminFolderPatch): Promise<AdminFolderDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/admin/shared-folders/' + encodeURIComponent(folderId), {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

async function adminReplaceItems(folderId: string, items: AdminFolderItemInput[], reason: string): Promise<AdminFolderDetail> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/admin/shared-folders/' + encodeURIComponent(folderId) + '/items', {
    method: 'PUT',
    body: JSON.stringify({ items, reason }),
  });
}

async function adminDeleteFolder(folderId: string, reason: string): Promise<{ id: string; deleted: boolean }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/admin/shared-folders/' + encodeURIComponent(folderId), {
    method: 'DELETE',
    body: JSON.stringify({ reason }),
  });
}

const verifiedChannelsPath = '/api/v1/admin/verified-channels';

async function adminListVerifiedChannels(signal?: AbortSignal): Promise<VerifiedChannelDto[]> {
  requireLogin();
  const response: { channels: VerifiedChannelDto[] } = await getAuthRef().apiFetch(verifiedChannelsPath, { signal });
  const channels = response?.channels;
  if (!Array.isArray(channels)) throw new Error('Invalid verified channels response');
  return channels;
}

async function adminCreateVerifiedChannel(input: { url: string; label?: string; reason: string }): Promise<VerifiedChannelDto> {
  requireLogin();
  return getAuthRef().apiFetch(verifiedChannelsPath, { method: 'POST', body: JSON.stringify(input) });
}

async function adminDeleteVerifiedChannel(id: string, reason: string): Promise<{ id: string; deleted: boolean }> {
  requireLogin();
  return getAuthRef().apiFetch(verifiedChannelsPath + '/' + encodeURIComponent(id), {
    method: 'DELETE', body: JSON.stringify({ reason }),
  });
}

async function adminFetchChannelCandidates(
  input: { channelIds: string[]; keywords: string[]; uploadsMaxPages?: number }, signal?: AbortSignal,
): Promise<ChannelCandidateResponse> {
  requireLogin();
  return getAuthRef().apiFetch(verifiedChannelsPath + '/candidates', {
    method: 'POST', body: JSON.stringify(input), signal,
  });
}

async function adminResolveYoutubeLinks(urls: string[], signal?: AbortSignal): Promise<{ items: ResolvedYoutubeItem[] }> {
  requireLogin();
  return getAuthRef().apiFetch('/api/v1/admin/youtube/resolve-links', {
    method: 'POST', body: JSON.stringify({ urls }), signal,
  });
}

// M2-23: 큐레이션 · 커뮤니티 · 내 분류 공유 · 재생목록 가져오기 (§3-1)
async function curationHome(): Promise<CurationHomeDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/curation/home');
}

async function communityFolders(
  sort: 'recent' | 'clones' | 'likes' = 'recent',
  cursor?: string | number | null
): Promise<{ folders: PublicFolderDto[]; next: string | null }> {
  requireLogin();
  const q =
    '?sort=' +
    encodeURIComponent(sort) +
    (cursor !== undefined && cursor !== null && cursor !== '' ? '&cursor=' + encodeURIComponent(String(cursor)) : '');
  const r = await getAuthRef().apiFetch('/api/v1/community/folders' + q);
  return {
    folders: r && Array.isArray(r.folders) ? r.folders : [],
    next: r && typeof r.next === 'string' ? r.next : null,
  };
}

async function communitySearchFolders(q: string, cursor?: string | number | null, signal?: AbortSignal): Promise<PublicFolderSearchResponse> {
  requireLogin();
  const params = new URLSearchParams({ q });
  if (cursor != null && cursor !== '') params.set('cursor', String(cursor));
  return getAuthRef().apiFetch('/api/v1/community/folders/search?' + params, { signal });
}

async function communityPickSong(input: CommunitySongPickInput): Promise<SongDto | null> {
  requireLogin();
  const response: { song: SongDto | null } = await getAuthRef().apiFetch('/api/v1/community/songs/pick', {
    method: 'POST', body: JSON.stringify(input),
  });
  return response?.song ?? null;
}

async function communityFolder(id: string): Promise<{ folder: PublicFolderDto; items: PublicFolderItemDto[] }> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/community/folders/' + encodeURIComponent(id));
  return {
    folder: r?.folder,
    items: r && Array.isArray(r.items) ? r.items : [],
  };
}

async function communitySetLike(id: string, on: boolean): Promise<{ liked: boolean; likeCount: number }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/community/folders/' + encodeURIComponent(id) + '/like', {
    method: on ? 'PUT' : 'DELETE',
  });
}

async function communitySetEpisodeLike(postId: string, on: boolean): Promise<{ liked: boolean; likeCount: number }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/community/episode-logs/' + encodeURIComponent(postId) + '/like', {
    method: on ? 'PUT' : 'DELETE',
  });
}

async function communityClone(
  id: string
): Promise<{ categoryId: string; imported: number; alreadyInLibrary: number; skippedLimit: number }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/community/folders/' + encodeURIComponent(id) + '/clone', {
    method: 'POST',
  });
}

async function communityReport(
  id: string,
  reason: 'spam' | 'inappropriate' | 'copyright' | 'other',
  detail?: string
): Promise<{ reportId: number }> {
  requireLogin();
  const body: { reason: string; detail?: string } = { reason };
  if (detail !== undefined && detail !== '') body.detail = detail;
  return await getAuthRef().apiFetch('/api/v1/community/folders/' + encodeURIComponent(id) + '/reports', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

async function communityUser(userId: string, options?: { signal?: AbortSignal }): Promise<CommunityUserDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/community/users/' + encodeURIComponent(userId), { signal: options?.signal });
}

async function communitySetFollow(userId: string, on: boolean): Promise<{ following: boolean; followerCount: number }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/community/follows/' + encodeURIComponent(userId), {
    method: on ? 'PUT' : 'DELETE',
  });
}

async function communityLogs(
  scope: 'all' | 'following' = 'all',
  cursor?: string | number | null,
  signal?: AbortSignal
): Promise<{ logs: PracticeLogDto[]; next: string | null }> {
  requireLogin();
  const q =
    '?scope=' +
    encodeURIComponent(scope) +
    (cursor !== undefined && cursor !== null && cursor !== '' ? '&cursor=' + encodeURIComponent(String(cursor)) : '');
  const r = await getAuthRef().apiFetch('/api/v1/community/logs' + q, { signal });
  return {
    logs: r && Array.isArray(r.logs) ? r.logs : [],
    next: r && typeof r.next === 'string' ? r.next : null,
  };
}

async function communitySetPublicName(
  name: string, options?: { signal?: AbortSignal }
): Promise<{ publicName: string | null; changedAt: string | null; nextChangeAt: string | null }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/community/me/public-name', {
    method: 'PUT',
    body: JSON.stringify({ publicName: name }),
    signal: options?.signal,
  });
}

async function communityEpisodeLogs(
  scope: 'all' | 'following' = 'all',
  cursor?: string | null
): Promise<EpisodeLogListResponse> {
  requireLogin();
  const q =
    '?scope=' +
    encodeURIComponent(scope) +
    (cursor !== undefined && cursor !== null && cursor !== '' ? '&cursor=' + encodeURIComponent(String(cursor)) : '');
  const r = await getAuthRef().apiFetch('/api/v1/community/episode-logs' + q);
  if (!r || !Array.isArray(r.posts) || !(r.next === null || (typeof r.next === 'string' && r.next.length > 0))) {
    throw new Error(t('episode.err.generic'));
  }
  return { posts: r.posts, next: r.next };
}

async function communityMyEpisodeLogs(cursor?: string | null, signal?: AbortSignal): Promise<MyEpisodeLogListResponse> {
  requireLogin();
  const q =
    cursor !== undefined && cursor !== null && cursor !== '' ? '?cursor=' + encodeURIComponent(String(cursor)) : '';
  const r = await getAuthRef().apiFetch('/api/v1/community/me/episode-logs' + q, { signal });
  if (!r || !Array.isArray(r.posts) || !(r.next === null || (typeof r.next === 'string' && r.next.length > 0))) {
    throw new Error(t('episode.err.generic'));
  }
  return { posts: r.posts, next: r.next };
}

async function communityReportEpisode(
  postId: string,
  input: { reason: string; detail?: string }
): Promise<ReportEpisodeResponse> {
  requireLogin();
  const body: { reason: string; detail?: string } = {
    reason: input.reason,
    detail: input.detail !== undefined ? String(input.detail) : '',
  };
  return await getAuthRef().apiFetch('/api/v1/community/episode-logs/' + encodeURIComponent(postId) + '/reports', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

async function getCategoryShare(id: string, signal?: AbortSignal): Promise<{ share: ShareSummaryDto | null }> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/categories/' + encodeURIComponent(id) + '/share', { signal });
  return { share: r && r.share ? r.share : null };
}

async function setCategoryShare(
  id: string,
  input: { isPublic: boolean; autoSync?: boolean; title?: string },
  signal?: AbortSignal
): Promise<{ share: ShareSummaryDto | null }> {
  requireLogin();
  const body: Record<string, unknown> = { isPublic: Boolean(input.isPublic) };
  if (input.autoSync !== undefined) body.autoSync = Boolean(input.autoSync);
  if (input.title !== undefined && input.title !== '') body.title = input.title;
  const r = await getAuthRef().apiFetch('/api/v1/categories/' + encodeURIComponent(id) + '/share', {
    method: 'PUT',
    body: JSON.stringify(body), signal,
  });
  return { share: r && r.share ? r.share : null };
}

async function republishCategoryShare(id: string, title?: string, signal?: AbortSignal): Promise<{ share: ShareSummaryDto | null }> {
  requireLogin();
  const body: Record<string, unknown> = {};
  if (title !== undefined && title !== '') body.title = title;
  const r = await getAuthRef().apiFetch('/api/v1/categories/' + encodeURIComponent(id) + '/share/republish', {
    method: 'POST',
    body: JSON.stringify(body), signal,
  });
  return { share: r && r.share ? r.share : null };
}

const linksPath = '/api/v1/songs/playlist-links';

async function playlistLinks(signal?: AbortSignal): Promise<PlaylistLinkDto[]> {
  requireLogin();
  const result = await getAuthRef().apiFetch(linksPath, { signal }, 200);
  if (!Array.isArray(result?.links)) throw new Error('Invalid playlist links');
  return result.links;
}

async function syncPlaylistLinks(signal: AbortSignal, linkId?: string): Promise<{
  links: PlaylistLinkDto[]; imported: number; linked: number;
}> {
  requireLogin();
  const result = await getAuthRef().apiFetch(linksPath + '/sync', {
    signal, method: 'POST', body: JSON.stringify(linkId ? { linkId, force: true } : {}),
  }, 200);
  if (!Array.isArray(result?.links)) throw new Error('Invalid playlist sync');
  return result;
}

async function unlinkPlaylist(id: string, signal: AbortSignal): Promise<void> {
  requireLogin();
  await getAuthRef().apiFetch(linksPath + '/' + encodeURIComponent(id), { method: 'DELETE', signal }, 204);
}

async function importPlaylistPreview(url: string): Promise<PlaylistPreviewDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/songs/import-playlist/preview?url=' + encodeURIComponent(url.trim()));
}

async function importPlaylist(
  body: { url: string; keepLinked: boolean } & ({ categoryId: string } | { newCategory: true; categoryName?: string })
): Promise<PlaylistImportResultDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/songs/import-playlist', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

// LB-3 참조 폴더(핀) — 무료 포함 전 티어, 상한 초과 시 403 PINNED_FOLDER_LIMIT_EXCEEDED
async function listPinnedFolders(): Promise<PinnedFolderDto[]> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/pinned-folders');
  return r && Array.isArray(r.folders) ? r.folders : [];
}

async function getPinnedFolder(folderId: string): Promise<{ folder: PinnedFolderDto; items: PublicFolderItemDto[] }> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/pinned-folders/' + encodeURIComponent(folderId));
  return { folder: r?.folder, items: r && Array.isArray(r.items) ? r.items : [] };
}

async function pinFolder(folderId: string): Promise<PinnedFolderToggleDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/pinned-folders/' + encodeURIComponent(folderId), { method: 'PUT' });
}

async function unpinFolder(folderId: string): Promise<PinnedFolderToggleDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/pinned-folders/' + encodeURIComponent(folderId), { method: 'DELETE' });
}

// LB-2 Smart Paste: 영상 1~50개를 한 번에 등록(한도 초과분은 서버가 건너뛴다)
async function batchCreateSongs(body: SongBatchBody, signal?: AbortSignal): Promise<SongBatchResultDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/songs/batch', {
    method: 'POST',
    body: JSON.stringify(body),
    signal,
  });
}

// ---- SC-3: 악보(마디 자르기) — SC-2 서버 ScoreRoutes.kt A1~A12 ----

export interface ScoreDto {
  id: string;
  title: string;
  mime: string;
  sizeBytes: number;
  pageCount: number | null;
  status: 'cutting' | 'ready';
  layout: ScoreLayout | null;
  tempo: ScoreTempo;
  noteFileId: string | null;
  rev: number;
  createdAt: string;
  updatedAt: string;
}
export interface ScoreRelocatedDto { anchorsMoved: number; anchorsDropped: number; tempoMoved: number; tempoDropped: number; sectionsMoved: number; sectionsDropped: number }
export interface ScoreAnchorDto { measureId: string; videoSec: number }
export interface SongScoreLinkDto { scoreId: string; anchors: ScoreAnchorDto[]; sections: ScoreSection[]; rev: number; updatedAt: string }
export interface ScoreUrlDto { url: string; expiresIn: number; mime: string; sizeBytes: number }

/** A1: 파일을 올려 악보를 만든다(multipart `file`, 선택 `title`·`noteFileId`) */
async function uploadScore(file: File, signal: AbortSignal, opts?: { title?: string; noteFileId?: string }): Promise<ScoreDto> {
  requireLogin();
  const account = getAuthRef();
  const checkSession = captureSession(account);
  const body = new FormData();
  body.set('file', file);
  if (opts?.title) body.set('title', opts.title);
  if (opts?.noteFileId) body.set('noteFileId', opts.noteFileId);
  const r = await account.apiFetch('/api/v1/scores', { method: 'POST', body, signal }, 201);
  checkSession();
  signal.throwIfAborted();
  if (!r || !r.score) throw new Error(t('score.fail.upload'));
  return r.score;
}

/** A2: NOTES 파일에서 악보를 만든다(이미 있으면 200으로 같은 악보 — 연습 모드 재진입) */
async function scoreFromNoteFile(noteFileId: string, signal?: AbortSignal): Promise<ScoreDto> {
  requireLogin();
  const account = getAuthRef();
  const checkSession = captureSession(account);
  const r = await account.apiFetch('/api/v1/scores/from-note-file', { method: 'POST', body: JSON.stringify({ noteFileId }), signal });
  checkSession();
  if (!r || !r.score) throw new Error(t('score.fail.upload'));
  return r.score;
}

async function getScore(scoreId: string, signal?: AbortSignal): Promise<ScoreDto | null> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/scores/' + enc(scoreId), { signal, cache: 'no-store' });
  return r && r.score ? r.score : null;
}

async function getScoreUrl(scoreId: string, signal?: AbortSignal): Promise<ScoreUrlDto> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/scores/' + enc(scoreId) + '/url', { signal, cache: 'no-store' });
}

async function renameScore(scoreId: string, title: string): Promise<ScoreDto | null> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/scores/' + enc(scoreId), { method: 'PATCH', body: JSON.stringify({ title }) });
  return r && r.score ? r.score : null;
}

/** A6: 자르기 결과 저장. rev가 다르면 409 SCORE_REV_CONFLICT(error.data.detail.rev) */
async function putScoreLayout(
  scoreId: string,
  input: { rev: number; layout: ScoreLayout; moved?: MovedMeasure[]; status?: 'ready' },
  signal?: AbortSignal,
): Promise<{ score: ScoreDto; relocated: ScoreRelocatedDto }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/scores/' + enc(scoreId) + '/layout', {
    method: 'PUT',
    body: JSON.stringify({ rev: input.rev, layout: input.layout, moved: input.moved ?? [], ...(input.status ? { status: input.status } : {}) }),
    signal,
  });
}

/** A7: 박자·템포 저장 */
async function putScoreTempo(scoreId: string, input: { rev: number; tempo: ScoreTempo }, signal?: AbortSignal): Promise<ScoreDto> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/scores/' + enc(scoreId) + '/tempo', { method: 'PUT', body: JSON.stringify(input), signal });
  if (!r || !r.score) throw new Error(t('score.fail.save'));
  return r.score;
}

/** A8: 악보를 NOTES 노트북에도 보관 */
async function copyScoreToNotes(scoreId: string, input: { folderId: string | null; title?: string }): Promise<{ docId: string; fileId: string }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/scores/' + enc(scoreId) + '/copy-to-notes', { method: 'POST', body: JSON.stringify(input) }, 201);
}

/** A9: 곡에 연결된 악보(없으면 link null) */
async function getSongScore(songId: string, signal?: AbortSignal): Promise<{ link: SongScoreLinkDto | null; score?: ScoreDto }> {
  requireLogin();
  const r = await getAuthRef().apiFetch('/api/v1/songs/' + enc(songId) + '/score', { signal, cache: 'no-store' });
  return { link: r?.link ?? null, score: r?.score };
}

/** A10: 곡에 악보 연결(같은 악보면 맞춤점 유지, 다른 악보면 비움) */
async function linkSongScore(songId: string, scoreId: string, signal?: AbortSignal): Promise<{ link: SongScoreLinkDto; score: ScoreDto }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/songs/' + enc(songId) + '/score', { method: 'PUT', body: JSON.stringify({ scoreId }), signal });
}

/** A11: 곡에서 악보 빼기(악보 자체는 남는다) */
async function unlinkSongScore(songId: string): Promise<{ ok: boolean }> {
  requireLogin();
  await getAuthRef().apiFetch('/api/v1/songs/' + enc(songId) + '/score', { method: 'DELETE' });
  return { ok: true };
}

/** A12: 영상 맞춤점 저장(SC-4가 쓴다) */
async function putSongScoreAnchors(songId: string, input: { rev: number; anchors: ScoreAnchorDto[] }, signal?: AbortSignal): Promise<{ link: SongScoreLinkDto }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/songs/' + enc(songId) + '/score/anchors', { method: 'PUT', body: JSON.stringify(input), signal });
}

/** DC-S: 마디 구간 목록 전체 교체. 연결 rev와 악보 rev가 모두 맞아야 한다(다르면 409) */
async function putSongScoreSections(songId: string, input: { scoreId: string; scoreRev: number; rev: number; sections: ScoreSection[] }, signal?: AbortSignal): Promise<{ link: SongScoreLinkDto }> {
  requireLogin();
  return await getAuthRef().apiFetch('/api/v1/songs/' + enc(songId) + '/score/sections', { method: 'PUT', body: JSON.stringify(input), signal });
}

export const apiClient = {
  isLoggedIn,
  getCachedKeys,
  me: {
    update: updateMe,
  },
  songs: {
    list: listSongs,
    byVideo,
    create: createSong,
    get: getSong,
    update: updateSong,
    reorder: reorderSongs,
    batchUpdateTitles: batchUpdateSongTitles,
    remove: removeSong,
    importPreview: importPlaylistPreview,
    importPlaylist,
    playlistLinks,
    syncPlaylistLinks,
    unlinkPlaylist,
    batch: batchCreateSongs,
    listPresets,
    putPreset,
    deletePreset,
  },
  categories: {
    list: listCategories,
    create: createCategory,
    update: updateCategory,
    reorder: reorderCategories,
    remove: removeCategory,
    getShare: getCategoryShare,
    setShare: setCategoryShare,
    republish: republishCategoryShare,
  },
  curation: {
    home: curationHome,
  },
  pinnedFolders: {
    list: listPinnedFolders,
    get: getPinnedFolder,
    pin: pinFolder,
    unpin: unpinFolder,
  },
  community: {
    folders: communityFolders,
    searchFolders: communitySearchFolders,
    pickSong: communityPickSong,
    folder: communityFolder,
    setLike: communitySetLike,
    clone: communityClone,
    report: communityReport,
    user: communityUser,
    setFollow: communitySetFollow,
    logs: communityLogs,
    setPublicName: communitySetPublicName,
    episodeLogs: communityEpisodeLogs,
    myEpisodeLogs: communityMyEpisodeLogs,
    reportEpisode: communityReportEpisode,
    setEpisodeLike: communitySetEpisodeLike,
    shareConsent: getShareConsent,
    agreeShareConsent,
    attachmentUrl: communityAttachmentUrl,
    shareImpact: communityShareImpact,
    shareImpactOrNull,
    withdrawRecordingConsent,
  },
  instrumentPractice: {
    async summary(today: string): Promise<{ thisWeekSeconds: number }> {
      requireLogin();
      return auth.apiFetch('/api/v1/me/instrument-practice-runs/summary?today=' + encodeURIComponent(today));
    },
    async save(id: string, date: string, seconds: number): Promise<void> {
      // Capture the current bearer synchronously so pagehide can start the request before unload.
      const token = auth.getSession()?.access_token;
      if (!token) throw new Error(t('api.loginReq'));
      const res = await fetch(resolveApiUrl('/api/v1/me/instrument-practice-runs/' + encodeURIComponent(id)), {
        method: 'PUT', keepalive: true,
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ date, seconds }),
      });
      if (!res.ok) throw new Error(res.statusText);
    },
  },
  sessions: {
    list: listSessions,
    updateMemo,
    remove: deleteSession,
    share: shareEpisode,
    withdrawShare: withdrawShareEpisode,
    uploadShareAttachment,
    removeShareAttachment,
  },
  saveProgress,
  takes: {
    upload: uploadTake,
    getUrl: getTakeUrl,
    remove: removeTake,
    complete: toggleTakeComplete,
    toggleComplete: toggleTakeComplete,
    registerDrive: registerDriveTake,
    downloadBlob: downloadTakeBlob,
    migrateToDrive: migrateTakeToDrive,
  },
  nx: {
    exportZip,
    previewNotionZip,
    confirmNotionZip,
  },
  integrations: {
    list: listIntegrations,
    saveNotion: saveNotionIntegration,
    check: checkIntegration,
    remove: removeIntegration,
  },
  notionSync: {
    status: syncStatus,
    enable: syncEnable,
    disable: syncDisable,
    pull: syncPull,
    push: syncPush,
  },
  credits: {
    summary: creditsSummary,
    estimate: estimateCredits,
  },
  notes: {
    analyze: noteAnalyze,
    listJobs: listNoteJobs,
    getJob: getNoteJob,
    list: listNotes,
    get: getNote,
    update: updateNote,
    remove: removeNote,
    setCollect: setNoteCollect,
    setFolder: setNoteFolder,
  },
  // NT-2a: 노트북·자료 노트·첨부·주석(주석 셋은 NT-2b 뷰어가 쓴다)
  noteWorkspace: {
    listNoteFolders,
    createNoteFolder,
    updateNoteFolder,
    reorderNoteFolders,
    deleteNoteFolder,
    listNoteDocs,
    createNoteDoc,
    getNoteDoc,
    updateNoteDoc,
    deleteNoteDoc,
    uploadNoteFile,
    registerDriveNoteFile,
    getNoteFileUrl,
    downloadNoteFile,
    deleteNoteFile,
    setNoteFolder,
    listNoteAnnotations,
    putNoteAnnotation,
    deleteNoteAnnotation,
  },
  scores: {
    upload: uploadScore,
    fromNoteFile: scoreFromNoteFile,
    get: getScore,
    getUrl: getScoreUrl,
    rename: renameScore,
    putLayout: putScoreLayout,
    putTempo: putScoreTempo,
    copyToNotes: copyScoreToNotes,
    songLink: getSongScore,
    link: linkSongScore,
    unlink: unlinkSongScore,
    putAnchors: putSongScoreAnchors,
    putSections: putSongScoreSections,
  },
  progressions: {
    list: listProgressions,
    create: createProgression,
    update: updateProgression,
    remove: removeProgression,
    analyze: analyzeProgression,
  },
  admin: {
    findUsers: adminFindUsers,
    setCreator: adminSetCreator,
    setTierOverride: adminSetTierOverride,
    adjustCredits: adminAdjustCredits,
    resetPublicName: adminResetPublicName,
    listReports: adminListReports,
    resolveReport: adminResolveReport,
    listAudit: adminListAudit,
    listFolders: adminListFolders,
    createFolder: adminCreateFolder,
    updateFolder: adminUpdateFolder,
    replaceItems: adminReplaceItems,
    deleteFolder: adminDeleteFolder,
    listVerifiedChannels: adminListVerifiedChannels,
    createVerifiedChannel: adminCreateVerifiedChannel,
    deleteVerifiedChannel: adminDeleteVerifiedChannel,
    fetchChannelCandidates: adminFetchChannelCandidates,
    resolveYoutubeLinks: adminResolveYoutubeLinks,
  },
  runLocalMigration,
  listLocalSongs,
  local: { listSongs: listLocalSongs },
};

if (typeof window !== 'undefined' && !window.ULData) {
  window.ULData = apiClient;
}

