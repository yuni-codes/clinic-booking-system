// 현장 접수 / 대리 예약 (ScreenAdminWalkin).
// 현장 접수: 시간 선택 없이 바로 접수대기(checked_in)로 들어간다. 대리 예약: 환자 대신 비어 있는 시간을 잡는다(booked).
// 교체 지점: 환자 찾기/등록(같은 휴대폰 + 이름이면 기존 환자에 연결) + reservation INSERT + reservation_event INSERT 트랜잭션.
// 현장 접수가 슬롯을 점유하는 방식은 미결정이다: mock 은 slotId 를 "walkin:<id>" 로 두어 슬롯을 차지하지 않는다.
//   백엔드에서는 "현장 접수용 가상 슬롯"을 둘지, reservation.slot_id 를 NULL 허용으로 바꿀지 정해야 한다.
import { formatDate, seoulDateKey, seoulTime, seoulWallToIso } from "../../date";
import { isValidPhone } from "../../format";
import { DOCTORS } from "../../mock/data";
import { recordEvent } from "../../mock/events";
import { WALKIN_MINUTES_PER_PERSON } from "../../mock/config";
import { closureCovers, isClinicDay, parseSlotId } from "../../mock/schedule";
import { newId, nextReservationNo, store } from "../../mock/store";
import {
  fail,
  ok,
  type AdminSession,
  type ApiResult,
  type Patient,
  type Reservation,
} from "../../types";
import { latency } from "../delay";
import { slotState } from "../slots";
import { READ_MS, WRITE_MS, eventActor, findPatient, isActiveStatus, requireAdmin } from "./internal";

export type PatientRef =
  | { patientId: string }
  | { newPatient: { name: string; /** 숫자만 */ phone: string; /** YYYYMMDD */ birth: string } };

export interface DoctorWaiting {
  doctorId: string;
  /** 오늘 진료하고 지금 접수할 수 있는가 */
  availableToday: boolean;
  /** 지금 접수대기(checked_in) 인원 */
  waiting: number;
  /** 예상 대기 시간(분) */
  estimatedMinutes: number;
}

function isAvailableNow(doctorId: string, now: Date): boolean {
  const doctor = DOCTORS.find((d) => d.id === doctorId);
  if (!doctor || !doctor.isActive) return false;
  const today = seoulDateKey(now);
  if (!isClinicDay(doctor, today)) return false;
  // 현장 접수는 진료 시간 종료 직전·직후에도 창구에서 받을 수 있어 "오늘 진료하는 날 + 지금 휴진이 아님" 까지만 본다.
  // (진료 시간 안에 받을지는 정책 미확정: 백엔드 단계에서 setting 으로 정한다.)
  return !closureCovers(doctorId, today, seoulTime(now));
}

/** 의사별 지금 대기 인원. 현장 접수 2단계에서 보여 준다. */
export async function adminGetDoctorWaiting(
  actor: AdminSession | null,
): Promise<ApiResult<DoctorWaiting[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const now = new Date();
  const today = seoulDateKey(now);
  return ok(
    DOCTORS.filter((d) => d.isActive).map((d) => {
      const waiting = store.reservations.filter(
        (r) =>
          r.doctorId === d.id &&
          r.status === "checked_in" &&
          seoulDateKey(new Date(r.startAt)) === today,
      ).length;
      return {
        doctorId: d.id,
        availableToday: isAvailableNow(d.id, now),
        waiting,
        estimatedMinutes: waiting * WALKIN_MINUTES_PER_PERSON,
      };
    }),
  );
}

function resolvePatient(ref: PatientRef): ApiResult<never> | Patient {
  if ("patientId" in ref) {
    return findPatient(ref.patientId) ?? fail("NOT_FOUND", "환자를 찾을 수 없습니다. 다시 검색해 주세요.");
  }
  const name = ref.newPatient.name.trim();
  const year = Number(ref.newPatient.birth.slice(0, 4));
  if (name.length < 2) return fail("VALIDATION", "환자 이름을 2자 이상 입력해 주세요.", { field: "name" });
  if (!isValidPhone(ref.newPatient.phone)) {
    return fail("VALIDATION", "휴대폰 번호를 다시 확인해 주세요.", { field: "phone" });
  }
  if (!/^\d{8}$/.test(ref.newPatient.birth) || year < 1900 || year > new Date().getFullYear()) {
    return fail("VALIDATION", "생년월일 8자리를 다시 확인해 주세요. 예: 19710412", { field: "birth" });
  }
  // 같은 번호 + 같은 이름의 기존 환자가 있으면 그 환자로 연결한다 (중복 환자 방지)
  const existing = store.patients.find((p) => p.phone === ref.newPatient.phone && p.name === name);
  if (existing) return existing;
  const created: Patient = {
    id: newId("patient"),
    name,
    phone: ref.newPatient.phone,
    birthYear: year,
    memberKind: "guest",
  };
  store.patients.push(created);
  return created;
}

