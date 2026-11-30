# Session and access

## Contents

- Contract vocabulary
- Sensitive-value boundary
- Graph ownership
- Session acquisition and persistence
- Authenticated transport lifetime
- Session transitions
- Externally owned sessions
- Surface access

## Contract vocabulary

Expose Session as a closed `authorized`/`unauthorized` result. Keep pending readiness and acquisition failure in Frond, because an unavailable authentication check does not establish unauthorized access.

Use `type` as the application-owned discriminator. Put variant data under `payload`; omit `payload` when the variant has no data. Preserve framework-owned discriminators rather than wrapping framework results to reproduce this envelope.

**Do:**

```ts
import type { Authorization, ViewerIdentity } from "@app/session";

type SessionResult =
  | {
      readonly type: "authorized";
      readonly payload: {
        readonly viewer: ViewerIdentity;
        readonly authorization: Authorization;
      };
    }
  | { readonly type: "unauthorized" };
```

**Do not:**

```ts
type SessionResult = {
  readonly kind: "loading" | "authorized" | "unauthorized" | "error";
  readonly viewer?: { readonly id: string };
  readonly credential?: string;
  readonly error?: unknown;
};
```

The second contract permits an authorized result without authorization, exposes credentials, and duplicates Frond readiness.

Keep `Authorization` an opaque Session-owned capability with no public credential field. React consumes `viewer`; authenticated transport consumes `authorization`. A capability may apply authorization at the transport boundary; it does not expose a generic function returning the raw credential.

## Sensitive-value boundary

Classify credentials at ingress with the repo's protected-value abstraction. Permit unwrapping only at the final allowlisted external capability owner, because protection added after ordinary state has retained the credential cannot repair that disclosure.

Keep raw credentials out of Resource args, route params, ordinary mutation inputs, and React props. Authentication ingress classifies the credential before handing it to Session; it does not establish a general credential-bearing command contract.

**Do:** Protect an accepted credential at authentication ingress, retain it privately in Session, and let authenticated transport use the authorization capability at its external boundary.

**Do not:** Put a credential in Orders Resource args so each Resource can construct its own authorization header.

Keep unwrap permissions explicit and reviewable. React, Surfaces, ordinary sealed nodes, errors, logs, diagnostics, and analytics neither unwrap nor stringify, serialize, or format protected values. Use the repo's boundary enforcement; do not bypass it through aliases, casts, suppression comments, or direct access to the abstraction's underlying library.

The releasing owner wipes retained wrappers on replacement or teardown. Single-use values release through guaranteed finalization paths. Attach wiping to an actual ownership boundary; do not invent a release mechanism for an owner that never retains an authorized value.

Keep credentials in a separate secure-storage capability. Redacted presentation, wrapper invalidation, and secure persistence are distinct guarantees; none establishes JavaScript memory erasure.

## Graph ownership

Declare dependencies on the owners that establish authorization freshness. Raw transport stays independent of Session, because Session needs it to establish and verify authentication.

| Owner | Responsibility | Boundary |
| --- | --- | --- |
| Secure-storage Service | Platform storage access, cancellation, typed failures, and cleanup | No authentication or domain persistence policy |
| Raw transport Service | Canonical typed client, transformer, connection lifetime, and cleanup | No Session lookup or ambient credential reads |
| Session owner | Restore, verification, private credential, closed result, replacement, rejection, and sign-out | No domain endpoint fan-out or React access branches |
| Authenticated transport Service | One authorized incarnation, authenticated requests, unauthorized outcome handoff, and cleanup | No credential persistence or sign-in policy |
| Public Resource | Public query, hydration, and domain invariants | No Session dependency |
| Protected Resource or FlowNode | Protected query or workflow and domain invariants | No credential access, header construction, or Session replacement policy |

Use these dependency directions:

- Session depends on secure storage and raw transport.
- Authenticated transport depends on Session and raw transport.
- Public Resources depend on raw transport.
- Protected Resources and FlowNodes depend on authenticated transport, directly or transitively.

**Do:** Let a sign-in workflow use raw transport, then hand accepted authentication to Session. Let Profile Resource use authenticated transport.

**Do not:** Make Session depend on authenticated transport, or let Profile Resource use raw transport while checking Session separately in React.

