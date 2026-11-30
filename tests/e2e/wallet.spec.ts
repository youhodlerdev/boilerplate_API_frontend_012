import { expect, test } from "@playwright/test";

const agreementRead = /\/api\/agreements\?/;
// The development build (`npm run test:e2e:dev`) turns on Frond's checks: a write to a frozen
// result or a node read outside an observer throws. Fail any journey with an uncaught page error.
const developmentBuild = process.env.E2E_BUILD === "dev";
let pageErrors: string[] = [];
test.afterEach(() => {
  if (developmentBuild) expect(pageErrors, "uncaught page errors").toEqual([]);
});
test.beforeEach(async ({ page }) => {
  pageErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.message));
  await page.route("**/api/wallet/catalog/fiat", (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route(agreementRead, (route) => route.fulfill({ json: { type: "clear" } }));
});
test("disabled wallet is usable, responsive, and honest about missing integration", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Sign in to your wallet", exact: true }),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page).toHaveTitle("MoliPagos — Wallet");
  await expect(page.getByRole("link", { name: "MoliPagos website" })).toHaveAttribute("href", "https://www.molipagos.com/");
  await expect(page.getByRole("navigation")).toHaveCount(0);
  await expect(page.locator(".app-shell")).toHaveCount(0);
  await expect(
    page.getByText("Connection is not configured yet", { exact: true }),
  ).toBeVisible();
  await expect(page.locator("body")).not.toContainText("1,000");
  await page.getByRole("link", { name: "Learn more", exact: true }).click();
  await expect(page).toHaveURL(/\/help$/);
  await expect(page.locator('a[href="/settings"]')).toHaveCount(0);
  await page.goto("/login");
  await expect(
    page.getByRole("button", { name: "Sign in" }),
  ).toBeDisabled();
  await expect(page.getByLabel("Password", { exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "New here? Create an account" }).click();
  await expect(page).toHaveURL(/\/register$/);
  await expect(page.getByText("Registration is not available yet.", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Create account", exact: true })).toBeDisabled();
  await page.getByRole("link", { name: "Already have an account? Sign in" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/help");
  await page
    .getByText("How do I get started?", { exact: true })
    .click();
  await expect(page.locator("details[open]")).toContainText("Use your organization");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every((m) => m.scrollWidth <= m.clientWidth),
    ),
  ).toBe(true);
  expect(errors).toEqual([]);
});
test("known routes load directly and API/asset misses remain errors", async ({
  page,
  request,
}) => {
  test.slow();
  for (const path of ["/", "/accounts", "/accounts/11111111-1111-4111-8111-111111111111", "/accounts/11111111-1111-4111-8111-111111111111/assets/USDC", "/history", "/settings", "/settings?from=direct", "/address-book",
    "/profile", "/profile/verification", "/profile/security", "/profile/connection"]) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Sign in to your wallet", exact: true })).toBeVisible();
    await expect(page.locator(".app-shell")).toHaveCount(0);
  }
  expect((await request.get("/api/accounts")).status()).toBe(503);
  expect((await request.get("/api/verification")).status()).toBe(503);
  expect((await request.get("/api/not-found")).status()).toBe(404);
  expect((await request.get("/assets/missing.js")).status()).toBe(404);
});

test("wallet entry waits for the current agreements and preserves the requested page", async ({ page }) => {
  const terms = {
    code: "wallet_terms", version: "2026-11-25.2", locale: "en", title: "Wallet terms",
    content: Array.from({ length: 36 }, (_, index) => `Paragraph ${index + 1}. These are test conditions.`).join("\n\n"),
  };
  const disclosure = { ...terms, code: "wallet_disclosure", title: "Wallet disclosure", content: "Fixture disclosure." };
  let progress = 0;
  await page.route("**/api/status", route => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", route => route.fulfill({ json: {
    state: "authenticated", capabilities: [], csrfToken: "ui-test-only",
    principal: { display_name: "Alice Customer", email: "alice@example.test" },
  } }));
  const agreementState = () => progress === 0
    ? { type: "terms_and_conditions", trigger: "onboarding", document: terms }
    : progress === 1 ? { type: "terms_and_conditions", trigger: "post_verification", document: disclosure } : { type: "clear" };
  await page.route(/\/api\/agreements\?/, route => route.fulfill({ json: agreementState() }));
  await page.route(/\/api\/agreements\/accept\?/, route => {
    const expected = progress === 0 ? terms : disclosure;
    expect(route.request().postDataJSON()).toEqual({
      document: { code: expected.code, version: expected.version }, locale: expected.locale,
    });
    expect(route.request().headers()["x-csrf-token"]).toBe("ui-test-only");
    progress++;
    return route.fulfill({ json: agreementState() });
  });
  await page.goto("/profile");
  const dialog = page.getByRole("dialog", { name: "Review agreements" });
  const accept = dialog.getByRole("button", { name: "Accept agreement" });
  await expect(dialog.getByRole("heading", { name: "Wallet terms" })).toBeVisible();
  await expect(accept).toBeDisabled();
  await expect(page.getByRole("heading", { name: "My profile" })).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  await dialog.getByRole("region", { name: "Wallet terms" }).press("End");
  await expect(accept).toBeEnabled();
  await accept.click();
  await expect(dialog.getByRole("heading", { name: "Wallet disclosure" })).toBeVisible();
  await accept.click();
  await expect(dialog).toHaveCount(0);
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("heading", { name: "My profile" })).toBeVisible();

  progress = 1;
  disclosure.version = "2026-11-25.3";
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(dialog.getByText("Version 2026-11-25.3")).toBeVisible();
  await accept.click();
  await expect(page.getByRole("heading", { name: "My profile" })).toBeVisible();
});

test("profile aligns with Overview and keeps verification and authenticator settings", async ({ page }) => {
  let status: "not_verified" | "verified" | "unavailable" = "not_verified";
  let signedIn = true;
  let canManage = false;
  let localPreview = false;
  await page.route("**/api/status", (route) => route.fulfill({
    json: { integration: "configured", sessions: true, signup: true, localSimulation: true },
  }));
  await page.route("**/api/session", (route) => route.fulfill({
    json: signedIn ? {
      state: "authenticated", capabilities: ["accounts.read", "clients.read"],
      csrfToken: "ui-test-only",
      principal: { display_name: "Alice Customer", email: "alice@example.com" },
    } : { state: "anonymous", csrfToken: "ui-test-only" },
  }));
  await page.route("**/api/accounts", (route) => route.fulfill({
    json: { items: [], next_page_token: null },
  }));
  await page.route("**/api/auth/totp", (route) => route.fulfill({ json: { enabled: false, canManage } }));
  await page.route("**/api/auth/totp/setup", (route) => {
    expect(route.request().postDataJSON()).toEqual({ password: "fixture-password" });
    return route.fulfill({ json: { qr: "data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E", secret: "TESTFIXTURE" } });
  });
  await page.route("**/api/auth/totp/enable", (route) => {
    expect(route.request().postDataJSON()).toEqual({ code: "123456" });
    expect(route.request().headers()["x-csrf-token"]).toBe("ui-test-only");
    signedIn = false;
    return route.fulfill({ json: { state: "signed_out", enabled: true } });
  });
  await page.route("**/api/verification", (route) => status === "unavailable"
    ? route.fulfill({ status: 502, json: { error: { code: "upstream_unavailable" } } })
    : route.fulfill({ json: { status, localPreview, linkAvailable: status === "not_verified" && !localPreview } }));

  await page.goto("/");
  const overviewTitle = await page.getByRole("heading", { name: "Overview", exact: true }).boundingBox();
  const overviewStatus = page.getByRole("region", { name: "Verify your identity to unlock funding" })
    .getByRole("link", { name: "Start verification", exact: true });
  await expect(page.getByText("Not verified", { exact: true })).toHaveCount(0);
  const sandboxNotice = "Local sandbox · test funds and payment details";
  await expect(page.getByRole("banner").getByText(sandboxNotice)).toBeVisible();
  await expect(page.getByRole("main").getByText(sandboxNotice)).toHaveCount(0);
  await expect(overviewStatus).toHaveAttribute("href", "/profile/verification");
  await page.getByRole("link", { name: "My profile", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  const profile = page.getByRole("main");
  await expect(profile.getByRole("heading", { name: "My profile", exact: true })).toBeVisible();
  const profileTitle = await profile.getByRole("heading", { name: "My profile", exact: true }).boundingBox();
  expect(profileTitle!.x).toBeCloseTo(overviewTitle!.x, 0);
  await expect(profile.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("banner").getByRole("button", { name: "Sign out" })).toHaveCount(0);
  await expect(profile.getByText("Alice Customer", { exact: true })).toBeVisible();
  await expect(profile.getByText("alice@example.com", { exact: true })).toBeVisible();
  const identity = (await profile.locator(".profile-identity").boundingBox())!;
  const settingsPanel = (await profile.locator(".profile-links").boundingBox())!;
  const settings = (await profile.getByRole("heading", { name: "Account settings" }).boundingBox())!;
  expect(settings.x).toBeCloseTo(identity.x, 0);
  expect(settings.y).toBeGreaterThan(identity.y + identity.height);
  await expect(page.getByText(sandboxNotice)).toHaveCount(1);
  await expect(profile.getByRole("link", { name: "Two-step verification", exact: true })).toContainText("Not set up");
  await expect(profile.getByRole("link", { name: "Connection", exact: true })).toHaveCount(0);
  await expect(page.getByRole("navigation").getByRole("link", { name: "Connection", exact: true })).toHaveCount(0);
  await expect(profile.getByLabel("Current password")).toHaveCount(0);
  await expect(profile.getByRole("button", { name: "Refresh status" })).toHaveCount(0);
  await profile.getByRole("link", { name: "Customer verification", exact: true }).click();
  await expect(page).toHaveURL(/\/profile\/verification$/);
  const startVerification = profile.getByRole("link", { name: "Start verification" });
  await expect(startVerification).toHaveAttribute("href", "/api/verification/link");
  await expect(profile.getByText("Continue to Sumsub to complete verification.")).toBeVisible();

  const refresh = page.getByRole("button", { name: "Refresh status", exact: true });
  localPreview = true;
  await refresh.click();
  await expect(profile.getByRole("heading", { name: "Sumsub link unavailable" })).toBeVisible();
  const verificationPanel = (await profile.getByRole("region", { name: "Sumsub link unavailable" }).boundingBox())!;
  expect(verificationPanel.x).toBeCloseTo(settingsPanel.x, 0);
  expect(verificationPanel.width).toBeCloseTo(settingsPanel.width, 0);
  await expect(startVerification).toHaveCount(0);
  localPreview = false;
  status = "unavailable";
  await refresh.click();
  await expect(page.getByText("Verification status unavailable", { exact: true })).toBeVisible();
  await expect(page.getByText("Not verified", { exact: true })).toHaveCount(0);
  status = "verified";
  await refresh.click();
  await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  await expect(startVerification).toHaveCount(0);
  await page.reload();
  await expect(page.getByText("Verified", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Interface language" }).click();
  await page.getByRole("option", { name: "Español" }).click();
  await expect(profile.getByRole("heading", { name: "Verificación del cliente", exact: true })).toBeVisible();
  await expect(profile.getByText("Verificada", { exact: true })).toBeVisible();
  await expect(page).toHaveTitle("MoliPagos — Billetera");
  await expect(page.locator('meta[property="og:locale"]')).toHaveAttribute("content", "es_ES");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every((m) => m.scrollWidth <= m.clientWidth))).toBe(true);

  await page.getByRole("button", { name: "Idioma de la interfaz" }).click();
  await page.getByRole("option", { name: "English" }).click();
  for (const legacyRoute of ["/settings", "/profile/connection"]) {
    await page.goto(legacyRoute);
    await expect(page).toHaveURL(/\/profile$/);
  }
  await profile.getByRole("link", { name: "Two-step verification" }).click();
  await expect(page).toHaveURL(/\/profile\/security$/);
  await expect(profile.getByText(/In this local preview, you can view your settings/)).toBeVisible();
  await expect(profile.getByRole("button", { name: "Set up authenticator" })).toHaveCount(0);
  canManage = true;
  await page.reload();
  await expect(profile.getByLabel("Current password")).toHaveCount(0);
  await profile.getByRole("button", { name: "Set up authenticator" }).click();
  await expect(profile.getByLabel("Current password")).toBeFocused();
  await profile.getByLabel("Current password").fill("fixture-password");
  await profile.getByRole("button", { name: "Continue", exact: true }).click();
  await expect(profile.getByRole("img", { name: "Authenticator setup QR code" })).toBeVisible();
  await expect(profile.getByLabel("Verification code", { exact: true })).toBeFocused();
  await profile.getByLabel("Verification code", { exact: true }).fill("123456");
  await profile.getByRole("button", { name: "Enable authenticator" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("registration validates credentials and preserves resumable error state", async ({page}) => {
  let submissions=0;
  await page.route("**/api/status", route=>route.fulfill({json:{integration:"configured",sessions:true,signup:true}}));
  await page.route("**/api/session", route=>route.fulfill({json:{state:"anonymous",csrfToken:"ui-test-only"}}));
  await page.route("**/api/auth/signup", route=>{submissions++;return route.fulfill({status:409,json:{error:{code:"signup_pending"}}});});
  await page.goto("/login");
  await page.getByRole("link",{name:"New here? Create an account"}).click();
  await expect(page).toHaveURL(/\/register$/);
  // The display name comes first, then the email address used to sign in.
  await expect(page.locator(".login-fields input:not([type=hidden])").first()).toHaveAttribute("autocomplete", "name");
  await expect(page.locator(".login-fields input:not([type=hidden])").nth(1)).toHaveAttribute("autocomplete", "email");
  await page.getByLabel("Name",{exact:true}).fill("Alice Smith");
  await page.getByLabel("Email address",{exact:true}).fill("alice@example.com");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("short");
  await password.press("Tab");
  const reveal = page.getByRole("button", { name: "Show password", exact: true });
  await expect(reveal).toBeFocused();
  await reveal.press("Space");
  await expect(password).toHaveAttribute("type", "text");
  await expect(reveal).toHaveAttribute("aria-pressed", "true");
  await expect(password).toHaveValue("short");
  await page.getByLabel("Confirm password",{exact:true}).fill("other");
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByText("Use at least 8 characters.").first()).toBeVisible();
  expect(submissions).toBe(0);
  await reveal.press("Space");
  await expect(password).toHaveAttribute("type", "password");
  await password.fill("test-password");
  await page.getByLabel("Confirm password",{exact:true}).fill("wrong-password");
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByText("Passwords do not match.", {exact:true})).toBeVisible();
  expect(submissions).toBe(0);
  await page.getByLabel("Confirm password",{exact:true}).fill("test-password");
  await page.getByRole("button",{name:"Create account",exact:true}).click();
  await expect(page.getByText(/Your registration is saved/)).toBeVisible();
  await expect(page.getByLabel("Name",{exact:true})).toHaveValue("Alice Smith");
  await expect(page.getByLabel("Email address",{exact:true})).toHaveValue("alice@example.com");
  await expect(page.getByLabel("Password",{exact:true})).toHaveValue("");
  expect(submissions).toBe(1);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every((m) => m.scrollWidth <= m.clientWidth))).toBe(true);
});

test("a failed sign-in shows a toast and clears the password without a field error", async ({ page }) => {
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true, signup: true } }));
  await page.route("**/api/session", (route) => route.fulfill({ json: { state: "anonymous", csrfToken: "ui-test-only" } }));
  await page.route("**/api/auth/login", (route) => route.fulfill({ status: 401, json: { error: { code: "invalid_credentials" } } }));
  await page.goto("/login");
  await page.getByLabel("Email address", { exact: true }).fill("alice@example.com");
  const password = page.getByLabel("Password", { exact: true });
  await password.fill("wrong-password");
  await password.press("Enter");
  await expect(page.locator("[data-sonner-toast]")).toHaveCount(1);
  await expect(password).toHaveValue("");
  await page.waitForTimeout(400);
  await expect(page.locator(".field-error")).toHaveCount(0);
  await expect(page.getByLabel("Email address", { exact: true })).toHaveValue("alice@example.com");
});

