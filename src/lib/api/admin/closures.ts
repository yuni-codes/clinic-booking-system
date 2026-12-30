// 휴진 관리 (ScreenAdminClosures). 등록하면 같은 세션 메모리의 환자 예약 화면(DateStrip 휴진, 슬롯)에 바로 반영된다.
// 규칙: 등록 전에 그 기간에 잡힌 예약을 보여 주고, 예약이 있으면 "일괄 취소하고 환자에게 알림" / "그대로 두고 개별 연락" 중 하나를 골라야 한다(Q17).
// 교체 지점: closure INSERT + (일괄 취소 선택 시) 영향 reservation 취소 + reservation_event + notification 큐를 한 트랜잭션으로.
// 삭제하지 않고 해제(is_active=false)만 한다 (data-model.md: closure soft delete).
import { addDays, formatDate, seoulDateKey, seoulTime, type DateKey } from "../../date";
import { doctorFullName } from "../../doctor";
import { CLOSURE_PM_START } from "../../mock/config";
import { DEPARTMENTS, DOCTORS } from "../../mock/data";
import { recordEvent } from "../../mock/events";
import { newId, store } from "../../mock/store";
import {
  CLOSURE_PART_LABEL,
  fail,
  ok,
  type AdminReservationRow,
  type AdminSession,
  type ApiResult,
  type Closure,
  type ClosurePart,
  type Reservation,
} from "../../types";
import { latency } from "../delay";
import {
  READ_MS,
  WRITE_MS,
  checkReason,
  eventActor,
  isActiveStatus,
  requireAdmin,
  toRow,
} from "./internal";

export interface ClosureTarget {
  /** null = 병원 전체 */
  doctorId: string | null;
  label: string;
}

export interface ClosureView {
  id: string;
  fromDate: DateKey;
  toDate: DateKey;
  targetLabel: string;
  partLabel: string;
  reason: string;
  /** "일괄 취소 · 문자 발송 3건" / "영향 예약 없음" / "개별 연락 2건 남음" */
  handledLabel: string;
  /** 개별 연락이 남은 예약 수 (지금도 그 휴진에 걸려 있는 활성 예약) */
  pendingContact: number;
  createdByName: string;
}

export interface ClosureInput {
  doctorId: string | null;
  fromDate: DateKey;
  toDate: DateKey;
  part: ClosurePart;
}

function covers(c: ClosureInput, r: Reservation): boolean {
  const date = seoulDateKey(new Date(r.startAt));
  if (date < c.fromDate || date > c.toDate) return false;
  if (c.doctorId !== null && c.doctorId !== r.doctorId) return false;
  if (c.part === "all") return true;
  const time = seoulTime(new Date(r.startAt));
  return c.part === "am" ? time < CLOSURE_PM_START : time >= CLOSURE_PM_START;
}

function affectedOf(c: ClosureInput): Reservation[] {
  return store.reservations
    .filter((r) => isActiveStatus(r) && covers(c, r))
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
}

function targetLabel(doctorId: string | null): string {
  if (doctorId === null) return "병원 전체";
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor) return "알 수 없는 의사";
  const dept = DEPARTMENTS.find((d) => d.id === doctor.departmentId);
  return `${doctorFullName(doctor)} (${dept?.name ?? ""})`;
}

export async function listClosureTargets(actor: AdminSession | null): Promise<ApiResult<ClosureTarget[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  return ok([
    { doctorId: null, label: "병원 전체" },
    ...DOCTORS.filter((d) => d.isActive).map((d) => ({ doctorId: d.id, label: targetLabel(d.id) })),
  ]);
}

function view(c: Closure): ClosureView {
  const pendingContact = c.handling === "manual" ? affectedOf(c).length : 0;
  let handledLabel = "영향 예약 없음";
  if (c.handling === "cancelled") handledLabel = `일괄 취소 · 문자 발송 ${c.affectedCount}건`;
  if (c.handling === "manual" && c.affectedCount > 0) {
    handledLabel = pendingContact > 0 ? `개별 연락 ${pendingContact}건 남음` : `개별 연락 ${c.affectedCount}건 처리됨`;
  }
  return {
    id: c.id,
    fromDate: c.fromDate,
    toDate: c.toDate,
    targetLabel: targetLabel(c.doctorId),
    partLabel: CLOSURE_PART_LABEL[c.part],
    reason: c.reason,
    handledLabel,
    pendingContact,
    createdByName: c.createdByName,
  };
}

