"use client";
// 현장 접수 / 대리 예약 (ScreenAdminWalkin / MobileAdminWalkin).
// 세 단계 카드(1 환자 · 2 진료과·의사 · 3 접수 시각 또는 날짜·시간) + 접수 내용 요약과 확정 버튼.
// 현장 접수: 시간 고르기 없이 바로 접수대기. 대리 예약: DateStrip + TimeSlotGrid 로 시간을 고르고 확정하면 예약 문자를 보낸다(mock 은 기록만).
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  Badge,
  Button,
  DateStrip,
  Notice,
  PhoneField,
  Segmented,
  Select,
  TextField,
  TimeSlotGrid,
} from "@/components/ui";
import {
  adminCreateProxyReservation,
  adminCreateWalkIn,
  adminGetDoctorWaiting,
  adminListDepartments,
  adminListDoctors,
  adminSearchPatients,
  type AdminDoctor,
  type PatientRef,
} from "@/lib/api/admin";
import { getBookableDays, getDaySlots } from "@/lib/api/slots";
import { formatDate } from "@/lib/date";
import { cx } from "@/lib/cx";
import { isValidPhone, maskName, maskPhone } from "@/lib/format";
import type { AdminPatientSummary } from "@/lib/types";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminWalkin.module.scss";

type Mode = "walkin" | "proxy";
interface NewPatient {
  name: string;
  phone: string;
  birth: string;
}
interface Done {
  title: string;
  body: string;
  reservationNo: string;
}

/** "김민 1234" -> 이름 "김민", 뒷자리 "1234" */
function parseQuery(text: string): { name: string; last4: string } {
  const digits = text.replace(/\D/g, "");
  return { name: text.replace(/[0-9\s]/g, ""), last4: digits };
}

