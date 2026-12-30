// 관리자 사이드바 메뉴: 운영 · 설정 · 관리 세 묶음, 9개 (design-system README 관리자 화면 규칙).
// 메뉴 이름에 개수 숫자를 붙이지 않는다.
export interface AdminNavItem {
  href: string;
  label: string;
}

export interface AdminNavGroup {
  title: string;
  items: AdminNavItem[];
}

export const ADMIN_NAV: AdminNavGroup[] = [
  {
    title: "운영",
    items: [
      { href: "/admin", label: "오늘 현황" },
      { href: "/admin/reservations", label: "예약 관리" },
      { href: "/admin/walk-in", label: "현장 접수" },
      { href: "/admin/no-shows", label: "노쇼 처리" },
    ],
  },
  {
    title: "설정",
    items: [
      { href: "/admin/closures", label: "휴진 관리" },
      { href: "/admin/hours", label: "진료 시간 설정" },
      { href: "/admin/doctors", label: "진료과·의사 관리" },
    ],
  },
  {
    title: "관리",
    items: [
      { href: "/admin/patients", label: "환자 조회" },
      { href: "/admin/staff", label: "관리자 계정" },
    ],
  },
];

export function isNavActive(pathname: string, href: string): boolean {
  if (href === "/admin") return pathname === "/admin";
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** 모바일 앱 바 제목 */
export function titleOf(pathname: string): string {
  if (/^\/admin\/reservations\/[^/]+/.test(pathname)) return "예약 상세";
  for (const g of ADMIN_NAV) {
    for (const item of g.items) if (isNavActive(pathname, item.href)) return item.label;
  }
  return "원무과 관리자";
}

/** 모바일 앱 바의 이전 화면. 최상위 메뉴 화면은 없다. */
export function backOf(pathname: string): string | null {
  if (/^\/admin\/reservations\/[^/]+/.test(pathname)) return "/admin/reservations";
  return null;
}
