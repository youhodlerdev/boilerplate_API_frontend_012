import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { Secret, TOTP } from "otpauth";
import { ApiError } from "../errors.js";
export type EncryptedFactor = { iv: string; tag: string; data: string };
const key = (secret: string) => createHash("sha256").update(`wallet-totp:v1:${secret}`).digest();
export function encryptFactor(seed: string, secret: string, subject: string): EncryptedFactor {
  const iv = randomBytes(12), cipher = createCipheriv("aes-256-gcm", key(secret), iv);
  cipher.setAAD(Buffer.from(`wallet-totp:${subject}`));
  const data = Buffer.concat([cipher.update(seed), cipher.final()]);
  return { iv: iv.toString("base64url"), tag: cipher.getAuthTag().toString("base64url"), data: data.toString("base64url") };
}
export function decryptFactor(value: EncryptedFactor, secret: string, subject: string) {
  const decipher = createDecipheriv("aes-256-gcm", key(secret), Buffer.from(value.iv, "base64url"));
  decipher.setAAD(Buffer.from(`wallet-totp:${subject}`));
  decipher.setAuthTag(Buffer.from(value.tag, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(value.data, "base64url")), decipher.final()]).toString();
}
export function newTotp(email: string) {
  return new TOTP({ issuer: "MoliPagos Sandbox", label: email, algorithm: "SHA1", digits: 6, period: 30, secret: new Secret({ size: 20 }) });
}
export function verifyTotp(seed: string, code: string, lastCounter: number, now = Date.now()) {
  const otp = new TOTP({ secret: seed, algorithm: "SHA1", digits: 6, period: 30 });
  const delta = /^\d{6}$/.test(code) ? otp.validate({ token: code, timestamp: now, window: 1, afterCounter: lastCounter }) : null;
  if (delta === null) throw new ApiError(400, "invalid_mfa_code", "Enter a new code from your authenticator app");
  return otp.counter({ timestamp: now }) + delta;
}
