// 상태 이력 타임라인 (최근 순): 언제 · 누가 · 무엇을 · 사유. 맨 위가 가장 최근이라 노랑 점으로 표시한다.
import { formatDateTime } from "@/lib/date";
import { cx } from "@/lib/cx";
import type { ReservationEventView } from "@/lib/types";
import styles from "./Timeline.module.scss";

export function Timeline({ events }: { events: ReservationEventView[] }) {
  if (events.length === 0) return <p className={styles.none}>이력이 없습니다.</p>;
  return (
    <ol className={styles.tl}>
      {events.map((e, i) => (
        <li key={e.id} className={cx(i === 0 && styles.first)}>
          <div className={cx(styles.at, "tabular-nums")}>
            {formatDateTime(e.at)} · <span>{e.actorLabel}</span>
          </div>
          <div className={styles.what}>{e.what}</div>
          {e.reason ? <div className={styles.why}>사유: {e.reason}</div> : null}
        </li>
      ))}
    </ol>
  );
}
