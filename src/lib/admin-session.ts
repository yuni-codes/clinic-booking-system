"use client";
// 화면 개발용 관리자 세션 저장소(sessionStorage). 탭을 닫으면 사라진다.
// 이것은 보안 경계가 아니다: 화면 가드(/admin 접근 시 로그인으로 보냄)는 편의일 뿐이고,
// 실제 권한 검사는 백엔드 단계에서 서버가 쿠키 세션(staff)으로 모든 요청마다 한다.
// 백엔드 연동 시 이 파일은 서버가 내려 주는 관리자 세션 Context 로 교체한다.
import { useSyncExternalStore } from "react";
import type { AdminSession } from "./types";

const KEY = "carebook.mock.admin-session";
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedValue: AdminSession | null = null;

function read(): AdminSession | null {
  const raw = window.sessionStorage.getItem(KEY);
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    try {
      cachedValue = raw ? (JSON.parse(raw) as AdminSession) : null;
    } catch {
      cachedValue = null;
    }
  }
  return cachedValue;
}

function subscribe(onChange: () => void) {
  listeners.add(onChange);
  window.addEventListener("storage", onChange);
  return () => {
    listeners.delete(onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setAdminSession(session: AdminSession | null): void {
  if (session) window.sessionStorage.setItem(KEY, JSON.stringify(session));
  else window.sessionStorage.removeItem(KEY);
  listeners.forEach((l) => l());
}

export function getAdminSession(): AdminSession | null {
  return read();
}

/** 서버 렌더에서는 undefined(아직 모름), 클라이언트에서는 AdminSession 또는 null */
export function useAdminSession(): AdminSession | null | undefined {
  return useSyncExternalStore(subscribe, read, () => undefined);
}
