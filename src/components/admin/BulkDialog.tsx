"use client";
// 일괄 처리 확인 대화상자 (예약 관리 · 노쇼 처리 공용).
// 처리할 수 없는 상태의 건은 건너뛰고 "n건은 제외됩니다" 로 알린다. 취소는 사유 2자 이상 필수. 노쇼는 메모(선택).
import { useState } from "react";
import { Button, Dialog, Notice, TextField } from "@/components/ui";
import { adminBulkAction, type BulkResult } from "@/lib/api/admin";
import { ADMIN_REASON_MIN_LENGTH } from "@/lib/mock/config";
import { canBulk, type BulkAction } from "@/lib/reservation-rules";
import type { ReservationStatusDb } from "@/lib/types";
import { useAdmin } from "./AdminContext";
import styles from "./BulkDialog.module.scss";

export const BULK_LABEL: Record<BulkAction, string> = {
  check_in: "접수 처리",
  no_show: "노쇼 처리",
  cancel: "예약 취소",
};

export interface BulkItem {
  reservationNo: string;
  /** 마스킹된 이름 + 시각, 예: "김*연 10:00" */
  label: string;
  statusDb: ReservationStatusDb;
  /** 노쇼 처리일 때 경고에 쓴다 */
  priorNoShow?: number;
}

export function BulkDialog({
  action,
  items,
  onClose,
  onDone,
}: {
  action: BulkAction;
  items: BulkItem[];
  onClose: () => void;
  onDone: (result: BulkResult) => void;
}) {
  const admin = useAdmin();
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | undefined>();

  const ok = items.filter((i) => canBulk(action, i.statusDb));
  const skipped = items.length - ok.length;
  const needReason = action === "cancel";
  const repeat = action === "no_show" ? ok.filter((i) => (i.priorNoShow ?? 0) >= 1) : [];
  const label = BULK_LABEL[action];

  async function run() {
    if (loading || ok.length === 0) return;
    setLoading(true);
    const result = await adminBulkAction(admin, {
      action,
      reservationNos: items.map((i) => i.reservationNo),
      reason: needReason ? text : undefined,
      memo: action === "no_show" ? text : undefined,
    });
    setLoading(false);
    if (!result.ok) {
      setError(result.error.message);
      return;
    }
    onDone(result.data);
  }

  return (
    <Dialog
      open
      alert={action !== "check_in"}
      title={`선택한 ${ok.length}건을 ${label}할까요?`}
      onClose={loading ? undefined : onClose}
      actions={
        <>
          <Button onClick={onClose} disabled={loading}>
            돌아가기
          </Button>
          <Button
            variant={action === "check_in" ? "primary" : "danger"}
            disabled={ok.length === 0 || (needReason && text.trim().length < ADMIN_REASON_MIN_LENGTH)}
            loading={loading}
            loadingText="처리 중…"
            onClick={() => void run()}
          >
            {`${label} ${ok.length}건`}
          </Button>
        </>
      }
    >
      <div className={styles.body}>
        <span>{ok.map((i) => i.label).join(", ") || "처리할 수 있는 예약이 없습니다."}</span>
        {skipped > 0 ? (
          <Notice tone="warning" title={`${skipped}건은 제외됩니다`}>
            이미 처리됐거나 이 작업을 할 수 없는 상태입니다.
          </Notice>
        ) : null}
        {repeat.length > 0 ? (
          <Notice tone="warning" title="노쇼가 반복되는 환자가 있습니다">
            {repeat.map((i) => `${i.label.split(" ")[0]} (이전 ${i.priorNoShow}회)`).join(", ")} · 3회가 되면 온라인 예약이 제한됩니다.
          </Notice>
        ) : null}
        {needReason ? (
          <TextField
            label="취소 사유"
            required
            multiline
            placeholder="예: 의사 개인 사정으로 휴진"
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setError(undefined);
            }}
            error={error}
            hint="환자에게 보내는 취소 안내 문자와 상태 이력에 남습니다. 2자 이상 입력해 주세요."
          />
        ) : null}
        {action === "no_show" ? (
          <TextField
            label="메모"
            multiline
            placeholder="예: 2회 전화했으나 받지 않음"
            value={text}
            onChange={(e) => setText(e.target.value)}
            error={error}
            hint="선택 사항 · 상태 이력에 남습니다."
          />
        ) : null}
        {action === "cancel" ? <span className={styles.fine}>취소하면 환자에게 안내 문자가 발송됩니다.</span> : null}
        {!needReason && action !== "no_show" && error ? <Notice tone="danger">{error}</Notice> : null}
      </div>
    </Dialog>
  );
}
