// 화면과 API 계층이 공유하는 타입. 이름은 docs/data-model.md 엔티티를 따른다.
// src/server/db/schema.ts 는 tsconfig 에서 제외되어 있어 import 하지 않고 값만 맞춰 둔다.
import type { DateKey } from "./date";

// --- 예약 상태: DB 값 <-> 디자인 상태 (data-model.md 4절) ---
export type ReservationStatusDb =
  | "booked"
  | "checked_in"
  | "completed"
  | "cancelled"
  | "no_show";
export type ReservationStatus = "confirmed" | "pending" | "done" | "cancelled" | "noshow";

/** 변환은 이 한 곳에서만 한다. 디자인 이름을 저장하지 않는다. */
export const DESIGN_STATUS_BY_DB: Record<ReservationStatusDb, ReservationStatus> = {
  booked: "confirmed",
  checked_in: "pending",
  completed: "done",
  cancelled: "cancelled",
  no_show: "noshow",
};

export const ACTIVE_RESERVATION_STATUSES: readonly ReservationStatusDb[] = [
  "booked",
  "checked_in",
];

// --- 엔티티 ---
export interface Hospital {
  id: string;
  name: string;
  timezone: string;
  phone: string;
  address: string;
}

export interface Department {
  id: string;
  name: string;
  /** 한 줄 설명 (DepartmentTile note) */
  description: string;
  sortOrder: number;
  isActive: boolean;
}

/** weekday: 1=월 … 7=일. 시각은 병원 현지 HH:mm */
export interface DoctorWeeklyHour {
  weekday: number;
  isOpen: boolean;
  startTime?: string;
  endTime?: string;
  lunchStart?: string;
  lunchEnd?: string;
}

export interface Doctor {
  id: string;
  departmentId: string;
  name: string;
  /** 교수 / 원장 / 전문의 */
  title: string;
  specialty: string;
  photoUrl: string | null;
  /** 10 | 15 | 20 | 30 */
  slotMinutes: number;
  weeklyHours: DoctorWeeklyHour[];
  isActive: boolean;
}

export interface Patient {
  id: string;
  name: string;
  /** 숫자만. 실제 DB 는 phone_hash/phone_enc 로만 저장한다(mock 은 평문). */
  phone: string;
  /** 출생 연도 (관리자 화면 표기용. birth_date 의 연도만 노출) */
  birthYear?: number;
  /** 회원(휴대폰 인증 가입) / 비회원 */
  memberKind?: "member" | "guest";
}

export interface Reservation {
  id: string;
  reservationNo: string;
  patientId: string;
  slotId: string;
  doctorId: string;
  startAt: string;
  status: ReservationStatusDb;
  visitType: "first" | "return" | null;
  createdVia: "guest" | "member" | "admin";
  cancelledAt: string | null;
  cancelledByRole: "patient" | "guest" | "admin" | "system" | null;
  version: number;
}

// --- 사전 문진 (ScreenIntake) ---
export interface IntakeForm {
  visit: "초진" | "재진" | "";
  purpose: string;
  symptoms: string[];
  since: string;
  detail: string;
  meds: "있음" | "없음" | "";
  medsName: string;
  allergy: string;
  travel: string;
}

export const EMPTY_INTAKE: IntakeForm = {
  visit: "",
  purpose: "",
  symptoms: [],
  since: "",
  detail: "",
  meds: "",
  medsName: "",
  allergy: "",
  travel: "",
};

// --- 화면용 뷰 모델 ---
export type SlotState = "open" | "taken" | "closed";

export interface SlotView {
  id: string;
  /** HH:mm */
  time: string;
  startAt: string;
  status: SlotState;
}

export interface BookableDay {
  date: DateKey;
  /** 진료 요일이 아니거나 휴진 */
  closed: boolean;
  /** closed 일 때 표기: 진료 요일이 아니거나 휴진이면 "휴진", 오늘 진료 시간이 지났으면 "마감" */
  closedLabel?: "휴진" | "마감";
}

