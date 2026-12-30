// 환자 조회 (ScreenAdminPatients) + 현장 접수/대리 예약의 환자 검색.
// 이름 + 휴대폰 뒷자리 4자리가 모두 있어야 조회되고, 둘 다 맞는 환자만 나온다. 조회할 때마다 audit_log 에 남는다.
// 교체 지점: patient.phone_last4 + name 조회 (phone_hash/phone_enc 는 복호화하지 않는다) + audit_log INSERT.
import { seoulDateKey, type DateKey } from "../../date";
import { maskName, maskPhone } from "../../format";
import { NOSHOW_BLOCK_COUNT } from "../../mock/config";
import { store } from "../../mock/store";
import {
  fail,
  ok,
  type AdminPatientDetail,
  type AdminPatientSummary,
  type AdminSession,
  type ApiResult,
  type Patient,
} from "../../types";
import { latency } from "../delay";
import { READ_MS, findPatient, noShowCountOf, recordAudit, requireAdmin, toRow } from "./internal";

function summarize(p: Patient): AdminPatientSummary {
  const done = store.reservations
    .filter((r) => r.patientId === p.id && r.status === "completed")
    .map((r) => seoulDateKey(new Date(r.startAt)))
    .sort();
  const lastVisitDate: DateKey | null = done.length ? done[done.length - 1] : null;
  return {
    id: p.id,
    name: maskName(p.name),
    phone: maskPhone(p.phone),
    birthYear: p.birthYear ?? null,
    memberKind: p.memberKind ?? "guest",
    lastVisitDate,
    noShowCount: noShowCountOf(p.id),
  };
}

export async function adminSearchPatients(
  actor: AdminSession | null,
  input: { name: string; last4: string },
): Promise<ApiResult<AdminPatientSummary[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const name = input.name.trim();
  if (!name) return fail("VALIDATION", "환자 이름을 입력해 주세요.", { field: "name" });
  if (!/^\d{4}$/.test(input.last4)) {
    return fail("VALIDATION", "휴대폰 뒷자리 4자리를 입력해 주세요.", { field: "last4" });
  }
  recordAudit(actor!, "PATIENT_SEARCH", "none", `${maskName(name)}/${input.last4}`);
  return ok(
    store.patients
      .filter((p) => p.name.includes(name) && p.phone.slice(-4) === input.last4)
      .map(summarize),
  );
}

export async function adminGetPatient(
  actor: AdminSession | null,
  patientId: string,
): Promise<ApiResult<AdminPatientDetail>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const patient = findPatient(patientId);
  if (!patient) return fail("NOT_FOUND", "환자를 찾을 수 없습니다. 조회 결과에서 다시 선택해 주세요.");
  recordAudit(actor!, "PATIENT_VIEW", "patient", patient.id);
  const mine = store.reservations.filter((r) => r.patientId === patient.id);
  const noShow = mine.filter((r) => r.status === "no_show").length;
  return ok({
    ...summarize(patient),
    stats: {
      total: mine.length,
      done: mine.filter((r) => r.status === "completed").length,
      noShow,
      cancelled: mine.filter((r) => r.status === "cancelled").length,
    },
    onlineBookingRestricted: noShow >= NOSHOW_BLOCK_COUNT,
    history: mine.sort((a, b) => b.startAt.localeCompare(a.startAt)).map(toRow),
  });
}
