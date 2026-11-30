import type pg from "pg";
// The adapter is implemented by the in-process Sandbox identity; tests can supply
// a protocol double without introducing another deployed authentication flow.
export interface IdentityAdapter {
  completeMfa?(token: string, code: string): Promise<string>;
  stepUpTotp?(token: string, code: string, db: pg.PoolClient): Promise<void>;
  password(email: string, password: string): Promise<string>;
  whoami(token: string, db?: pg.PoolClient): Promise<{
    active: true; id: string; subject?: string; expires_at: string;
    identity: { traits: { email: string; name?: string | null } };
  }>;
  mint(token: string, db?: pg.PoolClient): Promise<{
    subjectToken: string;
    subjectTokenType: "urn:ietf:params:oauth:token-type:id_token";
    expiresAt: string;
  }>;
  logout(token: string, db?: pg.PoolClient): Promise<void>;
}