export interface DaySlots {
  date: DateKey;
  closed: boolean;
  slotMinutes: number;
  lunch: { start: string; end: string } | null;
  slots: SlotView[];
}

export interface ReservationView {
  id: string;
  reservationNo: string;
  date: DateKey;
  /** HH:mm */
  time: string;
  startAt: string;
  statusDb: ReservationStatusDb;
  status: ReservationStatus;
  departmentId: string;
  departmentName: string;
  doctorId: string;
  /** "김서연 교수" */
  doctorName: string;
  intakeDone: boolean;
  /** 지금 취소할 수 있는가 (활성 상태 + 취소 마감 전) */
  cancelable: boolean;
  cancelDeadlineAt: string;
  cancelledAt: string | null;
}

// --- 세션 (mock: sessionStorage. 실제는 쿠키 세션 — session 테이블 참고) ---
export interface Session {
  kind: "guest" | "member";
  /** 숫자만 */
  phone: string;
  name?: string;
  loginId?: string;
}

// --- API 결과 ---
export type ApiErrorCode =
  | "SLOT_TAKEN"
  | "SLOT_UNAVAILABLE"
  | "DUPLICATE_SAME_DAY"
  | "CONSENT_REQUIRED"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "CANCEL_DEADLINE_PASSED"
  | "NOT_CANCELABLE"
  | "INVALID_CODE"
  | "CODE_EXPIRED"
  | "TOO_MANY_ATTEMPTS"
  | "INVALID_CREDENTIALS"
  | "VALIDATION"
  // --- 관리자 화면 ---
  | "FORBIDDEN"
  | "INVALID_TRANSITION"
  | "REASON_REQUIRED"
  | "ACCOUNT_LOCKED"
  | "HAS_HISTORY"
  | "DUPLICATE_LOGIN_ID"
  | "HANDLING_REQUIRED";

export interface ApiError {
  code: ApiErrorCode;
  /** 사용자에게 보여 줄 문구 (원인 + 다음 행동) */
  message: string;
  details?: Record<string, string>;
}

export type ApiResult<T> = { ok: true; data: T } | { ok: false; error: ApiError };

export function fail<T = never>(
  code: ApiErrorCode,
  message: string,
  details?: Record<string, string>,
): ApiResult<T> {
  return { ok: false, error: { code, message, details } };
}

export function ok<T>(data: T): ApiResult<T> {
  return { ok: true, data };
}

// =====================================================================
// 관리자(원무과) 화면용 타입. 이름은 docs/data-model.md (staff, reservation_event,
// closure, audit_log) 를 따른다. 목록 응답의 이름·번호는 서버가 이미 마스킹해서 내려 준다.
// =====================================================================

export type StaffRole = "staff" | "system_admin";

export const STAFF_ROLE_LABEL: Record<StaffRole, string> = {
  staff: "원무과",
  system_admin: "시스템 관리자",
};

/** mock 관리자 세션. 실제는 서버가 쿠키 세션에서 읽는다(staff_idle_minutes 만료 포함). */
export interface AdminSession {
  staffId: string;
  loginId: string;
  name: string;
  role: StaffRole;
}

export interface StaffAccount {
  id: string;
  loginId: string;
  name: string;
  role: StaffRole;
  isActive: boolean;
  /** ISO. 로그인한 적 없으면 null */
  lastLoginAt: string | null;
}

export type ReservationEventType =
  | "created"
  | "rescheduled"
  | "checked_in"
  | "cancelled"
  | "completed"
  | "no_show"
  | "corrected";

/** reservation_event (append-only). actor 는 표시용 문자열을 함께 둔다. */
export interface ReservationEvent {
  id: string;
  reservationId: string;
  type: ReservationEventType;
  fromStatus: ReservationStatusDb | null;
  toStatus: ReservationStatusDb;
  fromStartAt: string | null;
  toStartAt: string;
  /** "김하늘 (원무과)" / "환자 (온라인)" / "시스템" */
  actorLabel: string;
  actorRole: "staff" | "patient" | "guest" | "system";
  reason: string;
  /** 환자 안내 문자 발송 여부 (mock: 실제로 보내지 않고 기록만 한다) */
  notified: boolean;
  createdAt: string;
}

