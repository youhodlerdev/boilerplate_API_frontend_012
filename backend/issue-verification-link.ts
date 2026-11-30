import { z } from "zod";
import { issueVerificationInput } from "./verification-links.js";

const operatorInput = z.object({
  bearer: z.string().min(1).max(8192).regex(/^[A-Za-z0-9._~+\/-]+={0,2}$/),
  request: issueVerificationInput,
}).strict();
const receipt = z.object({
  state: z.enum(["published", "already_published"]),
  expiresAt: z.iso.datetime({ precision: 3 }),
});
const safeCodes = z.object({
  error: z.object({ code: z.string().regex(/^[a-z_]{1,60}$/) }),
});

async function main() {
  let origin: URL;
  try {
    origin = new URL(process.argv[2] ?? "");
    if (origin.protocol !== "https:" || process.argv[2] !== origin.origin)
      throw new Error("Expected an HTTPS origin");
  } catch {
    throw new Error("Supply the HTTPS origin of the trusted wallet as the only argument.");
  }
  let input: z.infer<typeof operatorInput>;
  try {
    const chunks: Buffer[] = [];
    let bytes = 0;
    for await (const chunk of process.stdin) {
      bytes += chunk.length;
      if (bytes > 16 * 1024) throw new Error("Input too large");
      chunks.push(Buffer.from(chunk));
    }
    input = operatorInput.parse(JSON.parse(Buffer.concat(chunks).toString()));
  } catch {
    throw new Error("Supply a valid administrator bearer token and verification request through private JSON stdin.");
  }
  const response = await fetch(new URL("/api/admin/verification-links", origin), {
    method: "POST",
    redirect: "error",
    signal: AbortSignal.timeout(45_000),
    headers: {
      authorization: `Bearer ${input.bearer}`,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify(input.request),
  }).catch(() => {
    throw new Error("The wallet did not confirm the request. Check the case in Sandbox before retrying.");
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) {
    const failure = safeCodes.safeParse(body);
    const code = failure.success ? ` (${failure.data.error.code})` : "";
    throw new Error(`Wallet returned HTTP ${response.status}${code}.`);
  }
  const result = receipt.safeParse(body);
  if (!result.success) throw new Error("The wallet returned an invalid publication receipt.");
  console.log(JSON.stringify(result.data));
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Verification link issuance failed.");
  process.exitCode = 1;
}
