// UX0-2 아이콘 버튼 부품 — .team_docs/rules/frontend-design.md §2 버튼 4단계 위계 3번(아이콘 버튼)·아이콘 대응표
// lucide-react는 이 파일에서만 이름 있는 import로 쓴다(test/design_rules.test.js DR-10, 트리 셰이킹).
// 새 아이콘이 필요하면 디자인 규칙의 대응표와 아래 ICONS를 함께 고친다.
import React from 'react';
import { Activity, ArrowRight, Check, ChevronLeft, ChevronRight, ClipboardPaste, createLucideIcon, Ellipsis, GripVertical, Heart, Image, ImageOff, List, ListFilter, Lock, LogOut, Minus, Music, Paperclip, Pause, Pencil, Play, Plus, Save, Settings, Share2, Shield, Trash2, Type, Undo2, Upload, Redo2, Volume2, VolumeX, X } from 'lucide-react';
import styles from './IconButton.module.css';

// DC-1: 메뉴 5개·계정·검색은 시안(개발산출물/명세/DC_시안.html의 IC)의 선 그림을 그대로 쓴다. lucide에 같은 모양이 없다
const TabPlay = createLucideIcon('tab-play', [['path', { d: 'M7 5v14l11-7z', key: 'a' }]]);
const TabPractice = createLucideIcon('tab-practice', [['path', { d: 'M3 7h18M3 12h18M3 17h18M8 5v14M14 5v14', key: 'a' }]]);
const TabTrails = createLucideIcon('tab-trails', [['path', { d: 'M4 6h16v14H4zM4 10.5h16M8.5 3v5M15.5 3v5', key: 'a' }]]);
const TabFeed = createLucideIcon('tab-feed', [
  ['rect', { x: '4', y: '4', width: '7', height: '7', key: 'a' }],
  ['rect', { x: '13', y: '4', width: '7', height: '7', key: 'b' }],
  ['rect', { x: '4', y: '13', width: '7', height: '7', key: 'c' }],
  ['rect', { x: '13', y: '13', width: '7', height: '7', key: 'd' }],
]);
const TabNotes = createLucideIcon('tab-notes', [['path', { d: 'M6 3h9l3 3v15H6zM9 11h6M9 15h6', key: 'a' }]]);
const Account = createLucideIcon('account', [
  ['circle', { cx: '12', cy: '9', r: '3.5', key: 'a' }],
  ['path', { d: 'M5 20c1.5-3.5 4-5 7-5s5.5 1.5 7 5', key: 'b' }],
]);

const SongList = createLucideIcon('song-list', [['path', { d: 'M5 7h14M5 12h14M5 17h9', key: 'a' }]]);

const SearchGlass = createLucideIcon('search-glass', [
  ['circle', { cx: '11', cy: '11', r: '6', key: 'a' }],
  ['path', { d: 'M20 20l-4.5-4.5', key: 'b' }],
]);

/** 아이콘 대응표(행동 이름 → lucide 아이콘) */
export const ICONS = {
  save: Save,
  edit: Pencil,
  settings: Settings,
  share: Share2,
  list: List,
  songList: SongList,
  filter: ListFilter,
  disclosure: ChevronRight,
  reorder: GripVertical,
  delete: Trash2,
  close: X,
  add: Plus,
  confirm: Check,
  more: Ellipsis,
  like: Heart,
  back: ChevronLeft,
  prev: ChevronLeft,
  undo: Undo2,
  redo: Redo2,
  format: Type,
  music: Music,
  photo: Image,
  photoOff: ImageOff,
  go: ArrowRight,
  attach: Paperclip,
  paste: ClipboardPaste,
  locked: Lock,
  navPlay: TabPlay,
  play: Play,
  pause: Pause,
  minus: Minus,
  volumeOn: Volume2,
  volumeOff: VolumeX,
  search: SearchGlass,
  navPractice: TabPractice,
  navTrails: TabTrails,
  navFeed: TabFeed,
  navNotes: TabNotes,
  // UR2-1 상단 통합 내비(계정 메뉴)
  account: Account,
  fileUpload: Upload,
  activity: Activity,
  admin: Shield,
  logout: LogOut,
} as const;

export type IconName = keyof typeof ICONS;

export function NavIcon({ icon, size = 18 }: { icon: IconName; size?: number }): React.ReactElement {
  const Icon = ICONS[icon];
  return <Icon aria-hidden="true" focusable="false" size={size} strokeWidth={1.6} />;
}

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label' | 'title'> {
  icon: IconName;
  /** 접근 이름과 툴팁(aria-label·title)에 함께 쓴다. 필수 */
  label: string;
  /** 한 변(px). 기본 32. 44는 hover가 옅은 원인 시안의 아이콘 버튼(DC-1) */
  size?: 32 | 40 | 44;
}

/** 테두리 없는 정사각 아이콘 버튼. 평소 배경 없음, hover 때 옅은 면. type 기본값은 button(폼 안에서 제출하지 않는다) */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, size = 32, className, type = 'button', ...rest },
  ref,
) {
  const cls = [styles.iconBtn, size === 44 ? styles.size44 : size === 40 ? styles.size40 : styles.size32, className].filter(Boolean).join(' ');
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={cls} {...rest}>
      <NavIcon icon={icon} size={size === 32 ? 18 : 20} />
    </button>
  );
});

/** 대화상자 머리 오른쪽 위 닫기 X(디자인 규칙 §2 대화상자 표준 1항). 푸터의 취소 버튼을 대신한다 */
export function DialogCloseButton({
  label,
  onClick,
  disabled,
  id,
  size,
  ...rest
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  id?: string;
  size?: IconButtonProps['size'];
  'data-align-group'?: string;
}): React.ReactElement {
  return <IconButton icon="close" size={size} label={label} id={id} disabled={disabled} onClick={onClick} className={styles.dialogClose} {...rest} />;
}
