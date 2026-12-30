"use client";
// 관리자 계정 (ScreenAdminAccounts / MobileAdminAccounts).
// 계정 표(이름 · 아이디 · 역할 · 최근 로그인 · 상태 · 동작). 내 계정은 바꿀 수 없다. 삭제하지 않고 `비활성화` / `다시 사용` 만(처리 기록 보존), 확인 대화상자를 거친다.
// 오른쪽 `관리자 추가`: 이름 · 아이디(영문 소문자로 시작 4–20자, 중복 불가) · 역할. 만들면 임시 비밀번호를 한 번만 보여 준다.
import { useState } from "react";
import { Badge, Button, Dialog, Notice, Select, TextField, Toast, useToast } from "@/components/ui";
import { adminCreateStaff, adminListStaff, adminSetStaffActive, LOGIN_ID_PATTERN } from "@/lib/api/admin";
import { formatDateTime, seoulDateKey } from "@/lib/date";
import { cx } from "@/lib/cx";
import { STAFF_ROLE_LABEL, type StaffAccount, type StaffRole } from "@/lib/types";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminStaff.module.scss";

function lastLogin(iso: string | null): string {
  if (!iso) return "로그인 전";
  const date = new Date(iso);
  if (seoulDateKey(date) === seoulDateKey(new Date())) return `오늘 ${formatDateTime(iso).slice(-5)}`;
  return formatDateTime(iso);
}

