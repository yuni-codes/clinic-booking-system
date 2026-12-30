// 관리자 화면 머리: (경로) 제목 + 한 줄 설명 + 오른쪽 동작. 화면당 h1 은 하나.
import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./admin.module.scss";

export function PageHead({
  title,
  description,
  actions,
  crumb,
  titleAside,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  /** 상위 화면 경로. 예약 상세에서 "예약 관리 › 예약 상세" */
  crumb?: { href: string; label: string; current: string };
  /** 제목 옆 (상태 배지 등) */
  titleAside?: ReactNode;
}) {
  return (
    <>
      {crumb ? (
        <nav className={styles.crumb} aria-label="경로">
          <Link href={crumb.href}>{crumb.label}</Link>
          <span aria-hidden="true">›</span>
          <span aria-current="page">{crumb.current}</span>
        </nav>
      ) : null}
      <div className={styles.head}>
        <div>
          {titleAside ? (
            <div style={{ display: "flex", alignItems: "center", gap: "var(--space-3)", flexWrap: "wrap" }}>
              <h1>{title}</h1>
              {titleAside}
            </div>
          ) : (
            <h1>{title}</h1>
          )}
          {description ? <p>{description}</p> : null}
        </div>
        {actions ? <div className={styles.headActions}>{actions}</div> : null}
      </div>
    </>
  );
}
