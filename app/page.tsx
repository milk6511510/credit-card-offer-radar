"use client";

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import bundledCampaignData from "../public/data/campaigns.json";
import { getSessionWithTimeout } from "../lib/auth-client";
import { LocaleToggle } from "./LocaleToggle";
import { text, useLocale } from "./locale";
import { MobileBottomNavigation } from "./MobileBottomNavigation";

type Audience = "new-user" | "existing-user" | "mixed" | "not-stated";

type Campaign = {
  title: string;
  category: string;
  stores: string[];
  paymentMethods?: string[];
  audience?: Audience;
  rate: number;
  cap: number;
  status: string;
  rewardLabel?: string;
  startsAt?: string;
  endsAt?: string;
  sourceUrl?: string;
  officialId?: string;
  image?: string;
  rawText?: string;
  publishedAt?: string;
  officialOrder?: number;
};

type PaymentSource = {
  name: string;
  logo: string;
  color: string;
  focus: string;
  freshness: string;
  campaigns: Campaign[];
};

type PlatformSegment = "daily" | "merchant" | "cross-network";

type PlatformInfo = {
  name: string;
  logo?: string;
  color: string;
  focus: string;
  segment?: PlatformSegment;
  officialSite: string;
  sourceUrl?: string;
  checkedAt?: string;
};

type HistoryConfidence = "exact" | "date-only" | "month-only";

type HistoryRecord = {
  id: string;
  platform: string;
  month: string;
  campaignTitle: string;
  merchant?: string;
  bank?: string;
  rewardLabel: string;
  rate?: number;
  cap?: number;
  exhaustedAt?: string;
  exhaustedDate?: string;
  exhaustedTime?: string;
  exhaustionType: "quota-full" | "ended" | "early-ended";
  confidence: HistoryConfidence;
  evidence: string;
  sourceUrl: string;
  source: "official" | "app-report";
};

type HistoryTrackGroup = {
  key: string;
  platform: string;
  merchant: string;
  campaignTitle: string;
  rewardLabel: string;
  records: HistoryRecord[];
};

type CampaignData = {
  updatedAt: string;
  source?: {
    name: string;
    url: string;
    officialSite: string;
    counts: Record<string, number>;
  };
  sources?: Array<{
    name: string;
    url: string;
    officialSite: string;
    status?: string;
    checkedAt?: string;
  }>;
  platforms?: PlatformInfo[];
  payments: PaymentSource[];
  history?: HistoryRecord[];
};

type Offer = Campaign & {
  payment: PaymentSource;
};

type AppView = "latest" | "favorites" | "history";
type ActivityViewMode = "scan" | "detail";

type IconName =
  | "search"
  | "grid"
  | "spark"
  | "layers"
  | "database"
  | "external"
  | "clock"
  | "wallet"
  | "user"
  | "info"
  | "check"
  | "heart"
  | "bell"
  | "timeline"
  | "calendar"
  | "sliders"
  | "arrow-right"
  | "chevron-down"
  | "x";

const fallbackData: CampaignData = bundledCampaignData as CampaignData;
const FAVORITES_STORAGE_KEY = "paymentrader:favorites";
const LEGACY_FAVORITES_STORAGE_KEY = "reward-radar:favorites";
const PREFERRED_PLATFORMS_STORAGE_KEY = "paymentrader:preferred-platforms";
const LAST_SYNC_STORAGE_KEY = "paymentrader:last-sync";
const INITIAL_VISIBLE_OFFERS = 24;
type NotificationStatus = NotificationPermission | "unsupported";
type AccountSyncStatus = "idle" | "syncing" | "synced" | "offline";
type AccountUser = { id: string; name?: string | null; email: string };

const paymentLogos: Record<string, string> = {
  "LINE Pay": "/logos/line-pay.svg",
  "icash Pay": "/logos/icash-pay.png",
  "街口支付": "/logos/jkos-pay.png",
  "台灣 Pay": "/logos/taiwan-pay.png",
  "iPASS MONEY": "/logos/ipass-money.png",
  "Pi 拍錢包": "/logos/pi-wallet.svg",
  "悠遊付": "/logos/easywallet.png",
  "全支付": "/logos/pxpay.png",
  "全盈+PAY": "/logos/pluspay.png",
  "OPEN錢包": "/logos/open-wallet.png",
  "橘子支付": "/logos/gama-pay.png",
  "歐付寶 O'Pay": "/logos/opay-icon.png",
  "ezPay 簡單付": "/logos/ezpay.png",
  "7-ELEVEN": "/logos/7-eleven.png",
};

const platformColors: Record<string, string> = {
  "LINE Pay": "#00c300",
  "icash Pay": "#e95e22",
  "街口支付": "#eb6a2a",
  "台灣 Pay": "#b22637",
  "iPASS MONEY": "#00a6d6",
  "Pi 拍錢包": "#ed6b31",
  "悠遊付": "#007c70",
  "全支付": "#5f49a6",
  "全盈+PAY": "#ef7d32",
  "OPEN錢包": "#ef5a24",
  "橘子支付": "#f58220",
  "歐付寶 O'Pay": "#1388c9",
  "ezPay 簡單付": "#1877b9",
  "7-ELEVEN": "#00a651",
};

const platformSegmentMeta: Record<PlatformSegment, { label: string; labelEn: string; description: string; descriptionEn: string }> = {
  daily: {
    label: "日常支付與交通",
    labelEn: "Everyday & transit",
    description: "通勤、餐飲、繳費與日常消費最常遇到的支付工具。",
    descriptionEn: "Payment tools for commuting, dining, bills, and everyday purchases.",
  },
  merchant: {
    label: "通路與電商錢包",
    labelEn: "Retail & e-commerce",
    description: "電商、便利商店與指定品牌的高額回饋集中在這裡。",
    descriptionEn: "Higher rewards at e-commerce sites, convenience stores, and selected brands.",
  },
  "cross-network": {
    label: "銀行／跨通路支付",
    labelEn: "Bank & cross-merchant",
    description: "銀行合作、TWQR 與跨店家支付活動，條件通常依通路而定。",
    descriptionEn: "Bank partnerships, TWQR, and multi-merchant offers with merchant-specific terms.",
  },
};

const platformSegmentByName: Record<string, PlatformSegment> = {
  "LINE Pay": "daily",
  "街口支付": "daily",
  "悠遊付": "daily",
  "iPASS MONEY": "daily",
  "icash Pay": "daily",
  "Pi 拍錢包": "merchant",
  "全盈+PAY": "merchant",
  "全支付": "merchant",
  "OPEN錢包": "merchant",
  "台灣 Pay": "cross-network",
  "橘子支付": "cross-network",
  "歐付寶 O'Pay": "cross-network",
  "ezPay 簡單付": "cross-network",
  "7-ELEVEN": "merchant",
};

const platformSegmentOrder: PlatformSegment[] = ["daily", "merchant", "cross-network"];

const categoryLabelsEn: Record<string, string> = {
  "一般回饋": "General rewards",
  "交通／旅遊回饋": "Transit & travel",
  "新戶優惠": "New customer offers",
  "超商回饋": "Convenience store rewards",
  "金融／綁卡回饋": "Bank & card-linking rewards",
  "餐飲回饋": "Dining rewards",
  "加油回饋": "Fuel rewards",
  "購物回饋": "Shopping rewards",
  "最新資訊": "Latest updates",
  "會員回饋": "Member rewards",
  "生活服務": "Everyday services",
  "金融回饋": "Banking rewards",
  "交通活動": "Transit offers",
  "iPASS MONEY 活動": "iPASS MONEY offers",
  "指定通路": "Selected merchants",
  "便利生活": "Everyday convenience",
  "OPEN錢包回饋": "OPEN Wallet rewards",
  "主題活動": "Featured offers",
  "精選美味": "Featured dining",
  "嚴選商品": "Selected products",
  "icash Pay／icash 回饋": "icash Pay / icash rewards",
  "7-ELEVEN 支付回饋": "7-ELEVEN payment rewards",
  "Pi 拍錢包回饋": "Pi Wallet rewards",
  "街口支付回饋": "JKOPay rewards",
};

function categoryLabel(category: string, locale: "zh-TW" | "en") {
  return locale === "en" ? categoryLabelsEn[category] || category : category;
}

function offerStatusLabel(status: string, locale: "zh-TW" | "en") {
  if (locale !== "en") return status;
  return status
    .replace(/^活動期間\s*/, "Offer period ")
    .replace(/；官方總覽頁/g, "; official overview")
    .replace(/；官方發布\s*(\d{4})年(\d{1,2})月(\d{1,2})日(\d{2}:\d{2})/g, "; published $1-$2-$3 at $4")
    .replace(/；官方發布\s*(\d{4})年(\d{1,2})月(\d{1,2})日/g, "; published $1-$2-$3")
    .replace(/；/g, "; ");
}

const audienceMeta: Record<Audience, { label: string; description: string; className: string }> = {
  "new-user": {
    label: "新戶條件",
    description: "官方文字提到新戶、新客或首次使用",
    className: "border-[#2f8a64]/20 bg-[#e8f6ed] text-[#276d50]",
  },
  "existing-user": {
    label: "既有用戶",
    description: "官方文字提到既有持有、續卡或原卡友",
    className: "border-[#3b82a0]/20 bg-[#e9f2fb] text-[#2b6088]",
  },
  mixed: {
    label: "條件分流",
    description: "官方文字同時提到不同使用者條件",
    className: "border-[#b9822b]/25 bg-[#fff3df] text-[#8b6122]",
  },
  "not-stated": {
    label: "官方未標示",
    description: "活動頁未明確寫新戶或既有用戶條件",
    className: "border-[#d5dfdc] bg-[#f3f6f5] text-[#66736f]",
  },
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "search":
      return <svg {...common}><circle cx="11" cy="11" r="6.7" /><path d="m16 16 4.2 4.2" /></svg>;
    case "grid":
      return <svg {...common}><rect x="4" y="4" width="6" height="6" rx="1.2" /><rect x="14" y="4" width="6" height="6" rx="1.2" /><rect x="4" y="14" width="6" height="6" rx="1.2" /><rect x="14" y="14" width="6" height="6" rx="1.2" /></svg>;
    case "spark":
      return <svg {...common}><path d="m12 3 1.5 5.5L19 10l-5.5 1.5L12 17l-1.5-5.5L5 10l5.5-1.5L12 3Z" /><path d="m19 16 .7 2.3L22 19l-2.3.7L19 22l-.7-2.3L16 19l2.3-.7L19 16Z" /></svg>;
    case "layers":
      return <svg {...common}><path d="m12 4 8 4-8 4-8-4 8-4Z" /><path d="m4 12 8 4 8-4" /><path d="m4 16 8 4 8-4" /></svg>;
    case "database":
      return <svg {...common}><ellipse cx="12" cy="5.5" rx="7" ry="3" /><path d="M5 5.5v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /><path d="M5 11.5v6c0 1.7 3.1 3 7 3s7-1.3 7-3v-6" /></svg>;
    case "external":
      return <svg {...common}><path d="M14 5h5v5" /><path d="m19 5-8 8" /><path d="M19 13v4a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h4" /></svg>;
    case "clock":
      return <svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 7v5l3.3 2" /></svg>;
    case "wallet":
      return <svg {...common}><path d="M4 7.5A2.5 2.5 0 0 1 6.5 5H19a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H6.5A2.5 2.5 0 0 1 4 16.5v-9Z" /><path d="M4 8h14.5a1.5 1.5 0 0 1 0 3H16" /><circle cx="16.8" cy="9.5" r=".5" fill="currentColor" /></svg>;
    case "user":
      return <svg {...common}><circle cx="12" cy="8" r="3.2" /><path d="M5.5 20c.8-3.2 3-5 6.5-5s5.7 1.8 6.5 5" /></svg>;
    case "info":
      return <svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 10.5v5" /><path d="M12 7.5h.01" /></svg>;
    case "check":
      return <svg {...common}><path d="m5 12.5 4.2 4.2L19 7" /></svg>;
    case "heart":
      return <svg {...common}><path d="M20.8 8.9c0 5.2-8.8 10.4-8.8 10.4S3.2 14.1 3.2 8.9A4.7 4.7 0 0 1 12 6.2a4.7 4.7 0 0 1 8.8 2.7Z" /></svg>;
    case "bell":
      return <svg {...common}><path d="M18 9a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9" /><path d="M10 21h4" /></svg>;
    case "timeline":
      return <svg {...common}><path d="M5 5v14" /><path d="M19 5v14" /><path d="M5 8h14" /><path d="M5 16h14" /><circle cx="5" cy="5" r="1.5" fill="currentColor" stroke="none" /><circle cx="19" cy="19" r="1.5" fill="currentColor" stroke="none" /><circle cx="19" cy="5" r="1.5" fill="currentColor" stroke="none" /><circle cx="5" cy="19" r="1.5" fill="currentColor" stroke="none" /></svg>;
    case "calendar":
      return <svg {...common}><rect x="4" y="5.5" width="16" height="14" rx="2" /><path d="M8 3.5v4M16 3.5v4M4 10h16" /><path d="M8 14h.01M12 14h.01M16 14h.01M8 17h.01M12 17h.01" /></svg>;
    case "sliders":
      return <svg {...common}><path d="M4 6h16" /><path d="M4 12h16" /><path d="M4 18h16" /><circle cx="9" cy="6" r="2" fill="currentColor" stroke="none" /><circle cx="15" cy="12" r="2" fill="currentColor" stroke="none" /><circle cx="8" cy="18" r="2" fill="currentColor" stroke="none" /></svg>;
    case "arrow-right":
      return <svg {...common}><path d="M5 12h13" /><path d="m13 6 6 6-6 6" /></svg>;
    case "chevron-down":
      return <svg {...common}><path d="m6 9 6 6 6-6" /></svg>;
    case "x":
      return <svg {...common}><path d="m6 6 12 12" /><path d="m18 6-12 12" /></svg>;
  }
}