Keep anonymous and authenticated client construction in one transport package
when they share the same private constructor and transformer boundary. The raw
and authenticated Services remain distinct graph owners with distinct lifetimes;
one construction owner does not mean one Service. Reuse protocol, serialization,
timeout, and error infrastructure rather than duplicating it.

Expose the canonical generated typed client directly. Resources call its procedures; method bags, procedure strings, generic query wrappers, and copied request/response types create a second transport contract. Keep close handles private and register cleanup during acquisition.

Keep Session replacement on the Session owner. Do not distribute it across forwarding Nodes, application subscribers, or renderer effects.

## Session acquisition and persistence

Restore through secure storage, then verify a stored credential through raw transport before publishing an authorized result.

| Stored credential | Verification | Acquisition outcome |
| --- | --- | --- |
| Absent | Not requested | `unauthorized` |
| Present | Accepted | `authorized` with viewer and authorization capability |
| Present | Rejected as unauthorized | Clear storage, then publish `unauthorized` |
| Present | Network, provider, or unexpected failure | Acquisition fails |

**Do:** Leave a failed verification request as failed readiness so the intended recovery boundary can retry it.

**Do not:** Catch every verification failure and return `unauthorized`; a network interruption does not prove rejection.

Session owns its storage key, stored schema, version, migration, corruption policy, and deletion policy. Use the repo's schema library at persistence ingress. The secure-storage Service supplies the external capability rather than importing backend types or deciding domain defaults.

Persist or clear the credential before publishing the replacement Session result, because publishing first can expose authentication that storage failed to retain or remove. A secure-storage failure is an acquisition or operation failure; do not report durable removal or replacement as successful.

Keep storage failure distinct from cleanup defects. Failure to close an external client does not justify resurrecting a retired authenticated incarnation; failure to delete a stored credential does not prove that deletion succeeded.

Use demand-driven acquisition and explicit prerequisites. Preload establishes a required readiness boundary; it is not optional preheating. Let graph dependencies acquire their own prerequisites rather than maintaining a transitive startup list.

## Authenticated transport lifetime

Acquire authenticated transport only from an authorized Session result. Treat each acquired authenticated transport as one incarnation tied to that authorization.

Scope each request to both lifetimes:

- The calling Resource or FlowNode operation lifetime cancels one acquire, refresh, or action.
- The authenticated transport Node lifetime cancels every request and subscription belonging to that incarnation.

Use the installed driver's supported cancellation integration and the client's native cancellation option. Release disposes remaining client resources; release alone is not the primary cancellation mechanism.

**Do:** Cancel an Orders refresh when its caller cancels, and cancel all requests belonging to the old authenticated transport when Session retires that incarnation.

**Do not:** Pass only the caller's cancellation signal and assume closing a connection later prevents every in-flight completion.

Fence completion against both lifetimes when an external integration cannot cancel. After either lifetime ends, a late completion cannot commit state, navigate, publish analytics, or mutate Session.

Keep authorization freshness in graph ownership. Public authorization versions, generation args, stale-authorization comparisons, timers, graph-event observers, and React invalidation effects do not replace the authenticated transport lifetime.

## Session transitions

Serialize authentication acceptance, rejection, and sign-out in one Session-owned operation lane. Serialization orders transitions; the runtime's acquisition barrier prevents demand from reacquiring the old authorization between teardown and commit.

Use one supported atomic transition covering this sequence:

1. Block new acquisition against the old authenticated incarnation.
2. Close authenticated transport and all authenticated dependents.
3. Cancel and await their operations.
4. Persist or clear the credential.
5. Commit the replacement closed Session result.
6. Reopen demand for the replacement authenticated transport.

Hold the acquisition barrier through persistence and result commit. A sequence helper or public eviction followed by a separate commit does not establish this guarantee.

**Do:** Use the installed runtime's supported atomic transition after verifying its contract against installed source.

**Do not:** Evict dependents, await completion, and then publish the new Session result in a separate operation.

The separate-operation sequence has a concrete race: new demand can acquire authenticated transport from the old Session after eviction finishes but before the replacement result commits.

