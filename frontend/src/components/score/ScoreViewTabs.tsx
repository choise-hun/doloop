// SC-3: PLAYER 보기 탭 `YOUTUBE | SCORES`(화면 계약 §1.1·D6). NOTES `노트북 | 코드 진행` 밑줄 탭과 같은 모양.
import React from 'react';
import { t } from '../../lib/i18n.mts';
import styles from './ScoreViewTabs.module.css';

export type PlayerView = 'video' | 'score';

export interface ScoreViewTabsProps {
  view: PlayerView;
  onChange: (view: PlayerView) => void;
  /** free 계정(me.limits.scores === false): SCORES 탭을 회색으로 두고 눌러도 바뀌지 않는다(D10) */
  scoresLocked: boolean;
  /** 탭 줄 오른쪽 끝(SC-4: 영상이 없을 때 YouTube 주소 검색 필) */
  rightSlot?: React.ReactNode;
}

export function ScoreViewTabs({ view, onChange, scoresLocked, rightSlot }: ScoreViewTabsProps): React.ReactElement {
  const tabs: Array<{ id: PlayerView; label: string; locked: boolean }> = [
    { id: 'video', label: 'YOUTUBE', locked: false },
    { id: 'score', label: 'SCORES', locked: scoresLocked },
  ];
  const move = (event: React.KeyboardEvent, from: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    for (let i = 1; i <= tabs.length; i++) {
      const next = tabs[(from + step * i + tabs.length * 2) % tabs.length];
      if (!next.locked) {
        onChange(next.id);
        document.getElementById('playerTab-' + next.id)?.focus();
        return;
      }
    }
  };
  return (
    <div className={styles.wrap} id="playerViewBar">
      <div className={styles.tabs} role="tablist" aria-label={t('score.tabs.aria')} id="playerViewTabs">
        {tabs.map((tab, index) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={'playerTab-' + tab.id}
            className={styles.tab}
            aria-selected={view === tab.id}
            aria-disabled={tab.locked || undefined}
            tabIndex={view === tab.id ? 0 : -1}
            title={tab.locked ? t('score.tabs.locked') : undefined}
            data-align-group="viewTabs:center-y,height"
            onClick={() => { if (!tab.locked) onChange(tab.id); }}
            onKeyDown={(event) => move(event, index)}
          >{tab.label}</button>
        ))}
      </div>
      {rightSlot}
    </div>
  );
}
