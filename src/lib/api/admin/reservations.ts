// 관리자 예약 관리: 목록 · 상세 · 상태 변경 · 일괄 처리 · 번호 보기.
// 상태 전이 규칙은 src/lib/reservation-rules.ts (서버도 같은 규칙으로 다시 검사한다).
// 교체 지점: 각 쓰기 함수는 Server Action + 트랜잭션(reservation 조건부 UPDATE(version) + reservation_event INSERT)으로 바꾼다.
// 사유가 필요한 처리(취소 · 변경 · 정정)는 서버에서도 2자 이상을 검사한다. 문자 발송은 notification 큐에 넣는다(mock 은 기록만).
import { seoulDateKey } from "../../date";
import { formatPhone, maskName } from "../../format";
import { DOCTORS } from "../../mock/data";
import { recordEvent } from "../../mock/events";
import { parseSlotId } from "../../mock/schedule";
import { ADMIN_PAGE_SIZE } from "../../mock/config";
import { store } from "../../mock/store";
import {
  BULK_TARGET,
  allowedActions,
  canBulk,
  canCorrect,
  canReschedule,
  canTransition,
  type BulkAction,
} from "../../reservation-rules";
import {
  ACTIVE_RESERVATION_STATUSES,
  DESIGN_STATUS_BY_DB,
  fail,
  ok,
  type AdminPatientBrief,
  type AdminReservationDetail,
  type AdminReservationRow,
  type AdminSession,
  type ApiResult,
  type Reservation,
  type ReservationStatus,
  type ReservationStatusDb,
} from "../../types";
import { latency } from "../delay";
import { slotState } from "../slots";
import {
  READ_MS,
  WRITE_MS,
  checkReason,
  eventActor,
  eventView,
  findPatient,
  findReservation,
  isActiveStatus,
  noShowCountOf,
  recordAudit,
  requireAdmin,
  toRow,
} from "./internal";

export interface AdminReservationFilter {
  from?: string;
  to?: string;
  departmentId?: string;
  doctorId?: string;
  /** 디자인 상태 이름. 생략하면 전체 */
  status?: ReservationStatus;
  /** 환자 이름 또는 휴대폰 번호 뒷자리(최대 4자리). 공백으로 둘을 함께 줄 수 있다. */
  q?: string;
  page?: number;
}

export interface AdminReservationPage {
  rows: AdminReservationRow[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

function matchesQuery(r: Reservation, q: string): boolean {
  const patient = findPatient(r.patientId);
  if (!patient) return false;
  const tokens = q.split(/\s+/).filter(Boolean);
  return tokens.every(
    (t) =>
      patient.name.includes(t) || (/^\d{1,4}$/.test(t) && patient.phone.slice(-4).includes(t)),
  );
}

export async function listAdminReservations(
  actor: AdminSession | null,
  filter: AdminReservationFilter,
): Promise<ApiResult<AdminReservationPage>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const q = (filter.q ?? "").trim();
  const matched = store.reservations
    .filter((r) => {
      const date = seoulDateKey(new Date(r.startAt));
      if (filter.from && date < filter.from) return false;
      if (filter.to && date > filter.to) return false;
      if (filter.status && DESIGN_STATUS_BY_DB[r.status] !== filter.status) return false;
      const doctor = DOCTORS.find((d) => d.id === r.doctorId);
      if (filter.doctorId && r.doctorId !== filter.doctorId) return false;
      if (filter.departmentId && doctor?.departmentId !== filter.departmentId) return false;
      if (q && !matchesQuery(r, q)) return false;
      return true;
    })
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const pageSize = ADMIN_PAGE_SIZE;
  const totalPages = Math.max(1, Math.ceil(matched.length / pageSize));
  const page = Math.min(Math.max(1, filter.page ?? 1), totalPages);
  return ok({
    rows: matched.slice((page - 1) * pageSize, page * pageSize).map(toRow),
    total: matched.length,
    page,
    pageSize,
    totalPages,
  });
}

function patientBrief(patientId: string): AdminPatientBrief {
  const patient = findPatient(patientId)!;
  return {
    id: patient.id,
    name: maskName(patient.name),
    birthYear: patient.birthYear ?? null,
    memberKind: patient.memberKind ?? "guest",
    visitCount: store.reservations.filter((r) => r.patientId === patientId && r.status === "completed")
      .length,
    noShowCount: noShowCountOf(patientId),
  };
}

const VIA_LABEL: Record<Reservation["createdVia"], string> = {
  guest: "온라인 (비회원 · 휴대폰 인증)",
  member: "온라인 (회원)",
  admin: "원무과 (대리 예약)",
};

export async function getAdminReservation(
  actor: AdminSession | null,
  reservationNo: string,
): Promise<ApiResult<AdminReservationDetail>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const r = findReservation(reservationNo);
  if (!r) return fail("NOT_FOUND", "예약을 찾을 수 없습니다. 예약 관리 목록에서 다시 확인해 주세요.");
  const row = toRow(r);
  return ok({
    ...row,
    patient: patientBrief(r.patientId),
    createdViaLabel: row.isWalkIn ? "현장 접수" : VIA_LABEL[r.createdVia],
    contactMemo: store.contactMemos.get(r.id) ?? "",
    allowed: allowedActions(r.status),
    events: store.events
      .filter((e) => e.reservationId === r.id)
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
      .map(eventView),
  });
}

