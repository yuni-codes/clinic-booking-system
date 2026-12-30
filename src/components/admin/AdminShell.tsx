"use client";
// 관리자 공통 틀: 왼쪽 고정 사이드바(248px) + 작업 영역. 모바일(768px 이하)은 56px 앱 바 + 메뉴 Drawer.
// 세션이 없으면 로그인으로 보낸다. 이 가드는 화면 편의일 뿐이고 실제 권한 검사는 백엔드 단계에서 서버가 한다.
import { Drawer } from "@mantine/core";
import { useDisclosure } from "@mantine/hooks";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { Button } from "@/components/ui";
import { setAdminSession, useAdminSession } from "@/lib/admin-session";
import { cx } from "@/lib/cx";
import { STAFF_ROLE_LABEL } from "@/lib/types";
import { AdminProvider } from "./AdminContext";
import { ADMIN_NAV, backOf, isNavActive, titleOf } from "./nav";
import styles from "./AdminShell.module.scss";

function ChevronLeft() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function MenuIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path d="M3.5 5.5h13M3.5 10h13M3.5 14.5h13" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function Brand({ hospitalName }: { hospitalName: string }) {
  return (
    <div className={styles.brand}>
      <span className={styles.mark} aria-hidden="true">
        케
      </span>
      <div>
        <b>{hospitalName}</b>
        <small>원무과 관리자</small>
      </div>
    </div>
  );
}

function NavLinks({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className={styles.nav} aria-label="관리자 메뉴">
      {ADMIN_NAV.map((group) => (
        <div key={group.title}>
          <div className={styles.navTitle}>{group.title}</div>
          {group.items.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={isNavActive(pathname, item.href) ? "page" : undefined}
              onClick={onNavigate}
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}

export function AdminShell({ hospitalName, children }: { hospitalName: string; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const session = useAdminSession();
  const [menuOpen, menu] = useDisclosure(false);

  useEffect(() => {
    if (session === null) router.replace(`/admin/login?next=${encodeURIComponent(pathname)}`);
  }, [session, pathname, router]);

  if (!session) return <div className={styles.waiting} aria-busy="true" />;

  function logout() {
    setAdminSession(null);
    menu.close();
    router.replace("/admin/login");
  }

  const back = backOf(pathname);
  return (
    <AdminProvider value={session}>
      <div className={styles.app}>
        <a className={styles.skip} href="#admin-main">
          본문으로 바로가기
        </a>

        <aside className={styles.side}>
          <Brand hospitalName={hospitalName} />
          <NavLinks pathname={pathname} />
          <div className={styles.sideFoot}>
            <div>
              <b>{session.name}</b>
              {STAFF_ROLE_LABEL[session.role]}
            </div>
            <Button size="sm" onClick={logout}>
              로그아웃
            </Button>
          </div>
        </aside>

        <header className={styles.appBar}>
          <div className={styles.barSide}>
            {back ? (
              <Link href={back} className={styles.barButton} aria-label="이전 화면으로">
                <ChevronLeft />
                <span>이전</span>
              </Link>
            ) : null}
          </div>
          <p className={styles.barTitle}>{titleOf(pathname)}</p>
          <div className={cx(styles.barSide, styles.right)}>
            <button type="button" className={styles.barButton} onClick={menu.open} aria-haspopup="dialog">
              <MenuIcon />
              <span>메뉴</span>
            </button>
          </div>
        </header>

        <Drawer
          opened={menuOpen}
          onClose={menu.close}
          position="right"
          size="min(320px, 88vw)"
          title={hospitalName}
          classNames={{ title: styles.drawerTitle }}
        >
          <NavLinks pathname={pathname} onNavigate={menu.close} />
          <div className={styles.drawerFoot}>
            <div>
              <b>{session.name}</b>
              {STAFF_ROLE_LABEL[session.role]}
            </div>
            <Button size="sm" onClick={logout}>
              로그아웃
            </Button>
          </div>
        </Drawer>

        <main id="admin-main" className={styles.main}>
          {children}
        </main>
      </div>
    </AdminProvider>
  );
}