test("sign-in focuses the authenticator code after the challenge loads", async ({ page }) => {
  await page.route("**/api/status", (route) => route.fulfill({
    json: { integration: "configured", sessions: true, signup: true },
  }));
  let signedIn = false;
  await page.route("**/api/session", (route) => route.fulfill({
    json: { state: signedIn ? "authenticated" : "anonymous", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" },
  }));
  await page.route("**/api/auth/login", (route) => route.fulfill({
    json: { state: "mfa_required", csrfToken: "mfa-ui-test-only" },
  }));
  await page.route("**/api/auth/mfa", (route) => {
    signedIn = true;
    return route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } });
  });
  await page.route("**/api/accounts", (route) => route.fulfill({ json: { items: [] } }));

  const target = "/history?family=conversions";
  await page.goto(target);
  await expect(page).toHaveURL("/login");
  await page.reload();
  await page.getByLabel("Email address", { exact: true }).fill("alice@example.com");
  await page.getByLabel("Password", { exact: true }).fill("test-password");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Verify your sign-in" })).toBeVisible();
  await expect(page.getByLabel("Verification code")).toBeFocused();
  await page.getByLabel("Verification code").fill("123456");
  await page.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(page).toHaveURL(target);
  await expect(page.getByRole("button", { name: "Conversions", exact: true })).toHaveAttribute("aria-pressed", "true");
});

test("Overview lists accounts at full width and history searches all account pages", async ({ page }, testInfo) => {
  await page.clock.setFixedTime(new Date(2026, 0, 20, 12));
  const main = { id: "11111111-1111-4111-8111-111111111111", status: "active", display_name: "Main" };
  const reserve = { id: "22222222-2222-4222-8222-222222222222", status: "active", display_name: "Réserve" };
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", (route) => route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } }));
  await page.route("**/api/verification", (route) => route.fulfill({ json: { status: "not_verified", linkAvailable: false } }));
  await page.route(/\/api\/accounts\/[^/]+\/(balances|history)/, (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/wallet/accounts/*/crypto-deposit-networks?*", (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/wallet/accounts/*/readiness", (route) => route.fulfill({ json: { routes: [] } }));
  await page.route("**/api/wallet/catalog/networks", (route) => route.fulfill({ json: {
    items: [{ code: "solana", display_name: "Solana", assets: ["SOL"], active: true }], next_page_token: null,
  } }));
  await page.route("**/api/wallet/catalog/pairs", (route) => route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/accounts*", (route) => {
    const url = new URL(route.request().url());
    const secondPage = url.searchParams.get("page_token") === "next";
    return route.fulfill({ json: secondPage
      ? { items: [reserve], next_page_token: null }
      : { items: [main, reserve], next_page_token: null } });
  });
  await page.goto("/");
  const list = page.getByRole("list", { name: "My accounts" });
  const header = page.locator(".topbar-actions");
  const controls = [header.getByRole("button", { name: "Interface language" }),
    header.getByRole("link", { name: "Help" }), header.getByRole("link", { name: "My profile" })];
  for (const control of controls) {
    await control.focus();
    expect((await control.boundingBox())?.height).toBe(44);
  }
  const accountRows = list.getByRole("listitem");
  await expect(accountRows).toHaveCount(2);
  const first = (await accountRows.first().boundingBox())!;
  const second = (await accountRows.last().boundingBox())!;
  const title = (await page.getByRole("heading", { name: "Overview", exact: true }).boundingBox())!;
  const heading = (await page.getByRole("heading", { name: "My accounts", exact: true }).boundingBox())!;
  const listBox = (await list.boundingBox())!;
  expect(heading.x).toBeCloseTo(title.x, 0);
  expect(listBox.x).toBeCloseTo(heading.x + 1, 0);
  expect(first.width).toBeCloseTo(listBox.width, 0);
  expect(second.width).toBeCloseTo(first.width, 0);
  expect(second.y).toBeGreaterThan(first.y);
  const accountsNav = page.locator(".sidebar nav a[href='/accounts']");
  if (testInfo.project.name === "mobile") {
    await page.getByRole("button", { name: "Open menu" }).click();
    await expect(accountsNav).toBeVisible();
    await page.getByRole("button", { name: "Close menu" }).click();
    await expect(accountsNav).toBeHidden();
  }
  const navMetrics = () => accountsNav.evaluate(el => ({ weight: getComputedStyle(el).fontWeight, height: el.getBoundingClientRect().height }));
  const inactiveMetrics = await navMetrics();
  await accountRows.last().click({ position: { x: Math.floor(second.width / 2), y: Math.floor(second.height / 2) } });
  await expect(page).toHaveURL(`/accounts/${reserve.id}`);
  await expect(accountsNav).toHaveClass(/active/);
  expect(await navMetrics()).toEqual(inactiveMetrics);

  await page.route("**/api/accounts", (route) =>
    route.fulfill({ json: { items: [main], next_page_token: "next" } }));
  await page.route("**/api/wallet/capabilities", (route) => route.fulfill({ json: { capabilities: [] } }));
  await page.goto("/accounts");
  const filter = page.getByRole("button", { name: "Account All accounts" });
  await filter.press("ArrowDown");
  const accountSearch = page.getByRole("combobox", { name: "Search by account name or ID" });
  await accountSearch.fill("unknown");
  await expect(page.getByText("No matching accounts", { exact: true })).toBeVisible();
  await accountSearch.fill(reserve.id);
  await accountSearch.press("Enter");
  await expect(page.getByRole("heading", { name: "Réserve" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Main", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Between accounts", exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Account Réserve" }).click();
  await page.getByRole("option", { name: "All accounts" }).click();
  await expect(page.getByRole("heading", { name: "Main", exact: true })).toBeVisible();
  await page.goto(`/history?account=${reserve.id}&family=deposits`);
  const trigger = page.getByRole("button", { name: "Account Réserve" });
  await trigger.press("ArrowDown");
  const search = page.getByRole("combobox", { name: "Search by account name or ID" });
  await expect(search).toBeFocused();
  await search.fill("reserve");
  await expect(page.getByRole("option", { name: "Réserve" })).toBeVisible();
  await expect(page.getByRole("option", { name: "Main" })).toHaveCount(0);
  await search.fill("resrve");
  await expect(page.getByRole("option", { name: "Réserve" })).toBeVisible();
  await search.fill("unknown");
  await expect(page.getByText("No matching accounts")).toBeVisible();
  await search.press("Escape");
  await expect(trigger).toBeFocused();
  await trigger.click();
  await search.fill(main.id);
  const historyRequest = page.waitForRequest((req) => new URL(req.url()).pathname === `/api/accounts/${main.id}/history`);
  await search.press("Enter");
  await historyRequest;
  await expect(page.getByRole("button", { name: "Account Main" })).toBeFocused();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every((m) => m.scrollWidth <= m.clientWidth))).toBe(true);

  const operation = (day: number) => ({
    id: `10000000-0000-4000-8000-${String(day).padStart(12, "0")}`,
    created_at: new Date(Date.UTC(2026, 0, day)).toISOString(),
    principal_amount: { currency: "EUR", value: String(day) },
    status: "settled",
  });
  await page.route(`**/api/accounts/${main.id}/history?*`, (route) => {
    const more = new URL(route.request().url()).searchParams.has("page_token");
    return route.fulfill({ json: more
      ? { items: [operation(1)], next_page_token: null }
      : { items: Array.from({ length: 20 }, (_, index) => operation(21 - index)), next_page_token: "older" } });
  });
  await page.route(`**/api/accounts/${reserve.id}/history?*`, (route) =>
    route.fulfill({ json: { items: [operation(22), operation(21)], next_page_token: null } }));
  await page.getByRole("button", { name: "Account Main" }).click();
  await page.getByRole("option", { name: "All accounts", exact: true }).click();
  const rows = page.getByRole("table").getByRole("row");
  await expect(rows.nth(1)).toContainText("Réserve");
  await expect(rows.nth(2)).toContainText("Main");
  await expect(page.getByText(operation(21).id, { exact: true })).toHaveCount(1);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText(operation(1).id, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Previous", exact: true }).click();
  await expect(page.getByText(operation(22).id, { exact: true })).toBeVisible();
  const filters = page.getByRole("form", { name: "Transaction filters" });
  await expect(filters).toBeHidden();
  await page.getByRole("button", { name: "Filters", exact: true }).click();
  await filters.getByRole("button", { name: "Asset", exact: true }).click();
  await filters.getByRole("combobox", { name: "Search assets" }).fill("eur");
  const eur = filters.getByRole("option", { name: "EUR", exact: true });
  await expect(eur.locator(".asset-icon")).toBeVisible();
  await eur.click();
  await filters.getByRole("button", { name: "Status", exact: true }).click();
  await filters.getByRole("option", { name: "Settled", exact: true }).click();
  await filters.getByLabel("Transaction ID").fill(operation(1).id);
  await filters.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText(operation(1).id, { exact: true })).toBeVisible();
  await expect(rows).toHaveCount(2);
  await filters.getByRole("button", { name: "Date range" }).click();
  const calendar = page.getByRole("dialog", { name: "Choose date range" });
  await expect(calendar.getByRole("grid")).toHaveCount(testInfo.project.name === "mobile" ? 1 : 2);
  await calendar.getByRole("button", { name: /January 15th, 2026/ }).click();
  await calendar.getByRole("button", { name: /January 21st, 2026/ }).click();
  const normalDay = calendar.getByRole("button", { name: /January 3rd, 2026/ });
  const middleDay = calendar.getByRole("button", { name: /January 17th, 2026/ });
  const dayFont = await normalDay.evaluate(day => getComputedStyle(day).fontSize);
  await expect(middleDay).toHaveCSS("font-size", dayFont);
  await expect(middleDay).toHaveCSS("font-weight", "400");
  await expect(calendar.getByRole("button", { name: /January 21st, 2026/ })).toHaveCSS("color", "rgb(255, 255, 255)");
  await calendar.getByRole("button", { name: "Done", exact: true }).click();
  await expect(filters.getByRole("button", { name: "Date range" })).toBeFocused();
  await filters.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByRole("heading", { name: "No matching transactions on this page" })).toBeVisible();
  await filters.getByRole("button", { name: "Clear filters" }).click();
  await expect(page.getByText(operation(22).id, { exact: true })).toBeVisible();
  await filters.getByRole("button", { name: "Date range" }).click();
  await calendar.getByRole("button", { name: /January 15th, 2026/ }).click();
  await calendar.getByRole("button", { name: /January 31st, 2026/ }).press("ArrowRight");
  await expect(calendar.getByRole("button", { name: /February 1st, 2026/ })).toBeFocused();
  await calendar.getByRole("button", { name: /February 14th, 2026/ }).click();
  await expect(calendar.locator(".rdp-range_end")).toHaveText("14");
  await calendar.getByRole("button", { name: "Clear dates" }).click();
  await calendar.getByRole("button", { name: "Done", exact: true }).click();
  const filteredPages: string[] = [];
  await page.route(`**/api/accounts/${main.id}/history?*`, (route) => {
    const token = new URL(route.request().url()).searchParams.get("page_token") ?? "1";
    filteredPages.push(token);
    const index = Number(token);
    return route.fulfill({ json: {
      items: [{
        ...operation(10 - index),
        principal_amount: { currency: index === 4 ? "SOL" : "EUR", value: "10" },
      }],
      next_page_token: index < 4 ? String(index + 1) : null,
    } });
  });
  await filters.getByRole("button", { name: "Asset", exact: true }).click();
  await filters.getByRole("option", { name: "SOL", exact: true }).click();
  await filters.getByRole("button", { name: "Apply filters" }).click();
  await expect(page.getByText("Continue to the next page to search older transactions.")).toBeVisible();
  expect(filteredPages).toEqual(["1", "2", "3"]);
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("10 SOL", { exact: true })).toBeVisible();
  await expect(page.getByText("Page 2", { exact: true })).toBeVisible();
  expect(filteredPages).toEqual(["1", "2", "3", "4"]);
  await page.getByRole("button", { name: "Filters (1)" }).click();
  const chip = page.getByRole("button", { name: "Remove filter: SOL" });
  await chip.focus();
  await chip.press("Enter");
  await expect(page.getByRole("button", { name: "Filters", exact: true })).toBeFocused();
  await expect(page).not.toHaveURL(/asset=SOL/);
});

