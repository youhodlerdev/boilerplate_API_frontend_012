import { afterEach, describe, expect, it } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError, type Account } from "../../frontend/src/api";
import { failureText, sourceError } from "../../frontend/src/data/DataBoundary";
import { Authenticator } from "../../frontend/src/data/profile";
import { SessionNode } from "../../frontend/src/data/session";
import {
  createWalletClientStub, signedInFixture, signedInSessionOverride, statusFixture,
} from "../../frontend/src/data/testing";
import { ClientAccounts, CustomerVerification } from "../../frontend/src/data/wallet";
import { AuthenticatorFormState } from "../../frontend/src/forms/AuthenticatorForm/state";
import { CreateAccountFormState } from "../../frontend/src/forms/CreateAccountForm/state";
import { seal, unseal } from "../../frontend/src/sensitive";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
});
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides });
  harnesses.push(harness);
  return harness;
}
type Submittable = { submit(): Promise<unknown> };
const setup = { secret: "TESTFIXTURE", qr: "data:image/svg+xml,fixture" };
const posts = (calls: ReadonlyArray<{ method: string }>) => calls.filter(({ method }) => method === "POST");

describe("authenticator node", () => {
  it("reads the factor and re-reads it on refresh", async () => {
    let enabled = false;
    const api = createWalletClientStub({ "GET /auth/totp": () => ({ enabled, canManage: true }) });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const authenticator = await harness.startNode(Authenticator, Frond.Args.none);
    expect(authenticator.result).toEqual({ enabled: false, canManage: true });
    enabled = true;
    await harness.node(Authenticator, Frond.Args.none).refresh();
    expect(authenticator.result.enabled).toBe(true);
  });

  it("prepares a setup with the password and the session token, and leaves the factor alone", async () => {
    const api = createWalletClientStub({
      "GET /auth/totp": { enabled: false },
      "POST /auth/totp/setup": setup,
    });
    const authenticator = await harnessWith(api.override, signedInSessionOverride())
      .startNode(Authenticator, Frond.Args.none);
    const prepared = await authenticator.actions.prepare({ password: seal("fixture-password") });
    expect({ secret: unseal(prepared.secret), qr: unseal(prepared.qr) }).toEqual(setup);
    expect(String(prepared.secret)).not.toContain(setup.secret);
    expect(posts(api.calls)).toMatchObject([
      { method: "POST", path: "/auth/totp/setup", body: { password: "fixture-password" }, csrf: "csrf-test", key: undefined },
    ]);
    expect(authenticator.result.enabled).toBe(false);
  });

  it("commits the new state from the enable and disable answers without a re-read", async () => {
    const api = createWalletClientStub({
      "GET /auth/totp": { enabled: false, canManage: true },
      "POST /auth/totp/enable": { state: "signed_out", enabled: true },
      "POST /auth/totp/disable": { state: "signed_out", enabled: false },
    });
    const authenticator = await harnessWith(api.override, signedInSessionOverride())
      .startNode(Authenticator, Frond.Args.none);
    await authenticator.actions.enable({ code: "123456" });
    expect(authenticator.result).toEqual({ enabled: true, canManage: true });
    await authenticator.actions.disable({ password: seal("fixture-password"), code: "654321" });
    expect(authenticator.result).toEqual({ enabled: false, canManage: true });
    expect(posts(api.calls).map(({ path, body, csrf }) => [path, body, csrf])).toEqual([
      ["/auth/totp/enable", { code: "123456" }, "csrf-test"],
      ["/auth/totp/disable", { password: "fixture-password", code: "654321" }, "csrf-test"],
    ]);
    expect(api.calls.filter(({ path }) => path === "/auth/totp")).toHaveLength(1);
  });

  it("surfaces the API error of a failed change and keeps the factor", async () => {
    const api = createWalletClientStub({
      "GET /auth/totp": { enabled: false },
      "POST /auth/totp/enable": () => {
        throw new RequestError(400, "mfa_setup_expired");
      },
    });
    const authenticator = await harnessWith(api.override, signedInSessionOverride())
      .startNode(Authenticator, Frond.Args.none);
    const failure = await authenticator.actions.enable({ code: "123456" }).then(() => undefined, (error: unknown) => error);
    expect(sourceError(failure)).toMatchObject({ status: 400, code: "mfa_setup_expired" });
    expect(failureText(failure)).toBe("Start authenticator setup again.");
    expect(authenticator.result.enabled).toBe(false);
  });

  it("is evicted with the session generation, so the next customer reads their own factor", async () => {
    let customer = "first";
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedInFixture({ principal: { id: customer, display_name: null, email: null } }),
      "GET /auth/totp": () => ({ enabled: customer === "first" }),
    });
    const harness = harnessWith(api.override);
    expect((await harness.startNode(Authenticator, Frond.Args.none)).result.enabled).toBe(true);
    customer = "second";
    const session = harness.node(SessionNode, Frond.Args.none);
    await session.actions.refresh();
    await session.evict("dependents", "test");
    expect((await harness.startNode(Authenticator, Frond.Args.none)).result.enabled).toBe(false);
  });
});

