"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { getAuthClient, getSessionWithTimeout } from "../../lib/auth-client";
import { LocaleToggle } from "../LocaleToggle";
import { text, useLocale } from "../locale";

type AccountUser = { id: string; name?: string | null; email: string };
type StoredPreferences = { favoriteIds: string[]; preferredPlatforms: string[]; notificationsEnabled: boolean; updatedAt: string | null };
type GoogleLinkState = "checking" | "linked" | "not-linked" | "unavailable" | "linking";

const emptyPreferences: StoredPreferences = { favoriteIds: [], preferredPlatforms: [], notificationsEnabled: false, updatedAt: null };
const platformOptions = ["LINE Pay", "街口支付", "悠遊付", "iPASS MONEY", "icash Pay", "Pi 拍錢包", "全盈+PAY", "OPEN錢包", "7-ELEVEN", "台灣 Pay", "全支付", "橘子支付", "歐付寶 O'Pay", "ezPay 簡單付"];

function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function formatUpdatedAt(value: string | null, locale: "zh-TW" | "en") {
  if (!value) return text(locale, "尚無雲端同步紀錄", "No cloud sync recorded");
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return text(locale, "同步時間暫不可用", "Sync time unavailable");
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "zh-TW", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }).format(date);
}

export default function AccountPage() {
  const { locale } = useLocale();
  const [user, setUser] = useState<AccountUser | null>(null);
  const [preferences, setPreferences] = useState<StoredPreferences | null>(null);
  const [isPending, setIsPending] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [preferencesError, setPreferencesError] = useState(false);
  const [platformSaveState, setPlatformSaveState] = useState<"idle" | "saving" | "saved" | "offline">("idle");
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [googleLinkState, setGoogleLinkState] = useState<GoogleLinkState>("checking");
  const [notice, setNotice] = useState("");
  const [browserPermission, setBrowserPermission] = useState<NotificationPermission | "unsupported">("unsupported");

  const loadAccount = useCallback(async () => {
    setIsPending(true);
    setLoadError(false);
    setPreferencesError(false);
    try {
      const { data } = await getSessionWithTimeout();
      const nextUser = data?.user ? { id: data.user.id, name: data.user.name, email: data.user.email } : null;
      setUser(nextUser);
      if (!nextUser) {
        setPreferences(null);
        setGoogleLinkState("not-linked");
        return;
      }

      try {
        const authClient = await getAuthClient();
        const accountsResult = await authClient.listAccounts();
        if (accountsResult.error) throw new Error(accountsResult.error.message);
        setGoogleLinkState(accountsResult.data?.some((account) => account.providerId === "google") ? "linked" : "not-linked");
      } catch {
        setGoogleLinkState("unavailable");
      }

      try {
        const response = await fetch("/api/preferences", { cache: "no-store" });
        if (!response.ok) throw new Error("Preference sync unavailable.");
        const payload = await response.json() as { preferences?: Partial<StoredPreferences> | null };
        const stored = payload.preferences;
        setPreferences(stored ? {
          favoriteIds: stringList(stored.favoriteIds),
          preferredPlatforms: stringList(stored.preferredPlatforms),
          notificationsEnabled: stored.notificationsEnabled === true,
          updatedAt: typeof stored.updatedAt === "string" ? stored.updatedAt : null,
        } : emptyPreferences);
      } catch {
        setPreferencesError(true);
        setPreferences(null);
      }
    } catch {
      setLoadError(true);
    } finally {
      setIsPending(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void loadAccount(); }, 0);
    return () => window.clearTimeout(timer);
  }, [loadAccount]);

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      if ("Notification" in window) setBrowserPermission(Notification.permission);
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const displayName = user?.name?.trim() || user?.email.split("@")[0] || "個人帳號";

  const requestNotifications = async () => {
    if (!("Notification" in window)) {
      setBrowserPermission("unsupported");
      return;
    }
    try {
      setBrowserPermission(await Notification.requestPermission());
    } catch {
      setNotice(text(locale, "無法取得瀏覽器通知權限，請檢查網站的通知設定。", "Could not get notification permission. Check this site's notification settings."));
    }
  };

  const togglePreferredPlatform = async (platform: string) => {
    if (!preferences || preferencesError || platformSaveState === "saving") return;
    const preferredPlatforms = preferences.preferredPlatforms.includes(platform)
      ? preferences.preferredPlatforms.filter((item) => item !== platform)
      : [...preferences.preferredPlatforms, platform];
    const nextPreferences = { ...preferences, preferredPlatforms };
    setPreferences(nextPreferences);
    setPlatformSaveState("saving");
    try {
      window.localStorage.setItem("paymentrader:preferred-platforms", JSON.stringify(preferredPlatforms));
    } catch {
      // Cloud sync can still complete when browser storage is unavailable.
    }
    try {
      const response = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          favoriteIds: preferences.favoriteIds,
          preferredPlatforms,
          notificationsEnabled: preferences.notificationsEnabled,
        }),
      });
      if (!response.ok) throw new Error("Preference sync unavailable.");
      const payload = await response.json() as { updatedAt?: string | null };
      setPreferences((current) => current ? { ...current, updatedAt: payload.updatedAt || current.updatedAt } : current);
      setPreferencesError(false);
      setPlatformSaveState("saved");
    } catch {
      setPlatformSaveState("offline");
    }
  };

  const signOut = async () => {
    setIsSigningOut(true);
    setNotice("");
    try {
      const authClient = await getAuthClient();
      await authClient.signOut();
      window.location.assign("/account");
    } catch {
      setNotice(text(locale, "登出服務暫時沒有回應，請稍後再試。你的收藏不會因此刪除。", "Sign-out is temporarily unavailable. Try again later; your favorites are still saved."));
    } finally {
      setIsSigningOut(false);
    }
  };

  const linkGoogle = async () => {
    setGoogleLinkState("linking");
    setNotice("");
    try {
      const authClient = await getAuthClient();
      const result = await authClient.linkSocial({ provider: "google", callbackURL: "/account" });
      if (result.error) {
        setGoogleLinkState("not-linked");
        const message = result.error.message || text(locale, "Google 帳號連結未完成。", "Google account was not linked.");
        setNotice(/already.*linked|linked.*different|account.*exists/i.test(message)
          ? text(locale, "這個 Google 帳號可能已連到另一個 paymentrader 帳號。請先確認目前登入的 Email 帳號。", "This Google account may already be linked to another paymentrader account. Check which email account is signed in.")
          : text(locale, "Google 帳號連結未完成，請確認 Neon Auth 已啟用 Google，並檢查網站網域與 OAuth 回呼設定。", "Google linking did not finish. Check that Google is enabled in Neon Auth and verify the site domain and OAuth callback settings."));
        return;
      }

      const accountsResult = await authClient.listAccounts();
      if (accountsResult.error) throw new Error(accountsResult.error.message);
      const isLinked = accountsResult.data?.some((account) => account.providerId === "google") || false;
      setGoogleLinkState(isLinked ? "linked" : "not-linked");
      setNotice(isLinked ? text(locale, "Google 已成功連結至這個帳號。", "Google is linked to this account.") : text(locale, "授權流程已返回，但尚未確認 Google 已連結；請重新整理後檢查狀態。", "Authorization returned, but the Google link is not confirmed. Refresh and check the status."));
    } catch {
      setGoogleLinkState("unavailable");
      setNotice(text(locale, "目前無法確認 Google 連結狀態。請重新讀取帳號，並確認 Neon Auth 與 Google OAuth 設定。", "Could not confirm the Google link. Reload the account and check Neon Auth and Google OAuth settings."));
    }
  };

  const notificationLabel = browserPermission === "granted"
    ? text(locale, "此裝置已允許", "Allowed on this device")
    : browserPermission === "denied"
      ? text(locale, "瀏覽器已封鎖", "Blocked by browser")
      : browserPermission === "unsupported"
        ? text(locale, "瀏覽器不支援", "Not supported")
        : text(locale, "尚未啟用", "Not enabled");

  return (
    <main className="account-page">
      <div className="account-shell">
        <header className="account-header">
          <Link className="account-brand" href="/" aria-label={text(locale, "回到 paymentrader 活動總覽", "Return to paymentrader offers")}>
            <Image src="/branding/paymentrader/paymentrader-option-05-final.png" width={32} height={32} alt="" unoptimized />
            <span>paymentrader</span>
          </Link>
          <LocaleToggle />
          <Link className="account-home-link" href="/">{text(locale, "回活動總覽", "Back to offers")}</Link>
        </header>

        {isPending ? (
          <section className="account-gate" aria-live="polite">
            <span className="eyebrow">PERSONAL SPACE</span>
            <h1>{text(locale, "正在載入個人專區", "Loading your account")}</h1>
            <p>{text(locale, "正在確認帳號與偏好同步狀態。", "Checking your account and preference sync status.")}</p>
            <Link className="account-back-link" href="/">{text(locale, "返回活動總覽", "Back to offers")}</Link>
          </section>
        ) : loadError ? (
          <section className="account-gate" aria-live="polite">
            <span className="eyebrow">ACCOUNT CONNECTION</span>
            <h1>{text(locale, "暫時無法讀取帳號", "Account unavailable")}</h1>
            <p>{text(locale, "登入服務沒有回應。你可以重新讀取，或先返回活動頁；不會因此刪除本機收藏。", "The sign-in service did not respond. Reload or return to offers; your device-saved favorites will remain.")}</p>
            <div className="account-actions">
              <button type="button" className="account-primary-action" onClick={() => void loadAccount()}>{text(locale, "重新讀取", "Reload")}</button>
              <Link className="account-secondary-action" href="/auth/sign-in?callbackURL=%2Faccount">{text(locale, "重新登入", "Sign in again")}</Link>
            </div>
          </section>
        ) : !user ? (
          <>
            <section className="account-gate account-welcome">
              <span className="eyebrow">PERSONAL SPACE</span>
              <h1>{text(locale, "你的支付優惠專區", "Your payment offers")}</h1>
              <p>{text(locale, "集中管理活動收藏、常用支付平台、瀏覽器提醒與跨裝置同步狀態。", "Manage saved offers, preferred platforms, browser alerts, and cross-device sync in one place.")}</p>
              <div className="account-preview-grid">
                <article><strong>{text(locale, "收藏活動", "Saved offers")}</strong><span>{text(locale, "把重要優惠集中追蹤", "Keep important offers together")}</span></article>
                <article><strong>{text(locale, "平台偏好", "Platform preferences")}</strong><span>{text(locale, "優先查看常用支付方式", "Prioritize your usual payment methods")}</span></article>
                <article><strong>{text(locale, "同步狀態", "Sync status")}</strong><span>{text(locale, "登入後延續個人設定", "Keep preferences after signing in")}</span></article>
              </div>
              <div className="account-actions">
                <Link className="account-primary-action" href="/auth/sign-in?callbackURL=%2Faccount">{text(locale, "Google 或 Email 登入", "Sign in with Google or email")}</Link>
                <Link className="account-secondary-action" href="/">{text(locale, "先逛活動", "Browse offers")}</Link>
              </div>
            </section>
          </>
        ) : (
          <div className="account-dashboard">
            <div className="account-heading">
              <span className="eyebrow">PERSONAL SPACE</span>
              <h1>{text(locale, "個人使用專區", "Account")}</h1>
              <p>{text(locale, "收藏、常用平台與裝置提醒，都在這裡快速查看。", "Review saved offers, preferred platforms, and device alerts.")}</p>
            </div>

            <section className="account-profile" aria-label={text(locale, "帳號資料", "Account details")}>
              <span className="account-avatar" aria-hidden="true">{displayName.slice(0, 1).toUpperCase()}</span>
              <div className="account-profile-copy">
                <span className="account-status-label"><span className="status-light" />{text(locale, "帳號已連線", "Account connected")}</span>
                <h2>{displayName}</h2>
                <p>{user.email}</p>
              </div>
              <span className="account-sync-summary">{preferencesError ? text(locale, "同步暫不可用", "Sync unavailable") : preferences?.updatedAt ? text(locale, `最近同步 ${formatUpdatedAt(preferences.updatedAt, locale)}`, `Last synced ${formatUpdatedAt(preferences.updatedAt, locale)}`) : text(locale, "偏好尚未同步", "Preferences not synced")}</span>
            </section>

            <section className="account-metrics" aria-label={text(locale, "個人設定摘要", "Account summary")}>
              <Link className="account-metric" href="/#favorites"><span>{text(locale, "收藏活動", "Saved offers")}</span><strong>{preferences?.favoriteIds.length ?? 0}</strong><small>{text(locale, "查看我的最愛", "View favorites")}</small></Link>
              <Link className="account-metric" href="#account-platform-preferences"><span>{text(locale, "常用平台", "Preferred platforms")}</span><strong>{preferences?.preferredPlatforms.length ?? 0}</strong><small>{text(locale, "編輯個人偏好", "Edit preferences")}</small></Link>
              <div className="account-metric"><span>{text(locale, "瀏覽器提醒", "Browser alerts")}</span><strong className="account-metric-status">{notificationLabel}</strong><small>{text(locale, "僅適用此裝置", "This device only")}</small></div>
            </section>

            <div className="account-content-grid">
              <section className="account-section" aria-labelledby="account-favorites-title">
                <div className="account-section-heading">
                  <div><span className="eyebrow">WATCHLIST</span><h2 id="account-favorites-title">{text(locale, "我的收藏", "Favorites")}</h2></div>
                  <Link href="/#favorites">{text(locale, "全部收藏", "All favorites")}</Link>
                </div>
                <div className="account-favorites-overview">
                  <strong>{preferences?.favoriteIds.length ?? 0}</strong>
                  <p>{preferences?.favoriteIds.length ? text(locale, "筆活動已收藏在你的帳號中。", "offers are saved to your account.") : text(locale, "目前還沒有收藏活動，回到活動清單點選愛心即可加入。", "No offers saved yet. Return to the offer list and select a heart to add one.")}</p>
                  <Link className="account-secondary-action" href="/#favorites">{text(locale, "前往我的最愛", "Go to favorites")}</Link>
                </div>
              </section>

              <section className="account-section" id="account-platform-preferences" aria-labelledby="account-preferences-title">
                <div className="account-section-heading">
                  <div><span className="eyebrow">YOUR PREFERENCES</span><h2 id="account-preferences-title">{text(locale, "常用平台", "Preferred platforms")}</h2></div>
                  <span className="account-save-state" aria-live="polite">{platformSaveState === "saving" ? text(locale, "同步中…", "Syncing…") : platformSaveState === "saved" ? text(locale, "已同步", "Synced") : platformSaveState === "offline" ? text(locale, "已保存在本機", "Saved on this device") : text(locale, "點選切換", "Select to toggle")}</span>
                </div>
                <div className="account-platform-list" aria-label={text(locale, "選擇常用支付平台", "Choose preferred payment platforms")}>
                  {platformOptions.map((platform) => {
                    const selected = preferences?.preferredPlatforms.includes(platform) || false;
                    return <button type="button" key={platform} className={selected ? "is-selected" : ""} aria-pressed={selected} disabled={preferencesError || platformSaveState === "saving"} onClick={() => void togglePreferredPlatform(platform)}>{platform}</button>;
                  })}
                </div>
                <p className="account-empty-note">{text(locale, "已選平台會優先出現在活動清單。", "Selected platforms appear first in your offer list.")}{preferencesError ? text(locale, "雲端資料暫時無法讀取，先重新同步再調整可避免覆蓋收藏。", " Cloud preferences are unavailable. Sync again before making changes to avoid overwriting saved data.") : text(locale, "設定會同步到你的帳號，並保存在本機。", " Preferences sync to your account and are saved on this device.")}</p>
                <div className="account-notification-row">
                  <div><strong>{text(locale, "本裝置活動提醒", "Offer alerts on this device")}</strong><small>{text(locale, "瀏覽器權限需在每台裝置分別設定。", "Set browser permission separately on each device.")}</small></div>
                  <button type="button" className="account-secondary-action" onClick={() => void requestNotifications()} disabled={browserPermission === "granted" || browserPermission === "denied" || browserPermission === "unsupported"}>
                    {browserPermission === "granted" ? text(locale, "已允許", "Allowed") : browserPermission === "denied" ? text(locale, "查看瀏覽器設定", "Check browser settings") : browserPermission === "unsupported" ? text(locale, "不支援", "Unavailable") : text(locale, "開啟提醒", "Turn on alerts")}
                  </button>
                </div>
              </section>
            </div>

            <section className="account-security-row" aria-label={text(locale, "帳號管理", "Account management")}>
              <div>
                <strong>{text(locale, "帳號與安全", "Account & security")}</strong>
                <span>{text(locale, "登出不會清除本機儲存的活動收藏。", "Signing out does not remove favorites saved on this device.")}</span>
                <span className={`account-google-status is-${googleLinkState}`} role="status">
                  <span className="status-light" />
                  {googleLinkState === "checking" ? text(locale, "正在確認 Google 連結狀態", "Checking Google link") : googleLinkState === "linked" ? text(locale, "Google 已連結", "Google linked") : googleLinkState === "linking" ? text(locale, "正在連結 Google…", "Linking Google…") : googleLinkState === "unavailable" ? text(locale, "Google 連結狀態暫不可用", "Google link status unavailable") : text(locale, "Google 尚未連結", "Google not linked")}
                </span>
              </div>
              <div className="account-security-actions">
                {googleLinkState === "linked" ? <span className="account-google-connected">{text(locale, "已連結", "Linked")}</span> : <button type="button" className="account-secondary-action" onClick={() => void linkGoogle()} disabled={googleLinkState === "checking" || googleLinkState === "linking"}>{googleLinkState === "linking" ? text(locale, "連結中…", "Linking…") : text(locale, "連結 Google", "Link Google")}</button>}
                <button type="button" className="account-secondary-action" onClick={() => void signOut()} disabled={isSigningOut}>{isSigningOut ? text(locale, "正在登出…", "Signing out…") : text(locale, "登出", "Sign out")}</button>
              </div>
            </section>
            {preferencesError ? <p className="account-inline-notice" role="status">{text(locale, "雲端偏好暫時無法讀取，", "Cloud preferences are unavailable. ")}<button type="button" onClick={() => void loadAccount()}>{text(locale, "重新同步", "Sync again")}</button></p> : null}
            {notice ? <p className="account-inline-notice" role="status">{notice}</p> : null}
          </div>
        )}
      </div>
    </main>
  );
}
