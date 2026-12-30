"use client";
// 목록 행 선택용 체크박스 (bundle.css .cb-check). 20px, 선택 시 primary 면 + 검정 체크, 일부 선택은 가로선.
// 글자 라벨 없이 쓰므로 aria-label 이 필수다 (예: "김*연 10:00 선택").
import { Checkbox as MantineCheckbox } from "@mantine/core";
import type { CSSProperties } from "react";
import styles from "./Checkbox.module.scss";

export interface CheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  /** 일부만 선택된 상태 (머리 칸의 "모두 선택") */
  indeterminate?: boolean;
  disabled?: boolean;
  "aria-label": string;
}

const VARS = {
  "--checkbox-size": "20px",
  "--checkbox-color": "var(--primary)",
  "--checkbox-icon-color": "var(--on-primary)",
} as CSSProperties;

export function Checkbox({ checked, onChange, indeterminate, disabled, "aria-label": label }: CheckboxProps) {
  return (
    <MantineCheckbox
      checked={checked}
      indeterminate={indeterminate}
      disabled={disabled}
      aria-label={label}
      style={VARS}
      classNames={{ input: styles.input, icon: styles.icon }}
      onChange={(e) => onChange(e.currentTarget.checked)}
    />
  );
}
