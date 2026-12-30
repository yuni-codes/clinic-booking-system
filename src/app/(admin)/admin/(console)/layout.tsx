// 로그인한 관리자만 보는 화면들의 틀(사이드바 + 작업 영역). 로그인 화면(/admin/login)은 이 틀 밖에 있다.
import { Suspense, type ReactNode } from "react";
import { AdminShell } from "@/components/admin/AdminShell";
import { getHospital } from "@/lib/api/catalog";

export default async function ConsoleLayout({ children }: { children: ReactNode }) {
  const hospital = await getHospital();
  // usePathname 은 요청 시점 값이라 동적 경로(예약 상세)에서는 Suspense 가 필요하다.
  return (
    <Suspense fallback={null}>
      <AdminShell hospitalName={hospital.name}>{children}</AdminShell>
    </Suspense>
  );
}
