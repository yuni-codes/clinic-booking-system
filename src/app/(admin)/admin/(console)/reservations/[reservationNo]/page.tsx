import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminBookingDetail } from "@/components/admin/AdminBookingDetail";

export const metadata: Metadata = { title: "예약 상세" };

// 관리자 화면은 로그인 후에만 의미가 있고(세션은 브라우저에서 읽음) 데이터도 모두 클라이언트에서 불러온다.
// 정적 껍데기에 담을 내용이 없어 즉시 이동(instant navigation) 개발 검증에서 제외한다.
export const instant = false;

// cacheComponents: 요청 시점에야 알 수 있는 params 는 Suspense 안에서 읽는다.
export default function AdminReservationDetailPage(props: PageProps<"/admin/reservations/[reservationNo]">) {
  return (
    <Suspense fallback={null}>
      <Detail params={props.params} />
    </Suspense>
  );
}

async function Detail({ params }: { params: PageProps<"/admin/reservations/[reservationNo]">["params"] }) {
  const { reservationNo } = await params;
  return <AdminBookingDetail reservationNo={decodeURIComponent(reservationNo)} />;
}