export interface RevealedPhone {
  /** 010-1234-5678 */
  phone: string;
  loggedAt: string;
  staffName: string;
}

/**
 * 전체 번호 보기. 누를 때마다 audit_log 에 PHONE_REVEAL 이 남는다 ("조회 기록이 남았습니다").
 * 교체 지점: phone_enc 복호화 + audit_log INSERT 를 같은 요청에서 처리. 화면은 결과를 오래 들고 있지 않는다.
 */
export async function adminRevealPhone(
  actor: AdminSession | null,
  input: { patientId: string; reservationNo?: string },
): Promise<ApiResult<RevealedPhone>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const patient = findPatient(input.patientId);
  if (!patient) return fail("NOT_FOUND", "환자를 찾을 수 없습니다. 목록에서 다시 선택해 주세요.");
  const loggedAt = recordAudit(
    actor!,
    "PHONE_REVEAL",
    input.reservationNo ? "reservation" : "patient",
    input.reservationNo ?? patient.id,
  );
  return ok({ phone: formatPhone(patient.phone), loggedAt, staffName: actor!.name });
}

// --- 상태 변경 ---

function find(reservationNo: string): ApiResult<never> | Reservation {
  const r = findReservation(reservationNo);
  return r ?? fail("NOT_FOUND", "예약을 찾을 수 없습니다. 예약 관리 목록에서 다시 확인해 주세요.");
}

function invalid(r: Reservation, action: string): ApiResult<never> {
  return fail(
    "INVALID_TRANSITION",
    `${action}할 수 없는 상태입니다. 예약 상태가 이미 바뀌었을 수 있으니 화면을 새로고침해 주세요.`,
    { status: r.status },
  );
}

/** 상태를 바꾸고 이력을 남긴다. 호출 전에 전이 규칙을 검사해야 한다. */
function applyStatus(
  actor: AdminSession,
  r: Reservation,
  to: ReservationStatusDb,
  type: "checked_in" | "completed" | "no_show" | "cancelled" | "corrected",
  extra: { reason?: string; notified?: boolean } = {},
): void {
  const from = r.status;
  r.status = to;
  r.version += 1;
  if (to === "cancelled") {
    r.cancelledAt = new Date().toISOString();
    r.cancelledByRole = "admin";
  } else if (r.cancelledAt) {
    r.cancelledAt = null;
    r.cancelledByRole = null;
  }
  recordEvent({
    reservation: r,
    type,
    fromStatus: from,
    actor: eventActor(actor),
    reason: extra.reason?.trim(),
    notified: extra.notified,
  });
}

export async function adminCheckIn(
  actor: AdminSession | null,
  reservationNo: string,
): Promise<ApiResult<{ reservationNo: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const r = find(reservationNo);
  if (!("id" in r)) return r;
  if (!canTransition(r.status, "checked_in")) return invalid(r, "접수");
  applyStatus(actor!, r, "checked_in", "checked_in");
  return ok({ reservationNo });
}

export async function adminComplete(
  actor: AdminSession | null,
  reservationNo: string,
): Promise<ApiResult<{ reservationNo: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const r = find(reservationNo);
  if (!("id" in r)) return r;
  if (!canTransition(r.status, "completed")) return invalid(r, "진료완료 처리");
  applyStatus(actor!, r, "completed", "completed");
  return ok({ reservationNo });
}

export async function adminNoShow(
  actor: AdminSession | null,
  reservationNo: string,
  input: { memo?: string } = {},
): Promise<ApiResult<{ reservationNo: string; noShowCount: number }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const bad = checkReason(input.memo ?? "", false);
  if (bad) return fail("VALIDATION", bad, { field: "memo" });
  const r = find(reservationNo);
  if (!("id" in r)) return r;
  if (!canTransition(r.status, "no_show")) return invalid(r, "노쇼 처리");
  applyStatus(actor!, r, "no_show", "no_show", { reason: input.memo });
  return ok({ reservationNo, noShowCount: noShowCountOf(r.patientId) });
}

/** 관리자 취소: 환자 취소 마감과 무관하게 가능하고 사유가 필수다 (임시 정책, config.ts ADMIN_CANCEL_IGNORES_DEADLINE). */
export async function adminCancel(
  actor: AdminSession | null,
  reservationNo: string,
  input: { reason: string; notify: boolean },
): Promise<ApiResult<{ reservationNo: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const bad = checkReason(input.reason, true);
  if (bad) return fail("REASON_REQUIRED", bad, { field: "reason" });
  const r = find(reservationNo);
  if (!("id" in r)) return r;
  if (!canTransition(r.status, "cancelled")) return invalid(r, "취소");
  applyStatus(actor!, r, "cancelled", "cancelled", { reason: input.reason, notified: input.notify });
  return ok({ reservationNo });
}

