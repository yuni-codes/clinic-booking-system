// 예약 상태 전이 규칙 (data-model.md 3.6: 규칙은 정책이라 DB 가 아니라 서비스 계층에서 검사한다).
// 화면(버튼 활성 여부)과 mock API(실제 검사)가 같은 표를 쓴다. 백엔드 연동 시 서버가 같은 규칙을 다시 검사한다.
import type { AdminActionFlags, ReservationStatusDb } from "./types";

/** 일반 처리로 갈 수 있는 상태 */
export const TRANSITIONS: Record<ReservationStatusDb, readonly ReservationStatusDb[]> = {
  booked: ["checked_in", "cancelled", "no_show"],
  checked_in: ["completed", "cancelled"],
  completed: [],
  cancelled: [],
  no_show: [],
};

export function canTransition(from: ReservationStatusDb, to: ReservationStatusDb): boolean {
  return TRANSITIONS[from].includes(to);
}

/** 종결된 예약(진료완료 · 예약취소 · 노쇼)만 정정할 수 있다 (Q27 제안: 관리자만, 사유 필수, 이력 기록). */
export const CORRECTION_TARGETS: Record<ReservationStatusDb, readonly ReservationStatusDb[]> = {
  booked: [],
  checked_in: [],
  completed: ["booked", "checked_in"],
  cancelled: ["booked", "checked_in", "completed"],
  no_show: ["booked", "checked_in", "completed"],
};

export function canCorrect(from: ReservationStatusDb, to: ReservationStatusDb): boolean {
  return CORRECTION_TARGETS[from].includes(to);
}

/** 예약 변경(일시 바꾸기)이 가능한 상태 */
export function canReschedule(status: ReservationStatusDb): boolean {
  return status === "booked" || status === "checked_in";
}

export function allowedActions(status: ReservationStatusDb): AdminActionFlags {
  return {
    checkIn: canTransition(status, "checked_in"),
    complete: canTransition(status, "completed"),
    noShow: canTransition(status, "no_show"),
    reschedule: canReschedule(status),
    cancel: canTransition(status, "cancelled"),
    correct: CORRECTION_TARGETS[status].length > 0,
  };
}

/** 일괄 처리 종류 */
export type BulkAction = "check_in" | "no_show" | "cancel";

export const BULK_TARGET: Record<BulkAction, ReservationStatusDb> = {
  check_in: "checked_in",
  no_show: "no_show",
  cancel: "cancelled",
};

export function canBulk(action: BulkAction, status: ReservationStatusDb): boolean {
  return canTransition(status, BULK_TARGET[action]);
}

export const STATUS_LABEL_DB: Record<ReservationStatusDb, string> = {
  booked: "예약확정",
  checked_in: "접수대기",
  completed: "진료완료",
  cancelled: "예약취소",
  no_show: "노쇼",
};
