"use client";
// 예약 관리 목록 (ScreenAdminBookings / MobileAdminBookings).
// 필터(기간 · 진료과 · 의사 · 상태 · 환자 이름 또는 번호 뒷자리) + 표(모바일은 카드) + 일괄 처리 바(.cb-check 체크박스).
// 개수 숫자는 결과 줄과 일괄 처리 바에만 쓴다. 이름·번호는 서버가 마스킹해서 내려 준다.
import { Input } from "@mantine/core";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Badge, Button, Checkbox, Notice, Segmented, Select, TextField, Toast, useToast } from "@/components/ui";
import {
  adminCheckIn,
  adminListDepartments,
  adminListDoctors,
  listAdminReservations,
  type AdminReservationFilter,
} from "@/lib/api/admin";
import { endOfMonth, formatDate, startOfWeek } from "@/lib/date";
import { cx } from "@/lib/cx";
import { isFromControl } from "@/lib/row-click";
import type { BulkAction } from "@/lib/reservation-rules";
import type { AdminReservationRow, ReservationStatus } from "@/lib/types";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { BULK_LABEL, BulkDialog } from "./BulkDialog";
import { PageHead } from "./PageHead";
import { useSeoulTodayStable } from "./useToday";
import shared from "./admin.module.scss";
import styles from "./AdminBookings.module.scss";

type Period = "today" | "week" | "month" | "custom";

const STATUS_OPTIONS = [
  { value: "all", label: "전체 상태" },
  { value: "confirmed", label: "예약확정" },
  { value: "pending", label: "접수대기" },
  { value: "done", label: "진료완료" },
  { value: "noshow", label: "노쇼" },
  { value: "cancelled", label: "예약취소" },
];

function rangeOf(period: Exclude<Period, "custom">, today: string): { from: string; to: string } {
  if (period === "today") return { from: today, to: today };
  if (period === "week") {
    const from = startOfWeek(today);
    const [y, m, d] = from.split("-").map(Number);
    return { from, to: new Date(Date.UTC(y, m - 1, d + 6)).toISOString().slice(0, 10) };
  }
  return { from: `${today.slice(0, 8)}01`, to: endOfMonth(today) };
}

export function AdminBookings() {
  const today = useSeoulTodayStable();
  if (!today) return <PageHead title="예약 관리" description="불러오는 중…" />;
  return <BookingsInner today={today} />;
}

