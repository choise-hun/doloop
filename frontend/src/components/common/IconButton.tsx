// UX0-2 아이콘 버튼 부품 — .team_docs/rules/frontend-design.md §2 버튼 4단계 위계 3번(아이콘 버튼)·아이콘 대응표
// lucide-react는 이 파일에서만 이름 있는 import로 쓴다(test/design_rules.test.js DR-10, 트리 셰이킹).
// 새 아이콘이 필요하면 디자인 규칙의 대응표와 아래 ICONS를 함께 고친다.
import React from 'react';
import { Activity, ArrowLeft, Check, ChevronLeft, ChevronRight, Compass, Ellipsis, GripVertical, Guitar, Heart, Image, List, Lock, LogOut, Menu, Minus, Music, NotebookPen, Pause, Pencil, Play, Plus, Save, Search, Settings, Share2, Shield, SquarePlus, Trash2, Type, Undo2, Upload, Redo2, Volume2, VolumeX, X } from 'lucide-react';
import styles from './IconButton.module.css';

/** 아이콘 대응표(행동 이름 → lucide 아이콘) */
export const ICONS = {
  save: Save,
  edit: Pencil,
  settings: Settings,
  share: Share2,
  list: List,
  songList: Menu,
  disclosure: ChevronRight,
  reorder: GripVertical,
  delete: Trash2,
  close: X,
  add: Plus,
  confirm: Check,
  more: Ellipsis,
  like: Heart,
  back: ArrowLeft,
  prev: ChevronLeft,
  undo: Undo2,
  redo: Redo2,
  format: Type,
  music: Music,
  photo: Image,
  locked: Lock,
  navPlay: Play,
  play: Play,
  pause: Pause,
  minus: Minus,
  volumeOn: Volume2,
  volumeOff: VolumeX,
  search: Search,
  navPractice: Guitar,
  navTrails: Activity,
  navFeed: Compass,
  navNotes: NotebookPen,
  // UR2-1 상단 통합 내비(업로드 메뉴·계정 메뉴)
  upload: SquarePlus,
  fileUpload: Upload,
  activity: Activity,
  admin: Shield,
  logout: LogOut,
} as const;

export type IconName = keyof typeof ICONS;

export function NavIcon({ icon, size = 18 }: { icon: IconName; size?: number }): React.ReactElement {
  const Icon = ICONS[icon];
  return <Icon aria-hidden="true" focusable="false" size={size} strokeWidth={1.75} />;
}

export interface IconButtonProps
  extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label' | 'title'> {
  icon: IconName;
  /** 접근 이름과 툴팁(aria-label·title)에 함께 쓴다. 필수 */
  label: string;
  /** 정사각 한 변(px). 기본 32 */
  size?: 32 | 40;
}

/** 테두리 없는 정사각 아이콘 버튼. 평소 배경 없음, hover 때 옅은 면. type 기본값은 button(폼 안에서 제출하지 않는다) */
export const IconButton = React.forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { icon, label, size = 32, className, type = 'button', ...rest },
  ref,
) {
  const cls = [styles.iconBtn, size === 40 ? styles.size40 : styles.size32, className].filter(Boolean).join(' ');
  return (
    <button ref={ref} type={type} aria-label={label} title={label} className={cls} {...rest}>
      <NavIcon icon={icon} size={size === 40 ? 20 : 18} />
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
