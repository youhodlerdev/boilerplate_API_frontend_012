import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import {
  exportJWK,
  exportPKCS8,
  generateKeyPair,
  importPKCS8,
  calculateJwkThumbprint,
} from "jose";
import type pg from "pg";

// The database keeps only an encrypted private key. The wrapping secret belongs
// in the deployment secret store and must survive restarts alongside the DB.
export async function loadSigningKey(pool: pg.Pool, secret: string) {
  if (secret.length < 32)
    throw new Error(
      "IDP_KEY_ENCRYPTION_SECRET must contain at least 32 characters",
    );
  const wrappingKey = createHash("sha256").update(secret).digest();
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(7281230)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS identity_signing_keys (id text PRIMARY KEY, encrypted jsonb NOT NULL)",
    );
    const found = await db.query<{
      encrypted: { iv: string; tag: string; data: string };
    }>("SELECT encrypted FROM identity_signing_keys WHERE id='active'");
    let pem: string;
    if (found.rows[0]) {
      const { iv, tag, data } = found.rows[0].encrypted;
      const decipher = createDecipheriv(
        "aes-256-gcm",
        wrappingKey,
        Buffer.from(iv, "base64url"),
      );
      decipher.setAAD(Buffer.from("b2b2x-identity-signing-key:v1"));
      decipher.setAuthTag(Buffer.from(tag, "base64url"));
      pem = Buffer.concat([
        decipher.update(Buffer.from(data, "base64url")),
        decipher.final(),
      ]).toString();
    } else {
      const pair = await generateKeyPair("RS256", {
        modulusLength: 2048,
        extractable: true,
      });
      pem = await exportPKCS8(pair.privateKey);
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", wrappingKey, iv);
      cipher.setAAD(Buffer.from("b2b2x-identity-signing-key:v1"));
      const data = Buffer.concat([cipher.update(pem), cipher.final()]);
      await db.query(
        "INSERT INTO identity_signing_keys (id,encrypted) VALUES ('active',$1)",
        [
          {
            iv: iv.toString("base64url"),
            tag: cipher.getAuthTag().toString("base64url"),
            data: data.toString("base64url"),
          },
        ],
      );
    }
    const privateKey = await importPKCS8(pem, "RS256", { extractable: true });
    const exported = await exportJWK(privateKey);
    const publicKey = { kty: exported.kty!, n: exported.n!, e: exported.e! };
    const kid = await calculateJwkThumbprint(publicKey);
    await db.query("COMMIT");
    return {
      privateKey,
      publicJwk: {
        ...publicKey,
        kid,
        alg: "RS256",
        use: "sig",
        key_ops: ["verify"],
      },
    };
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}
export type SigningKey = Awaited<ReturnType<typeof loadSigningKey>>;
