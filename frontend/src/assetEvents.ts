import type { Operation } from "./api";

/** One asset movement of an operation: what the account received or sent in that asset. */
export type AssetEvent = {
  operation: Operation;
  family: string;
  received?: string;
  sent?: string;
};

export function assetEvents(operations: Operation[], family: string, asset: string, accountId: string): AssetEvent[] {
  const ref = `client-accounts/${accountId}`;
  return operations.flatMap((operation): AssetEvent[] => {
    const principal = operation.principal_amount;
    if (family === "conversions") {
      const target = operation.ledger_posted_target_amount ?? operation.target_amount;
      const targetCurrency = target?.currency ?? operation.target_currency;
      if (principal.currency !== asset && targetCurrency !== asset) return [];
      return [{
        operation, family,
        sent: principal.currency === asset ? principal.value : undefined,
        received: target?.currency === asset ? target.value : undefined,
      }];
    }
    if (principal.currency !== asset) return [];
    const inbound = family === "deposits" || operation.family_params?.target_ref === ref;
    return [{
      operation, family,
      ...(inbound ? { received: principal.value } : { sent: principal.value }),
    }];
  });
}
