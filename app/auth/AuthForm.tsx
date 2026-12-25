"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getAuthClient, getSessionWithTimeout } from "../../lib/auth-client";
import { LocaleToggle } from "../LocaleToggle";
import { text, useLocale } from "../locale";

type AuthMode = "sign-in" | "sign-up";
type FormView = AuthMode | "verify-email" | "forgot-password" | "reset-password";
type MessageTone = "error" | "success" | "info";

function getCallbackUrl() {
  if (typeof window === "undefined") return "/account";
  const candidate = new URLSearchParams(window.location.search).get("callbackURL");
  if (!candidate || !candidate.startsWith("/") || candidate.startsWith("//")) return "/account";
  const target = new URL(candidate, window.location.origin);
  return target.origin === window.location.origin ? `${target.pathname}${target.search}${target.hash}` : "/account";
}

function authErrorMessage(message: string, locale: "zh-TW" | "en") {
  if (/invalid.*(email|credential|password)|email or password|unauthorized/i.test(message)) {
    return text(locale, "Email 或密碼不正確。若你是用 Google 建立帳號，請改用 Google 登入，或使用忘記密碼為此 Email 設定密碼。", "Email or password is incorrect. If you created the account with Google, use Google sign-in or set an email password through Forgot password.");
  }
  if (/verif|unverified|email_not_verified/i.test(message)) {
    return text(locale, "這個 Email 尚未驗證，請完成驗證後再登入。", "This email is not verified. Complete verification before signing in.");
  }
  if (/rate|too many|limit/i.test(message)) {
    return text(locale, "嘗試次數較多，請稍候幾分鐘再試。", "There have been too many attempts. Wait a few minutes and try again.");
  }
  return message || text(locale, "目前無法完成登入，請確認資料後再試一次。", "Sign-in could not be completed. Check your details and try again.");
}

