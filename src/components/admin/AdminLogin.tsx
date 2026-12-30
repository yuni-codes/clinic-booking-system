"use client";
// 관리자 로그인 (ScreenAdminLogin / MobileAdminLogin). 아이디 + 비밀번호만 (휴대폰 인증 없음).
// 실패하면 카드 맨 위에 danger Notice(남은 시도 횟수) + 비밀번호 비움. 5번 틀리면 10분 잠금 안내로 바뀌고 입력이 막힌다.
// 어느 쪽이 틀렸는지는 알려 주지 않는다.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Notice, TextField } from "@/components/ui";
import { adminLogin } from "@/lib/api/admin";
import { setAdminSession } from "@/lib/admin-session";
import { ADMIN_LOCK_MINUTES, ADMIN_LOGIN_MAX_FAILS, MOCK_ADMINS, MOCK_ADMIN_PASSWORD, SHOW_MOCK_HINTS } from "@/lib/mock/config";
import styles from "./AdminLogin.module.scss";

/** 같은 출처의 /admin 아래 상대 경로만 허용 (open redirect 방지) */
function safeNext(value: string | null): string {
  if (value && value.startsWith("/admin") && !value.startsWith("//") && !value.includes("\\")) {
    return value;
  }
  return "/admin";
}

export function AdminLogin({ hospitalName }: { hospitalName: string }) {
  const router = useRouter();
  const next = safeNext(useSearchParams().get("next"));
  const [loginId, setLoginId] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState<{ message: string; locked: boolean } | null>(null);
  const [passwordError, setPasswordError] = useState<string | undefined>();

  const locked = failed?.locked ?? false;

  async function submit() {
    if (!loginId.trim() || !password || locked || loading) return;
    setLoading(true);
    const result = await adminLogin({ loginId, password });
    if (!result.ok) {
      setLoading(false);
      setFailed({ message: result.error.message, locked: result.error.code === "ACCOUNT_LOCKED" });
      setPassword("");
      setPasswordError(result.error.code === "ACCOUNT_LOCKED" ? undefined : "비밀번호를 다시 입력해 주세요.");
      document.getElementById("admin-login-password")?.focus();
      return;
    }
    setAdminSession(result.data);
    router.replace(next);
  }

  return (
    <div className={styles.wrap}>
      <div className={styles.who}>
        <span className={styles.mark} aria-hidden="true">
          케
        </span>
        <div>
          <b>{hospitalName}</b>
          <span className={styles.role}>원무과 관리자</span>
        </div>
      </div>

      <section className={styles.box} aria-labelledby="admin-login-title">
        <div>
          <h1 id="admin-login-title">관리자 로그인</h1>
          <p className={styles.sub}>병원 직원 전용입니다. 환자 예약은 환자용 페이지를 이용해 주세요.</p>
        </div>

        {failed ? (
          <Notice
            tone="danger"
            title={failed.locked ? `로그인이 ${ADMIN_LOCK_MINUTES}분 동안 잠겼습니다` : "아이디 또는 비밀번호가 맞지 않습니다"}
          >
            {failed.message}
          </Notice>
        ) : null}

        {SHOW_MOCK_HINTS ? (
          // !!! 화면 개발용 안내. 백엔드 연동 시 SHOW_MOCK_HINTS 를 false 로 바꾸면 사라진다.
          <Notice tone="info" title="화면 개발용 안내">
            실제 인증이 아닙니다. 아이디 {MOCK_ADMINS[0].loginId}, 비밀번호 {MOCK_ADMIN_PASSWORD} 를 입력해 주세요.
            ({ADMIN_LOGIN_MAX_FAILS}번 틀리면 잠금을 확인할 수 있습니다.)
          </Notice>
        ) : null}

        <form
          className={styles.form}
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <TextField
            label="아이디"
            autoComplete="username"
            autoCapitalize="none"
            value={loginId}
            disabled={locked}
            onChange={(e) => setLoginId(e.target.value)}
          />
          <TextField
            id="admin-login-password"
            label="비밀번호"
            type={showPassword ? "text" : "password"}
            autoComplete="current-password"
            value={password}
            disabled={locked}
            error={passwordError}
            onChange={(e) => {
              setPassword(e.target.value);
              setPasswordError(undefined);
            }}
            action={
              <Button
                type="button"
                aria-pressed={showPassword ? "true" : "false"}
                onClick={() => setShowPassword((v) => !v)}
              >
                {showPassword ? "숨기기" : "보기"}
              </Button>
            }
          />
          <Button
            type="submit"
            variant="primary"
            size="lg"
            block
            disabled={!loginId.trim() || !password || locked}
            loading={loading}
            loadingText="확인 중…"
          >
            로그인
          </Button>
        </form>

        <p className={styles.fine}>
          비밀번호를 잊었다면 시스템 관리자에게 재설정을 요청해 주세요. 공용 PC에서는 사용 후 반드시 로그아웃해 주세요.
        </p>
      </section>

      <Link href="/" className={styles.patient}>
        환자용 예약 페이지로 가기
      </Link>
    </div>
  );
}
