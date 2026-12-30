// 관리자 영역 공통: 검색 엔진에 노출하지 않는다.
import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: { default: "원무과 관리자", template: "%s · 원무과 관리자" },
  robots: { index: false, follow: false },
};

export default function AdminRootLayout({ children }: { children: ReactNode }) {
  return children;
}
