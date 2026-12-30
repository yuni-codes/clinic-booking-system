"use client";
// 환자 조회 (ScreenAdminPatients / MobileAdminPatients).
// 검색 위에 "조회 기록이 남습니다" 를 항상 보여 준다. 이름 + 휴대폰 뒷자리 4자리가 모두 있어야 조회되고, 둘 다 맞는 환자만 나온다.
// 결과는 마스킹, 고르면 환자 상세: 번호 보기(조회 기록 표시) · StatTile 4개 · 노쇼 3회 안내 · 예약 이력(문진 내용은 보이지 않음).
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useState } from "react";
import { Badge, Button, Notice, StatTile, StatTiles, TextField, Toast, useToast } from "@/components/ui";
import {
  adminGetPatient,
  adminRevealPhone,
  adminSearchPatients,
  type RevealedPhone,
} from "@/lib/api/admin";
import { formatDate, seoulTime } from "@/lib/date";
import { cx } from "@/lib/cx";
import { NOSHOW_BLOCK_COUNT } from "@/lib/mock/config";
import { useAsync } from "@/lib/use-async";
import { useAdmin } from "./AdminContext";
import { PageHead } from "./PageHead";
import shared from "./admin.module.scss";
import styles from "./AdminPatients.module.scss";

export function AdminPatients() {
  const admin = useAdmin();
  const initialId = useSearchParams().get("id");
  const [name, setName] = useState("");
  const [last4, setLast4] = useState("");
  const [searched, setSearched] = useState<{ name: string; last4: string } | null>(null);
  const [pickedId, setPickedId] = useState<string | null>(initialId);

  const ok = name.trim().length >= 1 && /^\d{4}$/.test(last4);
  const results = useAsync(`patients:${searched ? `${searched.name}|${searched.last4}` : ""}`, async () =>
    searched ? adminSearchPatients(admin, searched) : null,
  );
  const list = results.data?.ok ? results.data.data : [];

  return (
    <div className={shared.stack}>
      <PageHead title="환자 조회" description="이름과 휴대폰 뒷자리 4자리로 환자를 찾고 예약 이력과 노쇼 횟수를 확인합니다." />
      <div className={styles.grid}>
        <div className={shared.stack}>
          <section className={shared.card} aria-label="환자 검색">
            <Notice tone="warning" title="조회 기록이 남습니다">
              환자 조회와 번호 보기는 누가 언제 했는지 기록됩니다. 업무에 필요한 경우에만 조회해 주세요.
            </Notice>
            <form
              className={styles.sform}
              onSubmit={(e) => {
                e.preventDefault();
                if (!ok) return;
                setPickedId(null);
                setSearched({ name: name.trim(), last4 });
              }}
            >
              <TextField label="환자 이름" required placeholder="예: 배수현" value={name} onChange={(e) => setName(e.target.value)} />
              <TextField
                label="휴대폰 뒷자리"
                required
                inputMode="numeric"
                maxLength={4}
                placeholder="4자리"
                value={last4}
                onChange={(e) => setLast4(e.target.value.replace(/\D/g, "").slice(0, 4))}
              />
              <Button type="submit" variant="primary" disabled={!ok}>
                조회
              </Button>
            </form>
            <p className={shared.fine}>이름과 뒷자리 4자리가 모두 맞아야 결과가 나옵니다.</p>
          </section>

          <section aria-labelledby="pt-results">
            <div className={shared.panelTitle}>
              <h2 id="pt-results">조회 결과</h2>
              <span>이름 · 번호 일부 가림</span>
            </div>
            {!searched ? <div className={cx(shared.card, shared.empty)}>이름과 뒷자리를 입력하고 조회해 주세요.</div> : null}
            {searched && !results.data ? <div className={shared.empty}>조회하는 중…</div> : null}
            {results.data && !results.data.ok ? <Notice tone="danger">{results.data.error.message}</Notice> : null}
            {searched && results.data?.ok ? (
              <div className={styles.res} role="radiogroup" aria-label="조회 결과">
                {list.length === 0 ? <div className={cx(shared.card, shared.empty)}>일치하는 환자가 없습니다.</div> : null}
                {list.map((p) => {
                  const on = pickedId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      className={cx(styles.resRow, on && styles.on)}
                      onClick={() => setPickedId(p.id)}
                    >
                      <b>{p.name}</b>
                      <span>{p.birthYear ? `${p.birthYear}년생` : "생년 미등록"}</span>
                      <span className="tabular-nums">{p.phone}</span>
                      <span className={shared.muted}>{p.lastVisitDate ? `최근 ${formatDate(p.lastVisitDate)}` : "방문 기록 없음"}</span>
                      {p.noShowCount ? <Badge status="noshow">{`노쇼 ${p.noShowCount}회`}</Badge> : <span />}
                    </button>
                  );
                })}
              </div>
            ) : null}
          </section>
        </div>

        <section className={shared.card} aria-label="환자 상세">
          {pickedId ? <PatientDetail key={pickedId} patientId={pickedId} /> : <div className={shared.empty}>조회 결과에서 환자를 골라 주세요.</div>}
        </section>
      </div>
    </div>
  );
}

