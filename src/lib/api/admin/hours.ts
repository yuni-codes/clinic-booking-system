// 진료 시간 설정 (ScreenAdminHours). 저장하면 doctor_weekly_hour / doctor.slot_minutes 가 바뀌고,
// 같은 세션 메모리에서 환자 예약 화면의 날짜·시간 칸(getBookableDays / getDaySlots)에 바로 반영된다.
// 교체 지점: doctor_weekly_hour UPSERT + doctor.slot_minutes UPDATE + 슬롯 재발행(활성 예약 있는 슬롯은 유지, data-model.md 3.4).
// 이미 잡힌 예약은 건드리지 않는다. 새 시간표 밖에 남는 예약은 "충돌"로 세어 알려 주기만 한다.
import { minutesOf, seoulDateKey } from "../../date";
import { DEPARTMENTS, DOCTORS } from "../../mock/data";
import { buildDaySlots } from "../../mock/schedule";
import { store } from "../../mock/store";
import {
  fail,
  ok,
  type AdminSession,
  type ApiResult,
  type Doctor,
  type DoctorWeeklyHour,
} from "../../types";
import { latency } from "../delay";
import { upcomingClosuresOf } from "./closures";
import { READ_MS, WRITE_MS, isActiveStatus, requireAdmin } from "./internal";

export const SLOT_MINUTE_OPTIONS = [10, 15, 20, 30] as const;

export interface HoursDraft {
  weeklyHours: DoctorWeeklyHour[];
  slotMinutes: number;
}

export interface DoctorHours {
  doctorId: string;
  name: string;
  title: string;
  departmentName: string;
  isActive: boolean;
  weeklyHours: DoctorWeeklyHour[];
  slotMinutes: number;
  closures: ReturnType<typeof upcomingClosuresOf>;
  lastSaved: { at: string; by: string } | null;
}

export async function getDoctorHours(
  actor: AdminSession | null,
  doctorId: string,
): Promise<ApiResult<DoctorHours>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor) return fail("NOT_FOUND", "의사를 찾을 수 없습니다. 목록에서 다시 선택해 주세요.");
  return ok({
    doctorId: doctor.id,
    name: doctor.name,
    title: doctor.title,
    departmentName: DEPARTMENTS.find((d) => d.id === doctor.departmentId)?.name ?? "",
    isActive: doctor.isActive,
    weeklyHours: doctor.weeklyHours.map((h) => ({ ...h })),
    slotMinutes: doctor.slotMinutes,
    closures: upcomingClosuresOf(doctor.id),
    lastSaved: store.hoursSavedAt.get(doctor.id) ?? null,
  });
}

function validate(draft: HoursDraft): string | null {
  if (!SLOT_MINUTE_OPTIONS.includes(draft.slotMinutes as 10)) return "예약 간격은 10 · 15 · 20 · 30분 중에서 골라 주세요.";
  const label = ["월", "화", "수", "목", "금", "토", "일"];
  for (const h of draft.weeklyHours) {
    if (!h.isOpen) continue;
    const name = label[h.weekday - 1];
    const valid = (t?: string) => !!t && /^([01]\d|2[0-3]):[0-5]\d$/.test(t);
    if (!valid(h.startTime) || !valid(h.endTime)) return `${name}요일 진료 시간을 00:00 형식으로 입력해 주세요.`;
    if (minutesOf(h.endTime!) <= minutesOf(h.startTime!)) return `${name}요일 종료 시각은 시작 시각보다 늦어야 합니다.`;
    if (h.lunchStart || h.lunchEnd) {
      if (!valid(h.lunchStart) || !valid(h.lunchEnd)) return `${name}요일 점심시간을 00:00 형식으로 입력해 주세요.`;
      const ls = minutesOf(h.lunchStart!);
      const le = minutesOf(h.lunchEnd!);
      if (le <= ls || ls < minutesOf(h.startTime!) || le > minutesOf(h.endTime!)) {
        return `${name}요일 점심시간은 진료 시간 안에 있어야 하고 종료가 시작보다 늦어야 합니다.`;
      }
    }
  }
  return null;
}

function countConflicts(doctor: Doctor, draft: HoursDraft): number {
  const now = new Date().toISOString();
  const next: Doctor = { ...doctor, weeklyHours: draft.weeklyHours, slotMinutes: draft.slotMinutes };
  const valid = new Map<string, Set<string>>();
  let conflicts = 0;
  for (const r of store.reservations) {
    if (r.doctorId !== doctor.id || !isActiveStatus(r) || r.slotId.startsWith("walkin:") || r.startAt <= now) continue;
    const date = seoulDateKey(new Date(r.startAt));
    if (!valid.has(date)) valid.set(date, new Set(buildDaySlots(next, date).map((s) => s.startAt)));
    if (!valid.get(date)!.has(r.startAt)) conflicts += 1;
  }
  return conflicts;
}

/** 값을 바꾸는 동안 호출한다. 새 시간표 밖에 남는 앞으로의 예약 수. */
export async function previewHoursConflicts(
  actor: AdminSession | null,
  doctorId: string,
  draft: HoursDraft,
): Promise<ApiResult<{ conflicts: number }>> {
  await latency(120);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor) return fail("NOT_FOUND", "의사를 찾을 수 없습니다. 목록에서 다시 선택해 주세요.");
  if (validate(draft)) return ok({ conflicts: 0 });
  return ok({ conflicts: countConflicts(doctor, draft) });
}

export async function saveDoctorHours(
  actor: AdminSession | null,
  doctorId: string,
  draft: HoursDraft,
): Promise<ApiResult<{ conflicts: number; savedAt: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor) return fail("NOT_FOUND", "의사를 찾을 수 없습니다. 목록에서 다시 선택해 주세요.");
  const bad = validate(draft);
  if (bad) return fail("VALIDATION", bad);
  const conflicts = countConflicts(doctor, draft);
  doctor.weeklyHours = [1, 2, 3, 4, 5, 6, 7].map((weekday) => {
    const h = draft.weeklyHours.find((x) => x.weekday === weekday);
    if (!h || !h.isOpen) return { weekday, isOpen: false };
    return {
      weekday,
      isOpen: true,
      startTime: h.startTime,
      endTime: h.endTime,
      ...(h.lunchStart && h.lunchEnd ? { lunchStart: h.lunchStart, lunchEnd: h.lunchEnd } : {}),
    };
  });
  doctor.slotMinutes = draft.slotMinutes;
  const savedAt = new Date().toISOString();
  store.hoursSavedAt.set(doctor.id, { at: savedAt, by: actor!.name });
  return ok({ conflicts, savedAt });
}