function BookingsInner({ today }: { today: string }) {
  const admin = useAdmin();
  const router = useRouter();
  const toast = useToast();
  const [period, setPeriod] = useState<Period>("today");
  const [from, setFrom] = useState(today);
  const [to, setTo] = useState(today);
  const [departmentId, setDepartmentId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [status, setStatus] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<BulkAction | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const departments = useAsync(`depts:${admin.staffId}`, () => adminListDepartments(admin));
  const doctors = useAsync(`doctors:${admin.staffId}`, () => adminListDoctors(admin));
  const filter: AdminReservationFilter = {
    from: from || undefined,
    to: to || undefined,
    departmentId: departmentId || undefined,
    doctorId: doctorId || undefined,
    status: status === "all" ? undefined : (status as ReservationStatus),
    q: q.trim() || undefined,
    page,
  };
  const query = useAsync(`bookings:${admin.staffId}:${JSON.stringify(filter)}`, () => listAdminReservations(admin, filter));
  const result = query.data;

  const deptOptions = [
    { value: "", label: "전체 진료과" },
    ...(departments.data?.ok ? departments.data.data.map((d) => ({ value: d.id, label: d.isActive ? d.name : `${d.name} (숨김)` })) : []),
  ];
  const doctorOptions = [
    { value: "", label: "전체 의사" },
    ...(doctors.data?.ok
      ? doctors.data.data
          .filter((d) => !departmentId || d.departmentId === departmentId)
          .map((d) => ({ value: d.id, label: `${d.name} ${d.title}` }))
      : []),
  ];

  /** 필터가 바뀌면 선택과 페이지를 비운다 */
  function reset<T>(set: (v: T) => void) {
    return (v: T) => {
      set(v);
      setPage(1);
      setSelected([]);
    };
  }
  function choosePeriod(next: Period) {
    setPeriod(next);
    if (next !== "custom") {
      const r = rangeOf(next, today);
      setFrom(r.from);
      setTo(r.to);
    }
    setPage(1);
    setSelected([]);
  }
  function clearAll() {
    choosePeriod("today");
    setDepartmentId("");
    setDoctorId("");
    setStatus("all");
    setQ("");
  }

  const rows = result?.ok ? result.data.rows : [];
  const ids = rows.map((r) => r.reservationNo);
  const allOn = ids.length > 0 && ids.every((i) => selected.includes(i));
  const someOn = ids.some((i) => selected.includes(i));
  const picked = rows.filter((r) => selected.includes(r.reservationNo));

  function toggle(no: string) {
    setSelected((s) => (s.includes(no) ? s.filter((x) => x !== no) : [...s, no]));
  }
  function toggleAll() {
    setSelected(allOn ? selected.filter((i) => !ids.includes(i)) : [...new Set([...selected, ...ids])]);
  }

  async function checkIn(r: AdminReservationRow) {
    if (busy) return;
    setBusy(r.reservationNo);
    const res = await adminCheckIn(admin, r.reservationNo);
    setBusy(null);
    toast.show(res.ok ? "접수 처리했습니다. 대기 순서에 들어갔습니다." : res.error.message);
    if (res.ok) query.reload();
  }

  const pageInfo = result?.ok ? result.data : null;

  return (
    <div className={cx(shared.stack, selected.length > 0 && shared.padForBar)}>
      <PageHead
        title="예약 관리"
        description="기간 · 진료과 · 의사 · 상태로 거르고, 여러 건을 골라 한 번에 처리합니다."
        actions={
          <Button variant="primary" href="/admin/walk-in?mode=proxy">
            대리 예약 등록
          </Button>
        }
      />

      <section className={cx(shared.card, shared.filters)} aria-label="검색 조건">
        <div className={shared.frow}>
          <div className={cx(styles.period, shared.hideOnMobile)}>
            <span className={styles.periodLabel}>기간</span>
            <div className={styles.periodRow}>
              <Segmented
                label="기간 빠른 선택"
                value={period}
                onChange={(v) => choosePeriod(v as Period)}
                options={[
                  { value: "today", label: "오늘" },
                  { value: "week", label: "이번 주" },
                  { value: "month", label: "이번 달" },
                ]}
              />
              <Input
                className={styles.date}
                type="date"
                aria-label="시작일"
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  setPeriod("custom");
                  setPage(1);
                  setSelected([]);
                }}
              />
              <span aria-hidden="true">–</span>
              <Input
                className={styles.date}
                type="date"
                aria-label="종료일"
                value={to}
                onChange={(e) => {
                  setTo(e.target.value);
                  setPeriod("custom");
                  setPage(1);
                  setSelected([]);
                }}
              />
            </div>
          </div>
          <div className={styles.chips}>
            <div className={shared.visuallyOnMobile}>
              <Select
                compact
                aria-label="기간"
                value={period === "custom" ? "today" : period}
                onChange={(v) => choosePeriod(v as Period)}
                options={[
                  { value: "today", label: "오늘" },
                  { value: "week", label: "이번 주" },
                  { value: "month", label: "이번 달" },
                ]}
              />
            </div>
            <div className={cx(shared.fsel, styles.sel)}>
              <Select label="진료과" value={departmentId} onChange={(v) => { reset(setDepartmentId)(v); setDoctorId(""); }} options={deptOptions} className={styles.selMobile} />
            </div>
            <div className={cx(shared.fsel, styles.sel)}>
              <Select label="의사" value={doctorId} onChange={reset(setDoctorId)} options={doctorOptions} className={styles.selMobile} />
            </div>
            <div className={cx(shared.fsel, styles.sel)}>
              <Select label="상태" value={status} onChange={reset(setStatus)} options={STATUS_OPTIONS} className={styles.selMobile} />
            </div>
          </div>
        </div>
        <div className={shared.frow}>
          <div className={styles.q}>
            <TextField
              label="환자 검색"
              placeholder="환자 이름 또는 휴대폰 번호 뒷자리 4자리"
              value={q}
              onChange={(e) => reset(setQ)(e.target.value)}
            />
          </div>
          <Button variant="quiet" onClick={clearAll}>
            조건 초기화
          </Button>
        </div>
      </section>

      {selected.length > 0 ? (
        <div className={shared.bulk} role="region" aria-label="일괄 처리">
          <b>선택한 {selected.length}건</b>
          <div className={shared.bulkActions}>
            <Button size="sm" onClick={() => setDialog("check_in")}>
              {BULK_LABEL.check_in}
            </Button>
            <Button size="sm" onClick={() => setDialog("no_show")}>
              {BULK_LABEL.no_show}
            </Button>
            <Button size="sm" onClick={() => setDialog("cancel")}>
              {BULK_LABEL.cancel}
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setSelected([])}>
              선택 해제
            </Button>
          </div>
        </div>
      ) : null}

      {result && !result.ok ? (
        <Notice tone="danger" title="예약 목록을 불러오지 못했습니다">
          {result.error.message}
        </Notice>
      ) : null}

      <div className={shared.meta}>
        <span>
          {pageInfo ? `검색 결과 ${pageInfo.total}건 · 이름과 번호는 일부 가림` : "불러오는 중…"}
        </span>
        <span>일시 빠른 순</span>
      </div>

      {/* 데스크톱 표 */}
      <div className={cx(shared.tableWrap, styles.desktopOnly)}>
        <table className={cx(shared.table, shared.fixed)}>
          {/* 열 너비 고정: 환자 · 진료과·의사 열이 남은 폭을 나눠 쓴다.
              번호는 이름 아래, 의사는 진료과 아래, 문진은 상태 아래에 둬서 769~1000px 에서도 열이 겹치지 않게 6열로 둔다. */}
          <colgroup>
            <col style={{ width: 44 }} />
            <col style={{ width: 112 }} />
            <col />
            <col />
            <col style={{ width: 104 }} />
            <col style={{ width: 72 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <Checkbox
                  aria-label="보이는 예약 모두 선택"
                  checked={allOn}
                  indeterminate={someOn && !allOn}
                  onChange={toggleAll}
                  disabled={rows.length === 0}
                />
              </th>
              {["일시", "환자", "진료과 · 의사", "상태 · 문진", ""].map((t, i) => (
                <th key={i} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={6} className={shared.empty}>
                  {result ? "조건에 맞는 예약이 없습니다." : "불러오는 중…"}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const on = selected.includes(r.reservationNo);
                return (
                  <tr
                    key={r.reservationNo}
                    className={cx(shared.clickable, on && shared.selected)}
                    onClick={(e) => {
                      if (!isFromControl(e)) router.push(`/admin/reservations/${r.reservationNo}`);
                    }}
                  >
                    <td>
                      <Checkbox aria-label={`${r.patientName} ${r.time} 선택`} checked={on} onChange={() => toggle(r.reservationNo)} />
                    </td>
                    <td className={shared.when}>
                      <b>{r.time}</b>
                      <span>{formatDate(r.date)}</span>
                    </td>
                    <td>
                      <Link href={`/admin/reservations/${r.reservationNo}`} className={shared.rowLink}>
                        {r.patientName}
                      </Link>
                      <span className={cx(shared.sub, "tabular-nums")}>{r.phone}</span>
                    </td>
                    <td>
                      {r.departmentName}
                      <span className={shared.sub}>{r.doctorName}</span>
                    </td>
                    <td>
                      <Badge status={r.status} />
                      <span className={cx(shared.sub, shared.intake, r.intakeDone && shared.ok)}>
                        {r.intakeDone ? "문진 완료" : "문진 미작성"}
                      </span>
                    </td>
                    <td className={shared.act}>
                      {r.statusDb === "booked" ? (
                        <Button size="sm" loading={busy === r.reservationNo} loadingText="처리 중…" onClick={() => void checkIn(r)}>
                          접수
                        </Button>
                      ) : null}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* 모바일 카드 목록 */}
      <div className={styles.mobileOnly}>
        {rows.length > 0 ? (
          <label className={styles.selectAll}>
            <Checkbox aria-label="보이는 예약 모두 선택" checked={allOn} indeterminate={someOn && !allOn} onChange={toggleAll} />
            보이는 예약 모두 선택
          </label>
        ) : null}
        {rows.length === 0 ? <div className={shared.empty}>{result ? "조건에 맞는 예약이 없습니다." : "불러오는 중…"}</div> : null}
        <ul className={styles.list}>
          {rows.map((r) => {
            const on = selected.includes(r.reservationNo);
            return (
              <li key={r.reservationNo} className={cx(styles.item, on && styles.itemOn)}>
                <Checkbox aria-label={`${r.patientName} ${r.time} 선택`} checked={on} onChange={() => toggle(r.reservationNo)} />
                <Link href={`/admin/reservations/${r.reservationNo}`} className={styles.itemBody}>
                  <span className={cx(styles.itemTime, "tabular-nums")}>
                    {r.time}
                    <small>{formatDate(r.date)}</small>
                  </span>
                  <span className={styles.itemWho}>
                    <b>{r.patientName}</b>
                    <span className="tabular-nums">{r.phone}</span>
                  </span>
                  <span className={styles.itemWho}>
                    {r.departmentName} · {r.doctorName}
                  </span>
                </Link>
                <div className={styles.itemRight}>
                  <Badge status={r.status} />
                  <span className={cx(shared.intake, r.intakeDone && shared.ok)}>{r.intakeDone ? "문진 완료" : "문진 미작성"}</span>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      {pageInfo && pageInfo.totalPages > 1 ? (
        <nav className={shared.pager} aria-label="페이지">
          <button type="button" disabled={pageInfo.page === 1} onClick={() => { setPage(pageInfo.page - 1); setSelected([]); }}>
            이전
          </button>
          {Array.from({ length: pageInfo.totalPages }, (_, i) => i + 1).map((p) => (
            <button
              key={p}
              type="button"
              aria-current={p === pageInfo.page ? "page" : undefined}
              onClick={() => { setPage(p); setSelected([]); }}
            >
              {p}
            </button>
          ))}
          <button
            type="button"
            disabled={pageInfo.page === pageInfo.totalPages}
            onClick={() => { setPage(pageInfo.page + 1); setSelected([]); }}
          >
            다음
          </button>
        </nav>
      ) : null}

      {dialog ? (
        <BulkDialog
          action={dialog}
          items={picked.map((r) => ({
            reservationNo: r.reservationNo,
            label: `${r.patientName} ${r.time}`,
            statusDb: r.statusDb,
          }))}
          onClose={() => setDialog(null)}
          onDone={(res) => {
            toast.show(
              `${res.done}건을 ${BULK_LABEL[dialog]}했습니다.${res.skipped ? ` 처리할 수 없는 ${res.skipped}건은 그대로 두었습니다.` : ""}`,
            );
            setDialog(null);
            setSelected([]);
            query.reload();
          }}
        />
      ) : null}
      <Toast message={toast.message} raised={selected.length > 0} />
    </div>
  );
}
