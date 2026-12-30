// 진료과 · 의사 관리 (ScreenAdminDoctors). 기록이 남아야 하는 대상은 삭제하지 않고 비활성화한다.
// 예약 이력이 하나도 없는 의사만 삭제할 수 있다. 진료과 노출 순서(sortOrder)와 숨김(isActive)은 환자 화면 진료과 목록에 반영된다
// (환자 /book 은 서버 컴포넌트가 읽으므로 mock 단계에서는 서버 메모리라 즉시 반영되지 않는다 - 백엔드 연동 후 DB 를 같이 읽는다).
// 교체 지점: department / doctor INSERT·UPDATE·DELETE (예약 이력 FK 가 있으면 DELETE 거부).
import { clinicDayLabels } from "../../doctor";
import { DEPARTMENTS, DOCTORS } from "../../mock/data";
import { newId, store } from "../../mock/store";
import {
  fail,
  ok,
  type AdminSession,
  type ApiResult,
  type Department,
  type Doctor,
} from "../../types";
import { latency } from "../delay";
import { READ_MS, WRITE_MS, isActiveStatus, requireAdmin } from "./internal";

export interface AdminDepartment extends Department {
  doctorCount: number;
}

export interface AdminDoctor {
  id: string;
  name: string;
  title: string;
  departmentId: string;
  departmentName: string;
  specialty: string;
  /** 진료 요일 라벨 (월~토). 아직 정하지 않았으면 빈 배열 */
  days: string[];
  isActive: boolean;
  /** 예약 이력(취소·노쇼 포함)이 하나라도 있으면 삭제할 수 없다 */
  hasHistory: boolean;
  /** 앞으로의 활성 예약 수 (비활성화 안내용) */
  upcomingCount: number;
}

export const DOCTOR_TITLES = ["교수", "원장", "부원장", "전문의", "과장"] as const;

export async function adminListDepartments(
  actor: AdminSession | null,
): Promise<ApiResult<AdminDepartment[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  return ok(
    [...DEPARTMENTS]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((d) => ({ ...d, doctorCount: DOCTORS.filter((x) => x.departmentId === d.id).length })),
  );
}

export async function adminCreateDepartment(
  actor: AdminSession | null,
  input: { name: string; description: string },
): Promise<ApiResult<Department>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const name = input.name.trim();
  if (name.length < 2) return fail("VALIDATION", "진료과 이름을 2자 이상 입력해 주세요.", { field: "name" });
  if (DEPARTMENTS.some((d) => d.name === name)) {
    return fail("VALIDATION", "이미 있는 진료과 이름입니다. 다른 이름을 입력해 주세요.", { field: "name" });
  }
  const created: Department = {
    id: newId("dept"),
    name,
    description: input.description.trim(),
    sortOrder: Math.max(0, ...DEPARTMENTS.map((d) => d.sortOrder)) + 1,
    isActive: true,
  };
  DEPARTMENTS.push(created);
  return ok(created);
}

export async function adminSetDepartmentActive(
  actor: AdminSession | null,
  id: string,
  isActive: boolean,
): Promise<ApiResult<Department>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const dept = DEPARTMENTS.find((d) => d.id === id);
  if (!dept) return fail("NOT_FOUND", "진료과를 찾을 수 없습니다. 목록을 새로고침해 주세요.");
  dept.isActive = isActive;
  return ok({ ...dept });
}

/** 환자 화면 노출 순서를 위/아래로 한 칸 옮긴다. */
export async function adminMoveDepartment(
  actor: AdminSession | null,
  id: string,
  direction: -1 | 1,
): Promise<ApiResult<{ id: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const sorted = [...DEPARTMENTS].sort((a, b) => a.sortOrder - b.sortOrder);
  const index = sorted.findIndex((d) => d.id === id);
  const other = sorted[index + direction];
  if (index < 0 || !other) return fail("VALIDATION", "더 옮길 수 없는 위치입니다.");
  const me = sorted[index];
  [me.sortOrder, other.sortOrder] = [other.sortOrder, me.sortOrder];
  return ok({ id });
}

function toAdminDoctor(d: Doctor): AdminDoctor {
  const now = new Date().toISOString();
  const mine = store.reservations.filter((r) => r.doctorId === d.id);
  return {
    id: d.id,
    name: d.name,
    title: d.title,
    departmentId: d.departmentId,
    departmentName: DEPARTMENTS.find((x) => x.id === d.departmentId)?.name ?? "",
    specialty: d.specialty,
    days: clinicDayLabels(d),
    isActive: d.isActive,
    hasHistory: mine.length > 0,
    upcomingCount: mine.filter((r) => isActiveStatus(r) && r.startAt > now).length,
  };
}

export async function adminListDoctors(
  actor: AdminSession | null,
  filter: { departmentId?: string } = {},
): Promise<ApiResult<AdminDoctor[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  return ok(
    DOCTORS.filter((d) => !filter.departmentId || d.departmentId === filter.departmentId).map(toAdminDoctor),
  );
}

export async function adminSaveDoctor(
  actor: AdminSession | null,
  input: { id?: string; name: string; title: string; departmentId: string; specialty: string },
): Promise<ApiResult<AdminDoctor>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const name = input.name.trim();
  if (name.length < 2) return fail("VALIDATION", "의사 이름을 2자 이상 입력해 주세요.", { field: "name" });
  if (!DEPARTMENTS.some((d) => d.id === input.departmentId)) {
    return fail("VALIDATION", "진료과를 선택해 주세요.", { field: "departmentId" });
  }
  if (input.id) {
    const doctor = DOCTORS.find((d) => d.id === input.id);
    if (!doctor) return fail("NOT_FOUND", "의사를 찾을 수 없습니다. 목록을 새로고침해 주세요.");
    Object.assign(doctor, {
      name,
      title: input.title,
      departmentId: input.departmentId,
      specialty: input.specialty.trim(),
    });
    return ok(toAdminDoctor(doctor));
  }
  // 새 의사: 진료 요일은 비어 있다. 진료 시간 설정에서 정한다 (정하기 전에는 환자 화면에서 예약할 날이 없다).
  const created: Doctor = {
    id: newId("doc"),
    departmentId: input.departmentId,
    name,
    title: input.title,
    specialty: input.specialty.trim(),
    photoUrl: null,
    slotMinutes: 30,
    weeklyHours: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, isOpen: false })),
    isActive: true,
  };
  DOCTORS.push(created);
  return ok(toAdminDoctor(created));
}

export async function adminSetDoctorActive(
  actor: AdminSession | null,
  id: string,
  isActive: boolean,
): Promise<ApiResult<AdminDoctor>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const doctor = DOCTORS.find((d) => d.id === id);
  if (!doctor) return fail("NOT_FOUND", "의사를 찾을 수 없습니다. 목록을 새로고침해 주세요.");
  doctor.isActive = isActive;
  return ok(toAdminDoctor(doctor));
}

/** 예약 이력이 없는 의사만 삭제한다. 이력이 있으면 비활성화만 가능하다. */
export async function adminDeleteDoctor(
  actor: AdminSession | null,
  id: string,
): Promise<ApiResult<{ id: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const index = DOCTORS.findIndex((d) => d.id === id);
  if (index < 0) return fail("NOT_FOUND", "의사를 찾을 수 없습니다. 목록을 새로고침해 주세요.");
  if (store.reservations.some((r) => r.doctorId === id)) {
    return fail("HAS_HISTORY", "예약 이력이 있는 의사는 삭제할 수 없습니다. 비활성화해 주세요.");
  }
  DOCTORS.splice(index, 1);
  return ok({ id });
}
