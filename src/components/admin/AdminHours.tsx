"use client";
// 진료 시간 설정 (ScreenAdminHours / MobileAdminHours).
// 왼쪽 의사 목록(진료과별, 검색) / 오른쪽 선택한 의사의 HoursEditor + 예약 칸 미리보기 + 휴진일 목록 + 하단 저장 바.
// 값을 바꾸면 이미 잡힌 예약과 겹치는 건수를 warning Notice 로 알리고, 저장 바가 "저장하지 않은 변경 사항" 상태가 된다.
// 저장하면 같은 세션 메모리의 환자 예약 화면(날짜·시간 칸)에 반영된다.
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Badge, Button, HoursEditor, Notice, Select, TextField, Toast, useToast } from "@/components/ui";
import {
  adminListDepartments,
  adminListDoctors,
  getDoctorHours,
  previewHoursConflicts,
  saveDoctorHours,
  type DoctorHours,
} from "@/lib/api/admin";
import { formatDateTime, minutesOf, timeOfMinutes } from "@/lib/date";
import { cx } from "@/lib/cx";
import type { DoctorWeeklyHour } from "@/lib/types";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminHours.module.scss";

const DAY_LABELS = ["월", "화", "수", "목", "금", "토", "일"];

interface Draft {
  weeklyHours: DoctorWeeklyHour[];
  slotMinutes: number;
}

/** 화면에서 보여 줄 첫 진료 요일의 예약 칸 (점심은 테두리만) */
function previewSlots(draft: Draft): { label: string; times: { time: string; lunch: boolean }[] } | null {
  const day = draft.weeklyHours.find((h) => h.isOpen && h.startTime && h.endTime);
  if (!day) return null;
  const start = minutesOf(day.startTime!);
  const end = minutesOf(day.endTime!);
  if (!(end > start) || Number.isNaN(start) || Number.isNaN(end)) return { label: DAY_LABELS[day.weekday - 1], times: [] };
  const ls = day.lunchStart ? minutesOf(day.lunchStart) : null;
  const le = day.lunchEnd ? minutesOf(day.lunchEnd) : null;
  const times: { time: string; lunch: boolean }[] = [];
  for (let m = start; m + draft.slotMinutes <= end && times.length < 80; m += draft.slotMinutes) {
    times.push({ time: timeOfMinutes(m), lunch: ls !== null && le !== null && m < le && m + draft.slotMinutes > ls });
  }
  return { label: DAY_LABELS[day.weekday - 1], times };
}

