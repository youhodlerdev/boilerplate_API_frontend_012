import { afterEach, describe, expect, it } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError } from "../../frontend/src/api";
import { sourceError } from "../../frontend/src/data/DataBoundary";
import { SessionNode } from "../../frontend/src/data/session";
import {
  createWalletClientStub, signedInFixture, signedInSessionOverride, statusFixture,
} from "../../frontend/src/data/testing";
import {
  AccountBalances, ClientAccounts, CustomerVerification, WalletCapabilities,
} from "../../frontend/src/data/wallet";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
});
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides });
  harnesses.push(harness);
  return harness;
}

describe("session node", () => {
  it("reads the status and session, and leaves sessions alone while they are not configured", async () => {
    const api = createWalletClientStub({
      "GET /status": statusFixture({ sessions: false }),
    });
    const session = await harnessWith(api.override).startNode(SessionNode, Frond.Args.none);
    expect(session.result).toMatchObject({ session: null, generation: 0, cleared: 0 });
    expect(api.calls.map(({ path }) => path)).toEqual(["/status"]);
  });

  it("keeps an MFA challenge token for the next step, then opens a new generation for the signed-in customer", async () => {
    let signedIn = false;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
      "POST /auth/login": { state: "mfa_required", csrfToken: "challenge-csrf" },
      "POST /auth/mfa": () => {
        signedIn = true;
        return { state: "authenticated", csrfToken: "csrf-test" };
      },
    });
    const harness = harnessWith(api.override);
    const session = await harness.startNode(SessionNode, Frond.Args.none);
    expect((await session.actions.signIn({ email: "a", password: "b" })).state).toBe("mfa_required");
    expect(session.result).toMatchObject({ challenge: "challenge-csrf", generation: 0 });
    await session.actions.verifyMfa({ code: "123456" });
    expect(api.calls.filter(({ method }) => method === "POST").map(({ path, csrf }) => [path, csrf])).toEqual([
      ["/auth/login", "anonymous-csrf"],
      ["/auth/mfa", "challenge-csrf"],
    ]);
    expect(session.result).toMatchObject({ challenge: null, generation: 1, cleared: 0 });
    expect(session.result.session?.state).toBe("authenticated");
    await session.actions.acknowledgeCleared(1);
    expect(session.result.cleared).toBe(1);
  });

  it("signs out with the session token and keeps the sign-out notice", async () => {
    let signedIn = true;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
      "POST /auth/logout": () => {
        signedIn = false;
        return { upstreamRevoked: true };
      },
    });
    const session = await harnessWith(api.override).startNode(SessionNode, Frond.Args.none);
    await session.actions.signOut();
    expect(api.calls.find(({ path }) => path === "/auth/logout")?.csrf).toBe("csrf-test");
    expect(session.result).toMatchObject({ notice: "You have signed out.", generation: 1 });
  });

  it("evicts session dependents so the next generation reads fresh data", async () => {
    let customer = "first";
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedInFixture({ principal: { id: customer, display_name: null, email: null } }),
      "GET /wallet/capabilities": () => ({ capabilities: [customer] }),
    });
    const harness = harnessWith(api.override);
    const capabilities = await harness.startNode(WalletCapabilities, Frond.Args.none);
    expect(capabilities.result.capabilities).toEqual(["first"]);
    customer = "second";
    const session = harness.node(SessionNode, Frond.Args.none);
    await session.actions.refresh();
    await session.evict("dependents", "test");
    const next = await harness.startNode(WalletCapabilities, Frond.Args.none);
    expect(next.result.capabilities).toEqual(["second"]);
  });
});

describe("wallet data nodes", () => {
  it("shares one balance read per account and refreshes the shared result", async () => {
    let total = 1;
    const api = createWalletClientStub({
      "GET /accounts/a/balances": () => ({ items: [{ asset: "USD", available: "0", held: "0", total: String(total++) }] }),
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const card = harness.node(AccountBalances, { accountId: "a" });
    const overview = harness.node(AccountBalances, { accountId: "a" });
    await Promise.all([card.ensureReady(), overview.ensureReady()]);
    expect(card.nodeId).toBe(overview.nodeId);
    expect(api.calls).toHaveLength(1);
    await card.actions.reload();
    expect(harness.readReady(overview).result.items[0].total).toBe("2");
  });

  it("surfaces the API error behind a failed read and retries on demand", async () => {
    let fail = true;
    const api = createWalletClientStub({
      "GET /wallet/capabilities": () => {
        if (fail) throw new RequestError(502, "upstream_unavailable");
        return { capabilities: ["accounts.create"] };
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const capabilities = harness.node(WalletCapabilities, Frond.Args.none);
    await capabilities.ensureReady().catch(() => undefined);
    const error = sourceError(harness.readError(capabilities).error);
    expect(error).toBeInstanceOf(RequestError);
    expect(error).toMatchObject({ status: 502, code: "upstream_unavailable" });
    fail = false;
    await capabilities.ensureReady();
    expect(harness.readReady(capabilities).node.can("accounts.create")).toBe(true);
  });

  it("creates an account with the caller's key and the session token, then rereads the list", async () => {
    const accounts = [{ id: "a", display_name: "Main", status: "active" }];
    const api = createWalletClientStub({
      "GET /accounts": () => accounts,
      "POST /accounts": ({ body }) => {
        const account = { id: "b", display_name: (body as { display_name: string }).display_name, status: "active" };
        accounts.push(account);
        return account;
      },
    });
    const list = await harnessWith(api.override, signedInSessionOverride()).startNode(ClientAccounts, Frond.Args.none);
    const created = await list.actions.create({ name: "Reserve", key: "key-1" });
    expect(created.id).toBe("b");
    expect(api.calls.find(({ method }) => method === "POST")).toMatchObject({ csrf: "csrf-test", key: "key-1" });
    expect(list.result.items.map(({ id }) => id)).toEqual(["a", "b"]);
  });

  it("starts verification with the session token and leaves the status read alone", async () => {
    const api = createWalletClientStub({
      "GET /verification": { status: "not_verified", linkAvailable: false, canStart: true },
      "POST /verification/start": { verification_link: "https://verify.example.test/x" },
    });
    const verification = await harnessWith(api.override, signedInSessionOverride())
      .startNode(CustomerVerification, Frond.Args.none);
    const result = await verification.actions.start({ applicant_type: "individual", country: "CH" });
    expect(result.verification_link).toContain("verify.example.test");
    expect(api.calls.at(-1)).toMatchObject({ path: "/verification/start", csrf: "csrf-test" });
    expect(verification.verified).toBe(false);
  });
});
