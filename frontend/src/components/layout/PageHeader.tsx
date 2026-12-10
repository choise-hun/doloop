// UR-1: 모든 화면 머리 = TRAILS 기조(디스플레이 큰 제목 + 아래 작은 설명). 하위 화면은 ← + 제목만(설명 없음).
// 사용자 결정 2026-12-10 · 진행 파일 개발산출물/진행_UR_화면정리.md
import React from 'react';
import styles from './PageHeader.module.css';

export interface PageHeaderProps {
  title: React.ReactNode;
  /** 제목 아래 작은 설명(하위 화면은 쓰지 않는다) */
  sub?: React.ReactNode;
  /** 제목 줄 오른쪽 아이콘·주 행동 */
  actions?: React.ReactNode;
  /** 제목 줄 왼쪽의 ← (하위 화면) */
  back?: React.ReactNode;
  /** 설명 아래(탭 줄 등) */
  children?: React.ReactNode;
  id?: string;
  titleId?: string;
  titleRef?: React.Ref<HTMLHeadingElement>;
  /** 프로그램으로 포커스를 옮기는 제목이면 -1 */
  titleTabIndex?: number;
  titleAlignGroup?: string;
  className?: string;
  hidden?: boolean;
  /** 'Setting'·'Profile'처럼 글자는 그대로 두고 대문자로 보인다 */
  uppercase?: boolean;
}

export function PageHeader({
  title, sub, actions, back, children, id, titleId, titleRef, titleTabIndex, titleAlignGroup, className, hidden, uppercase,
}: PageHeaderProps): React.ReactElement {
  return (
    <header id={id} className={`${styles.head}${className ? ` ${className}` : ''}`} hidden={hidden} data-page-header={back ? 'sub' : 'top'}>
      <div className={styles.row}>
        {back}
        <h1
          id={titleId}
          ref={titleRef}
          tabIndex={titleTabIndex}
          className={`page-title ${styles.title}${uppercase ? ` ${styles.upper}` : ''}`}
          data-align-group={titleAlignGroup}
        >
          {title}
        </h1>
        {actions && <div className={styles.actions}>{actions}</div>}
      </div>
      {sub && !back && <p className={`page-sub ${styles.sub}`}>{sub}</p>}
      {children}
    </header>
  );
}

/** ← 링크·버튼에 붙이는 클래스(상자 없는 44px 아이콘) */
export const pageBackClass = styles.back;
