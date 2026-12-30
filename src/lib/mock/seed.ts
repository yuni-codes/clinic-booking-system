// 시드 데이터. 첫 API 호출 때 한 번 만든다. 모두 가짜 정보다 (이름·번호·생년 모두 임의 값).
// 환자 화면 시드(홍길동 예약 6건)는 그대로 두고, 관리자 화면이 쓸 다른 환자들의 예약과 이력을 더한다.
import { addDays, diffMinutes, isoWeekdayOf, seoulDateKey, seoulWallToIso, type DateKey } from "../date";
import { CLOSURE_OFFSETS, DOCTORS } from "./data";
import { MOCK_ADMINS, MOCK_RACE_TIME, MOCK_SEED_PHONE } from "./config";
import { GUEST_ACTOR, PATIENT_ACTOR, recordEvent, type EventActor } from "./events";
import {
  buildDaySlots,
  closureCovers,
  nextClinicDate,
  previousClinicDate,
  slotId,
} from "./schedule";
import { hash, newId, nextReservationNo, store } from "./state";
import {
  ACTIVE_RESERVATION_STATUSES,
  type Doctor,
  type IntakeForm,
  type Patient,
  type Reservation,
  type ReservationStatusDb,
} from "../types";

/** 이름, 번호(숫자만), 출생 연도, 회원 여부 */
const PATIENT_POOL: [string, string, number, "member" | "guest"][] = [
  ["김민준", "01023451234", 1985, "member"],
  ["윤채원", "01033224411", 1994, "member"],
  ["이서윤", "01098765432", 1978, "guest"],
  ["박지호", "01055557777", 1969, "member"],
  ["최하은", "01011112222", 2001, "guest"],
  ["정우진", "01077778888", 1988, "member"],
  ["강수아", "01044446666", 1996, "guest"],
  ["조현우", "01012129898", 1982, "member"],
  ["임서진", "01065653232", 1971, "member"],
  ["한도윤", "01090901212", 1990, "guest"],
  ["오지안", "01031317575", 2004, "guest"],
  ["신예린", "01086862020", 1999, "member"],
  ["배수현", "01052528181", 1958, "member"],
  ["배수연", "01019958181", 1990, "guest"],
  ["문태오", "01064641010", 1975, "member"],
  ["송하준", "01027273939", 1963, "guest"],
  ["권나윤", "01071714848", 1992, "member"],
  ["황시우", "01083835656", 1980, "guest"],
  ["안유진", "01049492727", 1997, "member"],
  ["서도현", "01058586363", 1955, "guest"],
  ["류지민", "01036361515", 1986, "member"],
  ["전소율", "01092927474", 2008, "guest"],
  ["홍예준", "01024246868", 1973, "member"],
  ["고은서", "01067672929", 1991, "guest"],
  ["양시현", "01013135353", 1968, "member"],
  ["손지아", "01085851717", 2000, "guest"],
  ["백건우", "01046463838", 1959, "member"],
  ["허다은", "01079797171", 1984, "guest"],
  ["유재민", "01054541919", 1977, "member"],
  ["노하린", "01032325757", 1995, "guest"],
  ["심지후", "01096963535", 1966, "member"],
  ["변서아", "01028288686", 2003, "guest"],
  ["엄태윤", "01061614242", 1989, "member"],
  ["김민지", "01077231234", 1992, "guest"],
];

const INTAKE_SAMPLE: IntakeForm = {
  visit: "재진",
  purpose: "진료 · 상담",
  symptoms: ["기침"],
  since: "3일 전",
  detail: "",
  meds: "없음",
  medsName: "",
  allergy: "없음",
  travel: "아니오",
};

const MIN = 60_000;
const at = (iso: string, deltaMinutes: number) =>
  new Date(new Date(iso).getTime() + deltaMinutes * MIN).toISOString();

