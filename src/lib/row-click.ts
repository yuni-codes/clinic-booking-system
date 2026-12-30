import type { MouseEvent } from "react";

// 표의 줄 전체를 눌러 상세로 이동할 때, 줄 안의 버튼·링크·체크박스를 누른 경우는 제외한다.
// 키보드 사용자는 줄 안의 링크(환자 이름)로 이동하므로 줄 자체에는 포커스를 주지 않는다.
export function isFromControl(e: MouseEvent): boolean {
  return (e.target as HTMLElement).closest("a, button, input, label, select, textarea") !== null;
}