function PatientDetail({ patientId }: { patientId: string }) {
  const admin = useAdmin();
  const toast = useToast();
  const [revealed, setRevealed] = useState<RevealedPhone | null>(null);
  const [revealing, setRevealing] = useState(false);
  const query = useAsync(`patient:${patientId}`, () => adminGetPatient(admin, patientId));
  const result = query.data;

  if (!result) return <div className={shared.empty}>불러오는 중…</div>;
  if (!result.ok) return <Notice tone="danger">{result.error.message}</Notice>;
  const p = result.data;

  async function toggleReveal() {
    if (revealed) return setRevealed(null);
    setRevealing(true);
    const res = await adminRevealPhone(admin, { patientId });
    setRevealing(false);
    if (!res.ok) return toast.show(res.error.message);
    setRevealed(res.data);
  }

  return (
    <>
      <div className={styles.ptHead}>
        <div>
          <b>{p.name}</b>
          <span className={shared.muted}>
            {" "}
            {p.birthYear ? `${p.birthYear}년생` : "생년 미등록"} · {p.memberKind === "member" ? "회원" : "비회원"} · {p.id}
          </span>
        </div>
        <Button size="sm" variant="quiet" href="/admin/walk-in?mode=proxy">
          대리 예약
        </Button>
      </div>
      <div className={styles.phone}>
        <span className="tabular-nums">{revealed ? revealed.phone : p.phone}</span>
        <Button size="sm" loading={revealing} loadingText="확인 중…" onClick={() => void toggleReveal()}>
          {revealed ? "숨기기" : "번호 보기"}
        </Button>
        {revealed ? (
          <span className={shared.logged} style={{ gridColumn: "auto", margin: 0 }}>
            조회 기록이 남았습니다 · {revealed.staffName} · {seoulTime(new Date(revealed.loggedAt))}
          </span>
        ) : null}
      </div>
      <StatTiles columns={4}>
        <StatTile label="전체 예약" value={p.stats.total} unit="건" tone="confirmed" />
        <StatTile label="진료완료" value={p.stats.done} unit="건" tone="done" />
        <StatTile label="노쇼" value={p.stats.noShow} unit="회" tone="noshow" />
        <StatTile label="취소" value={p.stats.cancelled} unit="건" />
      </StatTiles>
      {p.onlineBookingRestricted ? (
        <Notice tone="danger" title={`노쇼 ${NOSHOW_BLOCK_COUNT}회 · 온라인 예약 제한 대상`}>
          전화 · 현장 예약만 받을 수 있습니다. (온라인 예약 제한 적용은 서버 단계에서 구현합니다.)
        </Notice>
      ) : null}
      <div>
        <h3 className={styles.h3}>
          예약 이력<span>최근 순 · 문진 내용은 보이지 않습니다</span>
        </h3>
        {p.history.length === 0 ? (
          <div className={shared.empty}>예약 이력이 없습니다.</div>
        ) : (
          <ul className={styles.hist}>
            {p.history.map((r) => (
              <li key={r.reservationNo}>
                <Link href={`/admin/reservations/${r.reservationNo}`}>
                  <span className="tabular-nums">
                    {formatDate(r.date)} {r.time}
                  </span>
                  <span>
                    {r.departmentName} · {r.doctorName}
                  </span>
                  <Badge status={r.status} />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <Toast message={toast.message} />
    </>
  );
}