export function AuthForm({ initialMode, initialView }: { initialMode: AuthMode; initialView?: "forgot-password" | "reset-password" }) {
  const { locale } = useLocale();
  const router = useRouter();
  const [view, setView] = useState<FormView>(initialView || initialMode);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [message, setMessage] = useState("");
  const [messageTone, setMessageTone] = useState<MessageTone>("info");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [resendCountdown, setResendCountdown] = useState(0);

  useEffect(() => {
    if (initialView) return;
    let cancelled = false;
    void getSessionWithTimeout().then(({ data }) => {
      if (!cancelled && data?.user) window.location.replace(getCallbackUrl());
    }).catch(() => undefined);
    return () => { cancelled = true; };
  }, [initialView]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const params = new URLSearchParams(window.location.search);
      if (params.get("reset") === "success") {
        setMessage(text(locale, "密碼已更新，請使用新密碼登入。若原帳號是 Google 建立，也可改用 Google 登入。", "Password updated. Sign in with the new password. If you created the account with Google, you can also use Google sign-in."));
        setMessageTone("success");
      } else if (params.get("error") === "INVALID_TOKEN") {
        setMessage(text(locale, "重設連結已失效或已使用，請重新申請一封重設信。", "This reset link has expired or was already used. Request a new password reset email."));
        setMessageTone("error");
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [locale]);

  useEffect(() => {
    if (resendCountdown <= 0) return;
    const timer = window.setTimeout(() => setResendCountdown((count) => count - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendCountdown]);

  const setNotice = (nextMessage: string, tone: MessageTone = "info") => {
    setMessage(nextMessage);
    setMessageTone(tone);
  };

  const switchMode = (nextMode: AuthMode) => {
    setView(nextMode);
    setOtp("");
    setPassword("");
    setConfirmPassword("");
    setNotice("");
    router.replace(`/auth/${nextMode}?callbackURL=${encodeURIComponent(getCallbackUrl())}`, { scroll: false });
  };

  const openForgotPassword = () => {
    setView("forgot-password");
    setPassword("");
    setConfirmPassword("");
    setNotice("");
    router.push(`/auth/forgot-password?callbackURL=${encodeURIComponent(getCallbackUrl())}`, { scroll: false });
  };

  const submitEmailAuth = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setNotice("");
    const normalizedEmail = email.trim().toLowerCase();

    try {
      const authClient = await getAuthClient();
      if (view === "sign-up") {
        const result = await authClient.signUp.email({ name: name.trim(), email: normalizedEmail, password });
        if (result.error) {
          setNotice(authErrorMessage(result.error.message || text(locale, "目前無法建立帳號。", "Could not create the account."), locale), "error");
          return;
        }
        setPassword("");
        setOtp("");
        setView("verify-email");
        setNotice(text(locale, `帳號已建立。請查看 ${normalizedEmail} 的驗證碼郵件；若沒有收到，可以重新寄送。`, `Account created. Check ${normalizedEmail} for the verification code. You can request another if it does not arrive.`), "success");
        return;
      }

      const result = await authClient.signIn.email({ email: normalizedEmail, password, callbackURL: getCallbackUrl() });
      if (result.error) {
        setNotice(authErrorMessage(result.error.message || text(locale, "目前無法完成登入。", "Could not complete sign-in."), locale), "error");
        if (/verif|unverified|email_not_verified/i.test(result.error.message || "")) setView("verify-email");
        return;
      }
      window.location.assign(getCallbackUrl());
    } catch {
      setNotice(text(locale, "登入服務暫時無回應。若帳號是用 Google 建立，請改用 Google 登入或使用忘記密碼設定 Email 密碼。", "The sign-in service is temporarily unavailable. If you created the account with Google, use Google sign-in or set an email password through Forgot password."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const requestPasswordReset = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setNotice("");
    try {
      const authClient = await getAuthClient();
      const result = await authClient.requestPasswordReset({
        email: email.trim().toLowerCase(),
        redirectTo: `${window.location.origin}/auth/reset-password`,
      });
      if (result.error) {
        setNotice(authErrorMessage(result.error.message || text(locale, "目前無法寄送重設信。", "Could not send the reset email."), locale), "error");
        return;
      }
      setNotice(text(locale, "若此 Email 已註冊，密碼重設連結已寄出。請檢查收件匣與垃圾郵件。", "If this email is registered, a password reset link has been sent. Check your inbox and spam folder."), "success");
    } catch {
      setNotice(text(locale, "重設信暫時無法寄出，請稍後再試；也可以返回並使用 Google 登入。", "The reset email could not be sent. Try again later or return and use Google sign-in."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resetPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (password !== confirmPassword) {
      setNotice(text(locale, "兩次輸入的新密碼不一致。", "The new passwords do not match."), "error");
      return;
    }
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setNotice(text(locale, "重設連結缺少驗證資料，請重新申請重設信。", "The reset link is missing verification data. Request a new reset email."), "error");
      return;
    }

    setIsSubmitting(true);
    setNotice("");
    try {
      const authClient = await getAuthClient();
      const result = await authClient.resetPassword({ newPassword: password, token });
      if (result.error) {
        setNotice(authErrorMessage(result.error.message || text(locale, "無法更新密碼，請重新申請重設信。", "Could not update the password. Request a new reset email."), locale), "error");
        return;
      }
      window.location.assign(`/auth/sign-in?callbackURL=${encodeURIComponent(getCallbackUrl())}&reset=success`);
    } catch {
      setNotice(text(locale, "密碼更新服務暫時無回應，請稍後重試或重新申請重設信。", "The password service is temporarily unavailable. Try again later or request another reset email."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const resendVerificationCode = async () => {
    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setNotice(text(locale, "請先輸入註冊時使用的 Email。", "Enter the email address used to register first."), "error");
      return;
    }
    setIsSubmitting(true);
    setNotice("");
    try {
      const authClient = await getAuthClient();
      const result = await authClient.emailOtp.sendVerificationOtp({ email: normalizedEmail, type: "email-verification" });
      if (result.error) {
        setNotice(result.error.message || text(locale, "目前無法寄送驗證碼，請稍後再試。", "Could not send the verification code. Try again later."), "error");
        return;
      }
      setResendCountdown(30);
      setNotice(text(locale, `已重新寄送驗證碼至 ${normalizedEmail}。請檢查收件匣與垃圾郵件。`, `A new verification code was sent to ${normalizedEmail}. Check your inbox and spam folder.`), "success");
    } catch {
      setNotice(text(locale, "驗證碼寄送失敗或連線逾時，請稍後重試。", "The verification code could not be sent or the request timed out. Try again later."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const verifyEmail = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsSubmitting(true);
    setNotice("");
    try {
      const authClient = await getAuthClient();
      const result = await authClient.emailOtp.verifyEmail({ email: email.trim().toLowerCase(), otp: otp.trim() });
      if (result.error) {
        setNotice(result.error.message || text(locale, "驗證碼無效或已過期，請確認後重試或重新寄送。", "The verification code is invalid or expired. Check it, try again, or request a new code."), "error");
        return;
      }

      try {
        const session = await getSessionWithTimeout();
        if (session.data?.user) {
          window.location.assign(getCallbackUrl());
          return;
        }
      } catch {
        // Email verification may succeed even when automatic sign-in is unavailable.
      }
      setView("sign-in");
      setPassword("");
      setNotice(text(locale, "Email 已驗證完成，請使用剛建立的密碼登入。", "Email verified. Sign in with the password you just created."), "success");
    } catch {
      setNotice(text(locale, "驗證服務暫時無回應，請重試；你仍可返回登入或活動頁。", "Verification is temporarily unavailable. Try again, or return to sign-in or offers."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const signInWithGoogle = async () => {
    setIsSubmitting(true);
    setNotice("");
    try {
      const authClient = await getAuthClient();
      const callbackURL = getCallbackUrl();
      const result = await authClient.signIn.social({ provider: "google", callbackURL, newUserCallbackURL: callbackURL });
      if (result.error) setNotice(authErrorMessage(result.error.message || text(locale, "Google 登入目前無法使用，請改用 Email 登入。", "Google sign-in is unavailable. Use email sign-in instead."), locale), "error");
    } catch {
      setNotice(text(locale, "Google 登入目前無法使用。請確認 Neon Auth 已啟用 Google，並檢查登入來源網域設定。", "Google sign-in is unavailable. Check that Google is enabled in Neon Auth and verify the allowed sign-in domains."), "error");
    } finally {
      setIsSubmitting(false);
    }
  };

  const isVerifying = view === "verify-email";
  const isSigningUp = view === "sign-up";
  const isForgotPassword = view === "forgot-password";
  const isResettingPassword = view === "reset-password";
  const isCredentialForm = view === "sign-in" || view === "sign-up";
  const panelHeading = isSigningUp
    ? text(locale, "建立帳號", "Create account")
    : isForgotPassword
      ? text(locale, "找回密碼", "Recover password")
      : isResettingPassword
        ? text(locale, "設定新密碼", "Set a new password")
        : text(locale, "安全登入", "Secure sign-in");

  return (
    <div className="auth-form-shell">
      <div className="auth-route-panel-heading">
        <span className="auth-route-panel-kicker">paymentrader account</span>
        <strong>{panelHeading}</strong>
      </div>
      <div className="auth-escape-actions">
        {isVerifying || isForgotPassword || isResettingPassword ? (
          <button type="button" onClick={() => switchMode("sign-in")}>{text(locale, "返回登入", "Back to sign in")}</button>
        ) : null}
        <LocaleToggle />
        <Link href="/">{text(locale, "回到活動總覽", "Back to offers")}</Link>
      </div>

      {isCredentialForm ? (
        <>
          <button type="button" className="auth-google-button" onClick={signInWithGoogle} disabled={isSubmitting}>
            <span className="auth-google-mark" aria-hidden="true">G</span>
            {text(locale, "以 Google 繼續", "Continue with Google")}
          </button>
          <div className="auth-form-divider"><span>{text(locale, "或使用 Email", "or use email")}</span></div>
        </>
      ) : null}

      {isVerifying ? (
        <form className="auth-form" onSubmit={verifyEmail}>
          <div className="auth-verification-heading"><span className="eyebrow">EMAIL VERIFICATION</span><strong>{text(locale, "輸入 6 位數驗證碼", "Enter the 6-digit code")}</strong><span>{text(locale, "寄送至 ", "Sent to ")}{email || text(locale, "註冊 Email", "your registration email")}</span></div>
          <label className="auth-form-field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="name@example.com" /></label>
          <label className="auth-form-field"><span>{text(locale, "驗證碼", "Verification code")}</span><input className="auth-otp-input" value={otp} onChange={(event) => setOtp(event.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" minLength={6} maxLength={6} required placeholder="000000" aria-describedby="auth-otp-hint" /><small id="auth-otp-hint">{text(locale, "若未收到，請稍候後重寄；也請檢查垃圾郵件。", "If it does not arrive, wait and request another code. Check your spam folder too.")}</small></label>
          {message ? <p className={`auth-form-message is-${messageTone}`} role={messageTone === "error" ? "alert" : "status"}>{message}</p> : null}
          <button type="submit" className="auth-submit-button" disabled={isSubmitting || otp.length !== 6}>{isSubmitting ? text(locale, "驗證中…", "Verifying…") : text(locale, "驗證 Email", "Verify email")}</button>
          <button type="button" className="auth-resend-button" onClick={resendVerificationCode} disabled={isSubmitting || resendCountdown > 0}>{resendCountdown > 0 ? text(locale, `${resendCountdown} 秒後可重新寄送`, `Resend in ${resendCountdown}s`) : text(locale, "重新寄送驗證碼", "Resend verification code")}</button>
          <button type="button" className="auth-edit-email-button" onClick={() => switchMode("sign-up")}>{text(locale, "Email 有誤？返回修改資料", "Wrong email? Go back and edit it")}</button>
        </form>
      ) : isForgotPassword ? (
        <form className="auth-form" onSubmit={requestPasswordReset}>
          <div className="auth-verification-heading"><span className="eyebrow">PASSWORD RECOVERY</span><strong>{text(locale, "找回你的帳號", "Recover your account")}</strong><span>{text(locale, "輸入註冊 Email，我們會寄送安全的重設連結。", "Enter your registration email and we will send a secure reset link.")}</span></div>
          <label className="auth-form-field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="name@example.com" /></label>
          {message ? <p className={`auth-form-message is-${messageTone}`} role={messageTone === "error" ? "alert" : "status"}>{message}</p> : null}
          <button type="submit" className="auth-submit-button" disabled={isSubmitting}>{isSubmitting ? text(locale, "寄送中…", "Sending…") : text(locale, "寄送重設連結", "Send reset link")}</button>
          <p className="auth-reset-hint">{text(locale, "如果原本是使用 Google 建立帳號，重設密碼可為同一個 Email 設定密碼。", "If you created the account with Google, password reset can set an email password for the same address.")}</p>
        </form>
      ) : isResettingPassword ? (
        <form className="auth-form" onSubmit={resetPassword}>
          <div className="auth-verification-heading"><span className="eyebrow">NEW PASSWORD</span><strong>{text(locale, "設定新密碼", "Set a new password")}</strong><span>{text(locale, "請設定至少 8 個字元，更新後需重新登入。", "Use at least 8 characters. You will need to sign in again after updating.")}</span></div>
          <label className="auth-form-field"><span>{text(locale, "新密碼", "New password")}</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={8} required placeholder={text(locale, "至少 8 個字元", "At least 8 characters")} /></label>
          <label className="auth-form-field"><span>{text(locale, "再次輸入新密碼", "Confirm new password")}</span><input type="password" value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" minLength={8} required placeholder={text(locale, "再次輸入新密碼", "Enter the new password again")} /></label>
          {message ? <p className={`auth-form-message is-${messageTone}`} role={messageTone === "error" ? "alert" : "status"}>{message}</p> : null}
          <button type="submit" className="auth-submit-button" disabled={isSubmitting}>{isSubmitting ? text(locale, "更新中…", "Updating…") : text(locale, "更新密碼", "Update password")}</button>
          <Link className="auth-resend-button" href={`/auth/forgot-password?callbackURL=${encodeURIComponent(getCallbackUrl())}`}>{text(locale, "重新申請重設信", "Request another reset email")}</Link>
        </form>
      ) : (
        <form className="auth-form" onSubmit={submitEmailAuth}>
          {isSigningUp ? <label className="auth-form-field"><span>{text(locale, "名稱", "Name")}</span><input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required placeholder={text(locale, "你的顯示名稱", "Your display name")} /></label> : null}
          <label className="auth-form-field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required placeholder="name@example.com" /></label>
          <label className="auth-form-field"><span>{text(locale, "密碼", "Password")}</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isSigningUp ? "new-password" : "current-password"} minLength={8} required placeholder={text(locale, "至少 8 個字元", "At least 8 characters")} /></label>
          {view === "sign-in" ? <button type="button" className="auth-forgot-password-button" onClick={openForgotPassword}>{text(locale, "忘記密碼？", "Forgot password?")}</button> : null}
          {message ? <p className={`auth-form-message is-${messageTone}`} role={messageTone === "error" ? "alert" : "status"}>{message}</p> : null}
          {view === "sign-in" && /verif|unverified|email_not_verified/i.test(message) ? <button type="button" className="auth-resend-button" onClick={() => setView("verify-email")}>{text(locale, "改用驗證碼完成 Email 驗證", "Verify email with a code")}</button> : null}
          <button type="submit" className="auth-submit-button" disabled={isSubmitting}>{isSubmitting ? text(locale, "處理中…", "Working…") : isSigningUp ? text(locale, "建立 Email 帳號", "Create email account") : text(locale, "登入 paymentrader", "Sign in to paymentrader")}</button>
          {view === "sign-in" ? <p className="auth-reset-hint">{text(locale, "若帳號最初使用 Google 建立，請使用 Google 登入，或以忘記密碼設定 Email 密碼。", "If you created the account with Google, use Google sign-in or set an email password through Forgot password.")}</p> : null}
        </form>
      )}

      {isCredentialForm ? (
        <div className="auth-mode-switch"><span>{isSigningUp ? text(locale, "已經有帳號？", "Already have an account?") : text(locale, "第一次使用 paymentrader？", "New to paymentrader?")}</span><button type="button" onClick={() => switchMode(isSigningUp ? "sign-in" : "sign-up")}>{isSigningUp ? text(locale, "取消註冊，返回登入", "Cancel sign-up and return to sign in") : text(locale, "建立帳號", "Create account")}</button></div>
      ) : null}
      {!isForgotPassword && !isResettingPassword ? <p className="auth-form-footnote">{text(locale, "登入後可同步收藏與平台偏好；註冊需要完成 Email 驗證。", "Sign in to sync favorites and platform preferences. New accounts must verify their email.")}</p> : null}
    </div>
  );
}
