"use client";
// 예약 상세 (ScreenAdminBookingDetail / MobileAdminBookingDetail).
// 상태 변경 버튼(지금 상태에서 할 수 없는 것은 비활성, 다음에 할 일 하나만 노란 주요 버튼) + 사유 Dialog(취소 · 예약 변경 · 상태 정정은 2자 이상)
// + 예약 정보(문진은 작성 여부만) + 환자 정보(마스킹, 번호 보기 -> 조회 기록) + 상태 이력 타임라인.
import { Input } from "@mantine/core";
import { useState } from "react";
import { Badge, Button, Checkbox, Dialog, Notice, Select, TextField, Toast, useToast } from "@/components/ui";
import {
  adminCancel,
  adminCheckIn,
  adminComplete,
  adminCorrectStatus,
  adminNoShow,
  adminReschedule,
  adminRevealPhone,
  getAdminReservation,
  type RevealedPhone,
} from "@/lib/api/admin";
import { getDaySlots } from "@/lib/api/slots";
import { formatDate, seoulTime } from "@/lib/date";
import { cx } from "@/lib/cx";
import { ADMIN_REASON_MIN_LENGTH } from "@/lib/mock/config";
import { CORRECTION_TARGETS, STATUS_LABEL_DB } from "@/lib/reservation-rules";
import type { AdminReservationDetail, ReservationStatusDb } from "@/lib/types";
import { useAsync } from "@/lib/use-async";
import { useSeoulToday } from "@/lib/use-today";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import { Timeline } from "./Timeline";
import shared from "./admin.module.scss";
import styles from "./AdminBookingDetail.module.scss";

type DialogKind = "cancel" | "change" | "noshow" | "correct" | null;

const REASON_HINT = `상태 이력에 남고, ${ADMIN_REASON_MIN_LENGTH}자 이상 입력해야 진행됩니다.`;

