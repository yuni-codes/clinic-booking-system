"use client";
// 기본 <select> 를 케어북 입력 모양으로 쓴 선택 상자. 긴 목록(진료과·의사·상태)은 기기 기본 선택창이 가장 쉽다.
import { ComboboxChevron, Input } from "@mantine/core";
import { useId, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { describedBy, FieldShell } from "./TextField";
import styles from "./Select.module.scss";

export interface SelectOption {
  value: string;
  label: string;
  disabled?: boolean;
}

export interface SelectProps {
  value: string;
  onChange: (value: string) => void;
  options: SelectOption[];
  label?: string;
  /** label 이 없을 때 접근성 이름 */
  "aria-label"?: string;
  hint?: string;
  error?: string;
  required?: boolean;
  disabled?: boolean;
  id?: string;
  className?: string;
  /** 칩처럼 작게 (모바일 필터 줄) */
  compact?: boolean;
  children?: ReactNode;
}

export function Select({
  value,
  onChange,
  options,
  label,
  hint,
  error,
  required,
  disabled,
  id: givenId,
  className,
  compact,
  "aria-label": ariaLabel,
}: SelectProps) {
  const autoId = useId();
  const id = givenId ?? autoId;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} required={required}>
      <Input
        component="select"
        id={id}
        className={className}
        // 모양은 바깥 감싸개가 아니라 select 자체에 준다. 기본 화살표를 숨겼으므로 ▾ 를 오른쪽에 그려 고르는 칸임을 알린다.
        classNames={{ input: cx(styles.select, compact && styles.compact) }}
        rightSection={<ComboboxChevron />}
        rightSectionPointerEvents="none"
        value={value}
        disabled={disabled}
        error={!!error}
        aria-label={label ? undefined : ariaLabel}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(id, error, hint)}
        onChange={(e: React.ChangeEvent<HTMLSelectElement>) => onChange(e.target.value)}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value} disabled={o.disabled}>
            {o.label}
          </option>
        ))}
      </Input>
    </FieldShell>
  );
}