/** 같은 의사의 비어 있는 시간으로 옮긴다. slotId 는 getDaySlots 가 내려 준 값. */
export async function adminReschedule(
  actor: AdminSession | null,
  reservationNo: string,
  input: { slotId: string; reason: string; notify: boolean },
): Promise<ApiResult<{ reservationNo: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const bad = checkReason(input.reason, true);
  if (bad) return fail("REASON_REQUIRED", bad, { field: "reason" });
  const r = find(reservationNo);
  if (!("id" in r)) return r;
  if (!canReschedule(r.status)) return invalid(r, "예약을 변경");
  const target = parseSlotId(input.slotId);
  if (!target || target.doctorId !== r.doctorId) {
    return fail("SLOT_UNAVAILABLE", "선택할 수 없는 시간입니다. 같은 의사의 비어 있는 시간을 선택해 주세요.");
  }
  if (input.slotId === r.slotId) {
    return fail("VALIDATION", "지금과 같은 시간입니다. 다른 시간을 선택해 주세요.", { field: "slot" });
  }
  const state = slotState(
    { ...target, id: input.slotId, startAt: new Date(`${target.date}T${target.time}:00+09:00`).toISOString() },
    new Date(),
  );
  if (state === "taken") {
    return fail("SLOT_TAKEN", "이미 다른 예약이 있는 시간입니다. 다른 시간을 선택해 주세요.", { slotId: input.slotId });
  }
  if (state === "closed") {
    return fail("SLOT_UNAVAILABLE", "예약할 수 없는 시간입니다. 다른 시간을 선택해 주세요.");
  }
  const fromStartAt = r.startAt;
  r.slotId = input.slotId;
  r.startAt = new Date(`${target.date}T${target.time}:00+09:00`).toISOString();
  r.version += 1;
  recordEvent({
    reservation: r,
    type: "rescheduled",
    fromStatus: r.status,
    fromStartAt,
    actor: eventActor(actor!),
    reason: input.reason.trim(),
    notified: input.notify,
  });
  return ok({ reservationNo });
}

/** 종결된 예약(진료완료·취소·노쇼)을 잘못 처리했을 때 되돌린다. 사유 필수. */
export async function adminCorrectStatus(
  actor: AdminSession | null,
  reservationNo: string,
  input: { to: ReservationStatusDb; reason: string },
): Promise<ApiResult<{ reservationNo: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const bad = checkReason(input.reason, true);
  if (bad) return fail("REASON_REQUIRED", bad, { field: "reason" });
  const r = find(reservationNo);
  if (!("id" in r)) return r;
  if (!canCorrect(r.status, input.to)) return invalid(r, "상태를 정정");
  // 활성 상태로 되돌리면 그 시간을 다시 점유한다: 다른 예약이 이미 들어왔으면 되돌릴 수 없다.
  if (
    ACTIVE_RESERVATION_STATUSES.includes(input.to) &&
    store.reservations.some((x) => x !== r && x.slotId === r.slotId && isActiveStatus(x))
  ) {
    return fail(
      "SLOT_TAKEN",
      "그 시간에 이미 다른 예약이 있어 되돌릴 수 없습니다. 예약 변경으로 다른 시간을 잡아 주세요.",
    );
  }
  applyStatus(actor!, r, input.to, "corrected", { reason: input.reason });
  return ok({ reservationNo });
}

export interface BulkResult {
  /** 처리한 건수 */
  done: number;
  /** 상태가 맞지 않아 건너뛴 건수 */
  skipped: number;
}

/** 일괄 처리. 처리할 수 없는 상태의 건은 건너뛰고 몇 건이 제외됐는지 알려 준다. 취소는 사유 필수. */
export async function adminBulkAction(
  actor: AdminSession | null,
  input: { action: BulkAction; reservationNos: string[]; reason?: string; memo?: string; notify?: boolean },
): Promise<ApiResult<BulkResult>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const text = input.action === "cancel" ? input.reason ?? "" : input.memo ?? "";
  const bad = checkReason(text, input.action === "cancel");
  if (bad) return fail(input.action === "cancel" ? "REASON_REQUIRED" : "VALIDATION", bad);
  let done = 0;
  let skipped = 0;
  for (const no of input.reservationNos) {
    const r = findReservation(no);
    if (!r || !canBulk(input.action, r.status)) {
      skipped += 1;
      continue;
    }
    const to = BULK_TARGET[input.action];
    applyStatus(
      actor!,
      r,
      to,
      input.action === "check_in" ? "checked_in" : input.action === "no_show" ? "no_show" : "cancelled",
      { reason: text, notified: input.action === "cancel" ? (input.notify ?? true) : false },
    );
    done += 1;
  }
  return ok({ done, skipped });
}
