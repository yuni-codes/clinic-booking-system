import type { Metadata } from "next";
import { Suspense } from "react";
import { AdminPatients } from "@/components/admin/AdminPatients";

export const metadata: Metadata = { title: "환자 조회" };

// 관리자 화면은 로그인 후에만 의미가 있고(세션은 브라우저에서 읽음) 데이터도 모두 클라이언트에서 불러온다.
// 정적 껍데기에 담을 내용이 없어 즉시 이동(instant navigation) 개발 검증에서 제외한다.
export const instant = false;

export default function AdminPatientsPage() {
  // useSearchParams(id) 를 쓰는 클라이언트 컴포넌트는 Suspense 로 감싼다.
  return (
    <Suspense fallback={null}>
      <AdminPatients />
    </Suspense>
  );
}