describe("authenticator form", () => {
  it("prepares, then enables and refreshes the session only after the node committed the change", async () => {
    let signedIn = true;
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": () => signedIn ? signedInFixture() : { state: "anonymous", csrfToken: "anonymous-csrf" },
      "GET /auth/totp": { enabled: false, canManage: true },
      "POST /auth/totp/setup": setup,
      "POST /auth/totp/enable": () => {
        signedIn = false;
        return { state: "signed_out", enabled: true };
      },
    });
    const harness = harnessWith(api.override);
    const authenticator = await harness.startNode(Authenticator, Frond.Args.none);
    const session = harness.node(SessionNode, Frond.Args.none);
    const order: string[] = [];
    const { prepare, enable, disable } = authenticator.actions;
    const form = new AuthenticatorFormState({
      enabled: false, prepare, enable, disable,
      onChanged: async () => {
        order.push(`committed:${authenticator.result.enabled}`);
        await session.actions.refresh();
        order.push("session refreshed");
      },
    }) as AuthenticatorFormState & Submittable;
    form.field("password").set("fixture-password");
    await form.submit();
    expect(form.step.setup && unseal(form.step.setup.secret)).toBe(setup.secret);
    expect(form.field("password").value).toBe("");
    form.field("code").set("123456");
    await form.submit();
    expect(form.apiError).toBe("");
    expect(form.step.setup).toBeNull();
    expect(order).toEqual(["committed:true", "session refreshed"]);
    expect(harness.readReady(session).node.signedIn).toBe(false);
    expect(posts(api.calls).map(({ path, body, csrf }) => [path, body, csrf])).toEqual([
      ["/auth/totp/setup", { password: "fixture-password" }, "csrf-test"],
      ["/auth/totp/enable", { code: "123456" }, "csrf-test"],
    ]);
  });

  it("starts over from the password when the setup expired", async () => {
    const api = createWalletClientStub({
      "GET /auth/totp": { enabled: false },
      "POST /auth/totp/setup": setup,
      "POST /auth/totp/enable": () => {
        throw new RequestError(400, "mfa_setup_expired");
      },
    });
    const authenticator = await harnessWith(api.override, signedInSessionOverride())
      .startNode(Authenticator, Frond.Args.none);
    let changed = 0;
    const { prepare, enable, disable } = authenticator.actions;
    const form = new AuthenticatorFormState({
      enabled: false, prepare, enable, disable, onChanged: async () => void changed++,
    }) as AuthenticatorFormState & Submittable;
    form.field("password").set("fixture-password");
    await form.submit();
    form.field("code").set("123456");
    await form.submit();
    expect(form.step.setup).toBeNull();
    expect(form.apiError).toBe("Start authenticator setup again.");
    expect(changed).toBe(0);
  });
});

describe("verification refresh", () => {
  it("reports a failed refresh as an operation failure with its API error, until a later refresh succeeds", async () => {
    let status: string | null = "not_verified";
    const api = createWalletClientStub({
      "GET /verification": () => {
        if (!status) throw new RequestError(502, "upstream_unavailable");
        return { status, linkAvailable: true };
      },
    });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const verification = harness.node(CustomerVerification, Frond.Args.none);
    await verification.ensureReady();
    status = null;
    expect((await verification.refresh())._tag).toBe("Failure");
    const failed = verification.read();
    expect(failed._tag).toBe("Ready");
    expect(failed._tag === "Ready" && failed.operationFailure?.kind).toBe("refresh");
    expect(sourceError(failed._tag === "Ready" ? failed.operationFailure?.error : undefined))
      .toMatchObject({ code: "upstream_unavailable" });
    status = "verified";
    await verification.refresh();
    const recovered = harness.readReady(verification);
    expect(recovered.result.status).toBe("verified");
    expect(verification.read()).not.toHaveProperty("operationFailure.kind");
  });
});

describe("create account form", () => {
  it("creates through the account list, reusing the key when the same name is retried", async () => {
    const accounts: Account[] = [{ id: "a", display_name: "Main", status: "active" } as Account];
    let fail = true;
    const api = createWalletClientStub({
      "GET /accounts": () => accounts,
      "POST /accounts": ({ body }) => {
        if (fail) {
          fail = false;
          throw new RequestError(502, "upstream_unavailable");
        }
        const account = { id: "b", display_name: (body as { display_name: string }).display_name, status: "active" };
        accounts.push(account as Account);
        return account;
      },
    });
    const list = await harnessWith(api.override, signedInSessionOverride()).startNode(ClientAccounts, Frond.Args.none);
    const created: string[][] = [];
    const form = new CreateAccountFormState({
      create: list.actions.create,
      onCreated: (account) => void created.push([account.id, ...list.accounts.map(({ id }) => id)]),
    }) as CreateAccountFormState & Submittable;
    form.field("accountName").set("  Reserve ");
    await form.submit();
    expect(form.apiError).toBe("The service is temporarily unavailable. Try again.");
    expect(created).toEqual([]);
    await form.submit();
    expect(form.apiError).toBe("");
    // The list already holds the new account when the caller hears about it.
    expect(created).toEqual([["b", "a", "b"]]);
    const [first, second] = posts(api.calls);
    expect(first).toMatchObject({ path: "/accounts", body: { display_name: "Reserve" }, csrf: "csrf-test" });
    expect(second.key).toBe(first.key);
    expect(first.key).toMatch(/^[0-9a-f-]{36}$/);
  });
});
