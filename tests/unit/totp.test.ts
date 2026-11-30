import { expect, it } from "vitest";
import { encryptFactor, decryptFactor, verifyTotp } from "../../backend/idp/totp.js";
it("matches the RFC 6238 SHA1 vector truncated to six digits and rejects replay", () => {
  const seed = "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ";
  expect(verifyTotp(seed, "287082", -1, 59000)).toBe(1);
  expect(() => verifyTotp(seed, "287082", 1, 59000)).toThrow();
  expect(() => verifyTotp(seed, "287082", -1, 150000)).toThrow();
  expect(() => verifyTotp(seed, "12345", -1, 59000)).toThrow();
});
it("binds encrypted factor secrets to their owner and wrapping key", () => {
  const value = encryptFactor("private-seed", "test-wrapping-key", "user-a");
  expect(JSON.stringify(value)).not.toContain("private-seed");
  expect(decryptFactor(value, "test-wrapping-key", "user-a")).toBe("private-seed");
  expect(() => decryptFactor(value, "test-wrapping-key", "user-b")).toThrow();
  expect(() => decryptFactor(value, "wrong-key", "user-a")).toThrow();
});
