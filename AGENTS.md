# Nghe Audio: instructions for the next maintainer

## Repository and deployment
- Source repository [chungcucgioi/website-audio](https://github.com/chungcucgioi/website-audio).
- The checked-in `.openai/hosting.json` defines the D1 and R2 bindings. Confirm the intended project and storage before deploying.
- Read `docs/migration/STATUS.md` before moving any data. Deployment and backup access require separate credentials.

## Code and commands
React 19/Vinext; Workers runtime; D1 binding `DB`, private R2 binding `BUCKET`. Existing app authentication is independent of ChatGPT. Use Node 22 and the lockfile (`npm ci`).

Run `npm run check`, `npm run test:api`, `npm run test:audio`, `npm run test:playback`, `npm run test:ui`, `npm run test:quality`, `npm run test:migration` for relevant changes. API tests use isolated Miniflare fixtures, never live customer data. `npm run build` is the retained Sites build; `npm run build:owned` selects the independent target using an ignored owner-supplied config. Preserve both paths until cutover is complete.

## Non-negotiable data rules
- Never commit credentials, SQL dumps, database files, audio backups, private inventories or production logs. Treat password hashes as sensitive too.
- No destructive migrations, purges, database replacement or public R2 access as part of preparation.
- Keep IDs, password hash format/salts, grants, private-story viewers, merge source order/keys, trash, and progress intact. The `demo-*` IDs may now hold REAL user-edited stories/audio; they are not disposable fixtures.
- Public website does not mean public source or public audio. All media/ranges/segments require app login and permission checks before caching. `all_access` cannot see a private story without an explicit viewer grant.
- Original upload bytes stay untouched. Composite episodes are source playlists, not re-encoded audio.
- Existing migration files 0000–0009 are immutable. Restoring a full schema dump and then replaying the initial migrations will fail or damage data. Establish a target baseline first.
- Google login is opt-in as of migration 0019. Keep nonce, signature and audience validation and explicit password-authenticated linking. See docs/HOI-VIEN-VA-CONG-DONG.md.
- On a fresh Site, `ensureInitialAdmin` creates an administrator only with a valid `NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH` and no existing admin. Concurrent requests must create at most one administrator. Preserve existing passwords and roles on conflicts. Never promote the first registrant or seed sample content in production. See [fresh Site setup](docs/NEW-SITE.md) and [verification](docs/NEW-SITE-VERIFICATION.md).
- Keep the independent Cloudflare Worker's `migrationTargetGate` in place. It requires a verified restore before serving requests.

## Cutover
Follow `docs/migration/RUNBOOK.md`. A successful build or checksum comparison is NOT approval to cut over. Restored data, private staging acceptance tests, final frozen snapshot, backups, rollback/reverse-transfer plan and owner-approved write pause are required.

A repository invitation grants source access; deployment/storage credentials are separate permissions. Never request passwords or raw tokens in chat. Use provider authentication, local CLI login or secrets settings. Document exact unfinished steps for the next account/tool.

## Removed website features — 15 November 2026
The owner requested removing story authors/introductions, email password recovery, admin password resets, Google Drive integration and account export/import. These are removed from UI and API. Do not reintroduce them without a new owner request. Existing schema/rows remain intact for compatibility; story editing preserves legacy author/description values but state responses omit them. Legacy Drive media fails explicitly with 410; R2 uploads/playback remain supported. No database migration or production data deletion was performed.

Sleep timer uses an absolute per-account deadline in the active-player record. Selecting the same duration resets it; refresh preserves it and overdue restores do not autoplay. Timer checks also guard media transitions and page lifecycle events. Keep the timer regressions in `npm run test:audio`. Browser/OS suspension can still delay JS callbacks; do not promise exact background timing on every device.

## Admin-only Chap — 16 November 2026
`chapters` metadata uses additive migration 0010 and private R2 `chapters/` objects. Every Chap API method requires the existing app admin session; no public list/count/body or URL is allowed, including for all-access listeners. Uploaded text is rendered as plain React text. Original text bytes and audio bytes stay intact. Keep story archive/restore/purge and backup-inventory handling aware of Chap objects. Playback shortcuts are 10-second seeks with native form/menu control guards.

## Bulk text uploads — 17 November 2026
New UI uses `/api/admin/chapter-uploads`, max 100 MiB/file, equal 8 MiB R2 parts. Validate interiors and UTF-8 edge bytes, SHA-256 each part, and make finalization idempotent. Reader GETs use 64 KiB anchors with bounded line-aware ranges (see below). Keep admin checks before every metadata/range access. Migration 0011 adds resumable sessions and parts; old single-request upload remains capped at 2 MiB for stale clients. Do not buffer a whole 100 MiB file in the Worker/browser or render it in one React text node. Archive/purge and migration inventory account for unfinished Chap sessions.


## Reader and retired comments — 17 November 2026
- Dedicated admin reader route: `/truyen/<slug--id>/doc/<chapter-id>`. Preserve this route during state canonicalization. Audio shortcuts are suspended in the reading screen.
- `lib/chapter-reader.ts` defines line-aware fixed anchors (64 KiB, 32 KiB lookback; <=96 KiB/page), with whitespace then UTF-8 fallback only for pathological long unbroken lines. Never trim page text or add ellipses. Adjacent parts must reconstruct original bytes, including BOM, CRLF, decomposed Vietnamese and emoji.
- Full-file content search is admin-only and bounded to 256 KiB per request plus overlap. Search cursors are byte offsets; normalized match ranges map back to exact source text. The reader fetches only the target page and renders text/marks through React. Keep cross-window, late-file, byte reconstruction and authorization regressions.
- As of migration 0019, story discussions use /api/stories/:id/discussion and /rating. Require story visibility, keep legacy routes closed and do not republish historical records.


## Persistent find controls and reader keys — 17 November 2026
- The find bar scrolls normally. Icon-only floating actions appear only after a deliberate tap/click in chapter text and disappear on scroll. Reading progress is per admin/account and Chap, with revision-guarded writes. Migration 0014 stores a page-local text anchor, viewport offset and font size. Automatically resume and retain the start-over control.
- Ctrl/Cmd+F focuses the app's full-file search. Left/right arrows change parts only outside editable/native controls and dialogs, without modifiers/repeat/composition, and only when the reader is ready. Audio shortcuts remain suspended in the reader.
- Selecting a result fetches and highlights its exact source range. Editing or clearing a query must not steal input focus or scroll the page. Do not load an entire large file into the browser to imitate native find.

## Single active playback — 17 November 2026
- Additive migration 0012 adds account ownership and reading progress, and fencing columns on audio progress. Keep migrations immutable after deployment.
- Only explicit Play acquires a new server epoch; mount/restore/visibility/online never claim. BroadcastChannel accelerates same-browser handoff; primary D1 checks every 4 seconds cover other browsers/devices. A server transaction rejects older owner tokens and out-of-order sequence numbers across ALL episodes. Old clients without tokens cannot update progress.
- Automatic segment transitions/retries must retain ownership. No visibility/blur pause. Real network failures have a 30-second grace then pause; suspended JS/OS can delay takeover detection, so do not promise instantaneous remote silence during a partition or OS suspension.
- Persist only server-accepted progress to shared storage; authenticated catalog reload uses server progress, never timestamp-wins local merge. Restored pages stay paused until Play, then fetch authoritative progress.

## Tab-local player and file lifecycle — 18 November 2026
- Player UI snapshots live only in per-account sessionStorage via `TabPlayerState`. Fresh/duplicated tabs discard inherited snapshots; only a verified reload of the same tab restores paused. Never restore UI from localStorage history or another episode's server progress. An outstanding restore must yield to a newer Play/close intent. Paused restored snapshots may update locally without a server lease; progress writes still require the server lease.
- Ownership loss removes the old player and snapshot. Keep background audio and Media Session behavior; never pause just for blur/visibility. Client progress response ordering is fenced as well as server write ordering. An early sleep-timer callback must re-arm until its deadline.
- Migration 0013 adds Chap trash and replacement upload references; no existing content is removed. Chap overwrite installs a new chapter ID only after verified multipart completion and atomically moves the old chapter to trash, isolating stale reading progress. Deleted Chap cannot be read, searched or updated.
- Individual permanent-delete endpoints require admin, trash state and exact confirmation ID. `deleted=2` means irreversible cleanup in progress: forbid restore, allow purge retry. Remove related upload receipts/parts, progress and dependent rows, and delete unreferenced R2 bytes. Keep bytes still used by active/recoverable composite episodes; exclude other purging tombstones when checking references so concurrent purges do not leak objects.
- Reader find opens as a floating panel beside the floating controls without scrolling the document; Ctrl/Cmd+F uses the same panel. Escape/close returns the normal find bar. Keep bounded server search.