test("history merges transaction types across accounts and restores the selected scope", async ({ page }) => {
  const accounts = [{ id: "main", display_name: "Main", status: "active" }, { id: "reserve", display_name: "Reserve", status: "active" }];
  const entries = [
    { accounts: ["reserve"], family: "withdrawals", id: "withdrawal", day: 4 },
    { accounts: ["main", "reserve"], family: "internal-transfers", id: "transfer", day: 3 },
    { accounts: ["main"], family: "conversions", id: "exchange", day: 2 },
    { accounts: ["reserve"], family: "deposits", id: "deposit", day: 1 },
  ].map((entry) => ({ ...entry, operation: {
    id: entry.id, created_at: `2026-11-0${entry.day}T12:00:00Z`, status: "settled",
    principal_amount: { currency: "USD", value: String(entry.day) },
  } }));
  await page.route("**/api/**", (route) => agreementRead.test(route.request().url()) ? route.fallback()
    : route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", (route) => route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } }));
  await page.route("**/api/accounts", (route) => route.fulfill({ json: { items: accounts } }));
  await page.route("**/api/accounts/*/history?*", (route) => {
    const url = new URL(route.request().url());
    const account = url.pathname.split("/").at(-2)!;
    const items = entries.filter((entry) => entry.accounts.includes(account) && entry.family === url.searchParams.get("family"));
    return route.fulfill({ json: { items: items.map(({ operation }) => operation) } });
  });
  await page.route("**/api/wallet/accounts/reserve/operations/withdrawals/withdrawal", (route) => route.fulfill({ json: entries[0].operation }));
  await page.goto("/history");
  const rows = page.getByRole("table").locator("tbody tr");
  await expect(rows).toHaveCount(4);
  await expect(rows.locator("small")).toHaveText(entries.map(({ id }) => id));
  await expect(rows.first().getByRole("link", { name: "Reserve" })).toHaveAttribute("href", "/accounts/reserve");
  await rows.first().getByRole("button", { name: "Withdrawal" }).click();
  const receipt = page.getByRole("dialog", { name: "Withdrawal", exact: true });
  await expect(receipt).toContainText("4 USD");
  await expect(receipt.getByText("Settled", { exact: true })).toBeVisible();
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined }));
  await receipt.getByRole("button", { name: "Copy" }).click();
  await expect(receipt.getByRole("status")).toHaveText("Copy manually");
  await page.evaluate(() => Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
    writeText: (value: string) => value === "withdrawal" ? Promise.resolve() : Promise.reject(),
  } }));
  await receipt.getByRole("button", { name: "Copy" }).click();
  await expect(receipt.getByRole("status")).toHaveText("Copied");
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Account All accounts" }).click();
  await page.getByRole("option", { name: "Reserve" }).click();
  await expect(rows).toHaveCount(3);
  const types = page.getByRole("group", { name: "Transaction type" });
  await types.getByRole("button", { name: "Deposits" }).click();
  await expect(rows).toHaveCount(1);
  await page.reload();
  await expect(rows.first()).toContainText("deposit");
  await page.goBack();
  await expect(types.getByRole("button", { name: "All types" })).toHaveAttribute("aria-pressed", "true");
  await expect(rows).toHaveCount(3);
  await page.goBack();
  await expect(rows).toHaveCount(4);
  await page.goForward();
  await expect(page.getByRole("button", { name: "Account Reserve" })).toBeVisible();
  await expect(rows).toHaveCount(3);
});

