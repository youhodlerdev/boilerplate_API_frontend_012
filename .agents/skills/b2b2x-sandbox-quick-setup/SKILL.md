---
name: b2b2x-sandbox-quick-setup
description: Create a customer who can sign in to the B2B2X Sandbox wallet, admit a Sandbox Enterprise, or simulate verification for a customer or Enterprise. Use for standalone and combined requests.
---

# Quick B2B2X Sandbox setup

Execute the requested operation in the hosted Sandbox. Use the existing Render wallet for the target Enterprise, the current authorized sessions and the existing provisioning ledger. Confirm the actual Sandbox backend, active principal and target scope before writes. Use the project integration records to resolve the default Enterprise and wallet. If the request selects another Enterprise, confirm the wallet actually serves that Enterprise. Read the relevant procedure below and use the current supported console or public API.

Handle standalone requests independently. For a combined request, admit/provision the Enterprise first, then register the customer once its wallet is available. Reuse prior approved inputs. Ask in one message for any missing information that prevents progress and continue independent steps. An Enterprise-only creation request covers admission and administrator setup. Add customer signup, hosting changes and funding when requested.

For a combined request that includes a deposit, use [Sandbox Client funding](../b2b2x-sandbox-fund-client/SKILL.md) once the Client's account and route are ready.

## Create a customer who can sign in

1. Resolve the Enterprise, wallet and authorized email. For a disposable user, reuse a previously approved Sandbox email alias pattern when available. Use the requested display name, or derive a readable one from the email; customers sign in with the email. Generate a disposable test password privately when the available tools can handle it without exposure. Use an approved private mechanism for existing credentials or let the user enter the password directly in the wallet. Keep credentials and one-time links out of chat, logs and the ledger.
2. Check the wallet's `/api/status` for `signup:true` and use [customer self-registration](../provision-b2b2x-enterprise/references/registration.md#customer-self-registration) at `/register`. The BFF creates the Client and user, assigns a role if configured and binds the reserved subject through the public Sandbox APIs. A request to create a customer does not authorize enabling public signup or retargeting a wallet. If signup is unavailable, report the precise configuration or access blocker.
3. Reconcile by the exact email and resume pending signup with the same email and password. Verify the Client, account, grant and binding through authorized access. Confirm customer login and account visibility when the session is available.

## Create an Enterprise

1. Open [Sandbox Compliance](https://business-api-admin-sandbox.youhodler.com/compliance) with the compliance account and select **Platform operator → Enterprises**. Check all matching records and resume **Continue setup** on a partial match. Use the requested legal name, registration country and administrator email. Use only approved booking, services and fee selections for provisioning.
2. Follow [admission, booking and provisioning](../provision-b2b2x-enterprise/references/registration.md#admission-booking-and-provisioning). Read back the Enterprise ID, booking and provisioning state. Report administrator first-access issuance and any confirmed activation as distinct outcomes. If the mailbox owner needs to act to finish first access, state the exact pending step.

## Verification choice after creation

Apply this to newly created customers and Enterprises. Run an explicitly requested simulation when the subject and case are ready. Honor an explicit request to skip verification. If the choice is unspecified, finish creation first, then ask once whether to simulate verification. For a combined request, ask together about any new subjects whose choice is unspecified and run the simulation for those the user selects.

## Verify a Client or Enterprise

1. Resolve the exact verification subject by Client or Enterprise ID, or an unambiguous name/email under the correct Enterprise. A request to verify a wallet user applies to the Client linked to that Human Actor. Reuse an existing case and skip completed verification. Follow the [administrator and simulator workflow](../provision-b2b2x-enterprise/references/wallet-setup.md#administrator-and-simulator-workflow) with an authorized operator or administrator with effective `sandbox_simulator.run` at the target scope.
2. Start or resume the supported case using the configured or requested country and entity type. Use **Simulate review** with the requested outcome. For a request to mark a Sandbox subject verified, use the supported approval outcome. Confirm that the target flow supports simulation before submitting. If the simulator lacks support for the subject's country/type or a required step, report the exact gate.
3. Submit once and reconcile the simulator job and case until you can confirm the outcome or identify a specific blocker. Report verified only after terminal job completion and actual **Verified / Verification complete** readback. Keep verification links private and use the supported Sandbox simulator exclusively for synthetic reviews.

Return the result for each requested action with the relevant Enterprise or Client ID, verified status, and any remaining gate. Preserve request keys, job IDs and last observed state in the existing private ledger so a follow-up can resume the same operation. Reconcile an uncertain write before any retry.
