"use client";
import { useSeoulToday } from "@/lib/use-today";

/** 서버 렌더·하이드레이션 중에는 null, 이후 서울 기준 오늘. 화면이 오늘 날짜로 기본값을 정할 때 쓴다. */
export function useSeoulTodayStable(): string | null {
  return useSeoulToday();
}
