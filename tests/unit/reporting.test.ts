import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { Cause } from "effect";
import { RequestError } from "../../frontend/src/api";
import { SessionNode } from "../../frontend/src/data/session";
import { createWalletClientStub, signedInSessionOverride } from "../../frontend/src/data/testing";
import { AccountBalances, ClientAccounts } from "../../frontend/src/data/wallet";
import { ignoreGraphFailure, isExpectedFailure, reportDefect, runtimeReportSink } from "../../frontend/src/reporting";
import { postHog, type ExceptionCapture } from "../../frontend/src/reporting/posthog";

const harnesses: FrondTest.FrondTestHarness[] = [];
function harnessWith(...specOverrides: Frond.Runtime.SpecOverride[]) {
  const harness = FrondTest.createFrondTestHarness({ specOverrides, sinks: [runtimeReportSink] });
  harnesses.push(harness);
  return harness;
}
let captures: MockInstance<(capture: ExceptionCapture) => Promise<void>>;
beforeEach(() => {
  captures = vi.spyOn(postHog, "capture");
  vi.spyOn(console, "error").mockImplementation(() => undefined);
});
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
  vi.restoreAllMocks();
});

/** Reads the account list once and waits until the runtime sink has seen the outcome. */
async function readAccounts(route: () => unknown) {
  const api = createWalletClientStub({ "GET /accounts": route });
  const harness = harnessWith(api.override, signedInSessionOverride());
  await harness.node(ClientAccounts, Frond.Args.none).ensureReady().catch(() => undefined);
  await harness.waitForIdle();
}

describe("exception reports", () => {
  it("reports a defect in a node once, at the node that failed, grouped by Frond's fingerprint", async () => {
    await readAccounts(() => {
      throw new TypeError("items is not iterable");
    });
    expect(captures).toHaveBeenCalledTimes(1);
    const [{ error, properties }] = captures.mock.calls[0];
    expect(error).toBeInstanceOf(Error);
    expect(properties).toMatchObject({ source: "frond.runtime", "frond.failing_node": expect.stringContaining("wallet/accounts") });
  });

  it("reports an undecodable response, but no API answer or transport failure", async () => {
    for (const code of ["upstream_unavailable", "client_verification_required", "network_error"]) {
      await readAccounts(() => {
        throw new RequestError(code === "network_error" ? 0 : 502, code);
      });
    }
    expect(captures).not.toHaveBeenCalled();
    await readAccounts(() => {
      throw new RequestError(502, "invalid_upstream_response");
    });
    expect(captures).toHaveBeenCalledTimes(1);
  });

  it("does not report a read or an action cancelled by a sign-in change", async () => {
    const api = createWalletClientStub({ "GET /accounts/a/balances": { items: [] }, "GET /accounts": [], "POST /accounts": {} });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const accounts = await harness.startNode(ClientAccounts, Frond.Args.none);
    const read = api.hold("GET /accounts/a/balances");
    const reading = harness.node(AccountBalances, { accountId: "a" }).ensureReady();
    const create = api.hold("POST /accounts");
    const creating = accounts.actions.create({ name: "Reserve", key: "key-1" });
    await Promise.all([read.arrived, create.arrived]);
    await harness.node(SessionNode, Frond.Args.none).evict("dependents", "session changed");
    await Promise.allSettled([reading, creating]);
    await harness.waitForIdle();
    expect((await read.arrived).signal?.aborted).toBe(true);
    expect((await create.arrived).signal?.aborted).toBe(true);
    expect(captures).not.toHaveBeenCalled();
  });

  it("does not report a refresh of a node that was never read", async () => {
    const api = createWalletClientStub({ "GET /accounts": [] });
    const harness = harnessWith(api.override, signedInSessionOverride());
    const outcome = await harness.node(ClientAccounts, Frond.Args.none).refresh();
    await harness.waitForIdle();
    expect(outcome._tag).toBe("Failure");
    expect(api.calls).toHaveLength(0);
    expect(captures).not.toHaveBeenCalled();
  });

  it("settles quietly on a graph failure the screen shows, and reports a defect of the calling code", async () => {
    const api = createWalletClientStub({
      "GET /accounts": [],
      "POST /accounts": () => {
        throw new RequestError(422, "client_verification_required");
      },
    });
    const accounts = await harnessWith(api.override, signedInSessionOverride()).startNode(ClientAccounts, Frond.Args.none);
    const failure = await accounts.actions.create({ name: "Reserve", key: "key-1" }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Frond.Graph.ActionFailed);
    ignoreGraphFailure(failure);
    expect(captures).not.toHaveBeenCalled();

    ignoreGraphFailure(new TypeError("Cannot read properties of undefined"));
    expect(captures).toHaveBeenCalledTimes(1);
    expect(captures.mock.calls[0][0].properties).toMatchObject({ source: "ui.action" });
  });

  it("shows a defect in the production console while PostHog is not configured", () => {
    vi.stubEnv("DEV", false);
    const logged = vi.mocked(console.error);
    reportDefect(new TypeError("render failed"), "react.root");
    expect(logged).toHaveBeenCalledTimes(1);
    expect(captures).toHaveBeenCalledTimes(1);
    postHog.configured = true;
    try {
      reportDefect(new TypeError("render failed"), "react.root");
      expect(logged).toHaveBeenCalledTimes(1);
      expect(captures).toHaveBeenCalledTimes(2);
    } finally {
      postHog.configured = false;
      vi.unstubAllEnvs();
    }
  });

  it("classifies only defects as unexpected", () => {
    expect(isExpectedFailure(new RequestError(401, "unauthenticated"))).toBe(true);
    expect(isExpectedFailure(new Error("wrapped", { cause: new RequestError(0, "network_error") }))).toBe(true);
    expect(isExpectedFailure(new DOMException("aborted", "AbortError"))).toBe(true);
    expect(isExpectedFailure(Cause.interrupt())).toBe(true);
    expect(isExpectedFailure(Cause.fail(new RequestError(422, "client_verification_required")))).toBe(true);
    expect(isExpectedFailure(Cause.die(new TypeError("x")))).toBe(false);
    expect(isExpectedFailure(Cause.fail(new TypeError("x")))).toBe(false);
    expect(isExpectedFailure(new RequestError(502, "invalid_upstream_response"))).toBe(false);
    expect(isExpectedFailure(new TypeError("x is undefined"))).toBe(false);
  });
});
