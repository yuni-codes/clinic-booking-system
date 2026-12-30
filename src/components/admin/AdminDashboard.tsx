"use client";
// 오늘 예약 현황 (ScreenDashboard / MobileAdminToday).
// StatTile 4개 + ScheduleTable(모바일은 카드) + 다음 환자 + 문진 미작성 안내 + 의사별 진료 현황 막대.
import { useState } from "react";
import { Badge, Button, Notice, Segmented, StatTile, StatTiles, ScheduleTable, Toast, useToast } from "@/components/ui";
import type { ScheduleRow } from "@/components/ui";
import { adminCheckIn, adminComplete, getAdminDashboard, type DashboardRow } from "@/lib/api/admin";
import { seoulTime } from "@/lib/date";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminDashboard.module.scss";

type Period = "all" | "am" | "pm";

function toScheduleRow(r: DashboardRow): ScheduleRow {
  return {
    id: r.reservationNo,
    time: r.time,
    patient: r.patientName,
    phone: r.phone,
    department: r.departmentName,
    doctor: r.doctorName,
    status: r.status,
    intake: r.intakeDone,
    now: r.isNow,
  };
}

export function AdminDashboard() {
  const admin = useAdmin();
  const [period, setPeriod] = useState<Period>("all");
  const [busy, setBusy] = useState<string | null>(null);
  const toast = useToast();
  const query = useAsync(`dashboard:${admin.staffId}`, () => getAdminDashboard(admin));
  const result = query.data;

  async function advance(row: DashboardRow) {
    if (busy) return;
    setBusy(row.reservationNo);
    const res =
      row.statusDb === "booked" ? await adminCheckIn(admin, row.reservationNo) : await adminComplete(admin, row.reservationNo);
    setBusy(null);
    if (!res.ok) {
      toast.show(res.error.message);
      return;
    }
    toast.show(row.statusDb === "booked" ? "접수 처리했습니다. 대기 순서에 들어갔습니다." : "진료완료로 바꿨습니다.");
    query.reload();
  }

  const header = (
    <PageHead
      title="오늘 예약 현황"
      description={
        result?.ok ? `${result.data.dateLabel} · 마지막 갱신 ${seoulTime(new Date(result.data.updatedAt))}` : "불러오는 중…"
      }
      actions={
        <>
          <Segmented
            label="시간대"
            value={period}
            onChange={(v) => setPeriod(v as Period)}
            options={[
              { value: "all", label: "전체" },
              { value: "am", label: "오전" },
              { value: "pm", label: "오후" },
            ]}
          />
          <Button onClick={query.reload}>새로고침</Button>
          <Button variant="primary" href="/admin/walk-in">
            현장 접수 등록
          </Button>
        </>
      }
    />
  );

  if (!result) {
    return (
      <>
        {header}
        <p className={shared.muted} aria-busy="true">
          오늘 예약을 불러오는 중입니다…
        </p>
      </>
    );
  }
  if (!result.ok) {
    return (
      <>
        {header}
        <Notice tone="danger" title="오늘 현황을 불러오지 못했습니다">
          {result.error.message}
        </Notice>
      </>
    );
  }

  const d = result.data;
  const rows = d.rows.filter((r) => period === "all" || (period === "am" ? r.time < "13:00" : r.time >= "13:00"));
  const next = d.nextPatient;

  return (
    <>
      {header}

      <StatTiles columns={4}>
        <StatTile label="오늘 전체 예약" value={d.stats.total} unit="건" tone="confirmed" />
        <StatTile label="접수대기" value={d.stats.waiting} unit="건" tone="pending" />
        <StatTile label="진료완료" value={d.stats.done} unit="건" tone="done" />
        <StatTile label="취소 · 노쇼" value={d.stats.cancelledOrNoShow} unit="건" />
      </StatTiles>

      <div className={styles.grid}>
        <section aria-labelledby="dash-list">
          <div className={shared.panelTitle}>
            <h2 id="dash-list">예약 목록</h2>
            <span>{rows.length}건 표시 · 이름과 번호는 일부 가림</span>
          </div>
          <ScheduleTable
            caption="오늘 예약 목록"
            rows={rows.map(toScheduleRow)}
            empty="이 시간대에 예약이 없습니다."
            rowHref={(sr) => `/admin/reservations/${sr.id}`}
            renderAction={(sr) => {
              const row = rows.find((x) => x.reservationNo === sr.id)!;
              const label = row.statusDb === "booked" ? "접수" : row.statusDb === "checked_in" ? "진료완료" : null;
              return (
                <>
                  {label ? (
                    <Button size="sm" loading={busy === row.reservationNo} loadingText="처리 중…" onClick={() => void advance(row)}>
                      {label}
                    </Button>
                  ) : null}
                </>
              );
            }}
          />
        </section>

        <div className={shared.stack}>
          <section aria-labelledby="dash-next">
            <div className={shared.panelTitle}>
              <h2 id="dash-next">다음 환자</h2>
            </div>
            {next ? (
              <div className={styles.next}>
                <div className={`${styles.nextTime} tabular-nums`}>{next.time}</div>
                <div className={styles.nextWho}>
                  {next.patientName} · {next.departmentName} {next.doctorName}
                  {next.intakeDone ? "" : " · 문진 미작성"}
                </div>
                <Badge status={next.status} />
                <Button block href={`/admin/reservations/${next.reservationNo}`}>
                  예약 상세
                </Button>
              </div>
            ) : (
              <div className={styles.next}>
                <div className={styles.nextWho}>남은 예약이 없습니다.</div>
              </div>
            )}
          </section>

          {d.intakeMissing > 0 ? (
            <Notice tone="warning" title={`문진표 미작성 ${d.intakeMissing}건`}>
              진료 전인 오늘 예약 중 {d.intakeMissing}명이 문진표를 작성하지 않았습니다. 접수 시 작성을 안내해 주세요.
            </Notice>
          ) : null}

          <section aria-labelledby="dash-docs">
            <div className={shared.panelTitle}>
              <h2 id="dash-docs">의사별 진료 현황</h2>
              <span>완료 / 예약</span>
            </div>
            <div className={styles.docs}>
              {d.doctors.length === 0 ? <div className={shared.empty}>오늘 진료하는 의사가 없습니다.</div> : null}
              {d.doctors.map((doc) => {
                return (
                  <div key={doc.doctorId} className={styles.docRow}>
                    <b>
                      {doc.name}
                      <small>{doc.departmentName}</small>
                      {doc.live ? (
                        <span className={styles.live}>
                          <Badge status="live" />
                        </span>
                      ) : null}
                    </b>
                    <span className={`${styles.cnt} tabular-nums`}>
                      <strong>{doc.done}</strong> / {doc.total}
                    </span>
                    <div
                      className={styles.meter}
                      role="img"
                      aria-label={`${doc.name} 예약 ${doc.total}건 중 ${doc.done}건 완료`}
                    >
                      <i className={styles.meterDone} style={{ width: `${(doc.done / doc.capacity) * 100}%` }} />
                    </div>
                  </div>
                );
              })}
              {d.doctors.length > 0 ? (
                <div className={styles.legend} aria-hidden="true">
                  <span>
                    <i className={styles.dotDone} />
                    진료완료
                  </span>
                  <span>
                    <i className={styles.dotEmpty} />
                    남은 예약 · 빈 시간
                  </span>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
      <Toast message={toast.message} />
    </>
  );
}