function BrandMark({ name, logo, color = "#ffffff" }: { name: string; logo?: string; color?: string }) {
  return (
    <span className="brand-mark" style={{ "--brand-color": color } as React.CSSProperties}>
      {logo ? <Image src={logo} width={28} height={28} alt={`${name} logo`} unoptimized /> : <span className="brand-initial" aria-hidden="true">{brandInitial(name)}</span>}
    </span>
  );
}

function brandInitial(name: string) {
  const initials: Record<string, string> = {
    "LINE Pay": "LINE",
    "街口支付": "街口",
    "悠遊付": "悠遊",
    "全支付": "全付",
    "全盈+PAY": "+PAY",
    "OPEN錢包": "OPEN",
    "橘子支付": "橘子",
    "歐付寶 O'Pay": "O",
    "ezPay 簡單付": "ez",
  };
  return initials[name] || name.slice(0, 2);
}

function paymentDisplayName(name: string) {
  return name.replace(/\s*官方活動$/, "").trim();
}

function getOfferId(offer: Offer) {
  return [paymentDisplayName(offer.payment.name), offer.officialId || offer.sourceUrl || offer.title].join("::");
}

function getLegacyOfferIdPrefix(offer: Offer) {
  return `${paymentDisplayName(offer.payment.name)}::${offer.officialId || offer.sourceUrl || offer.title}::`;
}

function isOfferFavorite(offer: Offer, favoriteIds: string[]) {
  const stableId = getOfferId(offer);
  const legacyPrefix = getLegacyOfferIdPrefix(offer);
  return favoriteIds.some((favoriteId) => favoriteId === stableId || favoriteId.startsWith(legacyPrefix));
}

function belongsToPlatform(offer: Offer, platformName: string) {
  return paymentDisplayName(offer.payment.name) === platformName;
}

function getAudience(offer: Campaign): Audience {
  if (offer.audience) return offer.audience;
  const text = `${offer.title} ${offer.rawText || ""}`;
  const newUser = /新戶|新客|新會員|新申辦|首次|首刷|首筆|新卡友/i.test(text);
  const existingUser = /既有|原卡友|持卡人|續卡|老客|已持有/i.test(text);
  if (newUser && existingUser) return "mixed";
  if (newUser) return "new-user";
  if (existingUser) return "existing-user";
  return "not-stated";
}

