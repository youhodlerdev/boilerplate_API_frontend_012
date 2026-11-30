# Sandbox simulator fix and rollout

Historical cases below are diagnostic examples from 2026-11-16/17, not current blockers or instructions to reapply old repairs. Re-read present route/status/deployment evidence before acting.


Use this reference only when a confirmed backend defect blocks authorized Sandbox onboarding. Enterprise fixture provisioning alone does not mean that a platform fix is already built or deployed. In this project the user merges and deploys: prepare PRs and local validation, then wait for the user to report rollout before readback.

## Source, image, and manifest are separate states

Record the deployed image, source PR head, CI merge revision, immutable image tag/digest, infrastructure PR and actual workload image. Retargeting a source PR does not rebuild an existing image. PR builds can contain the base branch merge as well as the source head; inspect that revision before selecting an image for an older contour.

A branch based on main can show already-applied cherry-picked changes after its PR base changes to development. Compare the actual merge result against the new base, not only the three-dot PR diff. Test the merge result when compatibility with the new base matters. Do not delete unrelated files or rewrite a user's branch just to hide historical diff noise.

For the observed KYC optional-beneficiary fix, the production build replaces the sandbox module with an empty module using `BUILD_FLAVOUR=production`. The simulator fix can affect every nonproduction environment that includes that module, not only the environment named Sandbox. Verify the production-flavour build/CI exclusion check; a PR image is not a production-flavour artifact.

## Prepare the environment-specific deployment

Use the tenant infrastructure repository's manifest skill. In the observed layout, the KYC image pin is `apps/kyc-service/envs/sandbox/deploy/kustomization.yaml`; the same overlay feeds RPC and REST. Preserve the deployed registry path. Render deploy and pre-deploy overlays and inspect the changed paths. KYC's observed pre-deploy base has `resources: []`, so there is no migration image to change. Recheck if the service changes later.

A reviewable deployment PR should identify the defect, immutable image and build revision, validation results, unresolved pull prerequisites, post-rollout verification and exact previous tag for rollback. Keep rollout changes in the named environment overlay; base manifests are shared across environments. A ready/approved PR is not an applied deployment.

## Interpret CI and registry evidence

Inspect individual CI steps when a test job is red. The observed `Nx test — shard` passed while `Upload JUnit test reports` failed with `Artifact storage quota has been hit`. Record both outcomes; do not label tests failed, suppress the report step or claim the overall job passed.

A successful upstream build/signature does not establish availability in the target pull-through cache. In the observed setup, the CI registry is in account `651309617045`; Sandbox pulls through `203557140246.dkr.ecr.eu-central-1.amazonaws.com/yh/{service}`. A target manifest lookup returned `MANIFEST_UNKNOWN` for the new image. The diagnostic SSO role could read deployments but could neither validate the cache rule nor create a probe pod. Those facts do not establish that normal workload nodes have the same pull permissions. The subsequent normal GitOps rollout did successfully pull that same immutable tag and both KYC workloads became ready. Treat the earlier diagnostic lookup as inconclusive for node pull, not a definitive absent-image verdict.

If the image is absent and available diagnostics are denied, report the exact tag and registry to the infrastructure owner and use the normal delivery/import process. Preserve the registry and permissions; do not manufacture a cache entry, grant a broader role or repeatedly try denied operations. Verify the actual workload rollout and readiness before claiming the fix is live.

## Resume existing verification and fixtures

After both KYC workloads run the fixed image, retry the supported test review once per existing failed subject. Reconcile the affected Enterprise and Clients. Wait for terminal `kyc.sandbox.review_job.completed` plus verification status readback. After the observed fix rollout, one retry per existing Client produced a completed job and **Verified / Verification complete** for both Clients. Keep the independent UI stage-resume defect separate if the enterprise page still requests a stage behind the provider's current stage.

Then inspect route eligibility, agreements, provider terms and account ownership before provisioning endpoints. Verification success does not imply all currencies/networks are supported. In the observed Primary Client bank-details picker, ARS/CVU was offered while EUR and USD were explicitly reported unsupported for the account holder. This was only a route-picker observation: no CVU account was opened and no funding was credited. Do not substitute another currency or change the holder's jurisdiction simply to populate a fixture.

Create supported endpoints and clearly labelled recipients, reconcile each test deposit to a terminal credited state, and verify balances/history and customer isolation through the wallet. Reuse prior receipts and do not replenish spent fixtures on a rerun unless a new top-up is requested.

When fixing the admin stage-resume hook, handle the actual refresh contract: Loom can resolve `{type: "error", error}` instead of rejecting. Check that outcome before reading cached status. Regress fresh cases, later-stage resume, terminal approval, status-refresh failure and explicit international-account intake separately. A successful simulator rollout does not deploy the UI hook fix.

After the independent UI resume fix was deployed, the existing enterprise resumed Signatories and one supported test review reached a terminal completed job plus **Business verification complete**. All three subjects were verified. Crypto and fiat discovery remained blocked for separate runtime reasons; continue with [route diagnostics](route-diagnostics.md), not repeated verification.
