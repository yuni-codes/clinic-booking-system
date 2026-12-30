// reservation_event 기록. 모든 상태 변경과 예약 생성은 이 함수를 거쳐 이력이 남는다 (append-only: 수정·삭제 함수 없음).
// 교체 지점: 같은 트랜잭션에서 reservation_event INSERT (data-model.md 3.6, 상태 변경 시 이력 필수 트리거).
import { newId, store } from "./state";
import type {
  Reservation,
  ReservationEvent,
  ReservationEventType,
  ReservationStatusDb,
} from "../types";

export interface EventActor {
  label: string;
  role: ReservationEvent["actorRole"];
}

export const SYSTEM_ACTOR: EventActor = { label: "시스템", role: "system" };
export const PATIENT_ACTOR: EventActor = { label: "환자 (온라인)", role: "patient" };
export const GUEST_ACTOR: EventActor = { label: "환자 (온라인)", role: "guest" };

export function recordEvent(input: {
  reservation: Reservation;
  type: ReservationEventType;
  fromStatus: ReservationStatusDb | null;
  fromStartAt?: string | null;
  actor: EventActor;
  reason?: string;
  notified?: boolean;
  /** 생략하면 지금 */
  at?: string;
}): ReservationEvent {
  const event: ReservationEvent = {
    id: newId("evt"),
    reservationId: input.reservation.id,
    type: input.type,
    fromStatus: input.fromStatus,
    toStatus: input.reservation.status,
    fromStartAt: input.fromStartAt ?? null,
    toStartAt: input.reservation.startAt,
    actorLabel: input.actor.label,
    actorRole: input.actor.role,
    reason: input.reason ?? "",
    notified: input.notified ?? false,
    createdAt: input.at ?? new Date().toISOString(),
  };
  store.events.push(event);
  return event;
}
