# Removed integrations — 15 November 2026

Google Drive OAuth/listing/import/streaming and encrypted account export/import were removed at the owner's request, together with email password recovery and admin password resets. UI entry points and implementation modules are removed. Their former API routes return 404. Legacy Drive media references return 410 after the normal permission check, with no outbound Google request.

No production records or files were deleted. Migration 0009 and older migrations remain immutable. Existing account hashes, grants, story metadata, legacy mappings and settings remain in storage for compatibility; retaining a table does not expose the retired feature. R2 audio and listening administration remain supported.

Use `npm run test:api` for retired-endpoint, data-preservation and listening-presence coverage; `npm run test:audio` for sleep timer and playback regressions. The former `test:drive-accounts` script is retired. Historical migration preparation notes do not certify a full data backup or cutover.
