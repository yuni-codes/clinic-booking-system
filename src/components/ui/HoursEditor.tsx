"use client";
// 요일별 진료 여부 · 진료 시간 · 점심시간과 예약 간격을 설정하는 편집기 (HoursEditor). 여기서 정한 값으로 TimeSlotGrid 의 칸이 만들어진다.
// 점심 입력이 없는 요일(예: 토요일 오전 진료)은 `점심시간 넣기` 로 추가할 수 있다. 저장 버튼 등은 footer 로 받는다.
import { Input } from "@mantine/core";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import type { DoctorWeeklyHour } from "@/lib/types";
import { Button } from "./Button";
import { Select } from "./Select";
import { Switch } from "./Switch";
import styles from "./HoursEditor.module.scss";

const DAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"] as const;
const INTERVALS = [10, 15, 20, 30];

export interface HoursEditorProps {
  /** weekday 1(월)…7(일) 7개 */
  weeklyHours: DoctorWeeklyHour[];
  /** 예약 간격(분) 10 | 15 | 20 | 30 */
  slotMinutes: number;
  onChange: (next: { weeklyHours: DoctorWeeklyHour[]; slotMinutes: number }) => void;
  footer?: ReactNode;
}

/** 숫자만 받아 HH:mm 으로 자동 콜론 */
function formatTimeInput(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 4);
  return digits.length > 2 ? `${digits.slice(0, 2)}:${digits.slice(2)}` : digits;
}

export function HoursEditor({ weeklyHours, slotMinutes, onChange, footer }: HoursEditorProps) {
  function patch(weekday: number, change: Partial<DoctorWeeklyHour>) {
    onChange({
      weeklyHours: weeklyHours.map((h) => (h.weekday === weekday ? { ...h, ...change } : h)),
      slotMinutes,
    });
  }

  function timeInput(h: DoctorWeeklyHour, key: "startTime" | "endTime" | "lunchStart" | "lunchEnd", label: string) {
    return (
      <Input
        className={cx(styles.time, "tabular-nums")}
        inputMode="numeric"
        maxLength={5}
        placeholder="00:00"
        value={h[key] ?? ""}
        aria-label={`${DAY_LABELS[h.weekday - 1]}요일 ${label}`}
        onChange={(e) => patch(h.weekday, { [key]: formatTimeInput(e.target.value) })}
      />
    );
  }

  return (
    <div className={styles.card}>
      <div className={styles.rows}>
        {weeklyHours.map((h) => {
          const name = DAY_LABELS[h.weekday - 1];
          const hasLunch = h.lunchStart !== undefined;
          return (
            <div key={h.weekday} className={styles.row}>
              <span className={styles.day}>{name}</span>
              <Switch
                aria-label={`${name}요일 진료`}
                checked={h.isOpen}
                onChange={(isOpen) =>
                  patch(
                    h.weekday,
                    isOpen
                      ? { isOpen, startTime: h.startTime ?? "09:00", endTime: h.endTime ?? "18:00" }
                      : { isOpen },
                  )
                }
              />
              {h.isOpen ? (
                <div className={styles.times}>
                  {timeInput(h, "startTime", "시작")}–{timeInput(h, "endTime", "종료")}
                  {hasLunch ? (
                    <>
                      <span className={styles.lunch}>점심</span>
                      {timeInput(h, "lunchStart", "점심 시작")}–{timeInput(h, "lunchEnd", "점심 종료")}
                      <Button
                        size="sm"
                        variant="quiet"
                        aria-label={`${name}요일 점심시간 빼기`}
                        onClick={() => patch(h.weekday, { lunchStart: undefined, lunchEnd: undefined })}
                      >
                        점심 빼기
                      </Button>
                    </>
                  ) : (
                    <Button
                      size="sm"
                      variant="quiet"
                      aria-label={`${name}요일 점심시간 넣기`}
                      onClick={() => patch(h.weekday, { lunchStart: "13:00", lunchEnd: "14:00" })}
                    >
                      점심시간 넣기
                    </Button>
                  )}
                </div>
              ) : (
                <span className={styles.off}>휴진</span>
              )}
            </div>
          );
        })}
      </div>
      <div className={styles.foot}>
        <Select
          label="예약 간격"
          value={String(slotMinutes)}
          onChange={(v) => onChange({ weeklyHours, slotMinutes: Number(v) })}
          options={INTERVALS.map((n) => ({ value: String(n), label: `${n}분` }))}
        />
        {footer}
      </div>
    </div>
  );
}
