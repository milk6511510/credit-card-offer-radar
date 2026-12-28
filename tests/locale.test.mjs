import assert from "node:assert/strict";
import test from "node:test";
import { translateUiText } from "../app/locale.ts";

test("locale helper leaves Traditional Chinese copy unchanged by default", () => {
  assert.equal(translateUiText("平台分類", "zh-Hant"), "平台分類");
});

test("locale helper translates interface labels and dynamic counts", () => {
  assert.equal(translateUiText("平台分類", "en-US"), "Platforms");
  assert.equal(translateUiText("顯示 5 / 18 筆", "en-US"), "Showing 5 of 18 offers");
  assert.equal(translateUiText("還有 3 筆", "en-US"), "3 more");
  assert.equal(translateUiText("篩選 街口支付 活動", "en-US"), "Filter 街口支付 offers");
  assert.equal(translateUiText("最愛 2", "en-US"), "Favorites 2");
  assert.equal(translateUiText("已優先顯示 街口支付、悠遊付", "en-US"), "Prioritized: 街口支付, 悠遊付");
  assert.equal(translateUiText("最高 5% 回饋；詳細條件請見官方活動頁", "en-US"), "Up to 5% back; see the official offer page for full terms");
});

test("locale helper preserves official campaign copy unless a UI translation is defined", () => {
  const officialCopy = "週末限定消費滿額贈點，適用指定店家。";
  assert.equal(translateUiText(officialCopy, "en-US"), officialCopy);
  assert.equal(translateUiText("  活動總覽  ", "en-US"), "  Offers  ");
  assert.equal(translateUiText("   ", "en-US"), "   ");
});
