"use client";
// 진료과 · 의사 관리 (ScreenAdminDoctors / MobileAdminDoctors).
// 왼쪽 진료과(환자 화면 노출 순서, ↑ ↓ 순서 변경, 스위치로 숨김), 오른쪽 선택한 진료과의 의사 표 + 의사 편집 폼.
// 기록이 남아야 하는 대상은 삭제하지 않고 비활성화한다. 예약 이력이 없는 의사만 삭제할 수 있다.
import { useState } from "react";
import { Badge, Button, Dialog, Notice, Segmented, Select, Switch, TextField, Toast, useToast } from "@/components/ui";
import {
  adminCreateDepartment,
  adminDeleteDoctor,
  adminListDepartments,
  adminListDoctors,
  adminMoveDepartment,
  adminSaveDoctor,
  adminSetDepartmentActive,
  adminSetDoctorActive,
  DOCTOR_TITLES,
  type AdminDepartment,
  type AdminDoctor,
} from "@/lib/api/admin";
import { cx } from "@/lib/cx";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminDoctors.module.scss";

type Tab = "depts" | "docs";
type Confirm = "deactivate" | "activate" | "delete" | null;

export function AdminDoctors() {
  const admin = useAdmin();
  const toast = useToast();
  const [tab, setTab] = useState<Tab>("depts");
  const [deptId, setDeptId] = useState("");
  const [editId, setEditId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [newDept, setNewDept] = useState({ name: "", description: "" });
  const [addError, setAddError] = useState<string | undefined>();

  const departments = useAsync(`dd-depts:${admin.staffId}`, () => adminListDepartments(admin));
  const deptList: AdminDepartment[] = departments.data?.ok ? departments.data.data : [];
  const currentDept = deptList.find((d) => d.id === deptId) ?? deptList[0];
  const doctors = useAsync(`dd-doctors:${admin.staffId}:${currentDept?.id ?? ""}`, async () =>
    currentDept ? adminListDoctors(admin, { departmentId: currentDept.id }) : null,
  );
  const docList: AdminDoctor[] = doctors.data?.ok ? doctors.data.data : [];
  const editing = editId && editId !== "new" ? docList.find((d) => d.id === editId) : null;

  async function move(d: AdminDepartment, direction: -1 | 1) {
    const res = await adminMoveDepartment(admin, d.id, direction);
    toast.show(res.ok ? "노출 순서를 바꿨습니다. 환자 화면에 반영됩니다." : res.error.message);
    departments.reload();
  }

  async function toggleDept(d: AdminDepartment) {
    const res = await adminSetDepartmentActive(admin, d.id, !d.isActive);
    toast.show(
      res.ok
        ? d.isActive
          ? `${d.name}를 숨겼습니다. 환자 예약 화면에 나오지 않습니다.`
          : `${d.name}를 다시 보이게 했습니다.`
        : res.error.message,
    );
    departments.reload();
  }

  async function createDept() {
    const res = await adminCreateDepartment(admin, newDept);
    if (!res.ok) return setAddError(res.error.message);
    setAddOpen(false);
    setNewDept({ name: "", description: "" });
    toast.show(`${res.data.name}를 추가했습니다. 의사를 등록해 주세요.`);
    departments.reload();
    setDeptId(res.data.id);
  }

  async function runConfirm() {
    if (!editing || !confirm) return;
    setConfirmBusy(true);
    if (confirm === "delete") {
      const res = await adminDeleteDoctor(admin, editing.id);
      toast.show(res.ok ? "삭제했습니다." : res.error.message);
      if (res.ok) setEditId(null);
    } else {
      const res = await adminSetDoctorActive(admin, editing.id, confirm === "activate");
      toast.show(
        res.ok
          ? confirm === "activate"
            ? "다시 예약을 받습니다."
            : "비활성화했습니다. 새 예약에서 숨겨지고, 잡혀 있는 예약은 그대로 남습니다."
          : res.error.message,
      );
    }
    setConfirmBusy(false);
    setConfirm(null);
    doctors.reload();
    departments.reload();
  }

  return (
    <div className={shared.stack}>
      <PageHead title="진료과 · 의사 관리" description="환자 예약 화면에 보이는 진료과 순서와 의사 정보를 관리합니다." />

      <div className={styles.tabs}>
        <Segmented
          label="보기"
          value={tab}
          onChange={(v) => setTab(v as Tab)}
          options={[
            { value: "depts", label: "진료과" },
            { value: "docs", label: "의사" },
          ]}
        />
      </div>

      <div className={styles.grid}>
        <section className={cx(shared.card, styles.deptCard, tab === "docs" && styles.hiddenMobile)} aria-labelledby="dd-depts">
          <h2 id="dd-depts">
            진료과
            <Button size="sm" onClick={() => setAddOpen(true)}>
              진료과 추가
            </Button>
          </h2>
          <p className={shared.fine}>위에서부터 환자 화면에 보이는 순서입니다.</p>
          <ul className={styles.dlist}>
            {deptList.map((d, i) => {
              const on = currentDept?.id === d.id;
              return (
                <li key={d.id} className={cx(on && styles.on, !d.isActive && styles.off)}>
                  <button
                    type="button"
                    className={styles.dname}
                    aria-pressed={on ? "true" : "false"}
                    onClick={() => {
                      setDeptId(d.id);
                      setEditId(null);
                      setTab("docs");
                    }}
                  >
                    <b>{d.name}</b>
                    <span>{d.isActive ? d.description : "숨김 · 환자 화면에 안 보임"}</span>
                  </button>
                  <div className={styles.dctl}>
                    <button type="button" className={styles.ord} aria-label={`${d.name} 위로`} disabled={i === 0} onClick={() => void move(d, -1)}>
                      ↑
                    </button>
                    <button
                      type="button"
                      className={styles.ord}
                      aria-label={`${d.name} 아래로`}
                      disabled={i === deptList.length - 1}
                      onClick={() => void move(d, 1)}
                    >
                      ↓
                    </button>
                    <Switch aria-label={`${d.name} 노출`} checked={d.isActive} onChange={() => void toggleDept(d)} />
                  </div>
                </li>
              );
            })}
          </ul>
        </section>

        <div className={cx(styles.right, tab === "depts" && styles.hiddenMobile)}>
          <section>
            <div className={shared.panelTitle}>
              <h2>{currentDept ? `${currentDept.name} 의사` : "의사"}</h2>
              <Button variant="primary" disabled={!currentDept} onClick={() => setEditId("new")}>
                의사 등록
              </Button>
            </div>
            <div className={cx(shared.tableWrap, shared.cards)}>
              <table className={shared.table}>
                <thead>
                  <tr>
                    {["이름", "직함", "전문 분야", "진료 요일", "상태"].map((t, i) => (
                      <th key={i} scope="col">
                        {t}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {docList.length === 0 ? (
                    <tr>
                      <td colSpan={5} className={shared.empty}>
                        {doctors.data ? "등록된 의사가 없습니다." : "불러오는 중…"}
                      </td>
                    </tr>
                  ) : (
                    docList.map((d) => (
                      <tr
                        key={d.id}
                        className={cx(shared.clickable, editId === d.id && shared.current, !d.isActive && shared.off)}
                        onClick={() => setEditId(d.id)}
                      >
                        <td>
                          <button type="button" className={styles.rowName} aria-pressed={editId === d.id ? "true" : "false"}>
                            {d.name}
                          </button>
                        </td>
                        <td data-label="직함">{d.title}</td>
                        <td data-label="전문 분야">{d.specialty || "–"}</td>
                        <td className={shared.muted} data-label="진료 요일">
                          {d.days.length ? d.days.join(" · ") : "미정"}
                        </td>
                        <td>{d.isActive ? <Badge status="done">예약 받는 중</Badge> : <Badge status="cancelled">비활성</Badge>}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>

          <section className={cx(shared.card, styles.formCard)} aria-label="의사 정보 편집">
            {editId === "new" && currentDept ? (
              <DoctorForm
                key="new"
                doctor={null}
                departments={deptList}
                defaultDeptId={currentDept.id}
                onSaved={(d) => {
                  toast.show(`${d.name} ${d.title}를 등록했습니다. 진료 시간 설정에서 요일과 시간을 정해 주세요.`);
                  setEditId(d.id);
                  doctors.reload();
                  departments.reload();
                }}
                onCancel={() => setEditId(null)}
                onConfirm={setConfirm}
              />
            ) : editing ? (
              <DoctorForm
                key={editing.id}
                doctor={editing}
                departments={deptList}
                defaultDeptId={editing.departmentId}
                onSaved={() => {
                  toast.show("저장했습니다.");
                  doctors.reload();
                  departments.reload();
                }}
                onCancel={() => setEditId(null)}
                onConfirm={setConfirm}
              />
            ) : (
              <div className={cx(shared.empty, styles.full)}>왼쪽 목록에서 의사를 고르거나 새로 등록해 주세요.</div>
            )}
          </section>
        </div>
      </div>

      <Dialog
        open={!!confirm && !!editing}
        alert
        title={
          confirm === "delete"
            ? `${editing?.name} ${editing?.title}를 삭제할까요?`
            : confirm === "activate"
              ? "다시 활성화할까요?"
              : "비활성화할까요?"
        }
        onClose={confirmBusy ? undefined : () => setConfirm(null)}
        actions={
          <>
            <Button onClick={() => setConfirm(null)} disabled={confirmBusy}>
              돌아가기
            </Button>
            <Button
              variant={confirm === "activate" ? "primary" : "danger"}
              loading={confirmBusy}
              loadingText="처리 중…"
              onClick={() => void runConfirm()}
            >
              {confirm === "delete" ? "삭제" : confirm === "activate" ? "활성화" : "비활성화"}
            </Button>
          </>
        }
      >
        {confirm === "delete"
          ? "예약 이력이 없는 의사라 완전히 삭제됩니다. 되돌릴 수 없습니다."
          : confirm === "activate"
            ? "환자 예약 화면에 다시 나타납니다."
            : `새 예약에서 숨겨집니다.${editing && editing.upcomingCount > 0 ? ` 이미 잡힌 앞으로의 예약 ${editing.upcomingCount}건은 그대로 남으니 예약 관리에서 따로 처리해 주세요.` : " 지난 기록은 그대로 남습니다."}`}
      </Dialog>

      <Dialog
        open={addOpen}
        title="진료과를 추가할까요?"
        onClose={() => setAddOpen(false)}
        actions={
          <>
            <Button onClick={() => setAddOpen(false)}>돌아가기</Button>
            <Button variant="primary" disabled={newDept.name.trim().length < 2} onClick={() => void createDept()}>
              진료과 추가
            </Button>
          </>
        }
      >
        <div className={styles.dialogBody}>
          <TextField
            label="진료과 이름"
            required
            value={newDept.name}
            onChange={(e) => {
              setNewDept({ ...newDept, name: e.target.value });
              setAddError(undefined);
            }}
            error={addError}
            hint="병원의 공식 명칭을 씁니다. 예: 소아청소년과"
          />
          <TextField
            label="한 줄 설명"
            value={newDept.description}
            onChange={(e) => setNewDept({ ...newDept, description: e.target.value })}
            hint="진료과 카드에 보입니다. 가운뎃점으로 구분. 예: 감기 · 예방접종"
          />
        </div>
      </Dialog>
      <Toast message={toast.message} />
    </div>
  );
}

function DoctorForm({
  doctor,
  departments,
  defaultDeptId,
  onSaved,
  onCancel,
  onConfirm,
}: {
  doctor: AdminDoctor | null;
  departments: AdminDepartment[];
  defaultDeptId: string;
  onSaved: (d: AdminDoctor) => void;
  onCancel: () => void;
  onConfirm: (c: Confirm) => void;
}) {
  const admin = useAdmin();
  const [name, setName] = useState(doctor?.name ?? "");
  const [title, setTitle] = useState(doctor?.title ?? "전문의");
  const [departmentId, setDepartmentId] = useState(defaultDeptId);
  const [specialty, setSpecialty] = useState(doctor?.specialty ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | undefined>();

  async function save() {
    setSaving(true);
    const res = await adminSaveDoctor(admin, { id: doctor?.id, name, title, departmentId, specialty });
    setSaving(false);
    if (!res.ok) return setError(res.error.message);
    onSaved(res.data);
  }

  return (
    <>
      <div className={styles.formHead}>
        <div className={styles.avatar} aria-hidden="true">
          {(name || "?").slice(0, 1)}
        </div>
        <div>
          <b>{doctor ? `${doctor.name} ${doctor.title}` : "새 의사 등록"}</b>
          {doctor ? doctor.isActive ? <Badge status="done">예약 받는 중</Badge> : <Badge status="cancelled">비활성</Badge> : null}
        </div>
        <Button size="sm" disabled title="사진 등록은 백엔드 연동 후 사용할 수 있습니다">
          사진 올리기
        </Button>
      </div>
      <div className={shared.row2}>
        <TextField
          label="이름"
          required
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(undefined);
          }}
          error={error}
        />
        <Select label="직함" value={title} onChange={setTitle} options={DOCTOR_TITLES.map((t) => ({ value: t, label: t }))} />
      </div>
      <Select
        label="진료과"
        required
        value={departmentId}
        onChange={setDepartmentId}
        options={departments.map((d) => ({ value: d.id, label: d.isActive ? d.name : `${d.name} (숨김)` }))}
      />
      <TextField
        label="전문 분야"
        placeholder="가운뎃점으로 구분 · 예: 소화기 · 내시경"
        value={specialty}
        onChange={(e) => setSpecialty(e.target.value)}
        hint="환자 화면의 의사 카드에 그대로 보입니다."
      />
      <div className={styles.daysField}>
        <span className={styles.daysLabel}>진료 요일</span>
        <div className={styles.daysRo}>
          {doctor ? (doctor.days.length ? doctor.days.join(" · ") : "아직 정하지 않음") : "등록 후 진료 시간 설정에서 정합니다"}
          {doctor ? (
            <Button size="sm" variant="quiet" href={`/admin/hours?doctor=${doctor.id}`}>
              진료 시간 설정에서 바꾸기
            </Button>
          ) : null}
        </div>
      </div>
      <div className={styles.formFoot}>
        <div>
          {doctor ? (
            doctor.hasHistory ? (
              <Button onClick={() => onConfirm(doctor.isActive ? "deactivate" : "activate")}>
                {doctor.isActive ? "비활성화" : "다시 활성화"}
              </Button>
            ) : (
              <Button className={shared.dangerLine} onClick={() => onConfirm("delete")}>
                삭제
              </Button>
            )
          ) : (
            <Button variant="quiet" onClick={onCancel}>
              등록 취소
            </Button>
          )}
        </div>
        <Button
          variant="primary"
          disabled={name.trim().length < 2}
          loading={saving}
          loadingText="저장 중…"
          onClick={() => void save()}
        >
          {doctor ? "저장" : "등록"}
        </Button>
      </div>
      {doctor?.hasHistory ? (
        <p className={cx(shared.fine, styles.span2)}>
          예약 이력이 있는 의사는 삭제할 수 없고 비활성화만 할 수 있습니다. 비활성화하면 새 예약에서 숨겨지고 지난 기록은 남습니다.
        </p>
      ) : null}
      {doctor && !doctor.isActive ? (
        <Notice tone="warning" title="비활성 의사입니다" className={styles.full}>
          환자 예약 화면에 나오지 않습니다.
        </Notice>
      ) : null}
    </>
  );
}
