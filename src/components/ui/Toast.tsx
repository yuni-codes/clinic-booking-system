"use client";
// 처리 결과를 잠깐 알리는 토스트(role=status). 사라지는 안내라 중요한 오류는 Notice 로 화면에 남긴다.
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./Toast.module.scss";

export function useToast(durationMs = 4500) {
  const [message, setMessage] = useState("");
  const timer = useRef<number | undefined>(undefined);
  const show = useCallback(
    (text: string) => {
      window.clearTimeout(timer.current);
      setMessage(text);
      timer.current = window.setTimeout(() => setMessage(""), durationMs);
    },
    [durationMs],
  );
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return { message, show };
}

export function Toast({ message, raised }: { message: string; /** 하단 고정 바가 있으면 그 위로 */ raised?: boolean }) {
  if (!message) return null;
  return (
    <div className={raised ? `${styles.toast} ${styles.raised}` : styles.toast} role="status">
      {message}
    </div>
  );
}