test("financial forms show their options before verification and gate submission", async ({ page }) => {
  test.slow();
  const main = { id: "11111111-1111-4111-8111-111111111111", status: "active", display_name: "Main" };
  const reserve = { id: "22222222-2222-4222-8222-222222222222", status: "active", display_name: "Reserve" };
  reserve.status = "suspended";
  let verified = false;
  let funded = false;
  let previewCalls = 0;
  let confirmCalls = 0;
  const intentId = "33333333-3333-4333-8333-333333333333";
  const savedRecipientId = "44444444-4444-4444-8444-444444444444";
  const savedAddress = "So11111111111111111111111111111111111111112";
  const pair = { active: true, min_source_amount: "1", max_source_amount: "1000" };
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", (route) => route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } }));
  await page.route("**/api/verification", (route) => route.fulfill({ json: {
    status: verified ? "verified" : "not_verified", linkAvailable: !verified,
  } }));
  await page.route("**/api/accounts", (route) => route.fulfill({ json: { items: [main, reserve], next_page_token: null } }));
  await page.route(`**/api/accounts/${main.id}`, (route) => route.fulfill({ json: main }));
  await page.route("**/api/accounts/*/balances", (route) => route.fulfill({ json: {
    items: funded && route.request().url().includes(main.id) ? [
      { asset: "USD", available: "100", held: "0", total: "100" },
      { asset: "USDC", available: "12", held: "3", total: "15" },
    ] : [],
  } }));
  await page.route("**/api/wallet/capabilities", (route) => route.fulfill({ json: {
    capabilities: verified ? ["conversions.create", "withdrawals.create", "internal_transfers.create"] : [],
  } }));
  await page.route("**/api/wallet/accounts/*/crypto-deposit-networks?*", (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/wallet/accounts/*/intents", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/wallet/accounts/*/destinations?*", (route) => {
    const crypto = new URL(route.request().url()).searchParams.get("rail") === "crypto";
    return route.fulfill({ json: { items: funded && crypto ? [{
      id: savedRecipientId, rail_class: "crypto", status: "active",
      crypto_routing: { asset: "USDC", label: "Savings", network: "solana",
        destination: { address: savedAddress, memo: "saved memo" } },
    }] : [], next_page_token: null } });
  });
  await page.route("**/api/wallet/accounts/*/withdrawal-assets?*", (route) => {
    const isCrypto = new URL(route.request().url()).searchParams.get("rail") === "crypto";
    return route.fulfill({ json: { items: isCrypto ? ["SOL", "USDC", "AVAX"] : ["EUR", "CHF", "USD"], next_page_token: null } });
  });

  await page.route("**/api/wallet/accounts/*/crypto-withdrawal-networks", (route) =>
    route.fulfill({ json: {
      items: [
        { code: "ethereum", display_name: "Ethereum", active: true, assets: ["USDC"], available_assets: [] },
        { code: "solana", display_name: "Solana", active: true, assets: ["SOL", "USDC"], available_assets: ["SOL", "USDC"] },
      ],
      next_page_token: null,
    } }));
  await page.route("**/api/wallet/catalog/pairs", (route) => route.fulfill({ json: {
    items: [
      { ...pair, id: "one", source_currency: "USD", target_currency: "EUR", max_source_amount: "75.000000000000000001" },
      { ...pair, id: "two", source_currency: "USD", target_currency: "USDC" },
      { ...pair, id: "three", source_currency: "BTC", target_currency: "USD" },
      { ...pair, active: false, id: "four", source_currency: "BTC", target_currency: "JPY" },
    ],
    next_page_token: null,
  } }));
  await page.route("**/api/wallet/accounts/*/preview", (route) => {
    previewCalls++;
    return route.fulfill({ json: {
      id: intentId,
      command: route.request().postDataJSON(),
      preview: { fee_summary: { total: { value: "1", currency: "USD" } } },
    } });
  });
  await page.route(`**/api/wallet/intents/${intentId}/confirm`, (route) => {
    confirmCalls++;
    return route.fulfill({ status: 422, json: { error: { code: "client_verification_required" } } });
  });
  await page.goto("/accounts");
  const account = page.locator(`[id="${main.id}"]`);
  const dialog = page.getByRole("dialog");
  const verification = dialog.getByRole("link", { name: "Verification required" });
  await expect(account.getByRole("button", { name: "Exchange", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Between accounts", exact: true })).toHaveCount(0);
  reserve.status = "active";
  await page.reload();
  await account.getByRole("button", { name: "Exchange", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "From", exact: true }).locator("span").first()).toHaveText("BTC");
  await expect(dialog.getByRole("button", { name: "To", exact: true }).locator("span").first()).toHaveText("USD");
  await expect(dialog.getByRole("button", { name: "To", exact: true })).toContainText("available");
  await dialog.getByText("To", { exact: true }).click();
  await expect(dialog.getByRole("button", { name: "To", exact: true })).toHaveAttribute("aria-expanded", "false");
  await dialog.getByRole("button", { name: "To", exact: true }).click();
  await expect(page.getByRole("option", { name: "JPY", exact: true })).toHaveCount(0);
  await page.getByRole("combobox", { name: "Search options" }).press("Escape");
  await dialog.getByRole("button", { name: "From", exact: true }).click();
  await page.getByRole("option", { name: "USD", exact: true }).click();
  await dialog.getByRole("button", { name: "To", exact: true }).click();
  const usdc = page.getByRole("option", { name: "USDC", exact: true });
  await expect.poll(() => usdc.evaluate((item) => {
    const bounds = item.getBoundingClientRect();
    return item.contains(document.elementFromPoint(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2));
  })).toBe(true);
  await usdc.click();
  await dialog.getByLabel("Amount", { exact: true }).fill("10");
  await expect(verification).toHaveAttribute("href", "/profile/verification");
  await expect(dialog.getByRole("button", { name: "Preview", exact: true })).toHaveCount(0);
  await dialog.getByLabel("Amount", { exact: true }).press("Enter");
  expect(previewCalls).toBe(0);
  await dialog.getByRole("heading", { name: "Exchange", exact: true }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "To", exact: true }).click();
  await page.mouse.click(4, 4);
  await expect(dialog).toHaveCount(0);

  // Withdrawals offer the assets the customer keeps in the account: added on the account page, or funded.
  // AVAX is withdrawable but was never added, so it stays out of the list.
  const keptAssets = `projectspodone.asset-wallets.customer.${main.id}`;
  await page.evaluate((key) => localStorage.setItem(key,
    JSON.stringify({ added: ["SOL", "USDC", "EUR", "CHF", "USD"], hidden: [], removed: {} })), keptAssets);
  await account.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true }).locator("span").first()).toHaveText("SOL");
  await dialog.getByRole("button", { name: "Asset", exact: true }).click();
  await expect(page.getByRole("option")).toHaveText([/^SOL/, /^USDC/]);
  await page.getByRole("combobox", { name: "Search options" }).press("Escape");
  await expect(dialog.getByRole("button", { name: "Network", exact: true })).toBeEnabled();
  await expect(dialog.getByLabel("Address", { exact: true })).toBeVisible();
  await expect(verification).toBeVisible();
  await dialog.getByRole("button", { name: "Fiat", exact: true }).click();
  await dialog.getByRole("button", { name: "Address book", exact: true }).click();
  await expect(dialog.getByText("No recipients for this asset", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true }).locator("span").first()).toHaveText("CHF");
  await dialog.getByRole("button", { name: "Asset", exact: true }).click();
  await expect(page.getByRole("option", { name: "SOL", exact: true })).toHaveCount(0);
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true })).toContainText("0 EUR available");
  // The source account is a picker too, with the same balance figure.
  await expect(dialog.getByRole("button", { name: "From account", exact: true })).toContainText("0 EUR available");
  await expect(dialog.getByRole("button", { name: "Max", exact: true })).toBeDisabled();
  await expect(verification).toBeVisible();
  await page.keyboard.press("Escape");
  await account.getByRole("button", { name: "Between accounts", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "To account" })).toContainText("Reserve");
  await dialog.getByRole("button", { name: "Asset", exact: true }).click();
  await expect(page.getByRole("option", { name: "CHF", exact: true })).toBeVisible();
  await expect(page.getByRole("option", { name: "SOL", exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Search options" }).press("Escape");
  await verification.click();
  await expect(page).toHaveURL(/\/profile\/verification$/);
  expect(previewCalls).toBe(0);
  expect(confirmCalls).toBe(0);

  verified = true;
  funded = true;
  await page.evaluate((key) => localStorage.removeItem(key), keptAssets);
  await page.goto(`/accounts/${main.id}`);
  const balances = page.getByRole("region", { name: "Balances", exact: true });
  await expect(balances.getByRole("rowheader", { name: "USD", exact: true })).toBeVisible();
  await expect(balances.getByRole("rowheader", { name: "USDC", exact: true })).toBeVisible();
  await expect(balances.getByRole("button", { name: "Remove USDC" })).toBeDisabled();
  await balances.getByRole("button", { name: "Hide USDC", exact: true }).click();
  await expect(balances.getByRole("rowheader", { name: "USDC", exact: true })).toHaveCount(0);
  await account.getByRole("button", { name: "Show hidden assets (1)" }).click();
  await balances.getByRole("button", { name: "Show USDC", exact: true }).click();
  await expect(balances.getByRole("rowheader", { name: "USDC", exact: true })).toBeVisible();
  await account.getByRole("button", { name: "Hide amounts" }).click();
  await expect(balances.getByRole("table").getByText("••••", { exact: true })).toHaveCount(6);
  await account.getByRole("button", { name: "Show amounts" }).click();
  await expect(balances.getByRole("cell", { name: "12", exact: true })).toBeVisible();
  await balances.getByRole("button", { name: "Withdraw · USD", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true }).locator("span").first()).toHaveText("USD");
  await expect(dialog.getByRole("button", { name: "Fiat", exact: true })).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("Escape");
  await balances.getByRole("button", { name: "Between accounts · USDC", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true })).toContainText("12 USDC available");
  await expect(dialog.getByRole("button", { name: "To account" })).toContainText("0 USDC available");
  await dialog.getByRole("button", { name: "Max", exact: true }).click();
  await expect(dialog.getByRole("textbox", { name: "Amount", exact: true })).toHaveValue("12");
  await expect(dialog.getByRole("button", { name: "Asset", exact: true }).locator("span").first()).toHaveText("USDC");
  await page.keyboard.press("Escape");
  await balances.getByRole("button", { name: "Exchange · USDC", exact: true }).click();
  await expect(dialog.getByText("USDC is unavailable for this operation.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "From", exact: true })).toHaveText("Select an asset");
  await page.keyboard.press("Escape");
  verified = false;
  await balances.getByRole("button", { name: "Withdraw · USDC", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Withdraw · USDC" })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "Continue verification" })).toHaveAttribute("href", "/profile/verification");
  await expect(dialog.getByLabel("Amount", { exact: true })).toHaveCount(0);
  await page.keyboard.press("Escape");
  verified = true;
  const inset = await page.getByRole("main").evaluate((element) => {
    const lastAccount = element.querySelector(".account-list")?.lastElementChild ?? element.querySelector(".real-account");
    // main may be the scroll container: measure against the end of its content, not its box.
    const contentEnd = element.getBoundingClientRect().top - element.scrollTop + element.scrollHeight;
    return lastAccount ? contentEnd - (lastAccount.getBoundingClientRect().bottom) : 0;
  });
  expect(inset).toBeGreaterThanOrEqual(24);
  await account.getByRole("button", { name: "Exchange", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "From", exact: true }).locator("span").first()).toHaveText("USD");
  await dialog.getByRole("button", { name: "From", exact: true }).click();
  await expect(page.getByRole("listbox", { name: "From" }).getByRole("option")).toHaveText([/USD.*100 USD available/, /BTC.*0 BTC available/]);
  await page.getByRole("combobox", { name: "Search options" }).press("Escape");
  await dialog.getByRole("button", { name: "Max", exact: true }).click();
  await expect(dialog.getByLabel("Amount", { exact: true })).toHaveValue("75.000000000000000001");
  await dialog.getByLabel("Amount", { exact: true }).fill("10");
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  await expect(dialog.getByRole("heading", { name: "Review operation" })).toBeVisible();
  await dialog.getByRole("button", { name: "Confirm operation" }).click();
  await expect(verification).toBeVisible();
  expect(previewCalls).toBe(1);
  expect(confirmCalls).toBe(1);

  await page.keyboard.press("Escape");
  await account.getByRole("button", { name: "Withdraw", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true }).locator("span").first()).toHaveText("USDC");
  await dialog.getByLabel("Amount", { exact: true }).fill("5");
  await dialog.getByRole("button", { name: "Network", exact: true }).click();
  // Eligible but currently unusable networks stay listed below usable ones and cannot be chosen.
  const options = page.getByRole("option");
  await expect(options).toHaveText(["Solana", /^Ethereum/]);
  const ethereum = page.getByRole("option", { name: "Ethereum", exact: true });
  await expect(ethereum).toHaveAttribute("aria-disabled", "true");
  await expect(ethereum).toContainText("Temporarily unavailable");
  await ethereum.click({ force: true });
  await expect(dialog.getByRole("button", { name: "Network", exact: true })).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("option", { name: "Solana", exact: true }).click();
  const address = "11111111111111111111111111111111";
  await dialog.getByLabel("Address", { exact: true }).fill(address);
  await expect(dialog.getByLabel("Memo / Tag", { exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Add memo or tag" }).click();
  await dialog.getByLabel("Memo / Tag", { exact: true }).fill("fixture-memo");
  const sent = page.waitForRequest((request) => request.url().endsWith("/preview"));
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  expect((await sent).postDataJSON()).toEqual({
    kind: "withdraw",
    amount: { value: "5", currency: "USDC" },
    rail: "crypto",
    inline_destination: { network: "solana", address, memo: "fixture-memo" },
  });
  await expect(dialog.getByRole("heading", { name: "Review operation" })).toBeVisible();
  await expect(dialog.getByText(address, { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Previous", exact: true }).click();
  await dialog.getByRole("button", { name: "Address book", exact: true }).click();
  await dialog.getByRole("button", { name: "Savings · USDC / solana", exact: true }).click();
  await expect(page).toHaveURL(`/accounts/${main.id}`);
  await expect(dialog.getByLabel("Amount", { exact: true })).toHaveValue("5");
  await expect(dialog.getByLabel("Network", { exact: true })).toHaveValue("Solana");
  await expect(dialog.getByLabel("Address", { exact: true })).toHaveValue(savedAddress);
  await expect(dialog.getByLabel("Memo / Tag", { exact: true })).toHaveValue("saved memo");
  const saved = page.waitForRequest((request) => request.url().endsWith("/preview"));
  await dialog.getByRole("button", { name: "Preview", exact: true }).click();
  expect((await saved).postDataJSON()).toEqual({
    kind: "withdraw", rail: "crypto", amount: { value: "5", currency: "USDC" },
    destination: savedRecipientId,
  });
  let assuranceVerified = false;
  await page.route("**/api/auth/step-up", (route) => {
    assuranceVerified = route.request().postDataJSON().code === "123456";
    return assuranceVerified ? route.fulfill({ json: { state: "verified" } })
      : route.fulfill({ status: 400, json: { error: { code: "invalid_mfa_code" } } });
  });
  await page.route(`**/api/wallet/intents/${intentId}/confirm`, (route) => assuranceVerified ? route.fulfill({ json: {
    id: "withdrawal", status: "requested", principal_amount: { value: "5", currency: "USDC" },
  } }) : route.fulfill({ status: 428, json: { error: { code: "step_up_required" } } }));
  await dialog.getByRole("button", { name: "Confirm operation" }).click();
  const challenge = page.getByRole("dialog", { name: "Verify this operation" });
  await challenge.getByLabel("Verification code").fill("000000");
  await challenge.getByRole("button", { name: "Verify", exact: true }).click();
  await expect(challenge.getByText("Enter a new code from your authenticator app.")).toBeVisible();
  await challenge.getByLabel("Verification code").fill("123456");
  await challenge.getByRole("button", { name: "Verify", exact: true }).click();
  await dialog.getByRole("link", { name: "View history" }).click();
  await expect(page.getByRole("button", { name: "Account Main" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Transaction type" }).getByRole("button", { name: "Withdrawals" }))
    .toHaveAttribute("aria-pressed", "true");
});

test("a newly registered customer can create another account, choose a network and request verification", async ({ page }) => {
  const main = { id: "11111111-1111-4111-8111-111111111111", status: "active", display_name: "Main" };
  const reserve = { id: "22222222-2222-4222-8222-222222222222", status: "active", display_name: "Reserve" };
  let signedIn = false;
  let created = false;
  let createKey = "";
  const recipients: { id: string; rail_class: string; status: string; crypto_routing?: unknown; fiat_routing?: unknown }[] = [];
  await page.route("**/api/status", (route) =>
    route.fulfill({ json: { integration: "configured", sessions: true, signup: true } }));
  await page.route("**/api/session", (route) =>
    route.fulfill({ json: { state: signedIn ? "authenticated" : "anonymous", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } }));
  await page.route("**/api/auth/signup", (route) => {
    signedIn = true;
    return route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } });
  });
  await page.route("**/api/accounts", (route) => {
    if (route.request().method() === "GET")
      return route.fulfill({ json: { items: created ? [main, reserve] : [main], next_page_token: null } });
    expect(route.request().postDataJSON()).toEqual({ display_name: "Reserve" });
    const key = route.request().headers()["idempotency-key"];
    expect(key).toMatch(/^[0-9a-f-]{36}$/);
    if (!createKey) {
      createKey = key;
      return route.fulfill({ status: 502, json: { error: { code: "upstream_unavailable" } } });
    }
    expect(key).toBe(createKey);
    created = true;
    return route.fulfill({ status: 201, json: reserve });
  });
  await page.route(`**/api/accounts/${reserve.id}`, (route) => route.fulfill({ json: reserve }));
  await page.route("**/api/accounts/*/balances", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/accounts/*/history?*", (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/wallet/capabilities", (route) =>
    route.fulfill({ json: { capabilities: ["accounts.create", "withdrawal_destinations.create"] } }));
  await page.route("**/api/wallet/accounts/*/intents", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/wallet/accounts/*/crypto-deposit-networks?*", (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/wallet/accounts/*/readiness", (route) => route.fulfill({ json: { routes: [] } }));
  await page.route("**/api/wallet/accounts/*/destinations?*", (route) => {
    const rail = new URL(route.request().url()).searchParams.get("rail");
    return route.fulfill({ json: { items: recipients.filter(item => item.rail_class === rail), next_page_token: null } });
  });
  // Crypto recipients belong to the customer, so any owned account may carry the request.
  await page.route(`**/api/wallet/accounts/*/destinations`, (route) => {
    const body = route.request().postDataJSON();
    if (body.rail_class === "crypto") {
      expect(body.crypto_routing).toMatchObject({
        asset: "USDC", network: "solana", label: "Savings recipient", destination: { memo: null },
      });
    } else {
      expect(body.fiat_routing).toMatchObject({
        currency: "GBP", fiat_rail: "faster_payments",
        bank_coordinates: { scheme: "local_account", country: "GB",
          account_number: "00123456", routing_codes: [{ type: "sort_code", value: "102030" }] },
      });
    }
    const recipient = { ...body, id: reserve.id, status: "active" };
    recipients.push(recipient);
    return route.fulfill({ status: 201, json: recipient });
  });
  await page.route(`**/api/wallet/accounts/${reserve.id}/fiat-payout-methods`, (route) => route.fulfill({
    json: { items: [
      { rail: "sepa_credit_transfer", display_name: "SEPA", currencies: ["EUR"] },
      { rail: "fedwire", display_name: "Fedwire", currencies: ["USD"] },
      { rail: "faster_payments", display_name: "Faster Payments", currencies: ["GBP"] },
    ], next_page_token: null },
  }));
  await page.route(`**/api/wallet/accounts/*/destinations/${reserve.id}/edit?rail=crypto`, (route) => {
    const body = route.request().postDataJSON();
    expect(body.crypto_routing).toMatchObject({ asset: "USDC", network: "solana", label: "Updated recipient",
      destination: { memo: "existing memo" } });
    recipients[0] = { ...recipients[0], ...body };
    return route.fulfill({ json: recipients[0] });
  });
  await page.route("**/api/wallet/catalog/networks", (route) => route.fulfill({ json: {
    items: [
      { code: "ethereum", display_name: "Ethereum", assets: ["ETH", "USDC"], active: true },
      { code: "solana", display_name: "Solana", assets: ["SOL", "USDC"], active: true },
    ],
    next_page_token: null,
  } }));
  await page.route("**/api/verification", (route) =>
    route.fulfill({ json: { status: "not_verified", linkAvailable: false, canStart: true } }));
  await page.route("**/api/verification/start", (route) => {
    const input = route.request().postDataJSON();
    // A BFF release without session resume rejects the empty request; the form still opens.
    if (!input.applicant_type)
      return route.fulfill({ status: 400, json: { error: { code: "invalid_request" } } });
    expect(input).toEqual({ applicant_type: "individual", country: "CH" });
    expect(route.request().headers()["x-csrf-token"]).toBe("ui-test-only");
    return route.fulfill({ json: { verification_link: "https://in.sumsub.com/websdk/p/fixture" } });
  });

  await page.goto("/register");
  await page.getByLabel("Name", { exact: true }).fill("Fixture Customer");
  await page.getByLabel("Email address", { exact: true }).fill("fixture@example.test");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByLabel("Confirm password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page.getByRole("link", { name: "Main", exact: true })).toBeVisible();
  await page.goto("/accounts");
  await expect(page.getByRole("button", { name: "Deposit", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Between accounts", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  const create = page.getByRole("dialog", { name: "Create account" });
  await create.getByLabel("Account name").fill("Reserve");
  await create.getByRole("button", { name: "Create account", exact: true }).click();
  // The failure is a toast raised above the open modal.
  await expect(page.locator("[data-sonner-toast]")).toBeVisible();
  await create.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(`/accounts/${reserve.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Reserve" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Between accounts", exact: true })).toBeVisible();
  await expect(page.getByText(main.id, { exact: false })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Reserve" })).toBeVisible();
  await page.getByRole("link", { name: "Account transactions" }).click();
  await expect(page.getByRole("heading", { name: "Transaction history" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Account Reserve" })).toBeVisible();
  await page.getByRole("group", { name: "Transaction type" }).getByRole("button", { name: "Withdrawals", exact: true }).click();
  await expect(page.getByRole("heading", { name: "No transactions of this type yet" })).toBeVisible();

  await page.goto("/address-book");
  // Crypto recipients are shared by every account, so the crypto tab has no account picker; bank recipients do.
  await expect(page.getByRole("button", { name: /^Account / })).toHaveCount(0);
  await page.getByRole("button", { name: "Fiat", exact: true }).click();
  await expect(page.getByRole("button", { name: "Account Main" })).toBeVisible();
  await page.getByRole("button", { name: "Crypto", exact: true }).click();
  await page.getByRole("button", { name: "Add recipient", exact: true }).click();
  const recipient = page.getByRole("dialog", { name: "Add recipient" });
  const recipientAsset = recipient.getByRole("button", { name: "Asset", exact: true });
  const recipientNetwork = recipient.getByRole("button", { name: "Network", exact: true });
  await expect(recipientNetwork).toBeDisabled();
  await recipientAsset.click();
  await expect(page.getByRole("option", { name: "USDC", exact: true })).toHaveCount(1);
  await page.getByRole("option", { name: "USDC", exact: true }).click();
  await recipientNetwork.click();
  const search = page.getByRole("combobox", { name: "Search options" });
  await expect(page.getByRole("option", { name: "Ethereum", exact: true })).toBeVisible();
  await search.fill("solna");
  await expect(page.getByRole("option", { name: "Ethereum", exact: true })).toHaveCount(0);
  await page.getByRole("option", { name: "Solana", exact: true }).click();
  await expect(recipient.getByLabel("Memo / Tag", { exact: true })).toHaveCount(0);
  await recipient.getByRole("button", { name: "Add memo or tag" }).click();
  await recipient.getByLabel("Memo / Tag", { exact: true }).fill("draft memo");
  await recipientAsset.click();
  await page.getByRole("option", { name: "ETH", exact: true }).click();
  await expect(recipientNetwork).toHaveText("Select a network");
  await expect(recipient.getByLabel("Memo / Tag", { exact: true })).toHaveCount(0);
  await recipientNetwork.click();
  await expect(page.getByRole("option", { name: "Solana", exact: true })).toHaveCount(0);
  await page.getByRole("option", { name: "Ethereum", exact: true }).click();
  await recipientAsset.click();
  await page.getByRole("option", { name: "USDC", exact: true }).click();
  await recipientNetwork.click();
  await page.getByRole("option", { name: "Solana", exact: true }).click();
  await recipient.getByLabel("Name", { exact: true }).fill("Savings recipient");
  await recipient.getByLabel("Address", { exact: true }).fill("11111111111111111111111111111111");
  await recipient.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Savings recipient · USDC / solana" })).toBeVisible();

  const card = page.locator(".recipient-row").filter({ hasText: "Savings recipient" });
  const recipientSearch = page.getByRole("searchbox", { name: "Search recipients" });
  await recipientSearch.fill("missing recipient");
  await expect(page.getByText("No matching recipients")).toBeVisible();
  await recipientSearch.fill("SOLANA");
  await expect(card).toBeVisible();
  await recipientSearch.fill("");
  const assetFilter = page.locator(".address-asset-filter").getByRole("button");
  await assetFilter.click();
  await page.getByRole("option", { name: "USDC", exact: true }).click();
  await expect(page).toHaveURL(/asset=USDC/);
  await expect(card).toBeVisible();
  await assetFilter.click();
  await page.getByRole("option", { name: "All assets", exact: true }).click();
  await card.getByRole("button", { name: "Payment details", exact: true }).click();
  await expect(card.getByText("11111111111111111111111111111111", { exact: true })).toBeVisible();
  let disableCount = 0;
  await page.route(`**/api/wallet/accounts/*/destinations/${reserve.id}/disable?rail=crypto`, (route) => {
    disableCount++;
    recipients[0].status = "disabled";
    return route.fulfill({ json: recipients[0] });
  });
  const disable = card.getByRole("button", { name: "Disable", exact: true });
  const confirmation = page.getByRole("dialog", { name: "Disable recipient?" });
  await disable.click();
  await expect(confirmation).toContainText("Savings recipient");
  await confirmation.getByRole("button", { name: "Go back" }).click();
  expect(disableCount).toBe(0);
  await disable.click();
  await confirmation.getByRole("button", { name: "Disable", exact: true }).click();
  await expect(card.getByRole("button", { name: "Enable", exact: true })).toBeVisible();
  expect(disableCount).toBe(1);

  const saved = recipients[0].crypto_routing as { destination: { memo: string } };
  saved.destination.memo = "existing memo";
  await page.reload();
  await page.getByRole("button", { name: "Edit", exact: true }).click();
  const edit = page.getByRole("dialog", { name: "Edit recipient" });
  await expect(edit.getByRole("button", { name: "Network", exact: true })).toHaveText("Solana");
  await expect(edit.getByLabel("Memo / Tag", { exact: true })).toHaveValue("existing memo");
  await edit.getByLabel("Name", { exact: true }).fill("Updated recipient");
  await edit.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Updated recipient · USDC / solana" })).toBeVisible();

  await page.getByRole("button", { name: "Fiat", exact: true }).click();
  // Bank recipients belong to one account: choose it among several.
  await page.getByRole("button", { name: "Account Main" }).click();
  await page.getByRole("combobox", { name: "Search by account name or ID" }).fill(reserve.id);
  await page.getByRole("option", { name: "Reserve", exact: true }).click();
  await page.getByRole("button", { name: "Add recipient", exact: true }).click();
  const currency = recipient.getByRole("button", { name: "Currency", exact: true });
  await currency.click();
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await expect(recipient.getByRole("button", { name: "Payment rail" })).toHaveText("SEPA");
  await expect(recipient.getByLabel("IBAN", { exact: true })).toBeVisible();
  await expect(recipient.getByLabel("Sort code", { exact: true })).toHaveCount(0);
  await currency.click();
  await page.getByRole("option", { name: "USD", exact: true }).click();
  await expect(recipient.getByRole("button", { name: "Payment rail" })).toHaveText("Fedwire");
  await expect(recipient.getByLabel("ABA routing number", { exact: true })).toBeVisible();
  await expect(recipient.getByLabel("IBAN", { exact: true })).toHaveCount(0);
  await currency.click();
  await page.getByRole("option", { name: "GBP", exact: true }).click();
  await expect(recipient.getByRole("button", { name: "Payment rail" })).toHaveText("Faster Payments");
  await recipient.getByRole("button", { name: "Bank country", exact: true }).click();
  await page.getByRole("combobox", { name: "Search by country or code" }).fill("GB");
  await page.getByRole("option", { name: "United Kingdom (GB)", exact: true }).click();
  await recipient.getByLabel("Recipient", { exact: true }).fill("North Ltd");
  await recipient.getByLabel("Account number", { exact: true }).fill("00123456");
  await recipient.getByLabel("Sort code", { exact: true }).fill("102030");
  await recipient.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { name: /North Ltd/ })).toBeVisible();

  await page.goto("/help");
  await expect(page.getByRole("heading", { name: "Help" })).toBeVisible();
  await page.getByText("How do I get started?").click();
  await expect(page.getByText("Open My accounts to view your balances and payment options.")).toBeVisible();
  await page.getByRole("link", { name: "My profile", exact: true }).click();
  await page.getByRole("link", { name: "Customer verification", exact: true }).click();
  await page.getByRole("button", { name: "Start verification" }).click();
  const country = page.getByRole("button", { name: "Country", exact: true });
  await page.getByRole("button", { name: "Get verification link" }).click();
  await expect(country).toHaveAttribute("aria-invalid", "true");
  await expect(country).toBeFocused();
  await country.click();
  const countrySearch = page.getByRole("combobox", { name: "Search by country or code" });
  const searchBox = (await page.locator(".search-select-search").boundingBox())!;
  const optionsBox = (await page.getByRole("listbox", { name: "Country" }).boundingBox())!;
  expect(searchBox.width).toBeCloseTo(optionsBox.width, 0);
  await countrySearch.fill("ch");
  await expect(page.getByRole("option").first()).toHaveText("Switzerland (CH)");
  await countrySearch.fill("swizerland");
  await page.getByRole("option", { name: "Switzerland (CH)", exact: true }).click();
  await expect(country).toHaveText("Switzerland (CH)");
  await page.getByRole("button", { name: "Get verification link" }).click();
  const sumsub = page.getByRole("link", { name: "Continue to Sumsub" });
  await expect(sumsub).toHaveAttribute("href", "https://in.sumsub.com/websdk/p/fixture");
  await expect(sumsub).toBeFocused();
});

test("a verification-only customer can open their case from their profile", async ({ page }) => {
  await page.route("**/api/status", route => route.fulfill({json: {integration: "configured", sessions: true}}));
  await page.route("**/api/session", route => route.fulfill({json: {
    state: "authenticated", capabilities: ["kyc.start_own"], csrfToken: "test",
  }}));
  await page.route("**/api/verification", route => route.fulfill({json: {
    status: "resubmission_required", linkAvailable: false, canStart: true,
  }}));
  await page.route("**/api/verification/start", route => route.fulfill({json: {
    verification_link: "https://in.sumsub.com/websdk/p/reopened",
  }}));
  await page.goto("/profile");
  await page.getByRole("link", {name: "Customer verification"}).click();
  await expect(page).toHaveURL(/profile\/verification$/);
  await page.getByRole("button", {name: "Continue verification"}).click();
  await expect(page.getByRole("link", {name: "Continue to Sumsub"}))
    .toHaveAttribute("href", "https://in.sumsub.com/websdk/p/reopened");
});

test("an issued verification link stays available for a submitted company case", async ({ page }) => {
  await page.route("**/api/status", route => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", route => route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "test" } }));
  await page.route("**/api/verification", route => route.fulfill({ json: { status: "submitted", linkAvailable: true } }));
  await page.goto("/profile/verification");
  await expect(page.getByText(/Associated parties may still need/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Continue verification" })).toHaveAttribute("href", "/api/verification/link");
  await expect(page.getByRole("button", { name: "Start verification" })).toHaveCount(0);
});

test("company verification follows the servicing enterprise's legal form requirement", async ({ page }) => {
  await page.route("**/api/status", route => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", route => route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "test" } }));
  let status = "not_verified";
  let hasApplicant = false;
  await page.route("**/api/verification", route => route.fulfill({ json: {
    status, linkAvailable: false, canStart: status !== "in_review",
  } }));
  const requests: unknown[] = [];
  await page.route("**/api/verification/start", route => {
    const input = route.request().postDataJSON();
    requests.push(input);
    if (!input.applicant_type)
      return hasApplicant
        ? route.fulfill({ json: { verification_link: "https://in.sumsub.com/websdk/p/resumed" } })
        : route.fulfill({ status: 404, json: { error: { code: "verification_not_started" } } });
    if (input.legal_form !== "SCA")
      return route.fulfill({ status: 400, json: { error: { code: "legal_form_required" } } });
    hasApplicant = true;
    return route.fulfill({ json: { verification_link: "https://in.sumsub.com/websdk/p/test" } });
  });
  await page.goto("/profile/verification");
  await page.getByRole("button", { name: "Start verification" }).click();
  await page.getByRole("button", { name: "Applicant type" }).click();
  await page.getByRole("option", { name: "Company", exact: true }).click();
  await page.getByRole("button", { name: "Country of registration", exact: true }).click();
  await page.getByRole("combobox").fill("CH");
  await page.getByRole("option", { name: "Switzerland (CH)" }).click();
  const submit = page.getByRole("button", { name: "Get verification link" });
  const legalForm = page.getByRole("button", { name: "Company legal form" });
  await expect(legalForm).toHaveCount(0);
  await submit.click();
  await expect(legalForm).toBeVisible();
  await submit.click();
  await expect(legalForm).toBeFocused();
  await legalForm.click();
  await page.getByRole("option", { name: "SCA", exact: true }).click();
  await submit.click();
  const link = page.getByRole("link", { name: "Continue to Sumsub" });
  await expect(link).toBeFocused();
  expect(requests).toEqual([
    {},
    { applicant_type: "company", country: "CH" },
    { applicant_type: "company", country: "CH", legal_form: "SCA" },
  ]);
  await page.reload();
  await page.getByRole("button", { name: "Start verification" }).click();
  await expect(link).toHaveAttribute("href", "https://in.sumsub.com/websdk/p/resumed");
  await expect(page.getByRole("button", { name: "Applicant type" })).toHaveCount(0);
  status = "resubmission_required";
  await page.reload();
  await expect(page.getByText(/Sumsub needs updated information/)).toBeVisible();
  await page.getByRole("button", { name: "Continue verification" }).click();
  await expect(link).toHaveAttribute("href", "https://in.sumsub.com/websdk/p/resumed");
  status = "submitted";
  await page.reload();
  await expect(page.getByText(/Associated parties may still need/)).toBeVisible();
  await page.getByRole("button", { name: "Continue verification" }).click();
  await expect(link).toHaveAttribute("href", "https://in.sumsub.com/websdk/p/resumed");
  expect(requests.slice(-3)).toEqual([{}, {}, {}]);
  await page.context().route("https://in.sumsub.com/**", route => route.fulfill({ body: "Fixture" }));
  const popup = page.waitForEvent("popup");
  await link.click();
  status = "in_review";
  await (await popup).close();
  await page.bringToFront();
  await page.evaluate(() => window.dispatchEvent(new Event("focus")));
  await expect(page.getByText("Under review", { exact: true })).toBeVisible();
  await expect(link).toHaveCount(0);
});

test("an unfunded account shows both asset classes and usable crypto wallets", async ({ page }, testInfo) => {
  const account = {
    id: "11111111-1111-4111-8111-111111111111",
    status: "active",
    display_name: "Main",
  };
  const bff = `**/api/wallet/accounts/${account.id}`;
  await page.route("**/api/wallet/catalog/fiat", (route) =>
    route.fulfill({ json: { items: ["GBP"], next_page_token: null } }));
  let available = false;
  let verificationStatus = "not_verified";
  let linkAvailable = false;
  let canStart = false;
  let provisionRequests = 0;
  let hasFiatInstruction = false;
  let hasVirtualAccount = false;
  let cvuAccepted = false;
  await page.route(/\/api\/agreements\?scope=cvu&locale=/, route => route.fulfill({ json: cvuAccepted ? { type: "clear" } : {
    type: "terms_and_conditions", trigger: "payment_account_cvu", document: {
      code: "ar_cvu_terms", version: "2026-11-25", locale: "en", title: "CVU terms", content: "Fixture CVU terms.",
    },
  } }));
  await page.route(/\/api\/agreements\/accept\?scope=cvu&locale=/, route => {
    cvuAccepted = true;
    return route.fulfill({ json: { type: "clear" } });
  });
  const fiatInstruction = {
    id: "44444444-4444-4444-8444-444444444444",
    fiat_routing: { asset: "CHF", fiat_rail: "swift", reference: "RF-FIXTURE" },
  };
  const virtualAccount = {
    id: "55555555-5555-4555-8555-555555555555",
    status: "active",
    fiat_routing: {
      asset: "ARS",
      fiat_rail: "local_bank_transfer",
      bank_details: { account_number: "0000000000000000000001" },
    },
  };
  const ethereum = { code: "ethereum", display_name: "Ethereum", active: true, assets: ["USDC"] };
  const polygon = { code: "polygon", display_name: "Polygon", active: true, assets: ["USDC", "POL"] };
  const ethereumAddress = "0x0000000000000000000000000000000000000001";
  const polygonAddress = "0x0000000000000000000000000000000000000002";
  const ethereumEndpoint = {
    id: "22222222-2222-4222-8222-222222222222",
    rail_class: "crypto",
    status: "active",
    crypto_routing: { asset: "USDC", network: "ethereum", endpoint: { address: ethereumAddress, memo: "memo-123" } },
  };
  const polygonEndpoint = {
    id: "33333333-3333-4333-8333-333333333333",
    rail_class: "crypto",
    status: "provisioning",
    crypto_routing: {
      asset: "POL", network: "polygon",
      endpoint: null as { address: string } | null,
    },
  };
  let polygonRequested = false;
  let hasPolygonUsdc = false;
  const polygonUsdcEndpoint = {
    ...ethereumEndpoint,
    id: "66666666-6666-4666-8666-666666666666",
    crypto_routing: { asset: "USDC", network: "polygon", endpoint: { address: polygonAddress } },
  };
  await page.route("**/api/status", (route) => route.fulfill({
    json: { integration: "configured", sessions: true, signup: true },
  }));
  await page.route("**/api/session", (route) => route.fulfill({
    json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" },
  }));
  await page.route("**/api/verification", (route) => verificationStatus === "unavailable"
    ? route.fulfill({ status: 503, json: { error: { code: "upstream_unavailable" } } })
    : route.fulfill({ json: { status: verificationStatus, linkAvailable, canStart } }));
  await page.route("**/api/accounts*", (route) => route.fulfill({
    json: { items: [account], next_page_token: null },
  }));
  await page.route(`**/api/accounts/${account.id}`, (route) => route.fulfill({ json: account }));
  await page.route(`**/api/accounts/${account.id}/balances`, (route) => route.fulfill({
    json: { items: [] },
  }));
  await page.route("**/api/wallet/capabilities", (route) => route.fulfill({
    json: { capabilities: ["funding_endpoints.read", "funding_endpoints.provision", "deposit_instructions.read", "deposit_instructions.create"] },
  }));
  await page.route(`**/api/accounts/${account.id}/history?family=deposits`, (route) =>
    route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route(`${bff}/readiness`, (route) => route.fulfill({
    json: {
      routes: [
        { rail: "swift", currency: "CHF", attribution_mode: "payment_reference", availability: "available", reasons: [] },
        { rail: "local_bank_transfer", currency: "ARS", attribution_mode: "virtual_account", availability: "available", reasons: [] },
        { rail: "sepa_credit_transfer", currency: "EUR", attribution_mode: "payment_reference", availability: "unavailable", reasons: [{ source: "runtime", code: "fiat_international_verification_required" }] },
        { rail: "fedwire", currency: "USD", availability: "unavailable", reasons: [{ source: "runtime", code: "fiat_party_not_supported" }] },
      ],
    },
  }));
  await page.route(`${bff}/intents`, (route) => route.fulfill({ json: { items: [] } }));
  await page.route(`${bff}/endpoints?rail=crypto`, (route) => route.fulfill({
    json: {
      items: [
        ethereumEndpoint,
        ...(polygonRequested ? [polygonEndpoint] : []),
        ...(hasPolygonUsdc ? [polygonUsdcEndpoint] : []),
      ],
      next_page_token: null,
    },
  }));
  await page.route(`${bff}/endpoints?rail=fiat`, (route) => route.fulfill({
    json: { items: hasVirtualAccount ? [virtualAccount] : [], next_page_token: null },
  }));
  await page.route(`${bff}/fiat-deposit-instructions`, (route) => {
    if (route.request().method() === "GET") return route.fulfill({
      json: { items: hasFiatInstruction ? [fiatInstruction] : [], next_page_token: null },
    });
    expect(route.request().postDataJSON()).toEqual({ asset: "CHF", fiat_rail: "swift" });
    hasFiatInstruction = true;
    return route.fulfill({ status: 201, json: fiatInstruction });
  });
  await page.route(`${bff}/endpoints`, (route) => {
    const { rail_class, routing } = route.request().postDataJSON();
    if (rail_class === "fiat") {
      expect(cvuAccepted).toBe(true);
      expect(routing).toEqual({ asset: "ARS", fiat_rail: "local_bank_transfer" });
      hasVirtualAccount = true;
      return route.fulfill({ status: 201, json: virtualAccount });
    }
    provisionRequests++;
    expect(routing.network).toBe("polygon");
    if (routing.asset === "POL") {
      expect(polygonRequested).toBe(false);
      polygonRequested = true;
      return route.fulfill({ status: 201, json: polygonEndpoint });
    }
    return route.fulfill({ status: 422, json: { error: { code: "client_verification_required" } } });
  });
  await page.route(`${bff}/crypto-deposit-networks?*`, (route) => {
    const params = new URL(route.request().url()).searchParams;
    if (params.get("view") === "eligible") {
      return route.fulfill({ json: { items: [ethereum, polygon], next_page_token: null } });
    }
    return route.fulfill({
      json: !available ? { items: [], next_page_token: null }
        : params.has("page_token") ? { items: [polygon], next_page_token: null }
        : { items: [ethereum], next_page_token: "next" },
    });
  });

  await page.goto("/");
  await expect(page.getByText("No balances yet.", { exact: true })).toBeVisible();
  const overviewAccounts = page.getByRole("list", { name: "My accounts" });
  await expect(overviewAccounts.getByRole("heading", { name: "Crypto deposits" })).toHaveCount(0);
  await expect(overviewAccounts.getByRole("heading", { name: "Fiat deposits" })).toHaveCount(0);
  const valueCard = page.getByRole("region", { name: "Estimated portfolio value" });
  const allocationCard = page.getByRole("region", { name: "Portfolio allocation" });
  await expect(valueCard).toContainText("0.00 USD");
  await expect(allocationCard).toContainText("Portfolio allocation will appear once funds are credited.");
  const valueBox = (await valueCard.boundingBox())!;
  const allocationBox = (await allocationCard.boundingBox())!;
  if (testInfo.project.name === "desktop") {
    expect(allocationBox.y).toBe(valueBox.y);
    expect(allocationBox.height).toBe(valueBox.height);
  } else {
    expect(allocationBox.y).toBeGreaterThanOrEqual(valueBox.y + valueBox.height);
  }
  await page.getByRole("link", { name: "All accounts", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Add your first asset" })).toBeVisible();
  await page.getByRole("link", { name: "Main", exact: true }).click();
  await expect(page).toHaveURL(`/accounts/${account.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Main" })).toBeVisible();
  await expect(page.locator(".account-id")).toHaveText(`Client account ID: ${account.id}`);
  await expect(page.locator(".account-id .visually-hidden")).toHaveText("Client account ID: ");
  const wallets = page.getByRole("region", { name: "Balances", exact: true });
  const firstAsset = wallets.getByRole("heading", { name: "Add your first asset" });
  await expect(firstAsset).toBeVisible();
  await expect(wallets.getByText("Estimated value", { exact: true })).toHaveCount(0);
  await expect(wallets.getByRole("table")).toHaveCount(0);
  const addWallet = wallets.getByRole("button", { name: "Add assets", exact: true });
  await addWallet.click();
  const picker = page.getByRole("dialog", { name: "Add assets" });
  await expect(picker.getByRole("button", { name: "Add selected", exact: true })).toBeDisabled();
  await expect(picker.locator("legend")).toHaveText(["Fiat", "Stablecoins", "Crypto"]);
  const fiatChoices = picker.getByRole("group", { name: "Fiat", exact: true });
  await expect(fiatChoices.getByRole("checkbox", { name: "GBP", exact: true })).toBeVisible();
  await fiatChoices.getByRole("checkbox", { name: "ARS", exact: true }).check();
  await picker.getByRole("searchbox", { name: "Search assets" }).fill("USDC");
  await picker.getByRole("group", { name: "Stablecoins", exact: true }).getByRole("checkbox", { name: "USDC" }).check();
  await picker.getByRole("button", { name: "Add selected (2)", exact: true }).click();
  await expect(firstAsset).toHaveCount(0);
  await expect(wallets.locator(".wallet-section-heading :is(h3, h4)")).toHaveText(["Fiat", "Stablecoins", "Crypto"]);
  await expect(wallets.getByRole("region", { name: "Crypto", exact: true })
    .getByText("No assets in this category yet.", { exact: true })).toBeVisible();
  await expect(wallets.getByRole("link", { name: "ARS", exact: true })).toBeFocused();
  await wallets.getByRole("button", { name: "Add assets to Crypto", exact: true }).click();
  await expect(picker.locator("legend")).toHaveText(["Crypto"]);
  await expect(picker.getByRole("checkbox", { name: "USDC" })).toHaveCount(0);
  await picker.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(picker).toHaveCount(0);
  await expect(wallets.getByRole("heading", { name: "Estimated account value" })).toBeVisible();
  const usdcWallet = wallets.getByRole("row").filter({
    has: page.getByRole("link", { name: "USDC", exact: true }),
  });
  const depositUsdc = usdcWallet.getByRole("button", { name: "Deposit · USDC", exact: true });
  await expect(usdcWallet).toHaveCount(1);
  await expect(usdcWallet.getByText("Ethereum, Polygon", { exact: true })).toHaveCount(0);
  await expect.poll(() => usdcWallet.locator("img.asset-icon")
    .evaluate((image: HTMLImageElement) => image.naturalWidth)).toBeGreaterThan(0);
  await expect(wallets.getByText(ethereumAddress)).toHaveCount(0);
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("heading", { name: "Verification required" })).toBeVisible();
  await expect(dialog.getByText("Not verified", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Supported crypto assets" })).toHaveCount(0);
  await expect(dialog.getByRole("heading", { name: "Fiat deposit assets" })).toHaveCount(0);
  await expect(dialog.getByRole("link", { name: "View verification status" }))
    .toHaveAttribute("href", "/profile/verification");
  await expect(dialog.getByLabel("Deposit details")).toHaveCount(0);
  const startVerification = dialog.getByRole("link", { name: "Start verification" });
  await expect(startVerification).toHaveCount(0);
  canStart = true;
  await dialog.getByRole("button", { name: "Refresh status" }).click();
  await expect(startVerification).toHaveAttribute("href", "/profile/verification");
  linkAvailable = true;
  await dialog.getByRole("button", { name: "Refresh status" }).click();
  await expect(dialog.getByRole("link", { name: "Continue verification" }))
    .toHaveAttribute("href", "/profile/verification");
  expect(provisionRequests).toBe(0);
  await page.keyboard.press("Escape");
  await expect(dialog).toHaveCount(0);

  await depositUsdc.click();
  await expect(dialog.getByRole("heading", { name: "Verification required" })).toBeVisible();
  await expect(dialog.getByRole("heading", { name: "Deposit · USDC" })).toBeVisible();
  await expect(dialog.getByRole("list")).toHaveCount(0);
  await dialog.getByRole("link", { name: "Continue verification" }).click();
  await expect(page).toHaveURL("/profile/verification");
  await expect(page.getByRole("link", { name: "Back to asset" })).toHaveAttribute("href", `/accounts/${account.id}/assets/USDC`);
  await page.goBack();
  await depositUsdc.click();
  verificationStatus = "in_review";
  linkAvailable = false;
  await dialog.getByRole("button", { name: "Refresh status" }).click();
  await expect(dialog.getByText("Under review", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("link", { name: "View verification status" })).toBeVisible();
  await expect(dialog.getByLabel("Asset", { exact: true })).toHaveCount(0);
  verificationStatus = "verified";
  available = true;
  await dialog.getByRole("button", { name: "Refresh status" }).click();
  await expect(dialog.getByRole("button", { name: /simulate/i })).toHaveCount(0);
  const asset = dialog.getByRole("button", { name: "Asset", exact: true });
  const network = dialog.getByRole("button", { name: "Network", exact: true });
  const qr = dialog.getByRole("img", { name: "Deposit address QR code" });
  const getDetails = dialog.getByRole("button", { name: "Get deposit details" });
  await expect(asset).toHaveText("USDC");
  await expect(asset.locator("img.asset-icon")).toBeVisible();
  await expect(network).toHaveText("Select a network");
  await expect(getDetails).toHaveCount(0);
  await network.click();
  await page.getByRole("option", { name: "Ethereum", exact: true }).click();
  await expect(dialog.getByText(ethereumAddress, { exact: true })).toBeVisible();
  await expect(dialog.getByText("memo-123", { exact: true })).toBeVisible();
  await expect(qr).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect.poll(() => qr.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(256);
  const ethereumQr = await qr.getAttribute("src");
  await network.click();
  await page.getByRole("option", { name: "Polygon", exact: true }).click();
  await expect(qr).toHaveCount(0);
  await expect(dialog.getByText(ethereumAddress, { exact: true })).toHaveCount(0);
  await expect(dialog.getByRole("heading", { name: "Verification required" })).toBeVisible();
  await expect(dialog.getByText("Not verified", { exact: true })).toBeVisible();
  hasPolygonUsdc = true;
  await dialog.getByRole("button", { name: "Refresh status" }).click();
  await network.click();
  await page.getByRole("option", { name: "Polygon", exact: true }).click();
  await expect(dialog.getByText(polygonAddress, { exact: true })).toBeVisible();
  await expect(qr).toHaveAttribute("src", /^data:image\/png;base64,/);
  await expect(qr).not.toHaveAttribute("src", ethereumQr!);
  await asset.click();
  await page.getByRole("option", { name: "POL", exact: true }).click();
  await expect(network).toHaveText("Polygon");
  await expect(qr).toHaveCount(0);
  await expect(dialog.getByText("Preparing the deposit address…")).toBeVisible();
  await expect.poll(() => polygonRequested).toBe(true);
  polygonEndpoint.status = "active";
  polygonEndpoint.crypto_routing.endpoint = { address: polygonAddress };
  // The dialog polls a provisioning address until it becomes active.
  await expect(dialog.getByText(polygonAddress, { exact: true })).toBeVisible({ timeout: 8000 });
  await expect(qr).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every((m) => m.scrollWidth <= m.clientWidth))).toBe(true);

  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  await dialog.getByRole("button", { name: "Fiat", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Deposit details", exact: true })).toHaveText("Choose a deposit route");
  await expect(dialog.getByRole("button", { name: "Get deposit details" })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Deposit details", exact: true }).click();
  await expect(page.getByRole("option", { name: "ARS · local bank transfer" })).toBeVisible();
  await expect(page.getByRole("option", { name: /EUR|GBP/ })).toHaveCount(0);
  await page.getByRole("option", { name: "CHF · swift" }).click();
  await expect(dialog.getByText("RF-FIXTURE", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Deposit details", exact: true }).click();
  await page.getByRole("option", { name: "ARS · local bank transfer" }).click();
  const cvuAgreement = page.getByRole("dialog", { name: "Review agreements" });
  await expect(cvuAgreement.getByRole("heading", { name: "CVU terms" })).toBeVisible();
  expect(hasVirtualAccount).toBe(false);
  await cvuAgreement.getByRole("button", { name: "Accept agreement" }).click();
  await expect(dialog.getByText("0000000000000000000001", { exact: true })).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Deposit details", exact: true })).toHaveCount(0);
  await dialog.getByRole("button", { name: "Close", exact: true }).click();

  available = false;
  await page.goto("/");
  await expect(overviewAccounts.getByText("No balances yet.", { exact: true })).toBeVisible();
  await expect(page.getByText("USDC", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: "Main", exact: true }).click();
  await expect(page).toHaveURL(`/accounts/${account.id}`);
  await expect(page.getByRole("heading", { level: 1, name: "Main" })).toBeVisible();
  await expect(wallets.getByRole("link", { name: "USDC", exact: true })).toBeVisible();
  await expect(wallets.getByText(ethereumAddress)).toHaveCount(0);
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "Get deposit details" })).toHaveCount(0);
  await expect(dialog.getByText("Crypto deposit routes are not currently available for this account.")).toBeVisible();
  await expect(dialog.getByRole("button", { name: "Asset", exact: true })).toBeDisabled();
  await expect(dialog.getByText("USDC", { exact: true })).toBeVisible();
  await dialog.getByRole("button", { name: "Close", exact: true }).click();
  verificationStatus = "unavailable";
  await page.getByRole("button", { name: "Deposit", exact: true }).click();
  await expect(dialog.getByRole("alert")).toHaveText("Verification status unavailable");
  await expect(dialog.getByRole("button", { name: "Asset", exact: true })).toBeVisible();
});

test("account balances revalue themselves when their prices are read again", async ({ page }) => {
  const account = { id: "22222222-2222-4222-8222-222222222222", status: "active", display_name: "Main" };
  const path = `/accounts/${account.id}`;
  let btcPrice = "10";
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", (route) => route.fulfill({
    json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "fixture", principal: { id: "customer", display_name: "Example", email: null } },
  }));
  await page.route("**/api/verification", (route) => route.fulfill({ json: { status: "verified" } }));
  await page.route("**/api/auth/totp", (route) => route.fulfill({ json: { enabled: true } }));
  await page.route("**/api/accounts", (route) => route.fulfill({ json: { items: [account], next_page_token: null } }));
  await page.route(`**/api${path}`, (route) => route.fulfill({ json: account }));
  await page.route(`**/api${path}/balances`, (route) => route.fulfill({ json: {
    items: [{ asset: "BTC", available: "2", held: "0", total: "2" }],
  } }));
  await page.route("**/api/wallet/capabilities", (route) => route.fulfill({ json: { capabilities: [] } }));
  await page.route("**/api/wallet/catalog/networks", (route) => route.fulfill({ json: {
    items: [{ code: "bitcoin", display_name: "Bitcoin", active: true, assets: ["BTC"] }], next_page_token: null,
  } }));
  await page.route("**/api/wallet/accounts/*/intents", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/wallet/accounts/*/crypto-deposit-networks?*", (route) => route.fulfill({ json: {
    items: [{ code: "bitcoin", display_name: "Bitcoin", active: true, assets: ["BTC"] }], next_page_token: null,
  } }));
  await page.route("**/api/wallet/accounts/*/readiness", (route) => route.fulfill({ json: { routes: [] } }));
  // Each quote expires a second after it is given, so the shown prices are read again while visible.
  await page.route("**/api/wallet/accounts/*/prices?*", (route) => {
    const quote = new URL(route.request().url()).searchParams.get("quote_asset");
    return route.fulfill({ json: {
      quote_asset: quote, expires_at: Date.now() + 1_000,
      prices: [{ asset: "BTC", price: btcPrice, change_24h: null }],
    } });
  });
  await page.route(`**/api${path}/history?*`, (route) => route.fulfill({ json: { items: [], next_page_token: null } }));

  await page.goto(path);
  const wallets = page.getByRole("region", { name: "Balances", exact: true });
  await expect(wallets.getByText("≈ 20.00 USD", { exact: true })).toBeVisible();
  btcPrice = "30";
  // No reload and no click: the price node re-reads the expired quote and the valuation follows.
  await expect(wallets.getByText("≈ 60.00 USD", { exact: true })).toBeVisible({ timeout: 10_000 });
});

test("wallet assets reappear after new credits and open an asset-specific activity view", async ({ page }) => {
  const account = { id: "11111111-1111-4111-8111-111111111111", status: "active", display_name: "Main" };
  const path = `/accounts/${account.id}`;
  const now = new Date().toISOString();
  const receipt = (id: string, value: string) => ({
    id, status: "settled", created_at: now, principal_amount: { currency: "USDC", value },
  });
  let receipts = [receipt("deposit1", "2.5")];
  let held = "0";
  let funded = false;
  let eurUsdc = "0.92";
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", (route) => route.fulfill({
    json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "fixture", principal: { id: "customer", display_name: "Example", email: null } },
  }));
  await page.route("**/api/verification", (route) => route.fulfill({ json: { status: "verified" } }));
  await page.route("**/api/auth/totp", (route) => route.fulfill({ json: { enabled: true } }));
  await page.route("**/api/accounts", (route) => route.fulfill({ json: { items: [account], next_page_token: null } }));
  await page.route(`**/api${path}`, (route) => route.fulfill({ json: account }));
  await page.route(`**/api${path}/balances`, (route) => route.fulfill({ json: {
    items: funded ? [
      { asset: "USDC", available: "0", held, total: held },
      { asset: "EUR", available: "1000.000000000000000001", held: "0", total: "1000.000000000000000001" },
    ] : [],
  } }));
  await page.route("**/api/wallet/capabilities", (route) => route.fulfill({ json: { capabilities: [] } }));
  await page.route("**/api/wallet/catalog/networks", (route) => route.fulfill({ json: {
    items: [{ code: "solana", display_name: "Solana", active: true, assets: ["SOL", "USDC"] }],
    next_page_token: null,
  } }));
  await page.route("**/api/wallet/accounts/*/intents", (route) => route.fulfill({ json: { items: [] } }));
  await page.route("**/api/wallet/accounts/*/crypto-deposit-networks?*", (route) => route.fulfill({ json: {
    items: [{ code: "solana", display_name: "Solana", active: true, assets: ["SOL", "USDC"] }],
    next_page_token: null,
  } }));
  await page.route("**/api/wallet/accounts/*/readiness", (route) => route.fulfill({ json: { routes: [] } }));
  await page.route("**/api/wallet/accounts/*/prices?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const assets = params.get("assets")!.split(",");
    const quote = params.get("quote_asset");
    const usdc = { asset: "USDC", price: quote === "USD" ? "1" : eurUsdc, change_24h: "-0.01" };
    return route.fulfill({ json: { quote_asset: quote, prices: assets.includes("USDC") ? [usdc] : [] } });
  });
  await page.route(`**/api${path}/history?*`, (route) => {
    const family = new URL(route.request().url()).searchParams.get("family");
    const items = family === "deposits" ? receipts : family === "conversions" ? [{
      ...receipt("conversion1", "10"),
      principal_amount: { currency: "EUR", value: "10" },
      ledger_posted_target_amount: { currency: "USDC", value: "11" },
    }] : family === "withdrawals" ? [{
      ...receipt("unrelated", "20"), principal_amount: { currency: "BTC", value: "20" },
    }] : [];
    return route.fulfill({ json: { items, next_page_token: null } });
  });

  await page.goto(path);
  const wallets = page.getByRole("region", { name: "Balances", exact: true });
  const usdc = wallets.getByRole("link", { name: "USDC", exact: true });
  const remove = wallets.getByRole("button", { name: "Remove USDC", exact: true });
  await expect(usdc).toBeVisible();
  await expect(wallets.getByRole("link", { name: "SOL", exact: true })).toHaveCount(0);
  await remove.click();
  await expect(usdc).toHaveCount(0);
  await page.reload();
  await expect(wallets.getByRole("button", { name: "Add assets", exact: true })).toBeEnabled();
  await expect(usdc).toHaveCount(0);
  receipts = [...receipts, receipt("deposit2", "1.25")];
  await wallets.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(usdc).toBeVisible();
  await expect(remove).toBeEnabled();
  funded = true;
  held = "0.25";
  await wallets.getByRole("button", { name: "Refresh", exact: true }).click();
  await expect(usdc).toBeVisible();
  await expect(wallets.getByRole("cell", { name: "0.25", exact: true })).toHaveCount(1);
  await expect(wallets.getByText("≈ 0.25 USD", { exact: true })).toBeVisible();
  await expect(wallets.getByRole("row").filter({ has: page.getByRole("link", { name: "EUR", exact: true }) })
    .getByText("Price unavailable", { exact: true })).toBeVisible();
  const accountAllocation = wallets.getByRole("region", { name: "Portfolio allocation" });
  await expect(accountAllocation.getByText("Available prices only")).toBeVisible();
  await accountAllocation.getByRole("button", { name: "By asset", exact: true }).click();
  await expect(accountAllocation.locator("dl").getByText("0.25 USD", { exact: true })).toBeVisible();
  await wallets.getByRole("button", { name: "Hide amounts" }).click();
  await expect(accountAllocation).toHaveCount(0);
  await wallets.getByRole("button", { name: "Show amounts" }).click();
  await expect(remove).toBeDisabled();
  await expect(wallets.getByRole("region", { name: "Stablecoins", exact: true })).toBeVisible();
  await wallets.getByRole("button", { name: "Hide USDC", exact: true }).click();
  await expect(usdc).toHaveCount(0);
  await wallets.getByRole("button", { name: "Show hidden assets (1)" }).click();
  await expect(usdc).toBeVisible();
  const chartRequests: string[] = [];
  await page.route("**/api/wallet/rates/chart?**", (route) => {
    const query = new URL(route.request().url()).searchParams;
    const end = Date.parse("2026-11-19T12:00:00.000Z");
    const at = (index: number, count: number) => end - (count - 1 - index) * 3_600_000;
    if (query.get("type") === "candle") {
      chartRequests.push(`${query.get("asset")}/${query.get("quote")}/candle/${query.get("tick")}`);
      const candles = [[1, 1.02, 0.99, 1.01], [1.01, 1.03, 1, 1.02]].map(([open, high, low, close], index) =>
        ({ time: at(index, 2), open, high, low, close }));
      return route.fulfill({ json: { type: "candle", asset: query.get("asset"), quote: query.get("quote"), tick: query.get("tick"), candles } });
    }
    chartRequests.push(`${query.get("asset")}/${query.get("quote")}/${query.get("period")}`);
    const prices = query.get("period") === "24h" ? [1.01, 1.005, 1] : [1, 1.01, 1.02];
    return route.fulfill({ json: {
      type: "line", asset: query.get("asset"), quote: query.get("quote"), period: query.get("period"),
      points: prices.map((price, index) => ({ time: at(index, prices.length), price })),
    } });
  });
  await usdc.click();
  await expect(page).toHaveURL(path + "/assets/USDC");
  await expect(page.getByRole("heading", { level: 1, name: "USDC" })).toBeVisible();
  const priceChart = page.getByRole("region", { name: "USDC price" });
  await expect(priceChart.getByText("+$0.02 (+2.00%)")).toBeVisible();
  await expect(priceChart.getByRole("img", { name: /USDC price chart, past week/ })).toBeVisible();
  await expect(priceChart.getByText("$1.02", { exact: true })).toBeVisible();
  await priceChart.getByRole("button", { name: "Past 24 hours" }).click();
  await expect(priceChart.getByText(/−\$0\.01 \(−0\.99%\)/)).toBeVisible();
  await priceChart.getByRole("button", { name: "Candles", exact: true }).click();
  await expect(priceChart.getByRole("group", { name: "Candle interval" })).toBeVisible();
  await expect(priceChart.getByText("+$0.02 (+2.00%)")).toBeVisible();
  await expect(priceChart.locator(".price-chart-candles rect")).toHaveCount(2);
  expect(chartRequests).toEqual(["USDC/USD/7d", "USDC/USD/24h", "USDC/USD/candle/1h"]);
  const history = page.getByRole("region", { name: "Asset transactions" });
  await expect(history.getByRole("link", { name: "View history" })).toHaveAttribute("href", `/history?account=${account.id}&asset=USDC`);
  await expect(history.getByText("+11 USDC", { exact: true })).toBeVisible();
  await expect(history.getByText("BTC", { exact: false })).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "USDC" })).toBeVisible();
  await page.goto("/profile");
  const displayCurrency = page.getByRole("button", { name: "Display currency" });
  await displayCurrency.click();
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await page.reload();
  await expect(displayCurrency).toHaveText("EUR");
  await page.goto("/");
  const breakdown = page.getByRole("region", { name: "Portfolio allocation" });
  const fiat = breakdown.locator("dl > div").filter({ has: page.getByText("Fiat", { exact: true }) });
  const stable = breakdown.locator("dl > div").filter({ has: page.getByText("Stablecoins", { exact: true }) });
  await expect(page.getByRole("region", { name: "Estimated portfolio value" })).toContainText("1,000.23 EUR");
  await expect(fiat.getByText("1,000.00 EUR", { exact: true })).toBeVisible();
  await expect(stable.getByText("0.23 EUR", { exact: true })).toBeVisible();
  await expect(page.getByRole("list", { name: "My accounts" }).getByText("Stablecoins", { exact: true })).toBeVisible();
  await expect(breakdown.getByText("Stablecoins", { exact: true })).toBeVisible();
  // Exploring a category row shows its assets in the value card instead of the total.
  await breakdown.locator(".allocation-row").filter({ hasText: "Stablecoins" }).focus();
  await expect(page.locator(".portfolio-balance .allocation-breakdown")).toContainText("USDC");
  await page.keyboard.press("Escape");
  await expect(page.locator(".allocation-breakdown")).toHaveCount(0);
  // A click keeps the slice in the details card until it is cleared.
  const valueCard = page.locator(".overview-value-card");
  const totalHeight = (await valueCard.boundingBox())!.height;
  await breakdown.locator(".allocation-row").filter({ hasText: "Stablecoins" }).click();
  await page.getByRole("heading", { name: "My accounts" }).first().click();
  await expect(page.locator(".portfolio-balance .allocation-breakdown")).toContainText("USDC");
  // Switching between the total and a slice never resizes the card, and the slice title shares the chart's heading line.
  expect((await valueCard.boundingBox())!.height).toBe(totalHeight);
  const middle = (box: { y: number; height: number } | null) => Math.round(box!.y + box!.height / 2);
  if ((await valueCard.boundingBox())!.y === (await breakdown.boundingBox())!.y) {
    // The details card slides in for a moment; compare once it has settled.
    const heading = middle(await breakdown.getByRole("heading", { name: "Portfolio allocation" }).boundingBox());
    await expect.poll(async () => middle(await valueCard.locator(".allocation-breakdown-title").boundingBox())).toBe(heading);
  }
  await page.getByRole("button", { name: "Return to summary" }).click();
  await expect(page.locator(".allocation-breakdown")).toHaveCount(0);
  await breakdown.getByRole("button", { name: "By asset", exact: true }).click();
  await expect(breakdown.getByText("USDC", { exact: true })).toBeVisible();
  await expect(breakdown.locator("dl").getByText("0.23 EUR", { exact: true })).toBeVisible();
  // A later upstream quote must not change the valuation just because the user switches pages.
  eurUsdc = "1.20";
  await page.getByRole("link", { name: "All accounts", exact: true }).click();
  await expect(page.getByRole("region", { name: "Portfolio allocation" }).getByText("0.23 EUR", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("region", { name: "Portfolio allocation" }).getByText("0.23 EUR", { exact: true })).toBeVisible();
  await page.goto("/profile");
  await displayCurrency.click();
  await page.getByRole("option", { name: "USD", exact: true }).click();
  await page.goto("/");
  await expect(stable.getByText("0.25 USD", { exact: true })).toBeVisible();
  await page.goto("/profile");
  await displayCurrency.click();
  await page.getByRole("option", { name: "EUR", exact: true }).click();
  await page.goto("/");
  await expect(stable.getByText("0.23 EUR", { exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth && [...document.querySelectorAll("main")].every((m) => m.scrollWidth <= m.clientWidth))).toBe(true);
});

test("cancelling a transaction requires confirmation in its detail dialog", async ({ page }) => {
  const account = { id: "wallet", display_name: "Main", status: "active" };
  let cancelled = 0;
  const operation = () => ({
    id: "withdrawal", status: cancelled ? "cancelled" : "requested",
    principal_amount: { currency: "USD", value: "8" }, created_at: "2026-11-18T12:00:00Z",
  });
  await page.route("**/api/**", (route) => agreementRead.test(route.request().url()) ? route.fallback()
    : route.fulfill({ json: { items: [], next_page_token: null } }));
  await page.route("**/api/status", (route) => route.fulfill({ json: { integration: "configured", sessions: true } }));
  await page.route("**/api/session", (route) => route.fulfill({ json: { state: "authenticated", capabilities: ["accounts.read", "clients.read"], csrfToken: "ui-test-only" } }));
  await page.route("**/api/accounts", (route) => route.fulfill({ json: { items: [account] } }));
  await page.route("**/api/accounts/wallet/history?family=withdrawals", (route) => route.fulfill({ json: { items: [operation()] } }));
  const detailPath = "**/api/wallet/accounts/wallet/operations/withdrawals/withdrawal";
  await page.route(detailPath, (route) => route.fulfill({ json: operation() }));
  await page.route(detailPath + "/cancel", (route) => {
    expect(route.request().method()).toBe("POST");
    cancelled++;
    return route.fulfill({ json: operation() });
  });
  await page.goto("/history");
  await page.getByRole("group", { name: "Transaction type" }).getByRole("button", { name: "Withdrawals", exact: true }).click();
  await page.getByRole("table").getByRole("button", { name: "Withdrawal" }).click();
  const detail = page.getByRole("dialog", { name: "Withdrawal", exact: true });
  const cancel = detail.getByRole("button", { name: "Cancel operation", exact: true });
  await cancel.click();
  const confirm = page.getByRole("dialog", { name: "Cancel this operation?" });
  await expect(confirm).toContainText("8 USD");
  await expect(confirm.getByRole("button", { name: "Close", exact: true })).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(confirm).toHaveCount(0);
  await expect(detail).toBeVisible();
  expect(cancelled).toBe(0);
  await cancel.click();
  await confirm.getByRole("button", { name: "Cancel operation" }).click();
  await expect(cancel).toHaveCount(0);
  expect(cancelled).toBe(1);
});

test("registration without wallet permissions opens the profile and protects account deep links", async ({
  page,
}) => {
  let signedIn = false;
  const unexpected: string[] = [];
  await page.route("**/api/**", (route) => {
    if (agreementRead.test(route.request().url())) return route.fallback();
    unexpected.push(route.request().url());
    return route.fulfill({ status: 403, json: {} });
  });
  await page.route("**/api/status", (route) =>
    route.fulfill({ json: { integration: "configured", sessions: true, signup: true } }),
  );
  await page.route("**/api/session", (route) =>
    route.fulfill({
      json: {
        state: signedIn ? "authenticated" : "anonymous",
        csrfToken: "fixture",
        capabilities: [],
        principal: signedIn
          ? { id: "user", display_name: "Demo User", email: "demo@example.test" }
          : undefined,
      },
    }),
  );
  await page.route("**/api/auth/signup", (route) => {
    signedIn = true;
    return route.fulfill({ json: { state: "authenticated", csrfToken: "fixture" } });
  });
  await page.route("**/api/auth/totp", (route) => route.fulfill({ json: { enabled: false } }));
  await page.goto("/register");
  await page.getByLabel("Name", { exact: true }).fill("Demo User");
  await page.getByLabel("Email address", { exact: true }).fill("demo@example.test");
  await page.getByLabel("Password", { exact: true }).fill("fixture-password");
  await page.getByLabel("Confirm password", { exact: true }).fill("fixture-password");
  await page.getByRole("button", { name: "Create account", exact: true }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText("Your enterprise has not enabled account access.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Two-step verification" })).toBeVisible();
  await expect(page.getByRole("link", { name: "My accounts" })).toHaveCount(0);
  await page.goto("/accounts");
  await expect(page).toHaveURL(/\/profile$/);
  expect(unexpected).toEqual([]);
});
