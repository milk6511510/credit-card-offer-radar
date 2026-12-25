"use client";

import { text, useLocale } from "../locale";
import Image from "next/image";

export function AuthRouteIntro({ path }: { path: string }) {
  const { locale } = useLocale();
  const isRecovery = path === "forgot-password" || path === "reset-password";
  return (
    <section className="auth-route-intro" aria-label={text(locale, "paymentrader 登入資訊", "paymentrader account access")}>
      <Image src="/branding/paymentrader/paymentrader-option-05-final.png" width={512} height={512} alt="paymentrader" className="auth-route-logo" unoptimized />
      <span className="eyebrow">PAYMENT INTELLIGENCE</span>
      <h1>{path === "forgot-password" ? text(locale, "安全找回你的帳號。", "Recover your account securely.") : path === "reset-password" ? text(locale, "更新密碼，繼續追蹤優惠。", "Update your password and keep tracking offers.") : text(locale, "把你的支付偏好，帶到每一台裝置。", "Take your payment preferences to every device.")}</h1>
      <p>{isRecovery ? text(locale, "使用安全驗證連結設定新密碼；Google 帳號也可透過此流程設定 Email 密碼。", "Use a secure link to set a new password. Google accounts can also set an email password through this flow.") : text(locale, "登入後，收藏活動與偏好平台會自動同步。Google 或 Email 都可以使用。", "After signing in, your saved offers and preferred platforms sync automatically. Use Google or email.")}</p>
    </section>
  );
}
