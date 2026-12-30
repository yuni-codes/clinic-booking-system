// 관리자 API 가 함께 쓰는 내부 도우미. 화면은 import 하지 않는다 (index.ts 에서 내보내지 않음).
// 교체 지점: 이 파일의 조회 함수는 Drizzle 쿼리로, requireAdmin 은 서버 세션 + 역할 검사로 바뀐다.
import { formatDateTime, seoulDateKey, seoulTime } from "../../date";
import { doctorFullName } from "../../doctor";
import { maskName, maskPhone } from "../../format";
import { ADMIN_REASON_MIN_LENGTH } from "../../mock/config";
import { DEPARTMENTS, DOCTORS } from "../../mock/data";
import type { EventActor } from "../../mock/events";
import { ensureSeeded, newId, store } from "../../mock/store";
import {
  ACTIVE_RESERVATION_STATUSES,
  DESIGN_STATUS_BY_DB,
  STAFF_ROLE_LABEL,
  fail,
  type AdminReservationRow,
  type AdminSession,
  type ApiResult,
  type AuditAction,
  type Patient,
  type Reservation,
  type ReservationEvent,
  type ReservationEventView,
} from "../../types";
import { STATUS_LABEL_DB } from "../../reservation-rules";

export const READ_MS = 200;
export const WRITE_MS = 400;

/**
 * 모든 관리자 API 의 첫 줄. 실제 권한 검사는 백엔드 단계에서 서버가 세션(staff)과 역할로 한다.
 * 화면의 가드(/admin 접근 제한)는 편의일 뿐이며 보안 경계가 아니다.
 */
export function requireAdmin(actor: AdminSession | null): ApiResult<never> | null {
  ensureSeeded();
  if (!actor) return fail("UNAUTHORIZED", "관리자 로그인이 필요합니다. 로그인 후 다시 시도해 주세요.");
  const staff = store.staff.find((s) => s.id === actor.staffId);
  if (!staff || !staff.isActive) {
    return fail("UNAUTHORIZED", "사용할 수 없는 계정입니다. 시스템 관리자에게 문의해 주세요.");
  }
  return null;
}

export function eventActor(actor: AdminSession): EventActor {
  return { label: `${actor.name} (${STAFF_ROLE_LABEL[actor.role]})`, role: "staff" };
}

export function checkReason(reason: string, required: boolean): string | null {
  const text = reason.trim();
  if (required && text.length < ADMIN_REASON_MIN_LENGTH) {
    return `사유를 ${ADMIN_REASON_MIN_LENGTH}자 이상 입력해 주세요.`;
  }
  if (text.length > 500) return "사유는 500자 이하로 입력해 주세요.";
  return null;
}

export function findReservation(reservationNo: string): Reservation | undefined {
  return store.reservations.find((r) => r.reservationNo === reservationNo);
}

export function findPatient(id: string): Patient | undefined {
  return store.patients.find((p) => p.id === id);
}

export function isActiveStatus(r: Reservation): boolean {
  return ACTIVE_RESERVATION_STATUSES.includes(r.status);
}

export function noShowCountOf(patientId: string): number {
  return store.reservations.filter((r) => r.patientId === patientId && r.status === "no_show").length;
}

export function toRow(r: Reservation): AdminReservationRow {
  const doctor = DOCTORS.find((d) => d.id === r.doctorId)!;
  const department = DEPARTMENTS.find((d) => d.id === doctor.departmentId)!;
  const patient = findPatient(r.patientId)!;
  const start = new Date(r.startAt);
  return {
    id: r.id,
    reservationNo: r.reservationNo,
    date: seoulDateKey(start),
    time: seoulTime(start),
    startAt: r.startAt,
    statusDb: r.status,
    status: DESIGN_STATUS_BY_DB[r.status],
    patientId: patient.id,
    patientName: maskName(patient.name),
    phone: maskPhone(patient.phone),
    departmentId: department.id,
    departmentName: department.name,
    doctorId: doctor.id,
    doctorName: doctorFullName(doctor),
    intakeDone: store.intakes.has(r.id),
    createdVia: r.createdVia,
    isWalkIn: r.slotId.startsWith("walkin:"),
  };
}

export function recordAudit(
  actor: AdminSession,
  action: AuditAction,
  targetType: "patient" | "reservation" | "none",
  targetId: string,
): string {
  const createdAt = new Date().toISOString();
  store.audit.push({
    id: newId("audit"),
    action,
    staffId: actor.staffId,
    staffName: actor.name,
    targetType,
    targetId,
    createdAt,
  });
  return createdAt;
}

export function eventView(e: ReservationEvent): ReservationEventView {
  const res = store.reservations.find((r) => r.id === e.reservationId);
  const to = formatDateTime(e.toStartAt);
  const sms = e.notified ? " · 환자 문자 발송" : "";
  const from = e.fromStatus ? STATUS_LABEL_DB[e.fromStatus] : "";
  const toLabel = STATUS_LABEL_DB[e.toStatus];
  let what: string;
  switch (e.type) {
    case "created":
      if (res?.slotId.startsWith("walkin:")) what = `현장 접수 · ${toLabel}`;
      else if (res?.createdVia === "admin") what = `대리 예약 등록 · ${to}`;
      else what = `예약 등록 · ${to}`;
      break;
    case "rescheduled":
      what = `예약 변경 · ${e.fromStartAt ? formatDateTime(e.fromStartAt) : ""} → ${to}${sms}`;
      break;
    case "checked_in":
      what = `접수 처리 · ${from} → ${toLabel}`;
      break;
    case "completed":
      what = `진료완료 · ${from} → ${toLabel}`;
      break;
    case "no_show":
      what = `노쇼 처리 · ${from} → ${toLabel}`;
      break;
    case "cancelled":
      what = `예약 취소 · ${from} → ${toLabel}${sms}`;
      break;
    case "corrected":
      what = `상태 정정 · ${from} → ${toLabel}`;
      break;
  }
  return { id: e.id, at: e.createdAt, actorLabel: e.actorLabel, what, reason: e.reason };
}
