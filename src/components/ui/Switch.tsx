"use client";
// 켜고 끄는 스위치 (진료 요일, 진료과 노출). 켜짐은 밝은 노랑 primary 면. 라벨은 aria-label 로 반드시 준다.
import { Switch as MantineSwitch } from "@mantine/core";
import type { CSSProperties } from "react";
import styles from "./Switch.module.scss";

export interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  "aria-label": string;
}

const VARS = {
  "--switch-width": "44px",
  "--switch-height": "26px",
  "--switch-thumb-size": "20px",
  "--switch-track-label-padding": "3px",
  "--switch-color": "var(--primary)",
} as CSSProperties;

export function Switch({ checked, onChange, disabled, "aria-label": label }: SwitchProps) {
  return (
    <MantineSwitch
      checked={checked}
      disabled={disabled}
      aria-label={label}
      style={VARS}
      classNames={{ root: styles.root, track: styles.track, thumb: styles.thumb }}
      onChange={(e) => onChange(e.currentTarget.checked)}
    />
  );
}
