# Owned deployment and data-preserving cutover

Status and blockers: `STATUS.md`. This runbook describes future execution; it does not certify a backup exists.

## 1. Establish ownership and isolate staging
Confirm repository ownership and scan for secrets before pushing source. Keep runtime data and generated outputs outside Git. Preserve the MIT license accompanying the vendored Sites build integration. Invite maintainers separately; invite only authorized deployment/storage operators to Cloudflare.

Create distinct owned staging and production D1/R2 resources only after the owner accepts costs. Keep buckets private, without public r2.dev/custom-domain downloads. Stage behind Cloudflare Access (or equivalent verified access control) before restoring real data. Do not weaken application login/grants. Default config has workers.dev and previews disabled and no domain routes.

Copy `deploy/cloudflare.example.json` to ignored `deploy/cloudflare.local.json`; fill actual account/worker/database/bucket IDs and canonical HTTPS siteOrigin. Never use a dummy DB for the real migration. `npm ci`, then `npm run build:owned`. The output `dist/server/wrangler.json` is for this target; `npm run build` produces the legacy Sites output. Do not mix artifacts.

The independent build was exercised with isolated configuration and `npm run test:owned-runtime` against Miniflare, not a real Cloudflare account or production data. Run that test only after an owned-target build; the migration tests use fixture data.

Run `npx wrangler deploy --config dist/server/wrangler.json` only when the owner account is authenticated and resources/access are confirmed. This does not run schema migrations/imports and defaults to read-only. Keep `readOnly:true` until the final cutover; after verified transition, the owner may set `readOnly:false` in production config for normal updates. The database verification gate remains mandatory. Configure email provider secrets separately; production email was not configured in the old Site. Do not reuse an authentication bearer token as a deployment token.

The GitHub workflow is manual and uses staging/production environments. Configure each one's account variable and secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_CONFIG_JSON`. Enforce allowed deployment branch/tag and available protection rules. If environments are unavailable, leave this workflow unused and deploy via the owner-authenticated CLI.

## 2. Obtain consistent source backups
This is BLOCKED until a supported complete export interface to old Sites storage exists. Do not scrape bounded row-reader responses into a purported backup. Do not add public database-dump or object-key endpoints.

Required package in a private, encrypted location controlled by the owner:
- Full SQL schema/data dump, indexes/constraints/triggers and migration history/baseline; source code commit and migration-file checksums.
- Every R2 object, exact keys and original bytes, sizes, checksums, HTTP/content/custom metadata. Include archived/deleted stories, retained overwritten merge sources and unreferenced objects. Object metadata must be exported and restored through the provider; the local file verifier below checks content, not provider HTTP metadata.
- Separate inventory of externally linked cover/avatar images; a URL is not an image backup. Preserve links initially; mirror bytes only when authorized and verify MIME/checksums.
- Private inventory and dated restore report. Never place these files in the repo even if it is private. Keep an independent recovery copy; set retention after storage/cost approval.

Initial copy may be taken while old site remains active, but is NOT a cutover snapshot. Before final copy: finish all pending multipart uploads; their provider upload IDs/parts cannot be resumed in a different bucket. Pause scheduled jobs and reject new uploads/edits. Source API write fence is implemented (`MIGRATION_READ_ONLY=true`) but not deployed/enabled; enabling it needs a specific approved pause window. It also pauses login/progress/comments, so explain the effect. Existing readers can continue, but server progress writes will be paused. Inventory any other writers and freeze them too.

Freeze, export DB and objects, then take/check a final snapshot with no writers. Do not assume repeated copies during active writes form a consistent backup. There is no implemented automatic cross-account change stream or delta synchronization yet.

## 3. Restore and compare
Restore the full SQL schema/data into EMPTY isolated target D1. Do not run 0000–0008 after restoring a full-schema dump. Record their baseline using the chosen migration tooling only after verifying the restored schema, without replaying statements. Future migrations must be additive/versioned and separately backed up.

Restore ALL R2 objects under the same keys and preserve HTTP metadata. Preserve every user ID/password hash/salt and existing PBKDF2 implementation. No requirement to re-register/reset passwords. Cookies are host-bound, so users sign in again on the new domain. Session/reset invalidation and changes to external URLs need an explicit documented decision; inventory before making these intentional differences.

For independent verification, convert trusted SQL exports to local SQLite copies on a private machine (requires SQLite CLI):

