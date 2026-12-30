import type { Metadata } from "next";
import { AdminDoctors } from "@/components/admin/AdminDoctors";

export const metadata: Metadata = { title: "진료과·의사 관리" };

// 관리자 화면은 로그인 후에만 의미가 있고(세션은 브라우저에서 읽음) 데이터도 모두 클라이언트에서 불러온다.
// 정적 껍데기에 담을 내용이 없어 즉시 이동(instant navigation) 개발 검증에서 제외한다.
export const instant = false;

export default function AdminDoctorsPage() {
  return <AdminDoctors />;
}