export function AdminWalkin() {
  const admin = useAdmin();
  const initialMode: Mode = useSearchParams().get("mode") === "proxy" ? "proxy" : "walkin";
  const [mode, setMode] = useState<Mode>(initialMode);

  // 1 환자
  const [queryText, setQueryText] = useState("");
  const [searched, setSearched] = useState<{ name: string; last4: string } | null>(null);
  const [patientId, setPatientId] = useState<string | null>(null);
  const [picked, setPicked] = useState<AdminPatientSummary | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [newPatient, setNewPatient] = useState<NewPatient>({ name: "", phone: "", birth: "" });
  // 2 진료과 · 의사
  const [departmentId, setDepartmentId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  // 3 날짜 · 시간
  const [date, setDate] = useState("");
  const [slotId, setSlotId] = useState("");
  // 제출
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Done | null>(null);

  const search = useAsync(`patient-search:${searched ? `${searched.name}|${searched.last4}` : ""}`, async () =>
    searched ? adminSearchPatients(admin, searched) : null,
  );
  const departments = useAsync("walkin-depts", () => adminListDepartments(admin));
  const doctors = useAsync("walkin-doctors", () => adminListDoctors(admin));
  const waiting = useAsync(`walkin-waiting:${done?.reservationNo ?? ""}`, () => adminGetDoctorWaiting(admin));

  const deptList = departments.data?.ok ? departments.data.data.filter((d) => d.isActive) : [];
  const effectiveDept = departmentId || deptList[0]?.id || "";
  const doctorList: AdminDoctor[] = doctors.data?.ok
    ? doctors.data.data.filter((d) => d.isActive && d.departmentId === effectiveDept)
    : [];
  const doctor = doctorList.find((d) => d.id === doctorId) ?? null;
  const waitInfo = waiting.data?.ok ? waiting.data.data.find((w) => w.doctorId === doctorId) : undefined;

  const days = useAsync(`walkin-days:${mode === "proxy" ? doctorId : ""}`, async () =>
    mode === "proxy" && doctorId ? getBookableDays(doctorId) : [],
  );
  const dayList = days.data ?? [];
  const selectedDate = dayList.find((d) => d.date === date && !d.closed)?.date ?? dayList.find((d) => !d.closed)?.date ?? "";
  const daySlots = useAsync(`walkin-slots:${doctorId}:${selectedDate}:${mode}`, async () =>
    mode === "proxy" && doctorId && selectedDate ? getDaySlots(doctorId, selectedDate) : null,
  );
  const slotsData = daySlots.data;
  const chosenSlot = slotsData?.slots.find((s) => s.id === slotId && s.status === "open") ?? null;

  const newOk =
    newPatient.name.trim().length >= 2 && isValidPhone(newPatient.phone) && /^\d{8}$/.test(newPatient.birth);
  const patientOk = isNew ? newOk : !!picked;
  const ready =
    patientOk && !!doctor && (mode === "walkin" ? !!waitInfo?.availableToday : !!chosenSlot) && !done;

  function reset() {
    setDone(null);
    setError(null);
    setPatientId(null);
    setPicked(null);
    setSearched(null);
    setQueryText("");
    setIsNew(false);
    setNewPatient({ name: "", phone: "", birth: "" });
    setSlotId("");
    waiting.reload();
  }

  function changeMode(next: Mode) {
    setMode(next);
    setSlotId("");
    setError(null);
    setDone(null);
  }

  async function confirm() {
    if (!ready || !doctor || submitting) return;
    setSubmitting(true);
    setError(null);
    const ref: PatientRef = isNew
      ? { newPatient: { name: newPatient.name, phone: newPatient.phone, birth: newPatient.birth } }
      : { patientId: picked!.id };
    if (mode === "walkin") {
      const res = await adminCreateWalkIn(admin, { ...ref, doctorId: doctor.id });
      setSubmitting(false);
      if (!res.ok) return setError(res.error.message);
      setDone({
        title: "접수대기에 올렸습니다",
        body: `${doctor.name} ${doctor.title} 접수대기 ${res.data.waitingOrder}번째입니다. 오늘 현황 목록에 바로 나타납니다.`,
        reservationNo: res.data.reservationNo,
      });
    } else {
      const res = await adminCreateProxyReservation(admin, { ...ref, slotId });
      setSubmitting(false);
      if (!res.ok) {
        setError(res.error.message);
        if (res.error.code === "SLOT_TAKEN") {
          setSlotId("");
          daySlots.reload();
        }
        return;
      }
      setDone({
        title: "예약을 확정했습니다",
        body: `${formatDate(res.data.date)} ${res.data.time}. 환자에게 예약 문자와 문진 링크를 보냈습니다. 예약 관리에서 확인할 수 있습니다.`,
        reservationNo: res.data.reservationNo,
      });
    }
  }

  const patientName = isNew ? newPatient.name.trim() : picked ? picked.name : "";
  const patientPhone = isNew ? (newPatient.phone ? maskPhone(newPatient.phone) : "") : (picked?.phone ?? "");
  const when =
    mode === "walkin" ? "오늘 지금 · 접수대기" : chosenSlot ? `${formatDate(selectedDate)} ${chosenSlot.time}` : "";
  const summaryLine = [
    patientName ? (isNew ? `${maskName(patientName)} (신규)` : patientName) : "환자 미선택",
    doctor ? `${doctor.name} ${doctor.title}` : "의사 미선택",
    when || (mode === "proxy" ? "시간 미선택" : ""),
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className={cx(shared.stack, shared.padForBar)}>
      <PageHead
        title={mode === "walkin" ? "현장 접수" : "대리 예약"}
        description={
          mode === "walkin" ? "병원에 온 환자를 바로 접수대기에 올립니다." : "전화나 창구에서 환자 대신 예약을 잡습니다."
        }
        actions={
          <Segmented
            label="접수 방식"
            value={mode}
            onChange={(v) => changeMode(v as Mode)}
            options={[
              { value: "walkin", label: "현장 접수" },
              { value: "proxy", label: "대리 예약" },
            ]}
          />
        }
      />

      <div className={styles.grid}>
        <div className={styles.steps}>
          {/* 1 환자 */}
          <section className={shared.card} aria-labelledby="wk-1">
            <div className={styles.stepHead}>
              <i aria-hidden="true">1</i>
              <h2 id="wk-1">환자</h2>
            </div>
            <form
              className={styles.searchRow}
              onSubmit={(e) => {
                e.preventDefault();
                const parsed = parseQuery(queryText);
                if (!parsed.name || parsed.last4.length !== 4) {
                  setSearched(null);
                  setError("이름과 휴대폰 뒷자리 4자리를 함께 입력해 주세요. 예: 김민 1234");
                  return;
                }
                setError(null);
                setIsNew(false);
                setPicked(null);
                setPatientId(null);
                setSearched(parsed);
              }}
            >
              <div className={styles.searchField}>
                <TextField
                  label="환자 검색"
                  placeholder="이름 + 번호 뒷자리 4자리 (예: 김민 1234)"
                  value={queryText}
                  onChange={(e) => setQueryText(e.target.value)}
                />
              </div>
              <Button type="submit">검색</Button>
              <Button type="button" variant={isNew ? "secondary" : "quiet"} onClick={() => setIsNew(true)}>
                신규 환자 등록
              </Button>
            </form>
            <p className={shared.fine}>환자 검색은 조회 기록이 남습니다. 이름과 뒷자리 4자리가 모두 맞아야 나옵니다.</p>

            {!isNew && searched ? (
              <div className={styles.pickList} role="radiogroup" aria-label="검색 결과">
                {!search.data ? <div className={shared.empty}>검색하는 중…</div> : null}
                {search.data && !search.data.ok ? <Notice tone="danger">{search.data.error.message}</Notice> : null}
                {search.data?.ok && search.data.data.length === 0 ? (
                  <div className={shared.empty}>검색 결과가 없습니다. 신규 환자로 등록해 주세요.</div>
                ) : null}
                {search.data?.ok
                  ? search.data.data.map((p) => {
                      const on = patientId === p.id;
                      return (
                        <button
                          key={p.id}
                          type="button"
                          role="radio"
                          aria-checked={on}
                          className={cx(styles.pick, styles.pickPatient, on && styles.on)}
                          onClick={() => {
                            setPatientId(p.id);
                            setPicked(p);
                          }}
                        >
                          <b>{p.name}</b>
                          <span className="tabular-nums">{p.phone}</span>
                          <span>{p.birthYear ? `${p.birthYear}년생` : "생년 미등록"}</span>
                          <span className={shared.muted}>
                            {p.lastVisitDate ? `최근 방문 ${formatDate(p.lastVisitDate)}` : "방문 기록 없음"}
                          </span>
                          {p.noShowCount ? <Badge status="noshow">{`노쇼 ${p.noShowCount}회`}</Badge> : <span />}
                        </button>
                      );
                    })
                  : null}
              </div>
            ) : null}

            {isNew ? (
              <div className={styles.newBox}>
                <div className={styles.newHead}>
                  <b>신규 환자 · 최소 정보</b>
                  <Button size="sm" variant="quiet" onClick={() => setIsNew(false)}>
                    검색으로 돌아가기
                  </Button>
                </div>
                <div className={styles.newGrid}>
                  <TextField
                    label="이름"
                    required
                    value={newPatient.name}
                    onChange={(e) => setNewPatient({ ...newPatient, name: e.target.value })}
                  />
                  <PhoneField required value={newPatient.phone} onChange={(v) => setNewPatient({ ...newPatient, phone: v })} />
                  <TextField
                    label="생년월일"
                    required
                    inputMode="numeric"
                    maxLength={8}
                    placeholder="19710412"
                    value={newPatient.birth}
                    onChange={(e) => setNewPatient({ ...newPatient, birth: e.target.value.replace(/\D/g, "") })}
                    hint="숫자 8자리"
                  />
                </div>
                <p className={shared.fine}>
                  같은 번호로 이미 등록된 환자가 있으면 그 환자로 연결합니다. 나머지 정보는 환자가 나중에 직접 채웁니다.
                </p>
              </div>
            ) : null}
          </section>

          {/* 2 진료과 · 의사 */}
          <section className={shared.card} aria-labelledby="wk-2">
            <div className={styles.stepHead}>
              <i aria-hidden="true">2</i>
              <h2 id="wk-2">진료과 · 의사</h2>
            </div>
            <Select
              label="진료과"
              value={effectiveDept}
              onChange={(v) => {
                setDepartmentId(v);
                setDoctorId("");
                setSlotId("");
              }}
              options={deptList.map((d) => ({ value: d.id, label: d.name }))}
            />
            <div className={styles.pickList} role="radiogroup" aria-label="의사">
              {doctorList.length === 0 ? <div className={shared.empty}>이 진료과에 예약을 받는 의사가 없습니다.</div> : null}
              {doctorList.map((d) => {
                const on = doctorId === d.id;
                const w = waiting.data?.ok ? waiting.data.data.find((x) => x.doctorId === d.id) : undefined;
                const off = mode === "walkin" && w && !w.availableToday;
                return (
                  <button
                    key={d.id}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    disabled={!!off}
                    className={cx(styles.pick, styles.pickDoc, on && styles.on)}
                    onClick={() => {
                      setDoctorId(d.id);
                      setSlotId("");
                    }}
                  >
                    <b>{`${d.name} ${d.title}`}</b>
                    <span className={shared.muted}>
                      {mode === "walkin"
                        ? off
                          ? "지금 접수할 수 없음 (오늘 진료 없음 · 휴진 · 진료 종료)"
                          : `지금 대기 ${w?.waiting ?? 0}명`
                        : d.days.length
                          ? `진료 ${d.days.join(" · ")}`
                          : "진료 요일 미정"}
                    </span>
                    {mode === "walkin" && w?.availableToday && w.waiting === 0 ? (
                      <Badge status="live">바로 진료 가능</Badge>
                    ) : (
                      <span />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {/* 3 접수 시각 / 날짜 · 시간 */}
          <section className={shared.card} aria-labelledby="wk-3">
            <div className={styles.stepHead}>
              <i aria-hidden="true">3</i>
              <h2 id="wk-3">{mode === "walkin" ? "접수 시각" : "날짜 · 시간"}</h2>
            </div>
            {mode === "walkin" ? (
              <Notice tone="info" title="현장 접수는 지금 바로 접수대기로 들어갑니다">
                {doctor && waitInfo
                  ? `${doctor.name} ${doctor.title} 앞에 ${waitInfo.waiting}명이 기다리고 있습니다. 예상 대기 약 ${waitInfo.estimatedMinutes}분.`
                  : "의사를 먼저 골라 주세요."}
              </Notice>
            ) : !doctor ? (
              <p className={shared.muted}>의사를 먼저 골라 주세요.</p>
            ) : (
              <>
                {days.data === undefined ? <p className={shared.muted}>불러오는 중…</p> : null}
                {dayList.length > 0 ? (
                  <DateStrip
                    days={dayList}
                    value={selectedDate}
                    onChange={(d) => {
                      setDate(d);
                      setSlotId("");
                    }}
                  />
                ) : null}
                {slotsData ? (
                  <TimeSlotGrid
                    value={chosenSlot?.time}
                    onChange={(time) => setSlotId(slotsData.slots.find((s) => s.time === time)?.id ?? "")}
                    groups={[
                      { label: "오전", slots: slotsData.slots.filter((s) => s.time < "12:00") },
                      {
                        label: slotsData.lunch ? `오후 (점심 ${slotsData.lunch.start}–${slotsData.lunch.end} 제외)` : "오후",
                        slots: slotsData.slots.filter((s) => s.time >= "12:00"),
                      },
                    ].filter((g) => g.slots.length > 0)}
                  />
                ) : null}
                {slotsData?.closed ? <p className={shared.muted}>이 날은 진료하지 않거나 휴진입니다.</p> : null}
              </>
            )}
          </section>
        </div>

        <aside className={cx(shared.card, styles.sum)} aria-label={mode === "walkin" ? "접수 내용" : "예약 내용"}>
          <h2>{mode === "walkin" ? "접수 내용" : "예약 내용"}</h2>
          <dl className={styles.sumList}>
            <dt>환자</dt>
            {patientName ? <dd>{isNew ? `${maskName(patientName)} (신규)` : patientName}</dd> : <dd className={styles.none}>선택해 주세요</dd>}
            <dt>휴대폰</dt>
            {patientPhone ? <dd className="tabular-nums">{patientPhone}</dd> : <dd className={styles.none}>–</dd>}
            <dt>진료</dt>
            {doctor ? (
              <dd>{`${deptList.find((d) => d.id === effectiveDept)?.name ?? ""} · ${doctor.name} ${doctor.title}`}</dd>
            ) : (
              <dd className={styles.none}>선택해 주세요</dd>
            )}
            <dt>일시</dt>
            {when ? <dd>{when}</dd> : <dd className={styles.none}>시간을 선택해 주세요</dd>}
          </dl>
          <p className={styles.barLine}>{summaryLine}</p>
          {isNew && !newOk ? (
            <Notice tone="warning" title="신규 환자 정보가 비어 있습니다">
              이름 · 휴대폰 · 생년월일 8자리를 입력해 주세요.
            </Notice>
          ) : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          {done ? (
            <Notice tone="info" title={done.title}>
              {done.body}
              <div className={styles.doneLinks}>
                <Button size="sm" href={`/admin/reservations/${done.reservationNo}`}>
                  예약 상세 보기
                </Button>
                <Button size="sm" variant="quiet" onClick={reset}>
                  새로 접수하기
                </Button>
              </div>
            </Notice>
          ) : null}
          <Button
            variant="primary"
            size="lg"
            block
            disabled={!ready}
            loading={submitting}
            loadingText={mode === "walkin" ? "접수 중…" : "예약 중…"}
            onClick={() => void confirm()}
          >
            {mode === "walkin" ? "접수대기로 등록" : "예약 확정"}
          </Button>
          <p className={cx(shared.fine, styles.sumFine)}>
            {mode === "walkin"
              ? "사전 문진은 대기 중에 환자 휴대폰으로 보내거나 종이로 받습니다."
              : "확정하면 환자에게 예약 문자와 문진 작성 링크를 보냅니다."}
          </p>
        </aside>
      </div>
    </div>
  );
}