```sh
sqlite3 /private/source.sqlite < /private/source.sql
sqlite3 /private/target.sqlite < /private/target.sql
python3 scripts/migration-manifest.py inventory --database /private/source.sqlite --objects /private/source-objects --output /private/source.manifest.json
python3 scripts/migration-manifest.py inventory --database /private/target.sqlite --objects /private/target-objects --output /private/target.manifest.json
python3 scripts/migration-manifest.py compare --source /private/source.manifest.json --target /private/target.manifest.json
```

The object directories must be exact, unmodified provider inventories, not URL downloads of only active episodes. Some R2 keys cannot be represented safely as filesystem paths; if encountered use a key-to-file mapping/exporter and extend verification, never normalize/drop keys silently. Check provider list totals and metadata separately. Local SQL conversion is only for verification; restore to D1 through its supported SQL import interface.

The verifier checks all non-internal tables (not only the known 21), column names/schema hashes, every row's typed values, FK consistency, all local object sizes/SHA256, and every referenced audio/cover/avatar key. Composite keys have no physical object; source segments do. It rejects incomplete uploads and empty users/stories for comparison. It never fetches live data, proves external images were copied, or certifies all runtime behavior. Manifest equality must cover a stable snapshot; store them privately.

Only AFTER comparison, record the intentional target-only verification marker:

```sql
INSERT INTO app_meta(key,value) VALUES('migration_verified',1)
ON CONFLICT(key) DO UPDATE SET value=excluded.value;
```

Record that row as an expected difference in the restore report. The owned Worker refuses to serve without it and the legacy administrator row. Keep read-only while finishing read tests; allow writes on isolated staging only after controlled backup so account/login/upload/edit acceptance tests can run. Staging test writes must not be merged into production. Production starts again from the final untouched source snapshot, verified anew.

## 4. Acceptance and final transition
Exercise actual admin and listener accounts on private staging: login with existing passwords; guest/media denial; private-story denial even for all_access; explicit viewer grants; range seek/resume/F5; merged sources/order; original audio quality; upload/overwrite/delete/restore; forms/search/tabs; comments/notifications; password email on configured provider. Check object Content-Type, byte ranges, cookie and same-origin checks at the new domain. Compare counts and permissions with the source. Do not publish test data or credentials.

After successful staging, propose a measured write-pause window. Freeze old writers, final-copy/restore/verify, backup the new pristine target, then route the owned domain and enable production writes as an explicit cutover operation. Protect against split-brain: old site stays read-only with a clear notice/link; no automatic stale writes to it. Keep the original hostname available until a redirect or other transition is approved.

Track the exact deploy commit, config bindings (no secrets), database baseline, object snapshot hashes, DNS state, time and owner decision. Monitor failed login/media/5xx and upload success. No old Site/resource deletion; retention/decommission is a later owner decision.

## 5. Rollback including new data
- Before production writes: restore previous routing/Worker, keep old verified database as source of truth.
- After production writes: do NOT merely route users back. Freeze new writes, stop jobs, export the complete NEW authoritative database and R2 (including new uploads, grants, comments, progress and deletions), verify an independent recovery copy, and restore/reconcile into a compatible rollback target before reopening writes. If old Sites storage has no supported import/write path, it cannot be a safe reverse-migration target; restore the last compatible code on owned infrastructure against the new authoritative data instead.
- If code rollback needs a schema rollback, prove compatibility on a restored clone first. Never overwrite the newer database with a pre-cutover dump and silently lose writes. Handle unavailable target access as an incident; preserve both snapshots and remain read-only until a verified recovery path exists.
- No implemented automatic bidirectional merge; do not claim one. Reopening writes requires comparison and explicit recovery approval.

## 6. Operate without ChatGPT
Use owned Git/CI or local CLI to build/deploy; neither requires an open ChatGPT conversation. Store DB/R2 exports with retention and encryption, schedule backups through owned automation after agreeing frequency/cost, and periodically restore a backup to a private test target. Test the automation before marking it operational. Retain owner-controlled billing, recovery methods and domain registrar access. Never leave a maintainer's personal credentials as the sole deployment/recovery path.

## Free hostname option

You may use a workers.dev hostname. Keep staging isolated. After data restore/acceptance checks and approved cutover, set workersDev:true and set siteOrigin to the EXACT canonical HTTPS address assigned to that worker/account. The config rejects a mismatched worker hostname. Preview URLs stay disabled, buckets stay private, and migration/login/grant checks remain in effect. The hostname is free; storage, requests, CPU and provider billing remain separate. Never promise that every ChatGPT account has browsing tools or edit access merely because the site is public.