export function AdminBookingDetail({ reservationNo }: { reservationNo: string }) {
  const admin = useAdmin();
  const toast = useToast();
  const [dialog, setDialog] = useState<DialogKind>(null);
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<RevealedPhone | null>(null);
  const [revealing, setRevealing] = useState(false);
  const query = useAsync(`booking:${reservationNo}`, () => getAdminReservation(admin, reservationNo));
  const result = query.data;

  if (!result) {
    return (
      <>
        <PageHead title="예약 상세" crumb={{ href: "/admin/reservations", label: "예약 관리", current: "예약 상세" }} />
        <p className={shared.muted} aria-busy="true">
          예약을 불러오는 중입니다…
        </p>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        <PageHead title="예약 상세" crumb={{ href: "/admin/reservations", label: "예약 관리", current: "예약 상세" }} />
        <Notice tone="danger" title="예약을 불러오지 못했습니다">
          {result.error.message}
        </Notice>
        <div>
          <Button href="/admin/reservations">예약 관리로 돌아가기</Button>
        </div>
      </>
    );
  }
  const r = result.data;

  async function direct(kind: "check_in" | "complete") {
    if (busy) return;
    setBusy(true);
    const res = kind === "check_in" ? await adminCheckIn(admin, r.reservationNo) : await adminComplete(admin, r.reservationNo);
    setBusy(false);
    if (!res.ok) {
      toast.show(res.error.message);
      query.reload();
      return;
    }
    toast.show(kind === "check_in" ? "접수 처리했습니다. 대기 순서에 들어갔습니다." : "진료완료로 바꿨습니다.");
    query.reload();
  }

  async function toggleReveal() {
    if (revealed) {
      setRevealed(null);
      return;
    }
    setRevealing(true);
    const res = await adminRevealPhone(admin, { patientId: r.patientId, reservationNo: r.reservationNo });
    setRevealing(false);
    if (!res.ok) {
      toast.show(res.error.message);
      return;
    }
    setRevealed(res.data);
  }

  function done(message: string) {
    setDialog(null);
    toast.show(message);
    query.reload();
  }

  // 다음에 할 일 하나만 노란 주요 버튼 (접수 처리 또는 진료완료). 모바일에서는 하단 고정 바로 올라간다.
  const primary = r.allowed.checkIn || r.allowed.complete;

  return (
    <div className={shared.stack}>
      <PageHead
        title={`${formatDate(r.date)} ${r.time}`}
        titleAside={<Badge status={r.status} />}
        description={`${r.departmentName} · ${r.doctorName} · 환자 ${r.patientName}`}
        crumb={{ href: "/admin/reservations", label: "예약 관리", current: "예약 상세" }}
        actions={<Button href="/admin/reservations">목록으로</Button>}
      />

      <section className={cx(shared.card, styles.actions)} aria-label="상태 변경">
        <div className={styles.btns}>
          {(
            [
              { kind: "check_in", label: "접수 처리", on: r.allowed.checkIn },
              { kind: "complete", label: "진료완료", on: r.allowed.complete },
            ] as const
          ).map((b) =>
            b.on ? (
              <div key={b.kind} className={styles.primarySlot}>
                <Button
                  variant="primary"
                  size="lg"
                  block
                  loading={busy}
                  loadingText="처리 중…"
                  onClick={() => void direct(b.kind)}
                >
                  {b.label}
                </Button>
              </div>
            ) : (
              <Button key={b.kind} disabled>
                {b.label}
              </Button>
            ),
          )}
          <Button disabled={!r.allowed.noShow} onClick={() => setDialog("noshow")}>
            노쇼 처리
          </Button>
          <Button disabled={!r.allowed.reschedule} onClick={() => setDialog("change")}>
            예약 변경
          </Button>
          <Button className={shared.dangerLine} disabled={!r.allowed.cancel} onClick={() => setDialog("cancel")}>
            예약 취소
          </Button>
          <Button disabled={!r.allowed.correct} onClick={() => setDialog("correct")}>
            상태 정정
          </Button>
        </div>
        <small className={styles.note}>취소 · 예약 변경 · 상태 정정은 사유를 입력해야 합니다.</small>
      </section>

      <div className={styles.grid}>
        <div className={shared.stack}>
          <section className={shared.card} aria-labelledby="bk-info">
            <h2 id="bk-info">예약 정보</h2>
            <dl className={shared.dl}>
              <dt>예약 번호</dt>
              <dd className={shared.num}>{r.reservationNo}</dd>
              <dt>진료 일시</dt>
              <dd>
                <b>
                  {formatDate(r.date)} {r.time}
                </b>
              </dd>
              <dt>진료과 · 의사</dt>
              <dd>
                {r.departmentName} · {r.doctorName}
              </dd>
              <dt>예약 경로</dt>
              <dd>{r.createdViaLabel}</dd>
              <dt>사전 문진</dt>
              <dd>
                <span className={cx(shared.intake, r.intakeDone && shared.ok)}>{r.intakeDone ? "작성완료" : "미작성"}</span>
                <span className={shared.sub}>내용은 진료실에서만 볼 수 있습니다</span>
              </dd>
              <dt>접수 메모</dt>
              <dd className={r.contactMemo ? undefined : shared.muted}>{r.contactMemo || "없음"}</dd>
            </dl>
          </section>

          <section className={shared.card} aria-labelledby="bk-patient">
            <h2 id="bk-patient">
              환자 정보
              <Button size="sm" variant="quiet" href={`/admin/patients?id=${r.patientId}`}>
                환자 상세
              </Button>
            </h2>
            <dl className={shared.dl}>
              <dt>이름</dt>
              <dd>{r.patient.name}</dd>
              <dt>휴대폰</dt>
              <dd>
                <span className={shared.num}>{revealed ? revealed.phone : r.phone}</span>
                <Button size="sm" loading={revealing} loadingText="확인 중…" onClick={() => void toggleReveal()}>
                  {revealed ? "숨기기" : "번호 보기"}
                </Button>
              </dd>
              {revealed ? (
                <dd className={shared.logged}>
                  번호 조회 기록이 남았습니다 · {revealed.staffName} · {seoulTime(new Date(revealed.loggedAt))}
                </dd>
              ) : null}
              <dt>생년</dt>
              <dd>{r.patient.birthYear ? `${r.patient.birthYear}년생` : "미등록"}</dd>
              <dt>회원 구분</dt>
              <dd>{r.patient.memberKind === "member" ? "회원 (휴대폰 인증)" : "비회원 (휴대폰 인증)"}</dd>
              <dt>방문 이력</dt>
              <dd>
                진료 {r.patient.visitCount}회 · 노쇼 {r.patient.noShowCount}회
              </dd>
            </dl>
          </section>
        </div>

        <section className={shared.card} aria-labelledby="bk-history">
          <h2 id="bk-history">
            상태 이력<small>최근 순</small>
          </h2>
          <Timeline events={r.events} />
        </section>
      </div>

      {dialog === "cancel" ? <CancelDialog r={r} onClose={() => setDialog(null)} onDone={done} /> : null}
      {dialog === "change" ? <ChangeDialog r={r} onClose={() => setDialog(null)} onDone={done} /> : null}
      {dialog === "noshow" ? <NoShowDialog r={r} onClose={() => setDialog(null)} onDone={done} /> : null}
      {dialog === "correct" ? <CorrectDialog r={r} onClose={() => setDialog(null)} onDone={done} /> : null}
      <Toast message={toast.message} raised={primary} />
    </div>
  );
}

