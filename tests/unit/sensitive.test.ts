import { afterEach, describe, expect, it } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { inspect } from "node:util";
import * as Frond from "@frondruntime/core";
import * as FrondTest from "@frondruntime/core/testing";
import { RequestError } from "../../frontend/src/api";
import { SessionNode } from "../../frontend/src/data/session";
import { createWalletClientStub, statusFixture } from "../../frontend/src/data/testing";
import { seal } from "../../frontend/src/sensitive";

const harnesses: FrondTest.FrondTestHarness[] = [];
afterEach(async () => {
  while (harnesses.length) await harnesses.pop()?.teardown();
});

describe("sensitive values", () => {
  it("keep a password out of a failed sign-in, its error report and its logs, while the BFF receives it", async () => {
    const password = "fixture-password-9f3c";
    const api = createWalletClientStub({
      "GET /status": statusFixture(),
      "GET /session": { state: "anonymous", csrfToken: "anonymous-csrf" },
      "POST /auth/login": () => {
        throw new RequestError(401, "invalid_credentials");
      },
    });
    const harness = FrondTest.createFrondTestHarness({ specOverrides: [api.override] });
    harnesses.push(harness);
    const session = await harness.startNode(SessionNode, Frond.Args.none);
    const failure = await session.actions.signIn({ email: "a@example.test", password: seal(password) })
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(Frond.Graph.ActionFailed);
    expect(api.calls.at(-1)?.body).toMatchObject({ password });
    const report = Frond.Diagnostics.createErrorReport(failure);
    for (const view of [inspect(failure, { depth: 12 }), JSON.stringify(failure), inspect(report, { depth: 12 })]) {
      expect(view).not.toContain(password);
    }
  });

  it("are opened only where they are sent to the BFF or shown to the customer", () => {
    const root = join(import.meta.dirname, "../../frontend/src");
    const files = readdirSync(root, { recursive: true, encoding: "utf8" })
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => ({ file: relative(root, join(root, file)), source: readFileSync(join(root, file), "utf8") }));
    const opening = files.filter(({ source }) => /\bunseal\(/.test(source)).map(({ file }) => file).sort();
    expect(opening).toEqual([
      "data/profile.ts",
      "data/session.ts",
      "forms/AuthenticatorForm/index.tsx",
    ]);
    const redacted = files.filter(({ source }) => /\bRedacted\b/.test(source)).map(({ file }) => file);
    expect(redacted).toEqual(["sensitive.ts"]);
  });
});
