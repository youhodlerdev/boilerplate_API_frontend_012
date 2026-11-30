# Error triage

## Contents

- Missing error details
- Production evidence scope
- Release comparisons
- Causal classification
- Noise proposals and authorization
- Verification and handoff

## Missing error details

Locate the first boundary where information disappears before adding enrichment.

1. Inspect the original error and its deepest non-empty cause message. A fields-only tagged error can have an empty outer message.
2. Compare the original chain with the runtime diagnostic projection.
3. Compare the projection with the provider capture input.
4. Inspect the stored exception chain, rather than relying on an issue headline.
5. Check the SDK version attached to the event and that version's serializer limits, transformations, and supported cause shape.

Treat a generic issue headline as grouping presentation until stored event evidence shows message loss. A source-mapped constructor name also does not prove that capture discarded a cause.

Prefer an available released serializer fix over custom enrichment. Verify the installed serializer with representative native errors; a mocked capture call bypasses the suspected loss boundary.

Keep cause messages, protocol status, and fingerprints separate. For batched transport, a procedure's status is not necessarily the batch HTTP status. A code-less error with response metadata does not establish that no response arrived.

Do not copy backend payloads, credentials, or sensitive values into titles or metadata to compensate for missing details.

## Production evidence scope

Bound every sweep before interpreting its results.

Record:

- Provider workspace and production criteria.
- Exact frontend discriminator and any fallback criteria.
- Absolute start and end, timezone, and retrieval cutoff.
- Issue-status and test-account filters.
- Pagination coverage, sampling limits, and unresolved ambiguity.

Use an explicit frontend-layer field when available, because a web SDK label can include unrelated traffic. Apply the same discriminator to issue queries and sampled event queries.

Default to the previous 24 hours when no interval is requested; user and repository instructions override this interval default. Continue follow-up sweeps from the previous cutoff with a stated overlap, then deduplicate event IDs.

Prefer typed issue/event tools. Use schema-verified queries only for evidence those tools cannot provide. PostHog is one possible provider; the evidence procedure does not depend on it.

Sample recent exception chains, application frames, and build metadata for the highest-impact families. Report users and events separately: summed per-issue users are not unique users, and duplicate or cascade reports are not independent failures.

## Release comparisons

Establish the deployed revision and deployment time before attributing a change to a release.

Keep custom build fields, application versions, and provider release identifiers distinct. Verify their relationship instead of treating matching-looking strings as interchangeable.

Compare equal windows and exact builds. A new issue group can reflect regrouping, and recurrence from an old build does not establish a regression in the current release.

Separate causal evidence from deployment evidence:

| Evidence | Establishes | Does not establish |
| --- | --- | --- |
| Reproduction at the responsible owner | Failure mechanism | Production deployment |
| Passing focused regression check | Local behavior under that check | Provider ingestion |
| Merged change | Repository integration | Deployed revision |
| Event from the exact deployed build | Occurrence on that build | Unique causal attribution |
| Zero events in a low-traffic window | No observed matches in that window | Resolution |

A local SDK upgrade neither repairs historical events nor proves production capture changed.

## Causal classification

Group by causal mechanism and rank by user impact, affected users, persistence, and recovery.

Classify each family as confirmed defect, expected behavior, or insufficient evidence. Include the trigger or reproduction, smallest next action, and evidence still missing.

Distinguish the reporting path from the responsible owner. Frond frames can expose an application ownership error; they do not establish a Frond infrastructure defect.

Check existing changes, dependency patches, accepted deferrals, and reopening conditions before proposing work. Distinguish an open change, a merged change, and a verified deployed fix.

For an isolated upstream defect, prepare a handoff containing exact versions/build, issue and event identifiers, minimal reproduction, expected and actual behavior, competing explanations, and regression criteria.

## Noise proposals and authorization

Specify the exact supported predicate, matching counts and samples, near misses, false-positive risk, proposed location, and reopening condition for each noise proposal.

Distinguish expected behavior from duplicate or cascade reporting. Filtering removes matches from a view or capture path; grouping changes which events share an issue.

Prefer a temporary, unsaved view filter during investigation. Save a filtered
view only when the user has authorized that persistent change. Do not suppress a
broad wrapper class, every type error, or every failed fetch, because those
predicates also match unrelated failures.

Preserve an unfiltered baseline and unexpected-failure coverage. A cancellation filter should retain failures in cancellation recovery.

Treat a fetch or triage request as authorization for findings and proposals.
Make code changes, saved views, labels, issue-status changes, suppression,
settings changes, or deployments only when the user's task instructions
authorize that kind of change. Use authorization already provided in the
conversation rather than asking again.

Preserve unrelated provider metadata when carrying out an authorized mutation.

## Verification and handoff

Choose evidence at the changed boundary:

- Reporter startup: configuration isolation and failure containment.
- Capture: native errors, stacks, causes, diagnostic metadata, fingerprints, and existing deduplication.
- Lifecycle: hook and subscription cleanup.
- Serialization: final stored diagnostic fields through the real serializer.
- Privacy: sensitive fields remain excluded.
- Deployment: exact release metadata, source-map association, symbolication, and provider ingestion where relevant.

Report application defects, reporting defects, and noise proposals separately. Include issue/event identifiers, users/events, last-seen build, classification with evidence, existing fix, next action, cutoff, and coverage gaps.

Do not resolve an issue from a passing local check, a merged change, or an unexplained zero-event window.