function sameDayDuplicate(patientId: string, date: string, departmentId: string): Reservation | undefined {
  return store.reservations.find(
    (r) =>
      r.patientId === patientId &&
      isActiveStatus(r) &&
      seoulDateKey(new Date(r.startAt)) === date &&
      DOCTORS.find((d) => d.id === r.doctorId)?.departmentId === departmentId,
  );
}

export async function adminCreateWalkIn(
  actor: AdminSession | null,
  input: PatientRef & { doctorId: string },
): Promise<ApiResult<{ reservationNo: string; waitingOrder: number }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const doctor = DOCTORS.find((d) => d.id === input.doctorId);
  const now = new Date();
  if (!doctor || !isAvailableNow(doctor.id, now)) {
    return fail(
      "SLOT_UNAVAILABLE",
      "지금 접수할 수 없는 의사입니다. 오늘 진료 시간과 휴진 여부를 확인하고 다른 의사를 선택해 주세요.",
    );
  }
  const patient = resolvePatient(input);
  if (!("id" in patient)) return patient;
  const today = seoulDateKey(now);
  const dup = sameDayDuplicate(patient.id, today, doctor.departmentId);
  if (dup) {
    return fail(
      "DUPLICATE_SAME_DAY",
      `오늘 같은 진료과 예약이 이미 있습니다. 예약 번호 ${dup.reservationNo}에서 접수 처리해 주세요.`,
      { reservationNo: dup.reservationNo },
    );
  }
  const id = newId("resv");
  const reservation: Reservation = {
    id,
    reservationNo: nextReservationNo(today),
    patientId: patient.id,
    slotId: `walkin:${id}`,
    doctorId: doctor.id,
    startAt: now.toISOString(),
    status: "checked_in",
    visitType: null,
    createdVia: "admin",
    cancelledAt: null,
    cancelledByRole: null,
    version: 1,
  };
  store.reservations.push(reservation);
  recordEvent({ reservation, type: "created", fromStatus: null, actor: eventActor(actor!) });
  const waitingOrder = store.reservations.filter(
    (r) =>
      r.doctorId === doctor.id &&
      r.status === "checked_in" &&
      seoulDateKey(new Date(r.startAt)) === today,
  ).length;
  return ok({ reservationNo: reservation.reservationNo, waitingOrder });
}

export async function adminCreateProxyReservation(
  actor: AdminSession | null,
  input: PatientRef & { slotId: string },
): Promise<ApiResult<{ reservationNo: string; date: string; time: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const parsed = parseSlotId(input.slotId);
  const doctor = parsed && DOCTORS.find((d) => d.id === parsed.doctorId);
  if (!parsed || !doctor) {
    return fail("SLOT_UNAVAILABLE", "선택할 수 없는 시간입니다. 다른 시간을 선택해 주세요.");
  }
  const startAt = seoulWallToIso(parsed.date, parsed.time);
  const state = slotState({ ...parsed, id: input.slotId, startAt }, new Date());
  if (state === "taken") {
    return fail("SLOT_TAKEN", "이미 다른 예약이 있는 시간입니다. 다른 시간을 선택해 주세요.", { slotId: input.slotId });
  }
  if (state === "closed") {
    return fail("SLOT_UNAVAILABLE", "예약할 수 없는 시간입니다. 다른 시간을 선택해 주세요.");
  }
  const patient = resolvePatient(input);
  if (!("id" in patient)) return patient;
  const dup = sameDayDuplicate(patient.id, parsed.date, doctor.departmentId);
  if (dup) {
    return fail(
      "DUPLICATE_SAME_DAY",
      `${formatDate(parsed.date)}에 같은 진료과 예약이 이미 있습니다. 예약 번호 ${dup.reservationNo}를 확인해 주세요.`,
      { reservationNo: dup.reservationNo },
    );
  }
  const reservation: Reservation = {
    id: newId("resv"),
    reservationNo: nextReservationNo(parsed.date),
    patientId: patient.id,
    slotId: input.slotId,
    doctorId: doctor.id,
    startAt,
    status: "booked",
    visitType: null,
    createdVia: "admin",
    cancelledAt: null,
    cancelledByRole: null,
    version: 1,
  };
  store.reservations.push(reservation);
  recordEvent({
    reservation,
    type: "created",
    fromStatus: null,
    actor: eventActor(actor!),
    notified: true, // 예약 문자와 문진 링크 발송 (mock 은 기록만)
  });
  return ok({ reservationNo: reservation.reservationNo, date: parsed.date, time: parsed.time });
}