function getPaymentMethods(offer: Campaign) {
  if (offer.paymentMethods?.length) return offer.paymentMethods;
  const text = `${offer.title} ${offer.rawText || ""}`;
  const patterns: Array<[string, RegExp]> = [
    ["LINE Pay", /line\s*pay/i],
    ["icash Pay", /icash\s*pay/i],
    ["街口支付", /街口(?:支付)?/i],
    ["台灣 Pay", /台灣\s*pay/i],
    ["iPASS MONEY", /iPASS\s*MONEY|一卡通\s*MONEY/i],
    ["Pi 拍錢包", /pi\s*拍錢包|拍錢包/i],
    ["悠遊付", /悠遊付|easywallet/i],
    ["全支付", /全支付|pxpay/i],
    ["全盈+PAY", /全盈\s*\+?\s*pay|pluspay/i],
    ["橘子支付", /橘子支付|gamapay/i],
    ["歐付寶 O'Pay", /歐付寶|o['’]?pay|opay/i],
    ["ezPay 簡單付", /ezpay|簡單付/i],
    ["7-ELEVEN", /7[-\s]?eleven|統一超商/i],
    ["Apple Pay", /apple\s*pay/i],
    ["Google Pay", /google\s*pay/i],
    ["OPEN錢包", /open\s*錢包/i],
  ];
  return patterns.filter(([, pattern]) => pattern.test(text)).map(([label]) => label);
}

function formatUpdatedAt(value: string, locale: "zh-TW" | "en" = "zh-TW") {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return text(locale, "尚未取得", "Not available");
  return date.toLocaleString(locale === "en" ? "en-US" : "zh-TW", {
    hour12: false,
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatHistoryMonth(value: string, locale: "zh-TW" | "en" = "zh-TW") {
  const [year, month] = String(value || "").split("-");
  return year && month ? [year, month].join("/") : text(locale, "月份未標示", "Month not listed");
}

function formatHistoryDate(record: HistoryRecord, locale: "zh-TW" | "en" = "zh-TW") {
  if (record.confidence === "month-only") return formatHistoryMonth(record.month, locale) + text(locale, " 已額滿", " sold out");
  if (!record.exhaustedDate) return text(locale, "尚未記錄", "Not recorded");
  const date = record.exhaustedDate.replaceAll("-", "/");
  return record.exhaustedTime ? date + " " + record.exhaustedTime : date + text(locale, "（時間未公布）", " (time not published)");
}

function formatHistoryTrackDate(record: HistoryRecord, locale: "zh-TW" | "en" = "zh-TW") {
  return record.exhaustedDate ? record.exhaustedDate.replaceAll("-", "/") : formatHistoryMonth(record.month, locale);
}

function historyRecordSortValue(record: HistoryRecord) {
  return `${record.exhaustedDate || record.month} ${record.exhaustedTime || ""}`;
}

function taiwanDateKey() {
  const parts = new Intl.DateTimeFormat("zh-TW", { timeZone: "Asia/Taipei", year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function hasNotExpired(offer: Campaign) {
  const endDate = String(offer.endsAt || "").replace(/\D/g, "").slice(0, 8);
  if (!/^\d{8}$/.test(endDate)) return true;
  return endDate >= taiwanDateKey().replaceAll("-", "");
}

function isObservedHistoryRecord(record: HistoryRecord) {
  return !record.exhaustedDate || record.exhaustedDate <= taiwanDateKey();
}

function normalizeHistoryCampaignTitle(record: HistoryRecord) {
  return record.campaignTitle.replace(/綁\s*[^｜|]+銀行\s*[｜|]/, "綁多家銀行｜");
}

function historyConfidenceLabel(record: HistoryRecord, locale: "zh-TW" | "en" = "zh-TW") {
  if (record.source === "app-report") return text(locale, "APP 顯示，官方未公布時間", "Reported in app; official time not published");
  const { confidence } = record;
  if (confidence === "exact") return text(locale, "官方公告到時間", "Official time published");
  if (confidence === "date-only") return text(locale, "官方公告到日期", "Official date published");
  return text(locale, "官方只公布月份", "Only the month is published");
}

function rewardLabel(offer: Campaign, locale: "zh-TW" | "en" = "zh-TW") {
  if (offer.rewardLabel) return offer.rewardLabel;
  if (offer.rate > 0 && offer.cap > 0) return locale === "en" ? "Up to " + Math.round(offer.rate * 100) + "% / cap " + offer.cap.toLocaleString("en-US") + " TWD or points" : "最高 " + Math.round(offer.rate * 100) + "%／上限 " + offer.cap.toLocaleString("zh-TW") + " 元／點";
  if (offer.rate > 0) return locale === "en" ? "Up to " + Math.round(offer.rate * 100) + "% back" : "最高 " + Math.round(offer.rate * 100) + "% 回饋";
  if (offer.cap > 0) return locale === "en" ? "Up to " + offer.cap.toLocaleString("en-US") + " TWD or points" : "最高 " + offer.cap.toLocaleString("zh-TW") + " 元／點";
  return text(locale, "條件型回饋", "Offer with conditions");
}

function getActivityHighlights(offer: Campaign, locale: "zh-TW" | "en" = "zh-TW") {
  const normalizedTitle = offer.title.replace(/[。！？；;，,：:\s]+$/g, "");
  const fragments = (offer.rawText || "")
    .split(/(?<=[。！？；])|\n+/)
    .map((fragment) => fragment.replace(/\s+/g, " ").trim())
    .map((fragment) => fragment.replace(/^(?:活動方式|活動說明|優惠內容|回饋方式)\s*[:：]?\s*/i, "").trim())
    .filter((fragment) => fragment.length >= 8 && fragment.length <= 220)
    .filter((fragment) => !/^(?:活動期間|活動時間|詳細活動辦法|注意事項|不適用|排除|商品排除)/i.test(fragment))
    .filter((fragment) => fragment.replace(/[。！？；;，,：:\s]+$/g, "") !== normalizedTitle);

  const usefulFragments = fragments
    .filter((fragment) => /滿\s*[\d,]+|\d+\s*%|回饋|贈|送|折|券|每月|每筆|週[一二三四五六日]|前\s*\d+|綁定|登錄|首筆|首次|指定/i.test(fragment))
    .map((fragment, index) => {
      const score =
        (/(?:單筆|單次|每筆)?\s*滿\s*[\d,]+\s*(?:元|點)?/i.test(fragment) ? 6 : 0) +
        (/(?:\d+(?:\.\d+)?\s*%|回饋)/i.test(fragment) ? 4 : 0) +
        (/(?:每月|每筆|週[一二三四五六日]|前\s*\d+)/i.test(fragment) ? 3 : 0) +
        (/(?:上限|送完|額滿|綁定|登錄|首筆|首次|新戶|新客|指定)/i.test(fragment) ? 2 : 0) +
        (/(?:回饋|贈|送|折|券)/i.test(fragment) ? 2 : 0) -
        (/(?:客服|系統|不得|保留|資格認定|詳細活動辦法)/i.test(fragment) ? 3 : 0);
      return { fragment, index, score };
    })
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(({ fragment }) => fragment.replace(/^[，,；;：:\s]+|[，,；;：:\s]+$/g, ""));

  const unique = Array.from(new Set(usefulFragments));
  if (unique.length) return unique.slice(0, 2).map((fragment) => (fragment.length > 108 ? `${fragment.slice(0, 108)}…` : fragment));
  return [locale === "en" ? rewardLabel(offer, locale) + ". See the official offer page for full terms." : rewardLabel(offer, locale) + "；詳細條件請見官方活動頁"];
}

function compareOffers(a: Campaign, b: Campaign) {
  return (b.rate || 0) - (a.rate || 0) || (b.cap || 0) - (a.cap || 0) || a.title.localeCompare(b.title, "zh-Hant");
}

function compareLatestOffers(a: Campaign, b: Campaign) {
  const aOrder = Number.isFinite(a.officialOrder) ? a.officialOrder! : Number.POSITIVE_INFINITY;
  const bOrder = Number.isFinite(b.officialOrder) ? b.officialOrder! : Number.POSITIVE_INFINITY;
  return aOrder - bOrder || String(b.publishedAt || "").localeCompare(String(a.publishedAt || "")) || a.title.localeCompare(b.title, "zh-Hant");
}

function CategoryScroller({
  categories,
  activeCategory,
  categoryCounts,
  onSelect,
}: {
  categories: string[];
  activeCategory: string;
  categoryCounts: Record<string, number>;
  onSelect: (category: string) => void;
}) {
  const { locale } = useLocale();
  const allCategory = categories[0] === "全部" ? categories[0] : "全部";
  const scrollCategories = categories.filter((category) => category !== allCategory);
  const tabsRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{ startX: number; startScrollLeft: number; moved: boolean } | null>(null);
  const suppressClickRef = useRef(false);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const categoryKey = categories.join("|");

  const updateScrollState = () => {
    const element = tabsRef.current;
    if (!element) return;
    setCanScrollLeft(element.scrollLeft > 4);
    setCanScrollRight(element.scrollLeft + element.clientWidth < element.scrollWidth - 4);
  };

  useLayoutEffect(() => {
    updateScrollState();
    const element = tabsRef.current;
    if (!element) return;
    const refreshFrames = [requestAnimationFrame(updateScrollState), requestAnimationFrame(() => requestAnimationFrame(updateScrollState))];
    const resizeObserver = new ResizeObserver(updateScrollState);
    resizeObserver.observe(element);
    element.addEventListener("scroll", updateScrollState, { passive: true });
    window.addEventListener("resize", updateScrollState);
    document.fonts?.ready.then(updateScrollState);
    return () => {
      refreshFrames.forEach((frame) => cancelAnimationFrame(frame));
      resizeObserver.disconnect();
      element.removeEventListener("scroll", updateScrollState);
      window.removeEventListener("resize", updateScrollState);
    };
  }, [categories.length, categoryKey]);

  const moveTabs = (direction: number) => {
    tabsRef.current?.scrollBy({ left: direction * Math.max(180, tabsRef.current.clientWidth * 0.7), behavior: "smooth" });
  };

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest("button")) return;
    dragRef.current = { startX: event.clientX, startScrollLeft: event.currentTarget.scrollLeft, moved: false };
    suppressClickRef.current = false;
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const continueDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const distance = event.clientX - drag.startX;
    if (Math.abs(distance) > 5) {
      drag.moved = true;
      setIsDragging(true);
    }
    if (drag.moved) event.currentTarget.scrollLeft = drag.startScrollLeft - distance;
  };

  const finishDrag = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
    suppressClickRef.current = drag.moved;
    dragRef.current = null;
    setIsDragging(false);
  };

  return (
    <div className="category-strip">
      <button
        type="button"
        className={`category-all-button ${activeCategory === allCategory ? "selected" : ""}`}
        onClick={() => onSelect(allCategory)}
        aria-pressed={activeCategory === allCategory}
      >
        <span>{text(locale, "全部活動", "All offers")}</span>
        <small>{categoryCounts[allCategory] || 0}</small>
      </button>
      <button type="button" className="category-scroll-control is-backward" onClick={() => moveTabs(-1)} disabled={!canScrollLeft} aria-label={text(locale, "向左滑動活動分類", "Scroll offer categories left")} title={text(locale, "向左滑動活動分類", "Scroll offer categories left")}>
        <Icon name="arrow-right" size={14} />
      </button>
      <div
        ref={tabsRef}
        className={`category-tabs${isDragging ? " is-dragging" : ""}`}
        role="tablist"
        aria-label={text(locale, "活動分類", "Offer categories")}
        onPointerDown={beginDrag}
        onPointerMove={continueDrag}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
      >
        {scrollCategories.map((category) => (
          <button
            type="button"
            key={category}
            className={activeCategory === category ? "selected" : ""}
            onClick={() => {
              if (suppressClickRef.current) {
                suppressClickRef.current = false;
                return;
              }
              onSelect(category);
            }}
            aria-pressed={activeCategory === category}
          >
            {categoryLabel(category, locale)}<span>{categoryCounts[category] || 0}</span>
          </button>
        ))}
      </div>
      <button type="button" className="category-scroll-control is-forward" onClick={() => moveTabs(1)} disabled={!canScrollRight} aria-label={text(locale, "向右滑動活動分類", "Scroll offer categories right")} title={text(locale, "向右滑動活動分類", "Scroll offer categories right")}>
        <Icon name="arrow-right" size={14} />
      </button>
    </div>
  );
}

function OfferCard({ offer, isFavorite, onToggleFavorite, viewMode }: { offer: Offer; isFavorite: boolean; onToggleFavorite: (offer: Offer) => void; viewMode: ActivityViewMode }) {
  const { locale } = useLocale();
  const isNewUser = getAudience(offer) === "new-user";
  const newUserAudience = audienceMeta["new-user"];
  const paymentMethods = getPaymentMethods(offer);
  const activityHighlights = getActivityHighlights(offer, locale);
  const paymentName = paymentDisplayName(offer.payment.name);
  const paymentLogo = offer.payment.logo || paymentLogos[paymentName];
  const paymentColor = offer.payment.color || platformColors[paymentName] || "#2e8b62";
  const storeSummary = offer.stores.length ? offer.stores.join(" · ") : text(locale, "以官方活動頁列示通路為準", "See the official offer page for participating merchants");

  return (
    <article className={`offer-card offer-bar-card glass-card is-${viewMode}`}>
      <div className="offer-bar-main">
        <BrandMark name={paymentName} logo={paymentLogo} color={paymentColor} />
        <div className="offer-bar-identity">
          <div className="offer-type-row">
            <span className="offer-type-tag">{categoryLabel(offer.category || "一般回饋", locale)}</span>
            <span className="offer-platform-label">{paymentName}</span>
          </div>
          <h3 className="offer-title">{offer.title}</h3>
          <p className="offer-bar-store"><Icon name="wallet" size={13} />{storeSummary}</p>
        </div>
        <div className="offer-bar-reward">
            <span className="reward-highlight"><Icon name="spark" size={14} />{rewardLabel(offer, locale)}</span>
            <span className="offer-bar-period"><Icon name="clock" size={14} />{offerStatusLabel(offer.status, locale)}</span>
        </div>
        <div className="offer-card-actions">
          <span className="source-badge">{text(locale, "官方", "Official")}</span>
          <button
            type="button"
            className={`favorite-button${isFavorite ? " is-favorite" : ""}`}
            onClick={() => onToggleFavorite(offer)}
            aria-pressed={isFavorite}
            aria-label={isFavorite ? text(locale, `取消收藏 ${offer.title}`, `Remove ${offer.title} from favorites`) : text(locale, `收藏 ${offer.title}`, `Add ${offer.title} to favorites`)}
            title={isFavorite ? text(locale, "取消我的最愛", "Remove from favorites") : text(locale, "加入我的最愛", "Add to favorites")}
          >
            <Icon name="heart" size={16} />
          </button>
        </div>
      </div>

      <div className="offer-bar-summary activity-summary" aria-label={text(locale, "活動精要", "Offer highlights")}>
        <div className="offer-bar-summary-label"><span className="data-label">{text(locale, "活動精要", "Offer highlights")}</span>{isNewUser ? <span className={`offer-audience-chip ${newUserAudience.className}`} title={text(locale, newUserAudience.description, "The official terms mention new customers or first-time use")}>{text(locale, "新戶優惠", "New customers")}</span> : null}</div>
        <ul className="activity-summary-list">
          {activityHighlights.map((highlight) => <li key={highlight}>{highlight}</li>)}
        </ul>
        {paymentMethods.length ? <div className="offer-payment-list offer-bar-payment-list">{paymentMethods.map((method) => <span className="signal-pill" key={method}>{method}</span>)}</div> : null}
      </div>

      <div className="offer-bar-footer">
        <span className="offer-bar-source"><Icon name="check" size={13} />{text(locale, `${paymentName} 官方活動，已同步`, `${paymentName} official offer, synced`)}</span>
        <div className="offer-bar-actions">
          {offer.rawText ? (
            <details className="details-panel offer-bar-details">
              <summary><span className="details-long-label">{text(locale, "查看完整條件", "View full terms")}</span><span className="details-short-label">{text(locale, "完整條件", "Full terms")}</span></summary>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-7 text-white/70">{offer.rawText}</p>
            </details>
          ) : null}
          {offer.sourceUrl ? (
            <a className="primary-link offer-bar-link" href={offer.sourceUrl} target="_blank" rel="noreferrer">
              {text(locale, "官方詳情", "Official details")} <Icon name="external" size={15} />
            </a>
          ) : null}
        </div>
      </div>
    </article>
  );
}

function HistoryTrackGroupCard({ group, compact = false }: { group: HistoryTrackGroup; compact?: boolean }) {
  const { locale } = useLocale();
  const [isExpanded, setIsExpanded] = useState(false);
  const visibleRecords = isExpanded || !compact ? group.records : group.records.slice(0, 5);
  const extraRecordCount = Math.max(0, group.records.length - visibleRecords.length);
  const shouldShowToggle = compact && group.records.length > 5;

  return (
    <article className={`history-track-card${compact ? " is-compact" : ""}`}>
      <div className="history-track-card-top">
        <span className="history-track-platform"><Icon name="clock" size={13} />{group.platform}</span>
        <span className="history-track-count">{text(locale, `${group.records.length} 筆`, `${group.records.length} records`)}</span>
      </div>
      <h3>{group.campaignTitle}</h3>
      <p>{[group.merchant, group.rewardLabel].filter(Boolean).join(" · ") || text(locale, "官方活動回饋", "Official offer reward")}</p>
      <div className="history-track-bank-list">
        {visibleRecords.map((record) => (
          <span className={`history-track-bank is-exhausted${record.source === "app-report" ? " is-reported" : ""}`} key={record.id} title={formatHistoryDate(record, locale)}>
            <span className="history-track-bank-label"><i className={`history-status-light ${record.source === "app-report" ? "is-reported" : "is-lit"}`} aria-hidden="true" /><strong>{record.bank || text(locale, "全通路", "All merchants")}</strong></span>
            <small>{formatHistoryTrackDate(record, locale)}</small>
          </span>
        ))}
        {shouldShowToggle ? (
          <button
            type="button"
            className={`history-track-more${isExpanded ? " is-expanded" : ""}`}
            onClick={() => setIsExpanded((expanded) => !expanded)}
            aria-expanded={isExpanded}
            aria-label={isExpanded ? text(locale, `收合 ${group.campaignTitle} 的完整額滿紀錄`, `Collapse all sold-out records for ${group.campaignTitle}`) : text(locale, `展開 ${group.campaignTitle} 的其餘 ${extraRecordCount} 筆額滿紀錄`, `Show ${extraRecordCount} more sold-out records for ${group.campaignTitle}`)}
          >
            {isExpanded ? text(locale, "收合", "Show less") : text(locale, `查看其餘 ${extraRecordCount} 筆`, `Show ${extraRecordCount} more`)}
            <Icon name="chevron-down" size={13} />
          </button>
        ) : null}
      </div>
    </article>
  );
}

function HistoryMonthSelector({ months, records, selectedMonth, onSelect }: { months: string[]; records: HistoryRecord[]; selectedMonth: string; onSelect: (month: string) => void }) {
  const { locale } = useLocale();
  return (
    <div className="history-month-selector" aria-labelledby="history-month-selector-title">
      <div className="history-month-selector-heading">
        <div className="history-trail-title-wrap">
          <span className="history-trail-icon is-month"><Icon name="calendar" size={17} /></span>
          <div>
            <span className="eyebrow">MONTHLY TRACK</span>
            <h3 id="history-month-selector-title">{text(locale, "選擇月份查看完整軌跡", "Choose a month to view its full history")}</h3>
            <p>{text(locale, "綠燈代表官方已記錄額滿；灰燈只代表目前沒有額滿公告，不判定尚未額滿。", "Green means an official sell-out was recorded. Gray means no announcement is recorded; it does not confirm availability.")}</p>
          </div>
        </div>
        <span className="history-month-current">{selectedMonth === "全部月份" ? text(locale, "跨月份", "All months") : formatHistoryMonth(selectedMonth, locale)}</span>
      </div>
      <div className="history-month-options" role="tablist" aria-label={text(locale, "歷史額滿月份", "Sold-out history by month")}>
        <button type="button" role="tab" aria-selected={selectedMonth === "全部月份"} className={`history-month-option${selectedMonth === "全部月份" ? " is-selected" : ""}`} onClick={() => onSelect("全部月份")}>
          <span>{text(locale, "全部月份", "All months")}</span><small>{records.length}</small>
        </button>
        {months.map((month) => {
          const count = records.filter((record) => record.month === month).length;
          const active = selectedMonth === month;
          return (
            <button type="button" role="tab" aria-selected={active} className={`history-month-option${active ? " is-selected" : ""}`} key={month} onClick={() => onSelect(month)}>
              <span>{formatHistoryMonth(month, locale)}</span><small>{count}</small>
            </button>
          );
        })}
      </div>
      <div className="history-status-legend" aria-label={text(locale, "額滿狀態說明", "Sold-out status guide")}>
        <span><i className="history-status-light is-lit" aria-hidden="true" />{text(locale, "已確認額滿", "Officially sold out")}</span>
        <span><i className="history-status-light is-reported" aria-hidden="true" />{text(locale, "APP 顯示，官方未公布時間", "App reports it; official time not published")}</span>
        <span><i className="history-status-light is-muted" aria-hidden="true" />{text(locale, "尚未收到官方額滿公告", "No official sell-out notice recorded")}</span>
      </div>
    </div>
  );
}

export default function Home() {
  const { locale } = useLocale();
  const [data, setData] = useState<CampaignData>(fallbackData);
  const [favoriteIds, setFavoriteIds] = useState<string[]>([]);
  const [preferredPlatforms, setPreferredPlatforms] = useState<string[]>([]);
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [notificationStatus, setNotificationStatus] = useState<NotificationStatus>("unsupported");
  const [query, setQuery] = useState("");
  const [activeCategory, setActiveCategory] = useState("全部");
  const [selectedPlatform, setSelectedPlatform] = useState("全部平台");
  const [sortMode, setSortMode] = useState<"latest" | "reward" | "ending">("latest");
  const [activityViewMode, setActivityViewMode] = useState<ActivityViewMode>("scan");
  const [activeView, setActiveView] = useState<AppView>("latest");
  const [historyPlatform, setHistoryPlatform] = useState("全部平台");
  const [historyMonth, setHistoryMonth] = useState("全部月份");
  const [historyQuery, setHistoryQuery] = useState("");
  const [visibleOfferState, setVisibleOfferState] = useState({ key: "", count: INITIAL_VISIBLE_OFFERS });
  const [preferencesHydrated, setPreferencesHydrated] = useState(false);
  const [accountSyncAccountId, setAccountSyncAccountId] = useState<string | null>(null);
  const [accountSyncStatus, setAccountSyncStatus] = useState<AccountSyncStatus>("idle");
  const favoriteIdsRef = useRef<string[]>([]);
  const preferredPlatformsRef = useRef<string[]>([]);
  const notificationStatusRef = useRef<NotificationStatus>("unsupported");
  const [accountUser, setAccountUser] = useState<AccountUser | null>(null);

  const isFavoritesView = activeView === "favorites";
  const isHistoryView = activeView === "history";

  useEffect(() => {
    let cancelled = false;
    const refreshSession = () => {
      void getSessionWithTimeout().then(({ data: session }) => {
        if (cancelled) return;
        setAccountUser(session?.user ? { id: session.user.id, name: session.user.name, email: session.user.email } : null);
      }).catch(() => {
        if (!cancelled) setAccountUser(null);
      });
    };

    refreshSession();
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") refreshSession();
    };
    window.addEventListener("focus", refreshSession);
    window.addEventListener("pageshow", refreshSession);
    document.addEventListener("visibilitychange", refreshWhenVisible);
    return () => {
      cancelled = true;
      window.removeEventListener("focus", refreshSession);
      window.removeEventListener("pageshow", refreshSession);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, []);

  useEffect(() => {
    const syncView = () => {
      const hash = window.location.hash.toLowerCase();
      setActiveView(hash === "#history" ? "history" : hash === "#favorites" ? "favorites" : "latest");
    };
    syncView();
    window.addEventListener("hashchange", syncView);
    return () => window.removeEventListener("hashchange", syncView);
  }, []);

  useEffect(() => {
    if (activeView === "latest") return;
    requestAnimationFrame(() => document.getElementById(activeView)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, [activeView]);

  useEffect(() => {
    const hydratePreferences = () => {
      try {
        const readStoredIds = (key: string) => {
          try {
            const parsed = JSON.parse(window.localStorage.getItem(key) || "[]");
            return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === "string") : [];
          } catch {
            return [];
          }
        };
        const storedFavorites = Array.from(new Set([...readStoredIds(FAVORITES_STORAGE_KEY), ...readStoredIds(LEGACY_FAVORITES_STORAGE_KEY)]));
        const storedPreferredPlatforms = JSON.parse(window.localStorage.getItem(PREFERRED_PLATFORMS_STORAGE_KEY) || "[]");
        setFavoriteIds(storedFavorites);
        setPreferredPlatforms(Array.isArray(storedPreferredPlatforms) ? storedPreferredPlatforms.filter((value): value is string => typeof value === "string") : []);
        if ("Notification" in window) setNotificationStatus(Notification.permission);
      } catch {
        setFavoriteIds([]);
        setPreferredPlatforms([]);
      } finally {
        setPreferencesHydrated(true);
      }
    };
    const hydrateTimer = window.setTimeout(hydratePreferences, 0);

    const syncFavorites = (event: StorageEvent) => {
      if (event.key !== FAVORITES_STORAGE_KEY && event.key !== LEGACY_FAVORITES_STORAGE_KEY) return;
      try {
        const next = JSON.parse(event.newValue || "[]");
        setFavoriteIds(Array.isArray(next) ? next.filter((value): value is string => typeof value === "string") : []);
      } catch {
        setFavoriteIds([]);
      }
    };
    const syncPreferredPlatforms = (event: StorageEvent) => {
      if (event.key !== PREFERRED_PLATFORMS_STORAGE_KEY) return;
      try {
        const next = JSON.parse(event.newValue || "[]");
        setPreferredPlatforms(Array.isArray(next) ? next.filter((value): value is string => typeof value === "string") : []);
      } catch {
        setPreferredPlatforms([]);
      }
    };
    window.addEventListener("storage", syncFavorites);
    window.addEventListener("storage", syncPreferredPlatforms);
    return () => {
      window.clearTimeout(hydrateTimer);
      window.removeEventListener("storage", syncFavorites);
      window.removeEventListener("storage", syncPreferredPlatforms);
    };
  }, []);

  useEffect(() => {
    favoriteIdsRef.current = favoriteIds;
  }, [favoriteIds]);

  useEffect(() => {
    preferredPlatformsRef.current = preferredPlatforms;
  }, [preferredPlatforms]);

  const persistAccountPreferences = useCallback(async (nextFavoriteIds: string[], nextPreferredPlatforms: string[]) => {
    if (!accountUser?.id) return;
    setAccountSyncStatus("syncing");
    try {
      const response = await fetch("/api/preferences", {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          favoriteIds: nextFavoriteIds,
          preferredPlatforms: nextPreferredPlatforms,
          notificationsEnabled: notificationStatusRef.current === "granted",
        }),
      });
      if (!response.ok) throw new Error("Preference sync failed");
      setAccountSyncStatus("synced");
    } catch {
      setAccountSyncStatus("offline");
    }
  }, [accountUser?.id]);

  useEffect(() => {
    if (!preferencesHydrated || !accountUser?.id) {
      return;
    }

    let cancelled = false;

    const mergeRemotePreferences = async () => {
      try {
        setAccountSyncStatus("syncing");
        const response = await fetch("/api/preferences", { cache: "no-store" });
        if (!response.ok) throw new Error("Preference load failed");
        const payload = await response.json() as {
          preferences?: { favoriteIds?: unknown; preferredPlatforms?: unknown } | null;
        };
        if (cancelled) return;

        const remoteFavoriteIds = Array.isArray(payload.preferences?.favoriteIds)
          ? payload.preferences.favoriteIds.filter((value): value is string => typeof value === "string")
          : [];
        const remotePreferredPlatforms = Array.isArray(payload.preferences?.preferredPlatforms)
          ? payload.preferences.preferredPlatforms.filter((value): value is string => typeof value === "string")
          : [];
        const mergedFavoriteIds = Array.from(new Set([...favoriteIdsRef.current, ...remoteFavoriteIds]));
        const mergedPreferredPlatforms = Array.from(new Set([...preferredPlatformsRef.current, ...remotePreferredPlatforms]));
        favoriteIdsRef.current = mergedFavoriteIds;
        preferredPlatformsRef.current = mergedPreferredPlatforms;
        setFavoriteIds(mergedFavoriteIds);
        setPreferredPlatforms(mergedPreferredPlatforms);
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(mergedFavoriteIds));
        window.localStorage.setItem(PREFERRED_PLATFORMS_STORAGE_KEY, JSON.stringify(mergedPreferredPlatforms));
        setAccountSyncAccountId(accountUser.id);
        setAccountSyncStatus("synced");
      } catch {
        if (!cancelled) {
          setAccountSyncAccountId(null);
          setAccountSyncStatus("offline");
        }
      }
    };

    void mergeRemotePreferences();
    return () => {
      cancelled = true;
    };
  }, [accountUser?.id, preferencesHydrated]);

  useEffect(() => {
    if (!accountUser?.id || accountSyncAccountId !== accountUser.id) return;
    const saveTimer = window.setTimeout(() => {
      void persistAccountPreferences(favoriteIds, preferredPlatforms);
    }, 450);
    return () => window.clearTimeout(saveTimer);
  }, [accountSyncAccountId, accountUser?.id, favoriteIds, persistAccountPreferences, preferredPlatforms]);

  useEffect(() => {
    notificationStatusRef.current = notificationStatus;
  }, [notificationStatus]);

  const offers = useMemo<Offer[]>(() => {
    return data.payments
      .flatMap((payment) =>
        payment.campaigns.map((campaign) => ({
          ...campaign,
          payment,
        })),
      )
      .filter(hasNotExpired);
  }, [data]);

  const syncCampaignData = useCallback(() => {
    fetch(`/data/campaigns.json?t=${Date.now()}`)
      .then((response) => (response.ok ? response.json() : fallbackData))
      .then((nextData: CampaignData) => {
        const previousSync = window.localStorage.getItem(LAST_SYNC_STORAGE_KEY);
        const hasChanged = Boolean(previousSync && previousSync !== nextData.updatedAt);
        setData(nextData);
        window.localStorage.setItem(LAST_SYNC_STORAGE_KEY, nextData.updatedAt);
        if (hasChanged && favoriteIdsRef.current.length && notificationStatusRef.current === "granted") {
          new Notification(text(locale, "回饋雷達：追蹤活動有更新", "paymentrader: A followed offer changed"), { body: text(locale, "你收藏的活動清單可能有新內容，點開我的最愛查看。", "A saved offer may have changed. Open Favorites to review it.") });
        }
      })
      .catch(() => setData(fallbackData));
  }, [locale]);

  useEffect(() => {
    syncCampaignData();
    const refreshTimer = window.setInterval(syncCampaignData, 15 * 60 * 1000);
    return () => window.clearInterval(refreshTimer);
  }, [syncCampaignData]);

  const categories = useMemo(() => {
    const scopedOffers = isFavoritesView ? offers.filter((offer) => isOfferFavorite(offer, favoriteIds)) : offers;
    const platformOffers = scopedOffers.filter((offer) => selectedPlatform === "全部平台" || belongsToPlatform(offer, selectedPlatform));
    return ["全部", ...Array.from(new Set(platformOffers.map((offer) => offer.category).filter(Boolean)))];
  }, [favoriteIds, isFavoritesView, offers, selectedPlatform]);

  const categoryCounts = useMemo(() => {
    const scopedOffers = isFavoritesView ? offers.filter((offer) => isOfferFavorite(offer, favoriteIds)) : offers;
    const platformOffers = scopedOffers.filter((offer) => selectedPlatform === "全部平台" || belongsToPlatform(offer, selectedPlatform));
    return Object.fromEntries(categories.map((category) => [category, category === "全部" ? platformOffers.length : platformOffers.filter((offer) => offer.category === category).length]));
  }, [categories, favoriteIds, isFavoritesView, offers, selectedPlatform]);

  const filteredOffers = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    const scopedOffers = isFavoritesView ? offers.filter((offer) => isOfferFavorite(offer, favoriteIds)) : offers;
    const matchingOffers = scopedOffers
      .filter((offer) => activeCategory === "全部" || offer.category === activeCategory)
      .filter((offer) => selectedPlatform === "全部平台" || belongsToPlatform(offer, selectedPlatform))
      .filter((offer) => {
        if (!keyword) return true;
        return [offer.title, offer.category, offer.payment.name, offer.status, ...offer.stores, ...getPaymentMethods(offer), offer.rawText || ""]
          .join(" ")
          .toLowerCase()
          .includes(keyword);
      });
    const preferenceRank = (offer: Offer) => {
      const rank = preferredPlatforms.indexOf(paymentDisplayName(offer.payment.name));
      return rank === -1 ? preferredPlatforms.length : rank;
    };
    const comparePersonalized = (a: Offer, b: Offer) => preferenceRank(a) - preferenceRank(b);

    if (sortMode === "ending") {
      return [...matchingOffers].sort((a, b) => {
        const preferenceComparison = comparePersonalized(a, b);
        if (preferenceComparison) return preferenceComparison;
        const aEnd = a.endsAt ? Date.parse(a.endsAt) : Number.POSITIVE_INFINITY;
        const bEnd = b.endsAt ? Date.parse(b.endsAt) : Number.POSITIVE_INFINITY;
        return (Number.isNaN(aEnd) ? Number.POSITIVE_INFINITY : aEnd) - (Number.isNaN(bEnd) ? Number.POSITIVE_INFINITY : bEnd) || compareOffers(a, b);
      });
    }
    return [...matchingOffers].sort((a, b) => comparePersonalized(a, b) || (sortMode === "reward" ? compareOffers(a, b) : compareLatestOffers(a, b)));
  }, [activeCategory, favoriteIds, isFavoritesView, offers, preferredPlatforms, query, selectedPlatform, sortMode]);

  const platformCatalog = useMemo<PlatformInfo[]>(() => {
    if (data.platforms?.length) return data.platforms;
    return Array.from(new Set(offers.flatMap((offer) => getPaymentMethods(offer)))).map((name) => ({
      name,
      logo: paymentLogos[name],
      color: platformColors[name] || "#2e8b62",
      focus: "官方活動來源",
      officialSite: "",
    }));
  }, [data.platforms, offers]);

  const platformSummaries = useMemo(() => {
    return platformCatalog
      .map((platform) => {
        const platformOffers = offers.filter((offer) => belongsToPlatform(offer, platform.name));
        const bestByCap = [...platformOffers].filter((offer) => offer.cap > 0).sort((a, b) => (b.cap || 0) - (a.cap || 0) || (b.rate || 0) - (a.rate || 0))[0];
        return {
          platform,
          offers: platformOffers,
          best: [...platformOffers].sort(compareOffers)[0],
          bestByCap,
        };
      })
      .sort((a, b) => {
        if (a.best && b.best) return compareOffers(a.best, b.best);
        if (a.best) return -1;
        if (b.best) return 1;
        return a.platform.name.localeCompare(b.platform.name, "zh-Hant");
      });
  }, [offers, platformCatalog]);

  const platformGroups = useMemo(() => {
    return platformSegmentOrder
      .map((segment) => ({
        segment,
        ...platformSegmentMeta[segment],
        items: platformSummaries.filter(({ platform }) => (platform.segment || platformSegmentByName[platform.name] || "cross-network") === segment),
      }))
      .filter((group) => group.items.length > 0);
  }, [platformSummaries]);

  const source = data.source || fallbackData.source!;
  const sourceLinks = (data.sources?.length ? data.sources : [source]).filter((sourceLink, index, all) => all.findIndex((item) => item.name === sourceLink.name) === index);
  const visibleSourceLinks = sourceLinks.slice(0, 6);
  const updatedTime = formatUpdatedAt(data.updatedAt, locale);
  const totalCount = offers.length;
  const favoriteOfferCount = offers.filter((offer) => isOfferFavorite(offer, favoriteIds)).length;
  const selectedPlatformSummary = selectedPlatform === "全部平台" ? null : platformSummaries.find(({ platform }) => platform.name === selectedPlatform);
  const historyRecords = useMemo(() => {
    return [...(data.history || [])].filter(isObservedHistoryRecord).sort((a, b) => {
      return historyRecordSortValue(b).localeCompare(historyRecordSortValue(a)) || a.platform.localeCompare(b.platform, "zh-Hant");
    });
  }, [data.history]);
  const historyTrackGroups = useMemo<HistoryTrackGroup[]>(() => {
    const groups = new Map<string, HistoryTrackGroup>();
    historyRecords.forEach((record) => {
      const campaignTitle = normalizeHistoryCampaignTitle(record);
      const key = [record.platform, record.merchant || "", record.rewardLabel, campaignTitle].join("|");
      const current = groups.get(key);
      if (current) {
        current.records.push(record);
        return;
      }
      groups.set(key, {
        key,
        platform: record.platform,
        merchant: record.merchant || "",
        campaignTitle,
        rewardLabel: record.rewardLabel,
        records: [record],
      });
    });
    return Array.from(groups.values())
      .map((group) => ({ ...group, records: [...group.records].sort((a, b) => historyRecordSortValue(b).localeCompare(historyRecordSortValue(a))) }))
      .sort((a, b) => historyRecordSortValue(b.records[0]).localeCompare(historyRecordSortValue(a.records[0])) || a.platform.localeCompare(b.platform, "zh-Hant"));
  }, [historyRecords]);
  const historyPlatforms = useMemo(() => Array.from(new Set(historyRecords.map((record) => record.platform))).sort((a, b) => a.localeCompare(b, "zh-Hant")), [historyRecords]);
  const historyMonths = useMemo(() => Array.from(new Set(historyRecords.map((record) => record.month))).sort((a, b) => b.localeCompare(a)), [historyRecords]);
  const historyTrackGroupsForMonth = useMemo(() => {
    if (historyMonth === "全部月份") return historyTrackGroups;
    return historyTrackGroups
      .map((group) => ({ ...group, records: group.records.filter((record) => record.month === historyMonth) }))
      .filter((group) => group.records.length > 0);
  }, [historyMonth, historyTrackGroups]);
  const historyTrackRecordCount = historyTrackGroupsForMonth.reduce((total, group) => total + group.records.length, 0);
  const filteredHistoryRecords = useMemo(() => {
    const keyword = historyQuery.trim().toLowerCase();
    return historyRecords.filter((record) => {
      if (historyPlatform !== "全部平台" && record.platform !== historyPlatform) return false;
      if (historyMonth !== "全部月份" && record.month !== historyMonth) return false;
      if (!keyword) return true;
      return [record.platform, record.month, record.campaignTitle, record.merchant || "", record.bank || "", record.rewardLabel, record.evidence]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [historyMonth, historyPlatform, historyQuery, historyRecords]);
  const exactHistoryCount = historyRecords.filter((record) => record.confidence === "exact").length;
  const monthOnlyHistoryCount = historyRecords.filter((record) => record.confidence === "month-only").length;
  const historyMonthCount = new Set(historyRecords.map((record) => record.month)).size;
  const choosePlatform = (platformName: string) => {
    setSelectedPlatform(platformName);
    setActiveCategory("全部");
    setQuery("");
    setFiltersOpen(false);
    if (activeView === "history") {
      window.location.hash = "latest";
      return;
    }
    document.getElementById(activeView === "favorites" ? "favorites" : "latest")?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const filterSignature = `${activeCategory}|${isFavoritesView ? "favorites" : "all"}|${query.trim()}|${selectedPlatform}|${sortMode}|${data.updatedAt}`;
  const visibleOfferCount = visibleOfferState.key === filterSignature ? visibleOfferState.count : INITIAL_VISIBLE_OFFERS;
  const visibleOffers = filteredOffers.slice(0, visibleOfferCount);
  const remainingOfferCount = Math.max(0, filteredOffers.length - visibleOffers.length);
  const activeFilterCount = (selectedPlatform !== "全部平台" ? 1 : 0) + (activeCategory !== "全部" ? 1 : 0) + (query.trim() ? 1 : 0);

  const jumpToHistoryRecords = () => {
    const scrollToRecords = () => document.getElementById("history-records")?.scrollIntoView({ behavior: "smooth", block: "start" });
    if (window.location.hash !== "#history") {
      window.location.hash = "history";
      window.setTimeout(() => requestAnimationFrame(() => requestAnimationFrame(scrollToRecords)), 260);
      return;
    }
    scrollToRecords();
  };

  const toggleFavorite = (offer: Offer) => {
    const id = getOfferId(offer);
    setFavoriteIds((current) => {
      const next = isOfferFavorite(offer, current)
        ? current.filter((favoriteId) => favoriteId !== id && !favoriteId.startsWith(getLegacyOfferIdPrefix(offer)))
        : [...current, id];
      try {
        window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Browser storage may be unavailable in private browsing contexts.
      }
      return next;
    });
  };

  const togglePreferredPlatform = (platformName: string) => {
    setPreferredPlatforms((current) => {
      const next = current.includes(platformName)
        ? current.filter((name) => name !== platformName)
        : [...current, platformName];
      try {
        window.localStorage.setItem(PREFERRED_PLATFORMS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Browser storage may be unavailable in private browsing contexts.
      }
      return next;
    });
  };

  const clearPreferredPlatforms = () => {
    setPreferredPlatforms([]);
    try {
      window.localStorage.removeItem(PREFERRED_PLATFORMS_STORAGE_KEY);
    } catch {
      // Browser storage may be unavailable in private browsing contexts.
    }
  };

  const enableNotifications = async () => {
    if (!("Notification" in window)) {
      setNotificationStatus("unsupported");
      return;
    }
    try {
      const permission = await Notification.requestPermission();
      setNotificationStatus(permission);
      if (permission === "granted") {
        new Notification(text(locale, "回饋雷達通知已開啟", "paymentrader alerts are on"), { body: text(locale, "追蹤活動同步更新時，會在此瀏覽器提醒你。", "This browser will notify you when followed offers are updated.") });
      }
    } catch {
      setNotificationStatus("denied");
    }
  };

  const notificationLabel = notificationStatus === "granted"
    ? text(locale, "通知已開啟", "Notifications on")
    : notificationStatus === "denied"
      ? text(locale, "通知已封鎖", "Notifications blocked")
      : notificationStatus === "unsupported"
        ? text(locale, "瀏覽器不支援通知", "Notifications unavailable")
        : text(locale, "開啟更新通知", "Turn on updates");
  const notificationDisabled = notificationStatus !== "default";
  const accountLabel = accountUser?.name?.trim() || accountUser?.email?.split("@")[0] || "登入";
  const accountSyncLabel = accountSyncStatus === "syncing" ? text(locale, "同步中", "Syncing") : accountSyncStatus === "offline" ? text(locale, "待同步", "Waiting to sync") : accountSyncStatus === "synced" ? text(locale, "已同步", "Synced") : text(locale, "僅本機", "This device only");

  return (
    <main className="app-shell light-theme">
      <header className="topbar">
        <div className="topbar-inner">
          <a href="#latest" className="brand-lockup" aria-label={text(locale, "paymentrader 活動總覽", "paymentrader offer overview")}>
            <Image className="paymentrader-mark" src="/branding/paymentrader/paymentrader-option-05-final.png" width={512} height={512} alt="" unoptimized />
            <span className="paymentrader-wordmark"><strong>paymentrader</strong><small>PAYMENT INTELLIGENCE</small></span>
          </a>
          <nav className="topnav" aria-label={text(locale, "主要導覽", "Main navigation")}>
            <a className={activeView === "latest" ? "active" : ""} href="#latest" aria-current={activeView === "latest" ? "page" : undefined}>{text(locale, "活動總覽", "Offers")}</a>
            <a href="#platforms">{text(locale, "平台分類", "Platforms")}</a>
            <a className={isFavoritesView ? "active" : ""} href="#favorites" aria-current={isFavoritesView ? "page" : undefined}>{text(locale, "我的最愛", "Favorites")}{favoriteOfferCount ? <span className="nav-count">{favoriteOfferCount}</span> : null}</a>
            <a className={isHistoryView ? "active" : ""} href="#history" aria-current={isHistoryView ? "page" : undefined}>{text(locale, "歷史軌跡", "History")}</a>
            <a href="#sources">{text(locale, "官方入口", "Official sources")}</a>
          </nav>
          <div className="topbar-actions">
            <div className="topbar-status" aria-label={text(locale, `官方資料同步 ${updatedTime}`, `Official data synced ${updatedTime}`)} title={text(locale, "官方活動資料最後同步時間", "Last sync time for official offer data")}>
              <span className="status-light" />
              <span className="hidden sm:inline">{text(locale, "官方資料同步", "Official data")}</span>
              <time dateTime={data.updatedAt}>{updatedTime}</time>
            </div>
            <LocaleToggle />
            <a className="account-chip" href="/account" title={text(locale, "開啟個人使用專區", "Open your account space")} aria-label={text(locale, "開啟個人使用專區", "Open your account space")}>
              <span className="account-chip-icon"><Icon name="user" size={14} /></span>
              <span>{accountUser ? accountLabel : text(locale, "個人專區", "Account")}</span>
            </a>
            {!isHistoryView ? (
              <button type="button" className={`topbar-filter-button${filtersOpen ? " is-open" : ""}`} onClick={() => setFiltersOpen((open) => !open)} aria-expanded={filtersOpen} aria-controls="platform-filter-panel">
                <Icon name="sliders" size={15} />
                <span>{text(locale, "平台分類", "Platforms")}</span>
                {activeFilterCount ? <b>{activeFilterCount}</b> : null}
              </button>
            ) : null}
          </div>
        </div>
      </header>

      <div className="app-layout">
        <div className="content-column">
          <section className="workspace-header" aria-labelledby="workspace-title">
            <div className="workspace-header-copy">
              <span className="kicker"><span className="kicker-line" />{text(locale, "paymentrader / 支付優惠情報站", "paymentrader / Payment offer intelligence")}</span>
              <h1 id="workspace-title">{isHistoryView ? text(locale, "歷史耗盡軌跡", "Sell-out history") : isFavoritesView ? text(locale, "我的最愛", "Favorites") : text(locale, "有效活動總覽", "Active offers")}</h1>
              <p>{isHistoryView ? text(locale, "獨立整理官方曾公告的額滿日期與時間，回看哪個月份、哪家銀行需要優先使用。", "Review official sell-out dates and times to see which month and bank need attention first.") : isFavoritesView ? text(locale, "集中查看你正在追蹤的活動，資料同步後更快確認變化。", "Keep the offers you follow together and check for changes after each data sync.") : text(locale, "先看回饋，再看條件。所有平台活動集中在同一份清單，可直接搜尋與篩選。", "Compare rewards and terms in one searchable list of offers from participating platforms.")}</p>
            </div>
            <div className="workspace-header-tools">
              <div className="workspace-actions">
                <a className="workspace-action" href={isFavoritesView ? "#latest" : "#favorites"}><Icon name={isFavoritesView ? "search" : "heart"} size={16} />{isFavoritesView ? text(locale, "全部活動", "All offers") : text(locale, "我的最愛", "Favorites")}</a>
                <a className="workspace-action" href="#history"><Icon name="clock" size={16} />{text(locale, "歷史軌跡", "History")}</a>
                <button type="button" className={`workspace-action${preferencesOpen ? " is-selected" : ""}`} onClick={() => setPreferencesOpen((open) => !open)} aria-expanded={preferencesOpen} aria-controls="local-preferences"><Icon name="sliders" size={16} />{text(locale, "偏好平台", "Preferred platforms")}</button>
              </div>
            </div>
          </section>

          <section id={isFavoritesView ? "favorites" : "latest"} className={`activity-workspace${isHistoryView ? " app-view-hidden" : ""}`}>
            <div className="workspace-section-heading">
              <div>
                <span className="eyebrow"><Icon name={isFavoritesView ? "heart" : "database"} size={14} />{isFavoritesView ? "TRACKED OFFERS" : "ACTIVE OFFERS"}</span>
                <h2>{isFavoritesView ? text(locale, "我的最愛", "Favorites") : selectedPlatformSummary ? selectedPlatformSummary.platform.name : text(locale, "全部有效活動", "All active offers")}</h2>
                <p>{isFavoritesView ? text(locale, "你收藏的活動會留在這裡，點卡片上的愛心即可取消追蹤。", "Saved offers appear here. Select a heart on a card to remove it from your list.") : preferredPlatforms.length ? text(locale, `優先顯示 ${preferredPlatforms.join("、")}，再依官方更新順序排列。`, `Showing ${preferredPlatforms.join(", ")} first, then by official update order.`) : text(locale, "按回饋高低排列，活動類型與使用條件直接寫在卡片上。", "Offers are ranked by reward, with category and eligibility shown on each card.")}</p>
              </div>
              <div className="workspace-count"><strong>{filteredOffers.length}</strong><span>{isFavoritesView ? text(locale, "筆收藏", "saved offers") : text(locale, "筆活動", "offers")}</span></div>
            </div>

            <div className={`favorites-strip glass-panel${isFavoritesView ? " is-active" : ""}`}>
              <span className="favorites-strip-icon"><Icon name="heart" size={20} /></span>
              <div className="favorites-strip-copy">
                <span className="eyebrow">MY WATCHLIST</span>
              <strong>{text(locale, "我的最愛", "Favorites")}</strong>
              <p>{favoriteOfferCount ? text(locale, `已追蹤 ${favoriteOfferCount} 筆活動${accountUser ? "，已同步至帳號。" : "，目前保存在這部裝置。"}`, `Following ${favoriteOfferCount} offers${accountUser ? " — synced to your account." : " — saved on this device."}`) : text(locale, "在活動卡片點選愛心，就能把重要活動集中在這裡。", "Select a heart on an offer card to save it here.")}</p>
              </div>
              <div className="favorites-strip-actions">
                <button type="button" className="favorites-notification" onClick={enableNotifications} disabled={notificationDisabled} title={text(locale, "允許此瀏覽器在活動資料更新時提醒你", "Allow this browser to notify you when offer data changes")}>
                  <Icon name="bell" size={15} />{notificationLabel}
                </button>
                <a className="favorites-strip-link" href={isFavoritesView ? "#latest" : "#favorites"}>
                  {isFavoritesView ? text(locale, "繼續找活動", "Browse offers") : text(locale, "查看收藏", "View favorites")}<Icon name="arrow-right" size={14} />
                </a>
              </div>
            </div>

            {preferencesOpen ? (
              <section id="local-preferences" className="local-preferences glass-panel" aria-labelledby="local-preferences-title">
                <div className="local-preferences-heading">
                  <div>
                    <span className="eyebrow"><Icon name="sliders" size={14} />DEVICE PROFILE</span>
                    <h3 id="local-preferences-title">{text(locale, "本機偏好", "Device preferences")}</h3>
                    <p>{accountUser ? text(locale, "選定平台後，新的活動會優先出現在清單前段，收藏與偏好會同步到你的帳號。", "Choose platforms to show their new offers first. Favorites and preferences sync to your account.") : text(locale, "選定平台後，新的活動會優先出現在清單前段。登入後即可跨裝置同步。", "Choose platforms to show their new offers first. Sign in to sync across devices.")}</p>
                  </div>
                  <span className={`local-save-badge${accountUser ? " is-account" : ""}`}><Icon name={accountUser ? "database" : "check"} size={13} />{accountUser ? accountSyncLabel : text(locale, "僅本機", "This device only")}</span>
                </div>
                <div className="preference-platforms">
                  {platformCatalog.map((platform) => {
                    const platformName = paymentDisplayName(platform.name);
                    const selected = preferredPlatforms.includes(platformName);
                    return (
                      <button type="button" key={platformName} className={`preference-platform${selected ? " selected" : ""}`} onClick={() => togglePreferredPlatform(platformName)} aria-pressed={selected}>
                        <BrandMark name={platformName} logo={platform.logo || paymentLogos[platformName]} color={platform.color || platformColors[platformName] || "#2e8b62"} />
                        <span>{platformName}</span>
                        {selected ? <Icon name="check" size={14} /> : null}
                      </button>
                    );
                  })}
                </div>
                <div className="local-preferences-footer">
                  <span>{preferredPlatforms.length ? text(locale, `已優先顯示 ${preferredPlatforms.join("、")}`, `Prioritizing ${preferredPlatforms.join(", ")}`) : text(locale, "尚未指定平台，依官方更新順序顯示", "No preferred platforms. Sorted by official update order.")}</span>
                  {preferredPlatforms.length ? <button type="button" className="clear-preferences" onClick={clearPreferredPlatforms}>{text(locale, "清除偏好", "Clear preferences")}</button> : null}
                </div>
              </section>
            ) : null}

            <div id="platforms" className="activity-layout">
              <aside className="platform-directory desktop-platform-directory glass-panel" aria-labelledby="desktop-platform-directory-title">
                <div className="directory-header">
                  <div>
                    <span className="eyebrow"><Icon name="layers" size={14} />PLATFORM DIRECTORY</span>
                    <h3 id="desktop-platform-directory-title">{text(locale, "平台分類", "Platforms")}</h3>
                    <p>{text(locale, "選擇平台，右側活動立即整理。", "Choose a platform to filter the offers.")}</p>
                  </div>
                  <span>{platformSummaries.length}</span>
                </div>
                <p className="directory-caption">{text(locale, "目前選取：", "Selected: ")}<strong>{selectedPlatform === "全部平台" ? text(locale, "全部平台", "All platforms") : selectedPlatform}</strong></p>
                <div className="directory-scroll">
                  <button type="button" className={`platform-filter-button ${selectedPlatform === "全部平台" ? "selected" : ""}`} onClick={() => choosePlatform("全部平台")} aria-pressed={selectedPlatform === "全部平台"}>
                    <span className="directory-all-icon"><Icon name="grid" size={16} /></span>
                    <span><strong>{text(locale, "全部平台", "All platforms")}</strong><small>{text(locale, `${totalCount} 筆有效活動`, `${totalCount} active offers`)}</small></span>
                    <Icon name="arrow-right" size={15} />
                  </button>
                  {platformGroups.map((group) => (
                    <div className="directory-group" key={group.segment}>
                      <div className="directory-group-heading"><span>{text(locale, group.label, group.labelEn)}</span><small>{group.items.length}</small></div>
                      <div className="directory-list">
                        {group.items.map(({ platform, offers: platformOffers }) => (
                          <button type="button" key={platform.name} className={`platform-filter-button ${selectedPlatform === platform.name ? "selected" : ""}`} onClick={() => choosePlatform(platform.name)} aria-pressed={selectedPlatform === platform.name} title={text(locale, `篩選 ${platform.name} 活動`, `Filter offers from ${platform.name}`)}>
                            <BrandMark name={platform.name} logo={platform.logo || paymentLogos[platform.name]} color={platform.color || platformColors[platform.name] || "#2e8b62"} />
                            <span><strong>{platform.name}</strong><small>{platformOffers.length ? text(locale, `${platformOffers.length} 筆活動`, `${platformOffers.length} offers`) : text(locale, "官方入口已建立", "Source indexed")}</small></span>
                            <span className={`directory-status ${platformOffers.length ? "is-active" : ""}`}>{platformOffers.length ? text(locale, "有活動", "Active") : text(locale, "索引", "Listed")}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </aside>

              <div className="activity-results">
                <div className="activity-toolbar glass-panel">
                  <label className="field-block activity-search">
                  <span>{text(locale, "搜尋活動、通路或平台", "Search offers, merchants, or platforms")}</span>
                    <div className="input-shell">
                      <Icon name="search" size={19} />
                      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder={text(locale, "例如：咖啡、7-ELEVEN、iPASS MONEY", "Try coffee, 7-ELEVEN, or iPASS MONEY")} aria-label={text(locale, "搜尋活動、通路或平台", "Search offers, merchants, or platforms")} />
                    </div>
                  </label>
                  <div className="activity-toolbar-controls">
                    <div className="activity-view-switch" role="group" aria-label={text(locale, "活動資訊顯示方式", "Offer display mode")}>
                      <button type="button" className={activityViewMode === "scan" ? "selected" : ""} onClick={() => setActivityViewMode("scan")} aria-pressed={activityViewMode === "scan"} title={text(locale, "只顯示回饋、期限與一行活動精要", "Show rewards, deadlines, and a short offer summary")}>
                        <Icon name="layers" size={14} />
                        <span>{text(locale, "精簡", "Compact")}</span>
                      </button>
                      <button type="button" className={activityViewMode === "detail" ? "selected" : ""} onClick={() => setActivityViewMode("detail")} aria-pressed={activityViewMode === "detail"} title={text(locale, "顯示更多活動摘要與支付方式", "Show more offer details and payment methods")}>
                        <Icon name="database" size={14} />
                        <span>{text(locale, "精細", "Detailed")}</span>
                      </button>
                    </div>
                    <label className="sort-control">
                      <span>{text(locale, "排序方式", "Sort by")}</span>
                      <select value={sortMode} onChange={(event) => setSortMode(event.target.value as "latest" | "reward" | "ending")} aria-label={text(locale, "排序方式", "Sort by")}>
                        <option value="latest">{text(locale, "官方更新順序", "Official update order")}</option>
                        <option value="reward">{text(locale, "高回饋優先", "Highest reward")}</option>
                        <option value="ending">{text(locale, "即將截止優先", "Ending soon")}</option>
                      </select>
                    </label>
                  </div>
                </div>

                <div className="active-filter-row">
                  <div className="desktop-category-filter">
                    <CategoryScroller categories={categories} activeCategory={activeCategory} categoryCounts={categoryCounts} onSelect={setActiveCategory} />
                  </div>
                  <div className="active-filter-summary" aria-live="polite">
                    <span>{text(locale, `顯示 ${Math.min(visibleOfferCount, filteredOffers.length)} / ${filteredOffers.length} 筆`, `Showing ${Math.min(visibleOfferCount, filteredOffers.length)} of ${filteredOffers.length}`)}</span>
                    <strong>{selectedPlatform === "全部平台" ? text(locale, "全部平台", "All platforms") : selectedPlatform}</strong>
                    {activeCategory !== "全部" ? <em>{categoryLabel(activeCategory, locale)}</em> : null}
                    {query.trim() ? <em>{text(locale, "搜尋：", "Search: ")}{query.trim()}</em> : null}
                  </div>
                  {activeFilterCount ? <button type="button" className="clear-filter" onClick={() => choosePlatform("全部平台")}><Icon name="check" size={14} />{text(locale, "清除篩選", "Clear filters")}</button> : null}
                </div>

                {filtersOpen ? (
                  <>
                    <button type="button" className="filter-popover-backdrop" onClick={() => setFiltersOpen(false)} aria-label={text(locale, "關閉篩選選單", "Close filter menu")} />
                    <section id="platform-filter-panel" className="filter-popover glass-panel" role="dialog" aria-modal="true" aria-labelledby="platform-filter-title">
                      <div className="filter-popover-header">
                        <div>
                          <span className="eyebrow"><Icon name="layers" size={14} />DISCOVERY FILTER</span>
                          <h3 id="platform-filter-title">{text(locale, "平台與分類", "Platforms and categories")}</h3>
                          <p>{text(locale, "選一個平台，活動清單會立即重新整理。", "Choose a platform to refresh the offer list.")}</p>
                        </div>
                        <button type="button" className="filter-close" onClick={() => setFiltersOpen(false)} aria-label={text(locale, "關閉篩選選單", "Close filter menu")}><Icon name="x" size={18} /></button>
                      </div>
                      <div className="filter-popover-section">
                        <div className="filter-section-heading"><strong>{text(locale, "支付平台", "Payment platforms")}</strong><span>{text(locale, `${platformSummaries.length} 個平台`, `${platformSummaries.length} platforms`)}</span></div>
                        <div className="filter-platform-list">
                          <button type="button" className={`platform-filter-button ${selectedPlatform === "全部平台" ? "selected" : ""}`} onClick={() => choosePlatform("全部平台")} aria-pressed={selectedPlatform === "全部平台"}>
                            <span className="directory-all-icon"><Icon name="grid" size={16} /></span>
                            <span><strong>{text(locale, "全部平台", "All platforms")}</strong><small>{text(locale, `${totalCount} 筆有效活動`, `${totalCount} active offers`)}</small></span>
                            <Icon name="arrow-right" size={15} />
                          </button>
                          {platformGroups.map((group) => (
                            <div className="directory-group" key={group.segment}>
                              <div className="directory-group-heading"><span>{text(locale, group.label, group.labelEn)}</span><small>{group.items.length}</small></div>
                              <div className="directory-list">
                                {group.items.map(({ platform, offers: platformOffers }) => (
                                  <button type="button" key={platform.name} className={`platform-filter-button ${selectedPlatform === platform.name ? "selected" : ""}`} onClick={() => choosePlatform(platform.name)} aria-pressed={selectedPlatform === platform.name} title={text(locale, `篩選 ${platform.name} 活動`, `Filter offers from ${platform.name}`)}>
                                    <BrandMark name={platform.name} logo={platform.logo || paymentLogos[platform.name]} color={platform.color || platformColors[platform.name] || "#2e8b62"} />
                                    <span><strong>{platform.name}</strong><small>{platformOffers.length ? text(locale, `${platformOffers.length} 筆活動`, `${platformOffers.length} offers`) : text(locale, "官方入口已建立", "Source indexed")}</small></span>
                                    <span className={`directory-status ${platformOffers.length ? "is-active" : ""}`}>{platformOffers.length ? text(locale, "有活動", "Active") : text(locale, "索引", "Listed")}</span>
                                  </button>
                                ))}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                      <div className="filter-popover-section filter-category-section">
                        <div className="filter-section-heading"><strong>{text(locale, "活動分類", "Offer categories")}</strong><span>{activeCategory === "全部" ? text(locale, "全部活動", "All offers") : categoryLabel(activeCategory, locale)}</span></div>
                        <CategoryScroller categories={categories} activeCategory={activeCategory} categoryCounts={categoryCounts} onSelect={setActiveCategory} />
                      </div>
                      <div className="filter-popover-footer">
                        <button type="button" className="clear-filter" onClick={() => choosePlatform("全部平台")}><Icon name="check" size={14} />{text(locale, "重設條件", "Reset filters")}</button>
                        <button type="button" className="filter-apply" onClick={() => setFiltersOpen(false)}>{text(locale, "完成篩選", "Apply filters")} <Icon name="arrow-right" size={14} /></button>
                      </div>
                    </section>
                  </>
                ) : null}

                {filteredOffers.length === 0 ? (
                  <div className="empty-state glass-panel"><Icon name={isFavoritesView ? "heart" : "search"} size={24} /><h3>{isFavoritesView ? text(locale, "還沒有收藏活動", "No saved offers yet") : text(locale, "目前沒有符合的活動", "No offers match these filters")}</h3><p>{isFavoritesView ? text(locale, "回到活動總覽，點選卡片右上角的愛心開始追蹤。", "Return to the offer list and select a card’s heart to save it.") : text(locale, "換一個平台或關鍵字，重新查看同步資料。", "Try another platform or search term.")}</p>{isFavoritesView ? <a className="empty-state-link" href="#latest"><Icon name="search" size={14} />{text(locale, "瀏覽全部活動", "Browse all offers")}</a> : null}</div>
                ) : (
                  <>
                    <div className={`offer-grid is-${activityViewMode}`}>{visibleOffers.map((offer, index) => <OfferCard key={`${offer.payment.name}-${offer.officialId || offer.sourceUrl || offer.title}-${index}`} offer={offer} isFavorite={isOfferFavorite(offer, favoriteIds)} onToggleFavorite={toggleFavorite} viewMode={activityViewMode} />)}</div>
                    {remainingOfferCount ? <button type="button" className="load-more-offers" onClick={() => setVisibleOfferState({ key: filterSignature, count: visibleOfferCount + INITIAL_VISIBLE_OFFERS })}><span>{text(locale, "載入更多活動", "Load more offers")}</span><small>{text(locale, `還有 ${remainingOfferCount} 筆`, `${remainingOfferCount} remaining`)}</small><Icon name="arrow-right" size={15} /></button> : null}
                  </>
                )}
              </div>
            </div>
            <p className="panel-footnote"><Icon name="info" size={14} />{text(locale, "活動標題與條款保留官方原文；細節、名額與期限請以官方頁面為準。", "Campaign titles and terms remain in their original language. Confirm details, limits, and dates on each official page.")}</p>
          </section>

          <section id="history" className={`history-section${isHistoryView ? " is-standalone" : " app-view-hidden"}`} aria-labelledby="history-trail-preview-title">
            <section className="history-trail-preview" aria-labelledby="history-trail-preview-title">
              <div className="history-trail-preview-heading">
                <div className="history-trail-title-wrap">
                <span className="history-trail-icon"><Icon name="timeline" size={19} /></span>
                  <div>
                    <span className="eyebrow">HISTORY TRACK</span>
                    <h2 id="history-trail-preview-title">{text(locale, "歷史耗盡軌跡", "Sell-out history")}</h2>
                    <p>{text(locale, "先選月份，再查看該月份完整的活動軌跡與銀行額滿狀態。", "Choose a month to review offer history and bank-specific sell-out notices.")}</p>
                  </div>
                </div>
                <button type="button" className="history-trail-jump" onClick={jumpToHistoryRecords}>
                  <span>{text(locale, "查看完整紀錄", "View all records")}</span><Icon name="arrow-right" size={15} />
                </button>
              </div>
              <HistoryMonthSelector months={historyMonths} records={historyRecords} selectedMonth={historyMonth} onSelect={setHistoryMonth} />
              <div className="history-trail-metrics" aria-label={text(locale, "歷史耗盡摘要", "Sell-out history summary")}>
                <span><strong>{historyTrackGroupsForMonth.length}</strong> {text(locale, "個活動軌跡", "offers tracked")}</span>
                <span><strong>{historyTrackRecordCount}</strong> {text(locale, "筆額滿紀錄", "sell-out records")}</span>
              </div>
            </section>

            <div className="history-watch-section" aria-labelledby="history-watch-title">
              <div className="history-watch-heading">
                <div className="history-trail-title-wrap">
                  <span className="history-trail-icon is-watch"><Icon name="bell" size={18} /></span>
                  <div>
                    <span className="eyebrow">EXHAUSTION WATCH</span>
                    <h3 id="history-watch-title">{text(locale, "額滿追蹤", "Sell-out tracker")}</h3>
                    <p>{historyMonth === "全部月份" ? text(locale, "全部月份", "All months") : formatHistoryMonth(historyMonth, locale)}{text(locale, "：同一活動集中顯示各家銀行額滿日期；官方沒提供時間時，先保留日期或月份。", ": bank sell-out dates are grouped by offer. When the official source omits a time, only the date or month is shown.")}</p>
                  </div>
                </div>
                <span className="history-watch-count">{text(locale, `${historyTrackGroupsForMonth.length} 個活動`, `${historyTrackGroupsForMonth.length} offers`)}</span>
              </div>
              {historyTrackGroupsForMonth.length ? (
                <div className="history-track-grid history-track-grid-watch">
                  {historyTrackGroupsForMonth.map((group) => <HistoryTrackGroupCard group={group} compact key={group.key} />)}
                </div>
              ) : <p className="history-trail-empty">{historyMonth === "全部月份" ? text(locale, "目前尚未收集到可追蹤的額滿活動。", "No sell-out offers have been collected yet.") : text(locale, `${formatHistoryMonth(historyMonth, locale)} 尚未收集到官方額滿紀錄。`, `No official sell-out records were collected for ${formatHistoryMonth(historyMonth, locale)}.`)}</p>}
            </div>

            <div className="history-toolbar glass-panel">
              <label className="history-filter-field"><span>{text(locale, "平台", "Platform")}</span><select value={historyPlatform} onChange={(event) => setHistoryPlatform(event.target.value)}><option value="全部平台">{text(locale, "全部平台", "All platforms")}</option>{historyPlatforms.map((platform) => <option key={platform}>{platform}</option>)}</select></label>
              <label className="history-filter-field"><span>{text(locale, "月份", "Month")}</span><select value={historyMonth} onChange={(event) => setHistoryMonth(event.target.value)}><option value="全部月份">{text(locale, "全部月份", "All months")}</option>{historyMonths.map((month) => <option key={month} value={month}>{formatHistoryMonth(month, locale)}</option>)}</select></label>
              <label className="field-block history-search"><span>{text(locale, "搜尋銀行、通路或活動", "Search banks, merchants, or offers")}</span><div className="input-shell"><Icon name="search" size={17} /><input value={historyQuery} onChange={(event) => setHistoryQuery(event.target.value)} placeholder={text(locale, "例如：聯邦、7-ELEVEN、4%", "Try a bank, 7-ELEVEN, or 4%")} aria-label={text(locale, "搜尋歷史活動", "Search offer history")} /></div></label>
            </div>

            <div id="history-records" className="history-records-section">
              <div className="history-record-heading"><div><span className="eyebrow"><Icon name="database" size={14} />EXHAUSTION LOG</span><h3>{text(locale, "完整額滿紀錄", "All sell-out records")}</h3></div><span>{text(locale, `${filteredHistoryRecords.length} 筆符合`, `${filteredHistoryRecords.length} matching records`)}</span></div>
              {filteredHistoryRecords.length ? (
                <div className="history-record-list">
                {filteredHistoryRecords.map((record) => (
                  <article className="history-record-card glass-panel" key={record.id}>
                    <div className="history-record-main">
                      <div className="history-record-meta"><span>{formatHistoryMonth(record.month, locale)}</span><span>{record.platform}</span>{record.bank ? <span>{record.bank}</span> : null}</div>
                      <h4>{record.campaignTitle}</h4>
                      <p>{[record.merchant, record.rewardLabel].filter(Boolean).join(" · ") || text(locale, "官方活動回饋", "Official offer reward")}</p>
                    </div>
                    <div className="history-record-time"><span>{record.source === "app-report" ? text(locale, "APP 顯示額滿", "App reports sold out") : text(locale, "官方額滿", "Officially sold out")}</span><strong>{formatHistoryDate(record, locale)}</strong><small>{historyConfidenceLabel(record, locale)}</small></div>
                    <div className="history-record-evidence"><p>{record.evidence}</p>{record.sourceUrl ? <a href={record.sourceUrl} target="_blank" rel="noreferrer">{record.source === "app-report" ? text(locale, "看活動條件頁", "View offer terms") : text(locale, "看官方活動頁", "View official offer")} <Icon name="external" size={13} /></a> : null}</div>
                  </article>
                ))}
                </div>
              ) : (
                <div className="history-empty glass-panel"><Icon name="clock" size={22} /><strong>{text(locale, "目前沒有符合的歷史紀錄", "No history matches these filters")}</strong><p>{text(locale, "換一個平台、月份或關鍵字。", "Try another platform, month, or search term.")}</p></div>
              )}
            </div>
            <aside className="history-data-availability" aria-labelledby="history-data-availability-title">
              <div className="history-data-availability-heading">
                <span className="eyebrow"><Icon name="info" size={13} />DATA AVAILABILITY</span>
                <strong id="history-data-availability-title">{text(locale, "資料可得性", "Data availability")}</strong>
                <span>{text(locale, "僅反映官方頁目前公開的資訊，不代表活動狀態或額滿判定。", "This reflects information currently published on official pages. It does not verify current offer availability or sell-out status.")}</span>
              </div>
              <div className="history-data-availability-stats">
                <span><strong>{historyMonthCount}</strong> {text(locale, "已記錄月份", "months recorded")}</span>
                <span><strong>{exactHistoryCount}</strong> {text(locale, "筆含時間", "records with time")}</span>
                <span><strong>{monthOnlyHistoryCount}</strong> {text(locale, "筆僅公布月份", "records with month only")}</span>
              </div>
            </aside>
            <p className="panel-footnote"><Icon name="info" size={14} />{text(locale, "「尚不能判定先後」代表官方頁面沒有公開時間，不代表活動一定沒有提前額滿；後續同步會持續補上新月份。", "“Order cannot be determined” means the official page did not publish a time. It does not mean the offer stayed available; future syncs may add more months.")}</p>
          </section>

          <section id="sources" className={`sources-section${isHistoryView || isFavoritesView ? " app-view-hidden" : ""}`}>
            <div className="sources-heading">
              <div>
                <span className="eyebrow"><Icon name="external" size={14} />OFFICIAL SOURCES</span>
                  <h2>{text(locale, "官方入口", "Official sources")}</h2>
              </div>
              <p>{text(locale, "資料由官方活動頁整理；點擊後可回到原頁確認最新規則。", "Offers are collected from official pages. Open a source to confirm the latest terms.")}</p>
            </div>
            <div className="source-link-grid">
              {visibleSourceLinks.map((sourceLink) => <a className="source-link-card" href={sourceLink.officialSite || sourceLink.url} target="_blank" rel="noreferrer" key={sourceLink.url}><span><strong>{sourceLink.name}</strong><small>{text(locale, "開啟官方活動入口", "Open official offers")}</small></span><Icon name="external" size={16} /></a>)}
              {sourceLinks.length > visibleSourceLinks.length ? <span className="source-links-note">{text(locale, `另有 ${sourceLinks.length - visibleSourceLinks.length} 個官方來源`, `${sourceLinks.length - visibleSourceLinks.length} more official sources`)}</span> : null}
            </div>
          </section>

          <footer className="site-footer">
            <span>{text(locale, "回饋雷達 · 以官方活動內容為準", "paymentrader · Official offer terms apply")}</span>
            <span>{text(locale, "最後同步 ", "Last synced ")}{updatedTime}</span>
          </footer>
        </div>
      </div>
      <MobileBottomNavigation activeView={activeView} favoriteCount={favoriteOfferCount} />
    </main>
  );
}
