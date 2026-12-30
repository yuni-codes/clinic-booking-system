// 관리자 계정 (ScreenAdminAccounts). 삭제하지 않고 비활성화/다시 사용만 한다(처리 기록 보존). 내 계정은 바꿀 수 없다.
// 교체 지점: user_account + staff INSERT/UPDATE, 임시 비밀번호는 서버가 만들어 해시만 저장하고 평문은 응답에 한 번만 싣는다.
// 역할별 접근 제한(시스템 관리자만 계정 관리 등)은 Q14(권한 세분화) 확정 후 서버가 검사한다. MVP 는 단일 관리자 권한.
// mock 주의: 여기서 만든 계정의 임시 비밀번호는 보여 주기용이고, 실제 mock 로그인은 config.ts 의 공통 비밀번호만 통과한다.
import { newId, store } from "../../mock/store";
import {
  fail,
  ok,
  type AdminSession,
  type ApiResult,
  type StaffAccount,
  type StaffRole,
} from "../../types";
import { latency } from "../delay";
import { READ_MS, WRITE_MS, requireAdmin } from "./internal";

export const LOGIN_ID_PATTERN = /^[a-z][a-z0-9._]{3,19}$/;

export async function adminListStaff(actor: AdminSession | null): Promise<ApiResult<StaffAccount[]>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  return ok(store.staff.map((s) => ({ ...s })));
}

export function isLoginIdTaken(loginId: string): boolean {
  return store.staff.some((s) => s.loginId === loginId);
}

export async function adminCreateStaff(
  actor: AdminSession | null,
  input: { name: string; loginId: string; role: StaffRole },
): Promise<ApiResult<{ account: StaffAccount; temporaryPassword: string }>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const name = input.name.trim();
  const loginId = input.loginId.trim();
  if (name.length < 2) return fail("VALIDATION", "이름을 2자 이상 입력해 주세요.", { field: "name" });
  if (!LOGIN_ID_PATTERN.test(loginId)) {
    return fail("VALIDATION", "아이디는 영문 소문자로 시작하는 4–20자로 입력해 주세요.", { field: "loginId" });
  }
  if (isLoginIdTaken(loginId)) {
    return fail("DUPLICATE_LOGIN_ID", "이미 쓰는 아이디입니다. 다른 아이디를 입력해 주세요.", { field: "loginId" });
  }
  const account: StaffAccount = {
    id: newId("staff"),
    loginId,
    name,
    role: input.role,
    isActive: true,
    lastLoginAt: null,
  };
  store.staff.push(account);
  const part = () => Math.random().toString(36).slice(2, 6);
  return ok({ account: { ...account }, temporaryPassword: `Kb-${part()}-${part().slice(0, 2).toUpperCase()}` });
}

export async function adminSetStaffActive(
  actor: AdminSession | null,
  id: string,
  isActive: boolean,
): Promise<ApiResult<StaffAccount>> {
  await latency(WRITE_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  if (id === actor!.staffId) {
    return fail("FORBIDDEN", "내 계정은 바꿀 수 없습니다. 다른 관리자에게 요청해 주세요.");
  }
  const target = store.staff.find((s) => s.id === id);
  if (!target) return fail("NOT_FOUND", "계정을 찾을 수 없습니다. 목록을 새로고침해 주세요.");
  target.isActive = isActive;
  return ok({ ...target });
}
