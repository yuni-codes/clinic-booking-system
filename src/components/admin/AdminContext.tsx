"use client";
// AdminShell 안의 화면이 현재 관리자 세션을 읽는다. 세션이 없으면 셸이 로그인으로 보내므로 항상 값이 있다.
import { createContext, useContext } from "react";
import type { AdminSession } from "@/lib/types";

const AdminContext = createContext<AdminSession | null>(null);

export const AdminProvider = AdminContext.Provider;

export function useAdmin(): AdminSession {
  const session = useContext(AdminContext);
  if (!session) throw new Error("useAdmin 은 AdminShell 안에서만 쓸 수 있습니다.");
  return session;
}