export interface ReservationEventView {
  id: string;
  /** ISO */
  at: string;
  actorLabel: string;
  /** "예약 변경 · 11월 26일 (목) 15:00 → 11월 27일 (금) 11:30" */
  what: string;
  reason: string;
}

export type ClosurePart = "all" | "am" | "pm";

export const CLOSURE_PART_LABEL: Record<ClosurePart, string> = {
  all: "종일",
  am: "오전",
  pm: "오후",
};

/** closure. doctorId 가 null 이면 병원 전체. 삭제하지 않고 isActive=false 로 해제한다(soft delete). */
export interface Closure {
  id: string;
  doctorId: string | null;
  fromDate: DateKey;
  toDate: DateKey;
  part: ClosurePart;
  reason: string;
  /** 등록 시 선택한 기존 예약 처리 방식 (Q17) */
  handling: "none" | "cancelled" | "manual";
  /** 등록 시점에 겹친 예약 수 */
  affectedCount: number;
  createdByName: string;
  isActive: boolean;
}

export type AuditAction = "PATIENT_SEARCH" | "PATIENT_VIEW" | "PHONE_REVEAL" | "ADMIN_LOGIN";

/** audit_log 흉내. 번호 보기·환자 조회 때마다 쌓인다. */
export interface AuditLogEntry {
  id: string;
  action: AuditAction;
  staffId: string;
  staffName: string;
  targetType: "patient" | "reservation" | "none";
  targetId: string;
  createdAt: string;
}

// --- 관리자 화면 뷰 모델 ---
export interface AdminReservationRow {
  id: string;
  reservationNo: string;
  date: DateKey;
  time: string;
  startAt: string;
  statusDb: ReservationStatusDb;
  status: ReservationStatus;
  patientId: string;
  /** 마스킹됨 (김*연) */
  patientName: string;
  /** 마스킹됨 (010-****-5678) */
  phone: string;
  departmentId: string;
  departmentName: string;
  doctorId: string;
  doctorName: string;
  /** 작성 여부만. 내용은 관리자에게 내려가지 않는다. */
  intakeDone: boolean;
  createdVia: Reservation["createdVia"];
  /** 현장 접수(예약 없이 방문) */
  isWalkIn: boolean;
}

export interface AdminActionFlags {
  checkIn: boolean;
  complete: boolean;
  noShow: boolean;
  reschedule: boolean;
  cancel: boolean;
  correct: boolean;
}

export interface AdminPatientBrief {
  id: string;
  /** 마스킹됨 */
  name: string;
  birthYear: number | null;
  memberKind: "member" | "guest";
  /** 진료완료 횟수 */
  visitCount: number;
  noShowCount: number;
}

export interface AdminReservationDetail extends AdminReservationRow {
  patient: AdminPatientBrief;
  createdViaLabel: string;
  contactMemo: string;
  allowed: AdminActionFlags;
  /** 최근 순 */
  events: ReservationEventView[];
}

export interface AdminPatientSummary {
  id: string;
  name: string;
  phone: string;
  birthYear: number | null;
  memberKind: "member" | "guest";
  /** 가장 최근 진료완료일 */
  lastVisitDate: DateKey | null;
  noShowCount: number;
}

export interface AdminPatientDetail extends AdminPatientSummary {
  stats: { total: number; done: number; noShow: number; cancelled: number };
  /** noShow 가 NOSHOW_BLOCK_COUNT 이상이면 true (온라인 예약 제한 안내용) */
  onlineBookingRestricted: boolean;
  /** 최근 순. 문진 내용은 없다. */
  history: AdminReservationRow[];
}
