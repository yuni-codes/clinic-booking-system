"use client";
// 관리자용 오늘 예약 목록 (ScheduleTable): 시간 · 환자 · 진료과·의사 · 문진 · 상태 · 동작.
// 개인정보: 이름·번호는 서버(API)가 이미 마스킹해서 내려 주므로 여기서는 받은 글자를 그대로 그린다. 원본은 상세 화면에서 `번호 보기` 로만.
// 모바일(768px 이하)은 표 대신 카드 목록으로 바뀐다 (MobileAdminToday).
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { MouseEvent, ReactNode } from "react";
import { cx } from "@/lib/cx";
import { isFromControl } from "@/lib/row-click";
import type { ReservationStatus } from "@/lib/types";
import { Badge } from "./Badge";
import styles from "./ScheduleTable.module.scss";

export interface ScheduleRow {
  id: string;
  time: string;
  /** 마스킹된 이름 (김*연) */
  patient: string;
  /** 마스킹된 번호 (010-****-5678) */
  phone: string;
  department: string;
  doctor: string;
  status: ReservationStatus;
  /** 문진 작성 여부. 내용은 관리자에게 보이지 않는다. */
  intake: boolean;
  /** 지금 진행 중인 시간대 */
  now?: boolean;
}

export interface ScheduleTableProps {
  rows: ScheduleRow[];
  caption: string;
  renderAction?: (row: ScheduleRow) => ReactNode;
  /** 지정하면 줄(카드) 전체를 눌러 이 주소로 이동한다. 환자 이름은 키보드용 링크가 된다. */
  rowHref?: (row: ScheduleRow) => string;
  empty?: string;
}

export function ScheduleTable({ rows, caption, renderAction, rowHref, empty = "표시할 예약이 없습니다." }: ScheduleTableProps) {
  const router = useRouter();
  const go = (r: ScheduleRow) => (e: MouseEvent) => {
    if (rowHref && !isFromControl(e)) router.push(rowHref(r));
  };
  const who = (r: ScheduleRow, cls?: string) =>
    rowHref ? (
      <Link href={rowHref(r)} className={cx(styles.rowLink, cls)}>
        {r.patient}
      </Link>
    ) : cls ? (
      <b>{r.patient}</b>
    ) : (
      r.patient
    );
  if (rows.length === 0) return <div className={styles.empty}>{empty}</div>;
  return (
    <>
      <div className={styles.wrap}>
        <table className={styles.table}>
          <caption className={styles.caption}>{caption}</caption>
          {/* 열 너비 고정: 오전/오후 필터로 보이는 줄이 바뀌어도 열 크기가 흔들리지 않게 한다. */}
          <colgroup>
            <col className={styles.colTime} />
            <col className={styles.colWho} />
            <col />
            <col className={styles.colIntake} />
            <col className={styles.colStatus} />
            <col className={styles.colAct} />
          </colgroup>
          <thead>
            <tr>
              {["시간", "환자", "진료과 · 의사", "문진", "상태", ""].map((t, i) => (
                <th key={i} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id} className={cx(r.now && styles.now, rowHref && styles.clickable)} onClick={go(r)}>
                <td className={cx(styles.time, "tabular-nums")}>{r.time}</td>
                <td>
                  {who(r)}
                  <span className={styles.sub}>{r.phone}</span>
                </td>
                <td>
                  {r.department}
                  <span className={styles.sub}>{r.doctor}</span>
                </td>
                <td>
                  <span className={cx(styles.intake, r.intake && styles.ok)}>{r.intake ? "작성완료" : "미작성"}</span>
                </td>
                <td>
                  <Badge status={r.status} />
                </td>
                <td className={styles.act}>{renderAction?.(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ul className={styles.cards} aria-label={caption}>
        {rows.map((r) => (
          <li key={r.id} className={cx(styles.card, r.now && styles.now, rowHref && styles.clickable)} onClick={go(r)}>
            <span className={cx(styles.cardTime, "tabular-nums")}>{r.time}</span>
            <div className={styles.cardWho}>
              {who(r, styles.cardName)}
              <span>
                {r.department} · {r.doctor}
              </span>
              <span className="tabular-nums">{r.phone}</span>
            </div>
            <div className={styles.cardSide}>
              <Badge status={r.status} />
              <span className={cx(styles.intake, r.intake && styles.ok)}>{r.intake ? "문진 완료" : "문진 미작성"}</span>
              {renderAction?.(r)}
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
