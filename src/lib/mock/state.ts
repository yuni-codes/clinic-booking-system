// 메모리 mock 저장소의 상태 객체. 모듈 상태라 새로고침하면 시드 상태로 돌아간다.
// 시드는 seed.ts 가 채운다. 백엔드 연동 시 이 파일과 seed.ts 는 사라지고 src/lib/api/* 가 DB(Drizzle)를 읽는다.
import type { DateKey } from "../date";
import type {
  AuditLogEntry,
  Closure,
  IntakeForm,
  Patient,
  Reservation,
  ReservationEvent,
  StaffAccount,
} from "../types";

interface OtpState {
  expiresAt: number;
  attempts: number;
}

interface LoginFailState {
  count: number;
  /** epoch ms. 잠금 중이 아니면 0 */
  lockedUntil: number;
}

export interface MockStore {
  seeded: boolean;
  patients: Patient[];
  reservations: Reservation[];
  intakes: Map<string, IntakeForm>;
  /** 다른 사람이 가져간 슬롯 (SLOT_TAKEN 재현으로 추가됨) */
  otherTaken: Set<string>;
  otp: Map<string, OtpState>;
  sequence: number;
  // --- 관리자 ---
  staff: StaffAccount[];
  loginFails: Map<string, LoginFailState>;
  events: ReservationEvent[];
  closures: Closure[];
  audit: AuditLogEntry[];
  /** reservation id -> 연락 기록 메모 (노쇼 처리 화면) */
  contactMemos: Map<string, string>;
  /** doctor id -> 마지막 진료 시간 저장 */
  hoursSavedAt: Map<string, { at: string; by: string }>;
}

export const store: MockStore = {
  seeded: false,
  patients: [],
  reservations: [],
  intakes: new Map(),
  otherTaken: new Set(),
  otp: new Map(),
  sequence: 0,
  staff: [],
  loginFails: new Map(),
  events: [],
  closures: [],
  audit: [],
  contactMemos: new Map(),
  hoursSavedAt: new Map(),
};

export function nextReservationNo(date: DateKey): string {
  store.sequence += 1;
  return `R${date.replaceAll("-", "")}-${String(store.sequence).padStart(4, "0")}`;
}

export function newId(prefix: string): string {
  store.sequence += 1;
  return `${prefix}-${store.sequence}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 문자열 해시(결정적). 시드 데이터를 고르는 데 쓴다. */
export function hash(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