export function AdminStaff() {
  const admin = useAdmin();
  const toast = useToast();
  const [name, setName] = useState("");
  const [loginId, setLoginId] = useState("");
  const [role, setRole] = useState<StaffRole>("staff");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | undefined>();
  const [created, setCreated] = useState<{ loginId: string; password: string } | null>(null);
  const [target, setTarget] = useState<StaffAccount | null>(null);
  const [busy, setBusy] = useState(false);

  const query = useAsync(`staff:${admin.staffId}`, () => adminListStaff(admin));
  const list = query.data?.ok ? query.data.data : [];

  const formatOk = LOGIN_ID_PATTERN.test(loginId);
  const taken = list.some((s) => s.loginId === loginId);
  const idOk = formatOk && !taken;
  const ok = name.trim().length >= 2 && idOk;

  async function add() {
    if (!ok || creating) return;
    setCreating(true);
    const res = await adminCreateStaff(admin, { name, loginId, role });
    setCreating(false);
    if (!res.ok) return setCreateError(res.error.message);
    setCreated({ loginId: res.data.account.loginId, password: res.data.temporaryPassword });
    setName("");
    setLoginId("");
    setRole("staff");
    query.reload();
  }

  async function toggle() {
    if (!target) return;
    setBusy(true);
    const res = await adminSetStaffActive(admin, target.id, !target.isActive);
    setBusy(false);
    toast.show(
      res.ok
        ? target.isActive
          ? `${target.name} 계정을 비활성화했습니다. 바로 로그아웃됩니다.`
          : `${target.name} 계정을 다시 사용합니다.`
        : res.error.message,
    );
    setTarget(null);
    query.reload();
  }

  return (
    <div className={shared.stack}>
      <PageHead title="관리자 계정" description="원무과 직원 계정을 추가하고, 그만둔 직원은 비활성화합니다." />
      <div className={styles.grid}>
        <section>
          {query.data && !query.data.ok ? (
            <Notice tone="danger" title="계정 목록을 불러오지 못했습니다">
              {query.data.error.message}
            </Notice>
          ) : null}
          <div className={cx(shared.tableWrap, shared.cards)}>
            <table className={shared.table}>
              <thead>
                <tr>
                  {["이름", "아이디", "역할", "최근 로그인", "상태", ""].map((t, i) => (
                    <th key={i} scope="col">
                      {t}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {list.length === 0 ? (
                  <tr>
                    <td colSpan={6} className={shared.empty}>
                      {query.data ? "계정이 없습니다." : "불러오는 중…"}
                    </td>
                  </tr>
                ) : (
                  list.map((s) => {
                    const me = s.id === admin.staffId;
                    return (
                      <tr key={s.id} className={s.isActive ? undefined : shared.off}>
                        <td>
                          <b>{s.name}</b>
                          {me ? <span className={styles.me}>나</span> : null}
                        </td>
                        <td className={shared.num} data-label="아이디">
                          {s.loginId}
                        </td>
                        <td data-label="역할">{STAFF_ROLE_LABEL[s.role]}</td>
                        <td className={shared.muted} data-label="최근 로그인">
                          {lastLogin(s.lastLoginAt)}
                        </td>
                        <td>{s.isActive ? <Badge status="done">사용 중</Badge> : <Badge status="cancelled">비활성</Badge>}</td>
                        <td className={shared.act}>
                          {me ? (
                            <span className={cx(shared.muted, styles.meNote)}>내 계정은 바꿀 수 없음</span>
                          ) : (
                            <Button size="sm" onClick={() => setTarget(s)}>
                              {s.isActive ? "비활성화" : "다시 사용"}
                            </Button>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        <aside className={shared.card} aria-labelledby="st-add">
          <h2 id="st-add">관리자 추가</h2>
          {created ? (
            <>
              <Notice tone="info" title="계정을 만들었습니다">
                아래 임시 비밀번호를 본인에게 직접 전달해 주세요. 처음 로그인할 때 바꾸도록 요청합니다. 이 창을 닫으면 다시 볼 수 없습니다.
              </Notice>
              <dl className={styles.cred}>
                <dt>아이디</dt>
                <dd>{created.loginId}</dd>
                <dt>임시 비밀번호</dt>
                <dd>{created.password}</dd>
              </dl>
              <Button block onClick={() => setCreated(null)}>
                확인했습니다
              </Button>
            </>
          ) : (
            <>
              <TextField label="이름" required value={name} onChange={(e) => setName(e.target.value)} />
              <TextField
                label="아이디"
                required
                placeholder="예: hn.kim"
                autoCapitalize="none"
                value={loginId}
                onChange={(e) => {
                  setLoginId(e.target.value.toLowerCase());
                  setCreateError(undefined);
                }}
                error={
                  createError ??
                  (loginId && !formatOk
                    ? "영문 소문자로 시작하는 4–20자로 입력해 주세요."
                    : loginId && taken
                      ? "이미 쓰는 아이디입니다."
                      : undefined)
                }
                hint="영문 소문자 · 숫자 · 점(.) · 밑줄(_)"
              />
              <Select
                label="역할"
                value={role}
                onChange={(v) => setRole(v as StaffRole)}
                options={[
                  { value: "staff", label: "원무과 · 예약 · 접수 업무" },
                  { value: "system_admin", label: "시스템 관리자 · 계정 · 설정 포함" },
                ]}
              />
              <Button variant="primary" block disabled={!ok} loading={creating} loadingText="만드는 중…" onClick={() => void add()}>
                계정 만들기
              </Button>
              <p className={shared.fine}>임시 비밀번호는 자동으로 만들어집니다. 계정은 삭제하지 않고 비활성화만 합니다(기록 보존).</p>
            </>
          )}
        </aside>
      </div>

      <Dialog
        open={!!target}
        alert={!!target?.isActive}
        title={target ? (target.isActive ? `${target.name} 계정을 비활성화할까요?` : `${target.name} 계정을 다시 사용할까요?`) : ""}
        onClose={busy ? undefined : () => setTarget(null)}
        actions={
          <>
            <Button onClick={() => setTarget(null)} disabled={busy}>
              돌아가기
            </Button>
            <Button variant={target?.isActive ? "danger" : "primary"} loading={busy} loadingText="처리 중…" onClick={() => void toggle()}>
              {target?.isActive ? "비활성화" : "다시 사용"}
            </Button>
          </>
        }
      >
        {target?.isActive
          ? "바로 로그아웃되고 더 이상 로그인할 수 없습니다. 이 계정이 남긴 처리 기록은 그대로 남습니다."
          : "같은 아이디로 다시 로그인할 수 있습니다. 비밀번호 재설정을 함께 요청하는 것이 좋습니다."}
      </Dialog>
      <Toast message={toast.message} />
    </div>
  );
}
