// 오늘 현황 (ScreenDashboard). 교체 지점: 오늘 날짜 범위의 reservation 집계 쿼리 한두 개.
import { diffMinutes, formatDate, isoWeekdayOf, minutesOf, seoulDateKey, seoulTime } from "../../date";
import { DEPARTMENTS, DOCTORS } from "../../mock/data";
import { buildDaySlots, closureCovers, isClinicDay } from "../../mock/schedule";
import { store } from "../../mock/store";
import { ok, type AdminReservationRow, type AdminSession, type ApiResult } from "../../types";
import { latency } from "../delay";
import { READ_MS, isActiveStatus, requireAdmin, toRow } from "./internal";

export interface DashboardRow extends AdminReservationRow {
  /** 지금 진행 중인 시간대(예약 시각 앞뒤 30분) */
  isNow: boolean;
}

export interface DashboardDoctor {
  doctorId: string;
  name: string;
  departmentName: string;
  done: number;
  /** 진료완료 + 남은 예약 + 노쇼 (취소 제외) */
  total: number;
  /** 진료 가능한 전체 칸 수. 막대 너비의 기준 */
  capacity: number;
  /** 지금 진료 시간 중 */
  live: boolean;
}

export interface Dashboard {
  date: string;
  dateLabel: string;
  updatedAt: string;
  stats: { total: number; waiting: number; done: number; cancelledOrNoShow: number };
  rows: DashboardRow[];
  nextPatient: DashboardRow | null;
  /** 오늘 아직 진료 전인 예약 중 문진 미작성 건수 */
  intakeMissing: number;
  doctors: DashboardDoctor[];
}

export async function getAdminDashboard(actor: AdminSession | null): Promise<ApiResult<Dashboard>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const now = new Date();
  const nowIso = now.toISOString();
  const today = seoulDateKey(now);
  const todays = store.reservations
    .filter((r) => seoulDateKey(new Date(r.startAt)) === today)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));

  const rows: DashboardRow[] = todays.map((r) => {
    const gap = diffMinutes(r.startAt, nowIso);
    return { ...toRow(r), isNow: isActiveStatus(r) && gap >= -30 && gap < 30 };
  });

  const waiting = rows.filter((r) => r.statusDb === "checked_in");
  const upcoming = rows.filter((r) => r.statusDb === "booked" && r.startAt >= nowIso);
  const nextPatient = waiting[0] ?? upcoming[0] ?? null;

  const nowTime = seoulTime(now);
  const doctors: DashboardDoctor[] = DOCTORS.filter(
    (d) => d.isActive && isClinicDay(d, today) && !closureCovers(d.id, today),
  ).map((d) => {
    const mine = todays.filter((r) => r.doctorId === d.id);
    const hour = d.weeklyHours.find((h) => h.weekday === isoWeekdayOf(today));
    const inLunch =
      hour?.lunchStart && hour.lunchEnd
        ? minutesOf(nowTime) >= minutesOf(hour.lunchStart) && minutesOf(nowTime) < minutesOf(hour.lunchEnd)
        : false;
    const live =
      !!hour?.startTime &&
      !!hour.endTime &&
      minutesOf(nowTime) >= minutesOf(hour.startTime) &&
      minutesOf(nowTime) < minutesOf(hour.endTime) &&
      !inLunch;
    return {
      doctorId: d.id,
      name: d.name,
      departmentName: DEPARTMENTS.find((x) => x.id === d.departmentId)?.name ?? "",
      done: mine.filter((r) => r.status === "completed").length,
      total: mine.filter((r) => r.status !== "cancelled").length,
      capacity: Math.max(buildDaySlots(d, today).length, mine.length),
      live,
    };
  });

  return ok({
    date: today,
    dateLabel: formatDate(today),
    updatedAt: nowIso,
    stats: {
      total: rows.length,
      waiting: waiting.length,
      done: rows.filter((r) => r.statusDb === "completed").length,
      cancelledOrNoShow: rows.filter((r) => r.statusDb === "cancelled" || r.statusDb === "no_show").length,
    },
    rows,
    nextPatient,
    intakeMissing: rows.filter((r) => (r.statusDb === "booked" || r.statusDb === "checked_in") && !r.intakeDone).length,
    doctors,
  });
}