/** 예정된(오늘 이후 끝나는) 휴진, 날짜 빠른 순 */
export async function listAdminClosures(actor: AdminSession | null): Promise<ApiResult<ClosureView[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const today = seoulDateKey(new Date());
  return ok(
    store.closures
      .filter((c) => c.isActive && c.toDate >= today)
      .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
      .map(view),
  );
}

/** 등록 전에 그 기간에 잡힌 예약을 미리 보여 준다. 이름·번호는 마스킹된다. */
export async function previewClosureImpact(
  actor: AdminSession | null,
  input: ClosureInput,
): Promise<ApiResult<AdminReservationRow[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  if (!input.fromDate || !input.toDate || input.toDate < input.fromDate) return ok([]);
  return ok(affectedOf(input).map(toRow));
}

export async function adminCreateClosure(
  actor: AdminSession | null,
  input: ClosureInput & { reason: string; handling?: "cancel" | "keep" },
): Promise<ApiResult<{ id: string; cancelled: number; kept: number }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const bad = checkReason(input.reason, true);
  if (bad) return fail("REASON_REQUIRED", bad, { field: "reason" });
  if (!input.fromDate || !input.toDate || input.toDate < input.fromDate) {
    return fail("VALIDATION", "종료일은 시작일과 같거나 이후여야 합니다. 날짜를 다시 확인해 주세요.", {
      field: "toDate",
    });
  }
  if (input.doctorId !== null && !DOCTORS.some((d) => d.id === input.doctorId)) {
    return fail("VALIDATION", "대상을 다시 선택해 주세요.", { field: "doctorId" });
  }
  const affected = affectedOf(input);
  if (affected.length > 0 && !input.handling) {
    return fail(
      "HANDLING_REQUIRED",
      "이 기간에 잡힌 예약이 있습니다. 처리 방식을 선택해 주세요.",
      { field: "handling" },
    );
  }
  let cancelled = 0;
  if (affected.length > 0 && input.handling === "cancel") {
    for (const r of affected) {
      const from = r.status;
      r.status = "cancelled";
      r.cancelledAt = new Date().toISOString();
      r.cancelledByRole = "admin";
      r.version += 1;
      recordEvent({
        reservation: r,
        type: "cancelled",
        fromStatus: from,
        actor: eventActor(actor!),
        reason: `휴진 일괄 취소: ${input.reason.trim()}`,
        notified: true,
      });
      cancelled += 1;
    }
  }
  const closure: Closure = {
    id: newId("closure"),
    doctorId: input.doctorId,
    fromDate: input.fromDate,
    toDate: input.toDate,
    part: input.part,
    reason: input.reason.trim(),
    handling: affected.length === 0 ? "none" : input.handling === "cancel" ? "cancelled" : "manual",
    affectedCount: affected.length,
    createdByName: actor!.name,
    isActive: true,
  };
  store.closures.push(closure);
  return ok({ id: closure.id, cancelled, kept: affected.length - cancelled });
}

/** 휴진 해제. 삭제하지 않고 비활성화한다. 이미 취소한 예약은 되살아나지 않는다. */
export async function adminEndClosure(
  actor: AdminSession | null,
  id: string,
): Promise<ApiResult<{ id: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const closure = store.closures.find((c) => c.id === id && c.isActive);
  if (!closure) return fail("NOT_FOUND", "휴진을 찾을 수 없습니다. 목록을 새로고침해 주세요.");
  closure.isActive = false;
  return ok({ id });
}

/** 한 의사에게 적용되는 앞으로의 휴진(병원 전체 포함). 진료 시간 설정 화면의 휴진일 목록용. */
export function upcomingClosuresOf(doctorId: string): { id: string; label: string; reason: string; part: ClosurePart; hospitalWide: boolean }[] {
  const today = seoulDateKey(new Date());
  const horizon = addDays(today, 90);
  return store.closures
    .filter(
      (c) =>
        c.isActive &&
        c.toDate >= today &&
        c.fromDate <= horizon &&
        (c.doctorId === null || c.doctorId === doctorId),
    )
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
    .map((c) => ({
      id: c.id,
      label:
        c.fromDate === c.toDate ? formatDate(c.fromDate) : `${formatDate(c.fromDate)} – ${formatDate(c.toDate)}`,
      reason: c.reason,
      part: c.part,
      hospitalWide: c.doctorId === null,
    }));
}