export function ensureSeeded(now: Date = new Date()): void {
  if (store.seeded) return;
  store.seeded = true;
  const nowIso = now.toISOString();
  const today = seoulDateKey(now);

  // --- 관리자 계정 ---
  store.staff = MOCK_ADMINS.map((a) => ({
    id: a.id,
    loginId: a.loginId,
    name: a.name,
    role: a.role,
    isActive: a.isActive,
    lastLoginAt: at(nowIso, -a.lastLoginHoursAgo * 60),
  }));
  const staffActor = (index: number): EventActor => {
    const s = store.staff[index];
    return { label: `${s.name} (${s.role === "staff" ? "원무과" : "시스템 관리자"})`, role: "staff" };
  };

  // --- 휴진 (예약 처리 전 시드. 환자 예약 화면의 "휴진" 표시 재현) ---
  for (const c of CLOSURE_OFFSETS) {
    store.closures.push({
      id: newId("closure"),
      doctorId: c.doctorId,
      fromDate: addDays(today, c.fromOffset),
      toDate: addDays(today, c.toOffset),
      part: "all",
      reason: c.doctorId === "doc-os-1" ? "학회 참석" : "개인 사정",
      handling: "none",
      affectedCount: 0,
      createdByName: store.staff[0].name,
      isActive: true,
    });
  }
  store.closures.push({
    id: newId("closure"),
    doctorId: null,
    fromDate: addDays(today, 24),
    toDate: addDays(today, 25),
    part: "all",
    reason: "병원 정기 휴무",
    handling: "none",
    affectedCount: 0,
    createdByName: store.staff[0].name,
    isActive: true,
  });

  // --- 환자 화면 시드: 홍길동 ---
  const patient: Patient = {
    id: "patient-1",
    name: "홍길동",
    phone: MOCK_SEED_PHONE,
    birthYear: 1967,
    memberKind: "member",
  };
  store.patients.push(patient);

  const doc = (id: string) => DOCTORS.find((d) => d.id === id)!;

  /** 예약 한 건 + 그 상태에 이르는 이력을 만든다. */
  function addReservation(opts: {
    patient: Patient;
    doctor: Doctor;
    date: DateKey;
    time: string;
    status: ReservationStatusDb;
    intake: boolean;
    via: Reservation["createdVia"];
    cancelReason?: string;
    cancelledBy?: "patient" | "admin";
  }): Reservation {
    const startAt = seoulWallToIso(opts.date, opts.time);
    const cancelled = opts.status === "cancelled";
    const createdAt = at(startAt, -3 * 24 * 60);
    const cancelledAt = cancelled ? at(startAt, -26 * 60) : null;
    const res: Reservation = {
      id: newId("resv"),
      reservationNo: nextReservationNo(opts.date),
      patientId: opts.patient.id,
      slotId: slotId(opts.doctor.id, opts.date, opts.time),
      doctorId: opts.doctor.id,
      startAt,
      status: opts.status,
      visitType: "return",
      createdVia: opts.via,
      cancelledAt,
      cancelledByRole: cancelled ? (opts.cancelledBy === "admin" ? "admin" : "patient") : null,
      version: 1,
    };
    store.reservations.push(res);
    if (opts.intake) store.intakes.set(res.id, { ...INTAKE_SAMPLE });

    const creator: EventActor =
      opts.via === "admin" ? staffActor(1) : opts.via === "guest" ? GUEST_ACTOR : PATIENT_ACTOR;
    const staff = staffActor(hash(res.id) % 2);
    const make = (
      type: Parameters<typeof recordEvent>[0]["type"],
      from: ReservationStatusDb | null,
      to: ReservationStatusDb,
      actor: EventActor,
      eventAt: string,
      reason = "",
    ) => {
      recordEvent({
        reservation: { ...res, status: to },
        type,
        fromStatus: from,
        actor,
        reason,
        at: eventAt,
      });
    };
    make("created", null, "booked", creator, createdAt);
    if (opts.status === "checked_in" || opts.status === "completed") {
      make("checked_in", "booked", "checked_in", staff, at(startAt, 2));
    }
    if (opts.status === "completed") make("completed", "checked_in", "completed", staff, at(startAt, 25));
    if (opts.status === "no_show") make("no_show", "booked", "no_show", staff, at(startAt, 40));
    if (cancelled) {
      make(
        "cancelled",
        "booked",
        "cancelled",
        opts.cancelledBy === "admin" ? staff : PATIENT_ACTOR,
        cancelledAt!,
        opts.cancelReason ?? "",
      );
    }
    return res;
  }

  // 홍길동: 오늘 진료(취소 마감이 이미 지난 예약), 곧 다가오는 예약, 문진 미작성 예약, 지난 예약
  const mine = (
    doctorId: string,
    date: DateKey,
    time: string,
    status: ReservationStatusDb,
    intake: boolean,
  ) => addReservation({ patient, doctor: doc(doctorId), date, time, status, intake, via: "member" });
  mine("doc-os-1", nextClinicDate(doc("doc-os-1"), today, 0), "16:00", "booked", true);
  mine("doc-im-1", nextClinicDate(doc("doc-im-1"), today, 4), "11:00", "booked", true);
  mine("doc-ent-1", nextClinicDate(doc("doc-ent-1"), today, 10), "14:30", "booked", false);
  mine("doc-os-1", previousClinicDate(doc("doc-os-1"), today, 16), "15:30", "completed", true);
  mine("doc-derm-1", previousClinicDate(doc("doc-derm-1"), today, 9), "10:00", "cancelled", false);
  mine("doc-im-2", previousClinicDate(doc("doc-im-2"), today, 30), "11:30", "no_show", false);

  // --- 관리자 화면용: 다른 환자들의 예약 ---
  const pool: Patient[] = PATIENT_POOL.map(([name, phone, birthYear, memberKind], i) => ({
    id: `patient-${i + 2}`,
    name,
    phone,
    birthYear,
    memberKind,
  }));
  store.patients.push(...pool);
  const byName = (name: string) => pool.find((p) => p.name === name)!;

  const occupied = new Set(store.reservations.map((r) => r.slotId));
  const dayDeptKeys = new Set<string>();
  const deptOf = (d: Doctor) => d.departmentId;
  for (const r of store.reservations) {
    dayDeptKeys.add(`${r.patientId}|${r.startAt.slice(0, 10)}|${deptOf(doc(r.doctorId))}`);
  }
  const forcedDoctors = new Set<string>();
  const CANDIDATE_MEMOS = ["09:20 전화 · 받지 않음", "문자 발송 · 답 없음", "", "\"조금 늦는다\" 전화 받음"];

  for (const doctor of DOCTORS) {
    for (let offset = -14; offset < 14; offset++) {
      const date = addDays(today, offset);
      for (const raw of buildDaySlots(doctor, date)) {
        if (raw.time === MOCK_RACE_TIME && offset >= 0) continue; // 제출 시점 충돌 재현용으로 비워 둔다
        if (occupied.has(raw.id) || closureCovers(doctor.id, date, raw.time)) continue;
        const h = hash(`${doctor.id}|${date}|${raw.time}`);
        if (h % 100 >= 25) continue; // 약 25% 슬롯이 이미 예약된 상태 (환자 화면의 "마감" 모양과 같다)
        const who = pool[(h >>> 8) % pool.length];
        const key = `${who.id}|${date}|${doctor.departmentId}`;
        if (dayDeptKeys.has(key)) continue;

        const age = diffMinutes(raw.startAt, nowIso); // 예약 시각이 지난 분
        const roll = (h >>> 16) % 100;
        let status: ReservationStatusDb;
        if (offset < 0) {
          status = roll < 72 ? "completed" : roll < 86 ? "no_show" : "cancelled";
        } else if (offset > 0) {
          status = "booked";
        } else if (age > 30) {
          if (age > 35 && forcedDoctors.size < 5 && !forcedDoctors.has(doctor.id)) {
            forcedDoctors.add(doctor.id);
            status = "booked"; // 노쇼 후보 시연용: 시각이 지났지만 접수되지 않음
          } else {
            status = roll < 62 ? "completed" : roll < 72 ? "no_show" : roll < 82 ? "cancelled" : "completed";
          }
        } else if (age > -60) {
          status = roll < 40 ? "checked_in" : roll < 50 ? "cancelled" : "booked";
        } else {
          status = "booked";
        }
        const via: Reservation["createdVia"] =
          (h >>> 4) % 10 === 0 ? "admin" : who.memberKind === "member" ? "member" : "guest";
        const intake = (status !== "cancelled" || roll % 2 === 0) && (h >>> 12) % 10 < 7;
        const res = addReservation({
          patient: who,
          doctor,
          date,
          time: raw.time,
          status,
          intake,
          via,
          cancelReason: status === "cancelled" ? "환자 요청 (전화)" : undefined,
          cancelledBy: status === "cancelled" && via === "admin" ? "admin" : "patient",
        });
        occupied.add(raw.id);
        dayDeptKeys.add(key);
        if (date === today && status === "booked" && age > 35) {
          const memo = CANDIDATE_MEMOS[forcedDoctors.size % CANDIDATE_MEMOS.length];
          if (memo) store.contactMemos.set(res.id, memo);
        }
      }
    }
  }

  // 노쇼가 반복되는 환자 (환자 조회 · 노쇼 처리 화면의 경고 시연용)
  const pastFree = (doctor: Doctor, daysAgo: number): { date: DateKey; time: string } | null => {
    for (let i = daysAgo; i < daysAgo + 14; i++) {
      const date = addDays(today, -i);
      const raw = buildDaySlots(doctor, date).find((s) => !occupied.has(s.id));
      if (raw) return { date, time: raw.time };
    }
    return null;
  };
  const extras: [string, string, number, ReservationStatusDb][] = [
    ["배수현", "doc-im-1", 3, "no_show"],
    ["배수현", "doc-im-1", 20, "no_show"],
    ["배수현", "doc-im-3", 45, "no_show"],
    ["배수현", "doc-im-1", 10, "completed"],
    ["배수현", "doc-fm-1", 60, "cancelled"],
    ["한도윤", "doc-os-1", 12, "no_show"],
    ["조현우", "doc-ent-1", 25, "no_show"],
    ["문태오", "doc-os-1", 8, "completed"],
  ];
  for (const [name, doctorId, daysAgo, status] of extras) {
    const slot = pastFree(doc(doctorId), daysAgo);
    if (!slot) continue;
    const who = byName(name);
    addReservation({
      patient: who,
      doctor: doc(doctorId),
      ...slot,
      status,
      intake: false,
      via: who.memberKind === "member" ? "member" : "guest",
      cancelReason: "일정이 바뀌어 취소",
    });
    occupied.add(slotId(doctorId, slot.date, slot.time));
  }

  // 오후 휴진인데 예약이 남아 있는 휴진 (개별 연락 필요 표시 시연). 오후 진료가 있는 평일을 골라 예약을 보장한 뒤 등록한다.
  const ent = doc("doc-ent-1");
  let entDay = addDays(today, 8);
  for (let i = 8; i < 22; i++) {
    const d = addDays(today, i);
    const weekday = isoWeekdayOf(d);
    if (weekday <= 5 && ent.weeklyHours.some((h) => h.weekday === weekday && h.isOpen)) {
      entDay = d;
      break;
    }
  }
  for (const time of ["14:00", "15:30"]) {
    const id = slotId(ent.id, entDay, time);
    if (occupied.has(id)) continue;
    addReservation({ patient: pool[(hash(id) >>> 4) % pool.length], doctor: ent, date: entDay, time, status: "booked", intake: false, via: "guest" });
    occupied.add(id);
  }
  store.closures.push({
    id: newId("closure"),
    doctorId: ent.id,
    fromDate: entDay,
    toDate: entDay,
    part: "pm",
    reason: "개인 사정",
    handling: "manual",
    affectedCount: store.reservations.filter(
      (r) =>
        r.doctorId === ent.id &&
        ACTIVE_RESERVATION_STATUSES.includes(r.status) &&
        seoulDateKey(new Date(r.startAt)) === entDay &&
        r.startAt >= seoulWallToIso(entDay, "13:00"),
    ).length,
    createdByName: store.staff[1].name,
    isActive: true,
  });
}
