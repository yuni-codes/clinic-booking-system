// 관리자 로그인 (ScreenAdminLogin). 화면 개발용 mock: MOCK_ADMINS 계정만 통과한다.
// 교체 지점: user_account(staff) 비밀번호 해시 검증 + 서버 세션 발급 + 실패 횟수/잠금 저장.
// 어느 쪽(아이디/비밀번호)이 틀렸는지는 알려 주지 않는다. 5번 틀리면 10분 잠금.
import { ADMIN_LOCK_MINUTES, ADMIN_LOGIN_MAX_FAILS, MOCK_ADMIN_PASSWORD } from "../../mock/config";
import { ensureSeeded, store } from "../../mock/store";
import { fail, ok, type AdminSession, type ApiResult } from "../../types";
import { latency } from "../delay";
import { recordAudit } from "./internal";

export async function adminLogin(input: {
  loginId: string;
  password: string;
}): Promise<ApiResult<AdminSession>> {
  await latency(500);
  ensureSeeded();
  const loginId = input.loginId.trim().toLowerCase();
  const state = store.loginFails.get(loginId) ?? { count: 0, lockedUntil: 0 };
  const now = Date.now();

  if (state.lockedUntil > now) {
    const minutes = Math.max(1, Math.ceil((state.lockedUntil - now) / 60_000));
    return fail(
      "ACCOUNT_LOCKED",
      `로그인이 ${ADMIN_LOCK_MINUTES}분 동안 잠겼습니다. 약 ${minutes}분 뒤에 다시 시도하거나 시스템 관리자에게 잠금 해제를 요청해 주세요.`,
      { remaining: "0" },
    );
  }
  if (state.lockedUntil !== 0) {
    state.count = 0; // 잠금 시간이 지났다
    state.lockedUntil = 0;
  }

  const staff = store.staff.find((s) => s.loginId === loginId);
  if (!staff || !staff.isActive || input.password !== MOCK_ADMIN_PASSWORD) {
    state.count += 1;
    if (state.count >= ADMIN_LOGIN_MAX_FAILS) state.lockedUntil = now + ADMIN_LOCK_MINUTES * 60_000;
    store.loginFails.set(loginId, state);
    if (state.lockedUntil > 0) {
      return fail(
        "ACCOUNT_LOCKED",
        `비밀번호를 ${ADMIN_LOGIN_MAX_FAILS}번 잘못 입력했습니다. ${ADMIN_LOCK_MINUTES}분 뒤에 다시 시도하거나 시스템 관리자에게 잠금 해제를 요청해 주세요.`,
        { remaining: "0" },
      );
    }
    return fail(
      "INVALID_CREDENTIALS",
      `${ADMIN_LOGIN_MAX_FAILS}번 틀리면 ${ADMIN_LOCK_MINUTES}분 동안 잠깁니다. (현재 ${state.count}번 틀림)`,
      { remaining: String(ADMIN_LOGIN_MAX_FAILS - state.count) },
    );
  }

  store.loginFails.delete(loginId);
  staff.lastLoginAt = new Date().toISOString();
  const session: AdminSession = {
    staffId: staff.id,
    loginId: staff.loginId,
    name: staff.name,
    role: staff.role,
  };
  recordAudit(session, "ADMIN_LOGIN", "none", staff.id);
  return ok(session);
}
