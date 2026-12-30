// 관리자 오늘 현황의 숫자 하나 (StatTile). 4개를 넘기지 않는다. tone 은 상태 색 점이고 글자(label)와 항상 함께 쓴다.
import { cx } from "@/lib/cx";
import type { ReservationStatus } from "@/lib/types";
import styles from "./StatTile.module.scss";

export interface StatTileProps {
  label: string;
  value: number | string;
  unit?: string;
  tone?: ReservationStatus;
}

export function StatTile({ label, value, unit, tone }: StatTileProps) {
  return (
    <div className={cx(styles.stat, tone && styles[tone])}>
      <span className={styles.label}>{label}</span>
      <span className={cx(styles.value, "tabular-nums")}>
        {value}
        {unit ? <small>{unit}</small> : null}
      </span>
    </div>
  );
}

/** StatTile 을 한 줄로 놓는 그리드 */
export function StatTiles({ children, columns }: { children: React.ReactNode; columns?: 2 | 4 }) {
  return <div className={cx(styles.stats, columns === 4 && styles.four)}>{children}</div>;
}