interface DialogProps {
  r: AdminReservationDetail;
  onClose: () => void;
  onDone: (message: string) => void;
}

function CancelDialog({ r, onClose, onDone }: DialogProps) {
  const admin = useAdmin();
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  async function run() {
    setLoading(true);
    const res = await adminCancel(admin, r.reservationNo, { reason, notify });
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    onDone("예약을 취소했습니다.");
  }
  return (
    <Dialog
      open
      alert
      title="예약을 취소할까요?"
      onClose={loading ? undefined : onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={loading}>
            돌아가기
          </Button>
          <Button
            variant="danger"
            disabled={reason.trim().length < ADMIN_REASON_MIN_LENGTH}
            loading={loading}
            loadingText="취소 중…"
            onClick={() => void run()}
          >
            예약 취소하기
          </Button>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <span>
          {formatDate(r.date)} {r.time} {r.departmentName} {r.doctorName} · {r.patientName}
        </span>
        <TextField
          label="취소 사유"
          required
          multiline
          placeholder="예: 환자 요청 (전화)"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError(undefined);
          }}
          error={error}
          hint={REASON_HINT}
        />
        <label className={styles.checkRow}>
          <Checkbox aria-label="환자에게 안내 문자 보내기" checked={notify} onChange={setNotify} />
          환자에게 안내 문자 보내기
        </label>
      </div>
    </Dialog>
  );
}

