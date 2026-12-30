"use client";
// 휴진 관리 (ScreenAdminClosures / MobileAdminClosures).
// 왼쪽 예정된 휴진 표, 오른쪽 등록 폼. 등록하면 환자 예약 화면에 "휴진" 으로 바로 반영된다(같은 세션 메모리).
// 규칙: 그 기간에 이미 잡힌 예약을 미리 보여 주고, "일괄 취소하고 환자에게 알림" / "그대로 두고 개별 연락" 중 하나를 골라야 등록된다. 등록 전 확인 대화상자.
import { Input } from "@mantine/core";
import { useState } from "react";
import { Badge, Button, ChoiceGroup, Dialog, Notice, Segmented, Select, TextField, Toast, useToast } from "@/components/ui";
import {
  adminCreateClosure,
  adminEndClosure,
  listAdminClosures,
  listClosureTargets,
  previewClosureImpact,
  type ClosureView,
} from "@/lib/api/admin";
import { addDays, formatDate } from "@/lib/date";
import { cx } from "@/lib/cx";
import { ADMIN_REASON_MIN_LENGTH } from "@/lib/mock/config";
import { CLOSURE_PART_LABEL, type ClosurePart } from "@/lib/types";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import { useSeoulTodayStable } from "./useToday";
import shared from "./admin.module.scss";
import styles from "./AdminClosures.module.scss";

type Handling = "" | "cancel" | "keep";
type Tab = "list" | "new";

function rangeLabel(from: string, to: string) {
  return from === to ? formatDate(from) : `${formatDate(from)} – ${formatDate(to)}`;
}

export function AdminClosures() {
  const today = useSeoulTodayStable();
  if (!today) return <PageHead title="휴진 관리" description="불러오는 중…" />;
  return <ClosuresInner today={today} />;
}

