// 노쇼 처리 (ScreenAdminNoshow): 예약 시각이 지났는데 접수되지 않은 오늘 예약.
// 후보 기준(임시, Q7 미확정): 예약 시각 + NOSHOW_CANDIDATE_MINUTES(config.ts) 이상 지난 booked 예약. 화면에서 15·30·60분으로 좁힐 수 있다.
// 처리는 reservations.ts 의 adminNoShow / adminCheckIn / adminBulkAction 을 쓴다.
import { diffMinutes, seoulDateKey } from "../../date";
import { DOCTORS } from "../../mock/data";
import { store } from "../../mock/store";
import { ok, type AdminReservationRow, type AdminSession, type ApiResult } from "../../types";
import { latency } from "../delay";
import { READ_MS, noShowCountOf, requireAdmin, toRow } from "./internal";

export interface NoShowCandidate extends AdminReservationRow {
  /** 예약 시각에서 지난 분 */
  lateMinutes: number;
  /** 이전 노쇼 횟수 (이번 건 제외) */
  priorNoShow: number;
  /** 연락 기록 메모 */
  contactMemo: string;
}

export async function listNoShowCandidates(
  actor: AdminSession | null,
  filter: { thresholdMinutes: number; departmentId?: string },
): Promise<ApiResult<{ asOf: string; rows: NoShowCandidate[] }>> {
  await latency(READ_MS);
  const denied = requireAdmin(actor);
  if (denied) return denied;
  const now = new Date();
  const nowIso = now.toISOString();
  const today = seoulDateKey(now);
  const rows = store.reservations
    .filter(
      (r) =>
        r.status === "booked" &&
        seoulDateKey(new Date(r.startAt)) === today &&
        diffMinutes(r.startAt, nowIso) >= filter.thresholdMinutes,
    )
    .filter(
      (r) =>
        !filter.departmentId ||
        DOCTORS.find((d) => d.id === r.doctorId)?.departmentId === filter.departmentId,
    )
    .sort((a, b) => a.startAt.localeCompare(b.startAt))
    .map((r): NoShowCandidate => ({
      ...toRow(r),
      lateMinutes: diffMinutes(r.startAt, nowIso),
      priorNoShow: noShowCountOf(r.patientId),
      contactMemo: store.contactMemos.get(r.id) ?? "",
    }));
  return ok({ asOf: nowIso, rows });
}