export function AdminHours() {
  const admin = useAdmin();
  const initial = useSearchParams().get("doctor");
  const [doctorId, setDoctorId] = useState(initial ?? "");
  const [search, setSearch] = useState("");

  const departments = useAsync(`hours-depts:${admin.staffId}`, () => adminListDepartments(admin));
  const doctors = useAsync(`hours-doctors:${admin.staffId}`, () => adminListDoctors(admin));
  const deptList = departments.data?.ok ? departments.data.data : [];
  const doctorList = doctors.data?.ok ? doctors.data.data : [];
  const effectiveId = doctorId || doctorList.find((d) => d.isActive)?.id || doctorList[0]?.id || "";

  const q = search.trim();
  const groups = deptList
    .map((dept) => ({
      dept,
      doctors: doctorList.filter(
        (d) =>
          d.departmentId === dept.id &&
          (!q || d.name.includes(q) || dept.name.includes(q) || d.specialty.includes(q)),
      ),
    }))
    .filter((g) => g.doctors.length > 0);

  return (
    <div className={shared.stack}>
      <PageHead
        title="진료 시간 설정"
        description="의사별 요일 · 진료 시간 · 점심시간 · 예약 간격을 정합니다. 저장하면 환자 예약 화면의 시간 칸에 바로 반영되고, 이미 잡힌 예약은 그대로 남습니다."
      />
      <div className={styles.grid}>
        {/* 데스크톱: 의사 목록 */}
        <section className={cx(shared.card, styles.docs, shared.hideOnMobile)} aria-label="의사 목록">
          <div className={styles.docsSearch}>
            <TextField
              aria-label="의사 검색"
              placeholder="의사 · 진료과 검색"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className={styles.docList}>
            {groups.length === 0 ? <div className={shared.empty}>{doctors.data ? "검색 결과가 없습니다." : "불러오는 중…"}</div> : null}
            {groups.map((g) => (
              <div key={g.dept.id}>
                <div className={styles.groupHead}>{g.dept.name}</div>
                {g.doctors.map((d) => (
                  <button
                    key={d.id}
                    type="button"
                    className={styles.docItem}
                    aria-pressed={effectiveId === d.id ? "true" : "false"}
                    onClick={() => setDoctorId(d.id)}
                  >
                    <span className={styles.avatar} aria-hidden="true">
                      {d.name.slice(0, 1)}
                    </span>
                    <span>
                      <b>{`${d.name} ${d.title}`}</b>
                      <small>{d.isActive ? g.dept.name : `${g.dept.name} · 비활성`}</small>
                    </span>
                  </button>
                ))}
              </div>
            ))}
          </div>
        </section>

        <div className={styles.right}>
          {/* 모바일: 의사는 드롭다운으로 고른다 */}
          <div className={shared.visuallyOnMobile}>
            <Select
              label="의사"
              value={effectiveId}
              onChange={setDoctorId}
              options={doctorList.map((d) => ({
                value: d.id,
                label: `${d.name} ${d.title} · ${d.departmentName}${d.isActive ? "" : " (비활성)"}`,
              }))}
            />
          </div>
          {effectiveId ? <HoursLoader key={effectiveId} doctorId={effectiveId} /> : <p className={shared.muted}>불러오는 중…</p>}
        </div>
      </div>
    </div>
  );
}

function HoursLoader({ doctorId }: { doctorId: string }) {
  const admin = useAdmin();
  const query = useAsync(`hours:${doctorId}`, () => getDoctorHours(admin, doctorId));
  const result = query.data;
  if (!result) return <p className={shared.muted}>불러오는 중…</p>;
  if (!result.ok) {
    return (
      <Notice tone="danger" title="진료 시간을 불러오지 못했습니다">
        {result.error.message}
      </Notice>
    );
  }
  // 저장 후 서버 값으로 편집 상태를 새로 시작하도록 저장 시각을 key 에 넣는다.
  return <HoursPanel key={`${doctorId}:${result.data.lastSaved?.at ?? "seed"}`} data={result.data} onSaved={query.reload} />;
}

