---
name: b2b2x-sandbox-fund-client
description: Fund a B2B2X Sandbox Client account through a simulated deposit in the Sandbox admin console and verify the credited balance. Use when asked to create test balances, top up a wallet, or simulate a deposit for an existing customer.
---

# Fund a Sandbox Client account

Run deposit simulations exclusively in the hosted Sandbox admin console. The customer wallet provides deposit details and displays history and balances. Verify the actual environment, Enterprise, Client and owned account before writing. Resolve the wallet user to its Client by an authorized lookup. Use the Client's default account when the request omits the account and the default is unambiguous. Reuse known inputs and the existing private provisioning ledger. Ask only for missing details that affect the target or amount.

## Resolve the deposit

1. Identify the account, asset and amount. A request to deposit an amount specifies the gross amount. For a requested net credit, use the supported fee rules and rounding to determine the gross deposit. For a target balance, use the current balance to calculate the required credit and refresh it before submitting. If the current balance already meets or exceeds the target, return the actual balance. Report when the gross amount needed for the requested credit cannot be determined.
2. Read the starting balance and check readiness for the exact asset and account. Reuse a compatible active funding endpoint, or provision one through the supported workflow if needed. Confirm that it becomes active and supports Sandbox simulation. Resolve the rail and provider from the deployment's account-specific route data. Follow the [funding and readiness procedure](../provision-b2b2x-enterprise/references/wallet-setup.md#test-funding) and [route diagnostics](../provision-b2b2x-enterprise/references/route-diagnostics.md#read-the-decision-at-the-correct-layer).
3. Use an authorized Enterprise administrator or operator with effective `sandbox_simulator.run` and the necessary access to read the target account, endpoint and operation. If account verification or provider readiness blocks funding, report that exact gate and continue any independent deposits in scope. [Simulator role](../provision-b2b2x-enterprise/references/registration.md#wallet-roles)

## Simulate and reconcile

1. Persist the requested deposit intent before submission. Record account, endpoint, asset, gross amount and the stable request reference or idempotency key if the simulator supports one. On a retry, find the previous attempt by that intent and reconcile it first.
2. For fiat, use **Fiat Funding → Simulate a Deposit** on the destination endpoint. For crypto, open the Client's **Crypto → Deposit addresses** and use **Simulate deposit** on an active address where the route supports it. Both sends use the Sandbox incoming-transfer simulator for the endpoint. Keep simulator access on the authorized operator or administrator and use synthetic Sandbox funding exclusively.
3. Submit once per intended deposit. Record the receipt and operation ID, then follow the operation through its terminal state. On a timeout or ambiguous result, look up the existing operation and preserve the pending intent until resolved. A rerun resumes that intent. A separate top-up requires a new request.
4. Confirm settlement in the deposit history and read back the balance of the same Client Account. Use the authoritative gross deposit, fee and credited amount. Preserve exact decimal values throughout. If the operation is settled and account visibility is delayed or unavailable, report the settlement and the remaining balance check. If it is pending or rejected, report the actual state and operation reference.

Return the Client and account, asset, gross amount, fee, net credit, resulting balance and operation ID when available. Label a balance as funded only after the credit is confirmed. Keep provider funding coordinates and credentials out of the response and ledger.
