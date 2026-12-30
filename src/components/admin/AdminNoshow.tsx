"use client";
// 노쇼 처리 (ScreenAdminNoshow / MobileAdminNoshow): 예약 시각이 지났는데 접수되지 않은 오늘 예약.
// 늦게 온 환자는 `늦게 옴 · 접수`, 오지 않은 환자는 `노쇼`(여러 건 선택해 일괄 처리 가능). 잘못 처리하면 예약 상세의 상태 정정으로 되돌린다.
import { useState } from "react";
import { Button, Checkbox, Dialog, Notice, Select, Toast, useToast } from "@/components/ui";
import { Badge } from "@/components/ui";
import { adminCheckIn, adminListDepartments, listNoShowCandidates, type NoShowCandidate } from "@/lib/api/admin";
import { formatDate, seoulTime } from "@/lib/date";
import { cx } from "@/lib/cx";
import { NOSHOW_BLOCK_COUNT, NOSHOW_CANDIDATE_MINUTES } from "@/lib/mock/config";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { BulkDialog } from "./BulkDialog";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminNoshow.module.scss";

function lateText(minutes: number): string {
  return minutes >= 60 ? `${Math.floor(minutes / 60)}시간 ${minutes % 60}분 지남` : `${minutes}분 지남`;
}

const THRESHOLDS = [15, 30, 60];