If the installed release lacks the required transition, report the capability gap before implementing replacement. Do not substitute an application coordinator, detached promise, signal subscriber, timer, observer, generation argument, React effect, or Surface-level stale-data eviction.

Finish an unauthorized authenticated request as a typed unauthorized transport outcome and hand rejection to the Session-owned lane. That transition retires the authenticated incarnation before another credential becomes visible. Keep cancellation as cancellation; it is neither unauthorized authentication nor a reportable operation failure.

Attempt bounded backend logout through raw transport, then clear local authentication regardless of the remote outcome. Local removal is authoritative; reporting, analytics, and external cleanup remain advisory.

Supply Session's current opaque authorization capability explicitly for that
logout request before wiping its retained wrapper. Let raw transport apply it
only at the final allowlisted external request boundary; do not add a Session
lookup or ambient credential read to raw transport. Bound the call and release
its credential use before completing local removal, including on logout failure.

Report cleanup defects without resurrecting the old authenticated incarnation. Keep them separate from secure-storage failures and from the caller-visible outcome of the original operation.

## Externally owned sessions

Declare whether application Session lifetime is independent of an external provider or explicitly bound to it, because provider availability and backend authentication have different authorities.

For an independent backend Session, restore authentication without waiting for
the external identity provider. An SSO provider may be unavailable, restored
late, or connected as another identity while the backend Session remains valid.
Provider listeners update the provider capability's own state; they do not
silently replace Session identity.

**Do:** Keep Session for account A when an SSO provider reconnects as account B.
Block provider-authorized actions until the required identity checks pass or
the user explicitly changes authentication.

**Do not:** Treat every provider disconnect as sign-out, or submit as account B on behalf of Session A.

Keep cancellation before authentication acceptance separate from cancellation during the accepted persistence-and-commit boundary. For a flow whose accepted commit is uninterruptible, finish that commit and preserve the committed Session after caller cancellation. Do not generalize that cancellation policy to unrelated authentication flows.

An explicitly provider-bound Session needs its own graph-owned reconciliation policy and lifecycle integration. A configuration switch alone does not supply those guarantees. External cleanup remains best effort during local sign-out.

## Surface access

Let each Surface declare access, let runtime policy decide access, and let the router access boundary enforce the decision before protected content mounts.

Use closed application contracts:

```ts
import type { NavigationDestination } from "@app/navigation";

type SurfaceAccess =
  | { readonly type: "public" }
  | { readonly type: "authorized" }
  | { readonly type: "unauthorized" };

type AccessDecision =
  | { readonly type: "allowed" }
  | {
      readonly type: "redirect";
      readonly payload: {
        readonly destination: NavigationDestination;
      };
    };
```

Keep the decision function pure and React-free. It consumes the access declaration and settled Session result; the router supplies readiness and translates the already-decided typed destination.

| Surface access | Session readiness or result | Outcome |
| --- | --- | --- |
| `public` | Either settled result | Allowed |
| `authorized` | `authorized` | Allowed |
| `authorized` | `unauthorized` | Redirect to the runtime-selected sign-in destination |
| `unauthorized` | `unauthorized` | Allowed |
| `unauthorized` | `authorized` | Redirect to the runtime-selected index destination |
| `authorized` or `unauthorized` | Pending | Keep required content behind its readiness boundary |
| `authorized` or `unauthorized` | Failed | Route failure; do not fall open or reinterpret failure as unauthorized |

Send every access declaration through one adapter and the same runtime policy. Do not create a separate public-access branch in the Surface host.

**Do:** Keep Settings content unmounted until the router has an `allowed` decision. If denied, apply the runtime-selected destination through the router lifecycle.

**Do not:** Mount Settings, fetch protected data, and redirect later from a React effect or host bridge.

Keep denied children unmounted while redirect settlement is pending. Preserve the router's ancestry and dismissal contract when enforcing the destination; a redirect can otherwise duplicate a shell or leave a denied overlay mounted.

Access denial is a router lifecycle decision, not a user or domain navigation intent. Do not route enforcement through a navigation intent Node or wait for a React host bridge. User actions and domain workflow handoffs continue to use their navigation intent contract.

Add an Access graph owner only when access gains its own state, lifetime, or non-navigation consumer; a pure decision function alone does not require another owner.
