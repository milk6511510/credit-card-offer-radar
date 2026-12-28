import assert from "node:assert/strict";
import test from "node:test";

async function render(path = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${Math.random()}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${path}`, {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

test("server-renders the paymentrader campaign dashboard", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>paymentrader｜支付優惠情報 · Payment Offers<\/title>/i);
  assert.match(html, /有效活動總覽/);
  assert.match(html, /平台分類/);
  assert.match(html, /個人專區/);
  assert.match(html, /歷史軌跡/);
  assert.match(html, /aria-label="切換為英文"/);
  assert.match(html, /部分官方活動文案會以原始語言顯示/);
});

test("server-renders sign-in and password recovery routes", async () => {
  const signIn = await render("/auth/sign-in?callbackURL=%2Faccount");
  const forgotPassword = await render("/auth/forgot-password");
  const resetPassword = await render("/auth/reset-password?token=test-token");

  assert.equal(signIn.status, 200);
  const signInHtml = await signIn.text();
  assert.match(signInHtml, /以 Google 繼續/);
  assert.match(signInHtml, /把你的支付偏好，帶到每一台裝置/);
  assert.match(signInHtml, /aria-label="切換為英文"/);

  assert.equal(forgotPassword.status, 200);
  assert.match(await forgotPassword.text(), /找回你的帳號/);

  assert.equal(resetPassword.status, 200);
  assert.match(await resetPassword.text(), /設定新密碼/);
});