function ClosuresInner({ today }: { today: string }) {
  const admin = useAdmin();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("list");
  const [target, setTarget] = useState("");
  const [from, setFrom] = useState(addDays(today, 1));
  const [to, setTo] = useState(addDays(today, 1));
  const [part, setPart] = useState<ClosurePart>("all");
  const [reason, setReason] = useState("");
  const [handling, setHandling] = useState<Handling>("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ending, setEnding] = useState<ClosureView | null>(null);

  const list = useAsync(`closures:${admin.staffId}`, () => listAdminClosures(admin));
  const targets = useAsync("closure-targets", () => listClosureTargets(admin));
  const doctorId = target || null;
  const impact = useAsync(`closure-impact:${doctorId}:${from}:${to}:${part}`, () =>
    previewClosureImpact(admin, { doctorId, fromDate: from, toDate: to, part }),
  );
  const affected = impact.data?.ok ? impact.data.data : [];
  const rangeOk = !!from && !!to && to >= from;
  const ok = reason.trim().length >= ADMIN_REASON_MIN_LENGTH && rangeOk && (affected.length === 0 || handling !== "");
  const targetLabel = targets.data?.ok ? (targets.data.data.find((t) => (t.doctorId ?? "") === target)?.label ?? "병원 전체") : "";

  async function save() {
    if (!ok || saving) return;
    setSaving(true);
    setError(null);
    const res = await adminCreateClosure(admin, {
      doctorId,
      fromDate: from,
      toDate: to,
      part,
      reason,
      handling: handling === "" ? undefined : handling,
    });
    setSaving(false);
    setConfirmOpen(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    toast.show(`휴진을 등록했습니다.${res.data.cancelled ? ` 예약 ${res.data.cancelled}건을 취소하고 환자에게 문자를 보냈습니다.` : ""}`);
    setReason("");
    setHandling("");
    list.reload();
    impact.reload();
    setTab("list");
  }

  async function endClosure() {
    if (!ending) return;
    const res = await adminEndClosure(admin, ending.id);
    setEnding(null);
    toast.show(res.ok ? "휴진을 해제했습니다. 환자 예약 화면에 다시 열립니다." : res.error.message);
    list.reload();
  }

  const closures = list.data?.ok ? list.data.data : [];

  return (
    <div className={shared.stack}>
      <PageHead
        title="휴진 관리"
        description='의사별 · 병원 전체 휴진을 등록합니다. 휴진 시간은 환자 예약 화면에서 "휴진"으로 막힙니다.'
      />

      <div className={styles.tabs}>
        <Segmented
          label="보기"
          value={tab}
          onChange={(v) => setTab(v as Tab)}
          options={[
            { value: "list", label: "휴진 목록" },
            { value: "new", label: "새로 등록" },
          ]}
        />
      </div>

      <div className={styles.grid}>
        <section className={cx(styles.listPane, tab === "new" && styles.hiddenMobile)} aria-labelledby="cl-list">
          <div className={shared.panelTitle}>
            <h2 id="cl-list">예정된 휴진</h2>
            <span>날짜 빠른 순</span>
          </div>
          {list.data && !list.data.ok ? (
            <Notice tone="danger" title="휴진 목록을 불러오지 못했습니다">
              {list.data.error.message}
            </Notice>
          ) : null}
          <div className={cx(shared.tableWrap, shared.cards)}>
            <table className={cx(shared.table)}>
              <thead>
                <tr>
                  {["기간", "대상", "구분", "사유", "잡혀 있던 예약", "등록", ""].map((t, i) => (
                    <th key={i} scope="col">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {closures.length === 0 ? (
                  <tr>
                    <td colSpan={7} className={shared.empty}>
                      {list.data ? "예정된 휴진이 없습니다." : "불러오는 중…"}
                    </td>
                  </tr>
                ) : (
                  closures.map((c) => (
                    <tr key={c.id}>
                      <td className={shared.num} data-label="기간">
                        {rangeLabel(c.fromDate, c.toDate)}
                      </td>
                      <td data-label="대상">{c.targetLabel}</td>
                      <td data-label="구분">{c.partLabel}</td>
                      <td data-label="사유">{c.reason}</td>
                      <td data-label="예약 처리">
                        {c.pendingContact > 0 ? <Badge status="pending">{c.handledLabel}</Badge> : <span className={shared.muted}>{c.handledLabel}</span>}
                      </td>
                      <td className={shared.muted} data-label="등록">
                        {c.createdByName}
                      </td>
                      <td className={shared.act}>
                        <Button size="sm" variant="quiet" onClick={() => setEnding(c)}>
                          해제
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className={cx(shared.card, tab === "list" && styles.hiddenMobile)} aria-labelledby="cl-new">
          <h2 id="cl-new">휴진 등록</h2>
          <Select
            label="대상"
            required
            value={target}
            onChange={(v) => {
              setTarget(v);
              setHandling("");
            }}
            options={(targets.data?.ok ? targets.data.data : [{ doctorId: null, label: "병원 전체" }]).map((t) => ({
              value: t.doctorId ?? "",
              label: t.label,
            }))}
          />
          <div className={shared.row2}>
            <div>
              <label className={styles.fieldLabel} htmlFor="cl-from">
                시작일<span className={styles.req}>필수</span>
              </label>
              <Input
                id="cl-from"
                type="date"
                value={from}
                min={today}
                onChange={(e) => {
                  setFrom(e.target.value);
                  if (to < e.target.value) setTo(e.target.value);
                  setHandling("");
                }}
              />
            </div>
            <div>
              <label className={styles.fieldLabel} htmlFor="cl-to">
                종료일<span className={styles.req}>필수</span>
              </label>
              <Input
                id="cl-to"
                type="date"
                value={to}
                min={from || today}
                onChange={(e) => {
                  setTo(e.target.value);
                  setHandling("");
                }}
              />
            </div>
          </div>
          <ChoiceGroup
            legend="휴진 구분"
            options={(["all", "am", "pm"] as ClosurePart[]).map((p) => ({ value: p, label: CLOSURE_PART_LABEL[p] }))}
            value={part}
            onChange={(v) => {
              setPart(v as ClosurePart);
              setHandling("");
            }}
          />
          <TextField
            label="사유"
            required
            placeholder="예: 학회 참석"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="환자 안내 문자에도 들어갑니다. 2자 이상 입력해 주세요."
          />

          <div className={styles.aff}>
            <div className={styles.affHead}>
              <b>이 기간에 잡힌 예약</b>
              <span>{impact.data ? (affected.length ? `${affected.length}건` : "없음") : "확인 중…"}</span>
            </div>
            {affected.length > 0 ? (
              <ul>
                {affected.map((x) => (
                  <li key={x.reservationNo}>
                    <span className="tabular-nums">
                      {formatDate(x.date)} {x.time}
                    </span>
                    <span>{x.patientName}</span>
                    <span className={cx(shared.muted, "tabular-nums")}>{x.phone}</span>
                  </li>
                ))}
              </ul>
            ) : impact.data ? (
              <p className={shared.muted} style={{ margin: 0 }}>
                {rangeOk ? "영향받는 예약이 없습니다." : "종료일은 시작일과 같거나 이후여야 합니다."}
              </p>
            ) : null}
          </div>

          {affected.length > 0 ? (
            <ChoiceGroup
              legend="잡힌 예약은 어떻게 할까요?"
              required
              options={[
                { value: "cancel", label: "일괄 취소하고 환자에게 알림" },
                { value: "keep", label: "그대로 두고 개별 연락" },
              ]}
              value={handling}
              onChange={(v) => setHandling(v as Handling)}
            />
          ) : null}
          {handling === "keep" && affected.length > 0 ? (
            <Notice tone="warning" title="예약이 그대로 남습니다">
              휴진 시간에 예약 {affected.length}건이 남아 있게 됩니다. 휴진 목록에 &quot;개별 연락 남음&quot;으로 표시되니 연락 후 예약 관리에서 처리해 주세요.
            </Notice>
          ) : null}
          {error ? <Notice tone="danger">{error}</Notice> : null}
          <Button variant="primary" size="lg" block disabled={!ok} onClick={() => setConfirmOpen(true)}>
            휴진 등록
          </Button>
        </aside>
      </div>

      <Dialog
        open={confirmOpen}
        alert={handling === "cancel" && affected.length > 0}
        title="휴진을 등록할까요?"
        onClose={saving ? undefined : () => setConfirmOpen(false)}
        actions={
          <>
            <Button onClick={() => setConfirmOpen(false)} disabled={saving}>
              돌아가기
            </Button>
            <Button
              variant={handling === "cancel" && affected.length > 0 ? "danger" : "primary"}
              loading={saving}
              loadingText="등록 중…"
              onClick={() => void save()}
            >
              {handling === "cancel" && affected.length > 0 ? `등록하고 ${affected.length}건 취소` : "휴진 등록"}
            </Button>
          </>
        }
      >
        {`${targetLabel} · ${rangeLabel(from, to)} ${CLOSURE_PART_LABEL[part]} 휴진. `}
        {affected.length > 0
          ? handling === "cancel"
            ? `예약 ${affected.length}건을 취소하고 "${reason.trim()}" 사유로 문자를 보냅니다.`
            : `예약 ${affected.length}건은 그대로 둡니다.`
          : ""}
      </Dialog>

      <Dialog
        open={!!ending}
        title="휴진을 해제할까요?"
        onClose={() => setEnding(null)}
        actions={
          <>
            <Button onClick={() => setEnding(null)}>돌아가기</Button>
            <Button variant="primary" onClick={() => void endClosure()}>
              휴진 해제
            </Button>
          </>
        }
      >
        {ending ? `${ending.targetLabel} · ${rangeLabel(ending.fromDate, ending.toDate)} ${ending.partLabel}. ` : null}
        환자 예약 화면에서 이 기간이 다시 열립니다. 이미 취소한 예약은 되살아나지 않습니다. 기록은 삭제하지 않고 남습니다.
      </Dialog>
      <Toast message={toast.message} />
    </div>
  );
}