export function AdminNoshow() {
  const admin = useAdmin();
  const toast = useToast();
  const [threshold, setThreshold] = useState(String(NOSHOW_CANDIDATE_MINUTES));
  const [departmentId, setDepartmentId] = useState("");
  const [selected, setSelected] = useState<string[]>([]);
  const [noShowFor, setNoShowFor] = useState<NoShowCandidate[] | null>(null);
  const [lateFor, setLateFor] = useState<NoShowCandidate | null>(null);
  const [checking, setChecking] = useState(false);

  const departments = useAsync("noshow-depts", () => adminListDepartments(admin));
  const query = useAsync(`noshow:${threshold}:${departmentId}`, () =>
    listNoShowCandidates(admin, { thresholdMinutes: Number(threshold), departmentId: departmentId || undefined }),
  );
  const result = query.data;
  const rows = result?.ok ? result.data.rows : [];
  const ids = rows.map((r) => r.reservationNo);
  const allOn = ids.length > 0 && ids.every((i) => selected.includes(i));
  const someOn = ids.some((i) => selected.includes(i));
  const picked = rows.filter((r) => selected.includes(r.reservationNo));

  const thresholdOptions = THRESHOLDS.map((m) => ({
    value: String(m),
    label: m === 60 ? "1시간 이상 지남" : `${m}분 이상 지남`,
  }));
  const deptOptions = [
    { value: "", label: "전체 진료과" },
    ...(departments.data?.ok ? departments.data.data.map((d) => ({ value: d.id, label: d.name })) : []),
  ];

  function toggle(no: string) {
    setSelected((s) => (s.includes(no) ? s.filter((x) => x !== no) : [...s, no]));
  }

  async function lateCheckIn() {
    if (!lateFor || checking) return;
    setChecking(true);
    const res = await adminCheckIn(admin, lateFor.reservationNo);
    setChecking(false);
    setLateFor(null);
    toast.show(res.ok ? "늦게 온 환자를 접수했습니다. 접수대기로 옮겼습니다." : res.error.message);
    setSelected((s) => s.filter((x) => x !== lateFor.reservationNo));
    query.reload();
  }

  const items = (list: NoShowCandidate[]) =>
    list.map((r) => ({
      reservationNo: r.reservationNo,
      label: `${r.patientName} ${r.time}`,
      statusDb: r.statusDb,
      priorNoShow: r.priorNoShow,
    }));

  return (
    <div className={cx(shared.stack, selected.length > 0 && shared.padForBar)}>
      <PageHead
        title="노쇼 처리"
        description="예약 시각이 지났는데 접수되지 않은 오늘 예약입니다. 늦게 온 환자는 접수, 오지 않은 환자는 노쇼로 처리합니다."
      />

      <div className={styles.filters}>
        <div className={styles.filter}>
          <Select
            label="예약 시각에서"
            value={threshold}
            onChange={(v) => {
              setThreshold(v);
              setSelected([]);
            }}
            options={thresholdOptions}
          />
        </div>
        <div className={styles.filter}>
          <Select
            label="진료과"
            value={departmentId}
            onChange={(v) => {
              setDepartmentId(v);
              setSelected([]);
            }}
            options={deptOptions}
          />
        </div>
        <span className={styles.asOf}>
          {result?.ok ? `오늘 ${formatDate(result.data.asOf.slice(0, 10))} · ${seoulTime(new Date(result.data.asOf))} 기준` : ""}
        </span>
      </div>

      {selected.length > 0 ? (
        <div className={shared.bulk} role="region" aria-label="일괄 처리">
          <b>선택한 {picked.length}건</b>
          <div className={shared.bulkActions}>
            <Button size="sm" variant="danger" onClick={() => setNoShowFor(picked)}>
              노쇼 처리
            </Button>
            <Button size="sm" variant="quiet" onClick={() => setSelected([])}>
              선택 해제
            </Button>
          </div>
        </div>
      ) : null}

      {result && !result.ok ? (
        <Notice tone="danger" title="노쇼 후보를 불러오지 못했습니다">
          {result.error.message}
        </Notice>
      ) : null}

      {/* 데스크톱 표 */}
      <div className={cx(shared.tableWrap, styles.desktopOnly)}>
        <table className={cx(shared.table, shared.fixed)}>
          {/* 열 너비 고정. 지난 시간은 예약 시각 아래, 번호는 이름 아래에 둬서 좁은 폭에서도 열이 겹치지 않게 한다. */}
          <colgroup>
            <col style={{ width: 44 }} />
            <col style={{ width: 132 }} />
            <col />
            <col />
            <col style={{ width: 136 }} />
          </colgroup>
          <thead>
            <tr>
              <th>
                <Checkbox
                  aria-label="모두 선택"
                  checked={allOn}
                  indeterminate={someOn && !allOn}
                  disabled={rows.length === 0}
                  onChange={() => setSelected(allOn ? [] : ids)}
                />
              </th>
              {["예약 시각", "환자", "진료과 · 의사", ""].map((t, i) => (
                <th key={i} scope="col">
                  {t}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={5} className={shared.empty}>
                  {result ? "처리할 예약이 없습니다." : "불러오는 중…"}
                </td>
              </tr>
            ) : (
              rows.map((r) => {
                const on = selected.includes(r.reservationNo);
                return (
                  <tr key={r.reservationNo} className={on ? shared.selected : undefined}>
                    <td>
                      <Checkbox aria-label={`${r.patientName} 선택`} checked={on} onChange={() => toggle(r.reservationNo)} />
                    </td>
                    <td className={shared.num}>
                      <b>{r.time}</b>
                      <span className={cx(shared.sub, styles.late, "tabular-nums")}>{lateText(r.lateMinutes)}</span>
                    </td>
                    <td>
                      {r.patientName}
                      <span className={cx(shared.sub, "tabular-nums")}>{r.phone}</span>
                      {r.priorNoShow ? (
                        <span className={styles.prior}>
                          <Badge status="noshow">{`이전 노쇼 ${r.priorNoShow}회`}</Badge>
                        </span>
                      ) : null}
                    </td>
                    <td>
                      {r.departmentName}
                      <span className={shared.sub}>{r.doctorName}</span>
                      {r.contactMemo ? <span className={shared.sub}>연락 기록 · {r.contactMemo}</span> : null}
                    </td>
                    <td className={cx(shared.act, styles.actStack)}>
                      <Button size="sm" onClick={() => setLateFor(r)}>
                        늦게 옴 · 접수
                      </Button>
                      <Button size="sm" onClick={() => setNoShowFor([r])}>
                        노쇼
                      </Button>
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
        {rows.length === 0 ? <div className={shared.empty}>{result ? "처리할 예약이 없습니다." : "불러오는 중…"}</div> : null}
        <ul className={styles.list}>
          {rows.map((r) => {
            const on = selected.includes(r.reservationNo);
            return (
              <li key={r.reservationNo} className={cx(styles.item, on && styles.itemOn)}>
                <div className={styles.itemTop}>
                  <Checkbox aria-label={`${r.patientName} 선택`} checked={on} onChange={() => toggle(r.reservationNo)} />
                  <span className={cx(styles.itemTime, "tabular-nums")}>{r.time}</span>
                  <span className={cx(styles.late, "tabular-nums")}>{lateText(r.lateMinutes)}</span>
                  {r.priorNoShow ? <Badge status="noshow">{`이전 노쇼 ${r.priorNoShow}회`}</Badge> : null}
                </div>
                <div className={styles.itemWho}>
                  <b>{r.patientName}</b> <span className="tabular-nums">{r.phone}</span>
                </div>
                <div className={styles.itemSub}>
                  {r.departmentName} · {r.doctorName}
                </div>
                {r.contactMemo ? <div className={styles.itemSub}>연락 기록 · {r.contactMemo}</div> : null}
                <div className={styles.itemActions}>
                  <Button size="sm" onClick={() => setLateFor(r)}>
                    늦게 옴 · 접수
                  </Button>
                  <Button size="sm" onClick={() => setNoShowFor([r])}>
                    노쇼
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <p className={shared.fine}>
        노쇼 {NOSHOW_BLOCK_COUNT}회가 되면 환자의 온라인 예약이 제한되고 전화 예약만 받습니다(제한 적용은 서버 단계). 잘못 처리했다면
        예약 상세에서 &quot;상태 정정&quot;으로 되돌릴 수 있습니다.
      </p>

      {noShowFor ? (
        <BulkDialog
          action="no_show"
          items={items(noShowFor)}
          onClose={() => setNoShowFor(null)}
          onDone={(res) => {
            toast.show(`${res.done}건을 노쇼 처리했습니다. 환자 노쇼 횟수에 더해집니다.`);
            setNoShowFor(null);
            setSelected([]);
            query.reload();
          }}
        />
      ) : null}

      <Dialog
        open={!!lateFor}
        title="늦게 온 환자를 접수할까요?"
        onClose={checking ? undefined : () => setLateFor(null)}
        actions={
          <>
            <Button onClick={() => setLateFor(null)} disabled={checking}>
              돌아가기
            </Button>
            <Button variant="primary" loading={checking} loadingText="접수 중…" onClick={() => void lateCheckIn()}>
              접수 처리
            </Button>
          </>
        }
      >
        {lateFor ? `${lateFor.time} ${lateFor.patientName}` : null}
        <br />
        예약 시각이 지났지만 진료를 받을 수 있게 접수대기로 옮깁니다.
      </Dialog>
      <Toast message={toast.message} raised={selected.length > 0} />
    </div>
  );
}