function NoShowDialog({ r, onClose, onDone }: DialogProps) {
  const admin = useAdmin();
  const [memo, setMemo] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  async function run() {
    setLoading(true);
    const res = await adminNoShow(admin, r.reservationNo, { memo });
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    onDone(`노쇼로 처리했습니다. 환자 노쇼 횟수가 ${res.data.noShowCount}회가 됩니다.`);
  }
  return (
    <Dialog
      open
      alert
      title="노쇼로 처리할까요?"
      onClose={loading ? undefined : onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={loading}>
            돌아가기
          </Button>
          <Button variant="danger" loading={loading} loadingText="처리 중…" onClick={() => void run()}>
            노쇼 처리
          </Button>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <span>
          예약 시각 {r.time}이 지났고 접수되지 않았습니다. 이 환자의 노쇼 이력은 지금 {r.patient.noShowCount}회입니다.
        </span>
        <TextField
          label="메모"
          multiline
          placeholder="예: 2회 전화했으나 받지 않음"
          value={memo}
          onChange={(e) => setMemo(e.target.value)}
          error={error}
          hint="선택 사항 · 상태 이력에 남습니다."
        />
      </div>
    </Dialog>
  );
}

function ChangeDialog({ r, onClose, onDone }: DialogProps) {
  const admin = useAdmin();
  const today = useSeoulToday();
  const [date, setDate] = useState(r.date);
  const [slotId, setSlotId] = useState("");
  const [reason, setReason] = useState("");
  const [notify, setNotify] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  const slots = useAsync(`change-slots:${r.doctorId}:${date}`, () => getDaySlots(r.doctorId, date));

  const options = [
    { value: "", label: "시간을 선택해 주세요" },
    ...(slots.data?.slots ?? []).map((s) => {
      const current = s.startAt === r.startAt;
      return {
        value: s.id,
        label: current ? `${s.time} (현재)` : s.status === "open" ? s.time : `${s.time} (${s.status === "taken" ? "마감" : "불가"})`,
        disabled: s.status !== "open",
      };
    }),
  ];

  async function run() {
    setLoading(true);
    const res = await adminReschedule(admin, r.reservationNo, { slotId, reason, notify });
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    const time = slotId.slice(-4);
    onDone(`예약을 ${formatDate(date)} ${time.slice(0, 2)}:${time.slice(2)}로 바꿨습니다.`);
  }

  return (
    <Dialog
      open
      title="예약 일시를 바꿀까요?"
      onClose={loading ? undefined : onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={loading}>
            돌아가기
          </Button>
          <Button
            variant="primary"
            disabled={!slotId || reason.trim().length < ADMIN_REASON_MIN_LENGTH}
            loading={loading}
            loadingText="변경 중…"
            onClick={() => void run()}
          >
            변경하기
          </Button>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <span>
          지금: {formatDate(r.date)} {r.time}
        </span>
        <div className={shared.row2}>
          <div>
            <label className={styles.fieldLabel} htmlFor="change-date">
              날짜
            </label>
            <Input
              id="change-date"
              type="date"
              value={date}
              min={today ?? undefined}
              onChange={(e) => {
                setDate(e.target.value);
                setSlotId("");
                setError(undefined);
              }}
            />
          </div>
          <Select
            label="시간"
            value={slotId}
            onChange={(v) => {
              setSlotId(v);
              setError(undefined);
            }}
            options={options}
          />
        </div>
        <span className={shared.fine}>
          {r.doctorName}의 비어 있는 시간만 고를 수 있습니다.
          {slots.data?.closed ? " 이 날은 진료하지 않거나 휴진입니다." : ""}
        </span>
        <TextField
          label="변경 사유"
          required
          multiline
          placeholder="예: 환자 전화 요청"
          value={reason}
          onChange={(e) => setReason(e.target.value)}
          error={error}
          hint={REASON_HINT}
        />
        <label className={styles.checkRow}>
          <Checkbox aria-label="환자에게 안내 문자 보내기" checked={notify} onChange={setNotify} />
          환자에게 안내 문자 보내기
        </label>
      </div>
    </Dialog>
  );
}

function CorrectDialog({ r, onClose, onDone }: DialogProps) {
  const admin = useAdmin();
  const targets = CORRECTION_TARGETS[r.statusDb];
  const [to, setTo] = useState<ReservationStatusDb>(targets[0]);
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();
  async function run() {
    setLoading(true);
    const res = await adminCorrectStatus(admin, r.reservationNo, { to, reason });
    setLoading(false);
    if (!res.ok) return setError(res.error.message);
    onDone(`상태를 ${STATUS_LABEL_DB[to]}(으)로 정정했습니다.`);
  }
  return (
    <Dialog
      open
      title="상태를 정정할까요?"
      onClose={loading ? undefined : onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={loading}>
            돌아가기
          </Button>
          <Button
            variant="primary"
            disabled={reason.trim().length < ADMIN_REASON_MIN_LENGTH}
            loading={loading}
            loadingText="정정 중…"
            onClick={() => void run()}
          >
            정정하기
          </Button>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <span>잘못 처리한 상태를 되돌립니다. 지금 상태: {STATUS_LABEL_DB[r.statusDb]}</span>
        <Select
          label="바꿀 상태"
          value={to}
          onChange={(v) => setTo(v as ReservationStatusDb)}
          options={targets.map((t) => ({ value: t, label: STATUS_LABEL_DB[t] }))}
        />
        <TextField
          label="정정 사유"
          required
          multiline
          placeholder="예: 다른 환자와 혼동해 잘못 노쇼 처리"
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setError(undefined);
          }}
          error={error}
          hint={REASON_HINT}
        />
      </div>
    </Dialog>
  );
}