function HoursPanel({ data, onSaved }: { data: DoctorHours; onSaved: () => void }) {
  const admin = useAdmin();
  const toast = useToast();
  const baseline: Draft = { weeklyHours: data.weeklyHours, slotMinutes: data.slotMinutes };
  const [draft, setDraft] = useState<Draft>(baseline);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dirty = JSON.stringify(draft) !== JSON.stringify(baseline);
  const conflicts = useAsync(`hours-conflicts:${data.doctorId}:${JSON.stringify(draft)}`, async () =>
    dirty ? previewHoursConflicts(admin, data.doctorId, draft) : null,
  );
  const conflictCount = conflicts.data?.ok ? conflicts.data.data.conflicts : 0;
  const preview = previewSlots(draft);

  async function save() {
    if (!dirty || saving) return;
    setSaving(true);
    setError(null);
    const res = await saveDoctorHours(admin, data.doctorId, draft);
    setSaving(false);
    if (!res.ok) {
      setError(res.error.message);
      return;
    }
    toast.show(
      res.data.conflicts > 0
        ? `저장했습니다. 새 시간표 밖에 남은 예약 ${res.data.conflicts}건은 예약 관리에서 환자에게 변경 안내를 해 주세요.`
        : "저장했습니다. 환자 예약 화면에 반영되었습니다.",
    );
    onSaved();
  }

  return (
    <>
      <div>
        <div className={shared.panelTitle}>
          <h2>{`${data.name} ${data.title} · 주간 진료 시간`}</h2>
          <span>진료 요일은 스위치로 켜고 끕니다</span>
        </div>
        {!data.isActive ? (
          <Notice tone="warning" title="비활성 의사입니다">
            환자 예약 화면에 나오지 않습니다. 진료과·의사 관리에서 다시 활성화할 수 있습니다.
          </Notice>
        ) : null}
        <HoursEditor
          weeklyHours={draft.weeklyHours}
          slotMinutes={draft.slotMinutes}
          onChange={(next) => {
            setDraft(next);
            setError(null);
          }}
        />
      </div>

      {dirty && conflictCount > 0 ? (
        <Notice tone="warning" title={`이미 잡힌 예약 ${conflictCount}건과 겹칩니다`}>
          변경된 시간 밖에 있는 앞으로의 예약 {conflictCount}건은 저장 후 예약 관리에서 환자에게 변경 안내를 보내야 합니다.
        </Notice>
      ) : null}
      {error ? (
        <Notice tone="danger" title="저장하지 못했습니다">
          {error}
        </Notice>
      ) : null}

      <div className={styles.sub2}>
        <section className={shared.card} aria-labelledby="hr-preview">
          <h3 id="hr-preview" className={styles.h3}>
            {preview ? `${preview.label}요일 예약 시간 미리보기` : "예약 시간 미리보기"}
            {preview ? <span>{preview.times.filter((t) => !t.lunch).length}칸</span> : null}
          </h3>
          {preview && preview.times.length > 0 ? (
            <div className={styles.slots}>
              {preview.times.map((t) => (
                <span key={t.time} className={cx(t.lunch && styles.lunchSlot, "tabular-nums")}>
                  {t.time}
                </span>
              ))}
            </div>
          ) : (
            <span className={shared.muted}>{preview ? "시간을 확인해 주세요." : "진료하는 요일이 없습니다."}</span>
          )}
          <p className={shared.fine}>테두리만 있는 칸은 점심시간이라 환자에게 보이지 않습니다.</p>
        </section>

        <section className={shared.card} aria-labelledby="hr-off">
          <h3 id="hr-off" className={styles.h3}>
            휴진일
            <Button size="sm" href="/admin/closures">
              휴진일 추가
            </Button>
          </h3>
          {data.closures.length === 0 ? (
            <span className={shared.muted}>예정된 휴진이 없습니다.</span>
          ) : (
            <ul className={styles.offList}>
              {data.closures.map((c) => (
                <li key={c.id}>
                  <span>
                    {c.label}
                    <small>{c.reason}</small>
                  </span>
                  <span className={styles.offBadge}>
                    {c.hospitalWide ? (
                      <Badge status="cancelled">병원 휴무</Badge>
                    ) : c.part === "all" ? (
                      <Badge status="cancelled">종일 휴진</Badge>
                    ) : (
                      <Badge status="pending">{c.part === "am" ? "오전 휴진" : "오후 휴진"}</Badge>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <div className={cx(shared.card, styles.saveBar)}>
        <span>
          {dirty
            ? "저장하지 않은 변경 사항이 있습니다."
            : data.lastSaved
              ? `마지막 저장: ${formatDateTime(data.lastSaved.at)} · 원무과 ${data.lastSaved.by}`
              : "아직 이 화면에서 저장한 기록이 없습니다."}
        </span>
        <div className={styles.saveBtns}>
          <Button disabled={!dirty || saving} onClick={() => setDraft(baseline)}>
            되돌리기
          </Button>
          <Button variant="primary" disabled={!dirty} loading={saving} loadingText="저장 중…" onClick={() => void save()}>
            저장
          </Button>
        </div>
      </div>
      <Toast message={toast.message} raised />
    </>
  );
}
