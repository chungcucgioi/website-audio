# Deployment prerequisites

The repository contains application code, migrations, example configuration and tests. It does not include production data, credentials, a backup or a configured hosting target.

## Build options

- Run `npm ci` with Node.js 22.13 or later. Use `npm run build` for Sites. Confirm the destination project and its D1 `DB` and private R2 `BUCKET` bindings before publishing.
- For an independent Cloudflare deployment, see [the setup guide](CLOUDFLARE-MIEN-PHI.md). Supply the target configuration in the ignored `deploy/cloudflare.local.json` file. Keep credentials in the provider's secret store.
- Run `npm run test:migration` with fixtures. Run `npm run build:owned` before `npm run test:owned-runtime` for the independent target. The deployment workflow requires manual execution and separate environment configuration.

## Moving existing data

1. Confirm access to the source and destination storage. Check expected costs for [Workers](https://developers.cloudflare.com/workers/platform/pricing/), [D1](https://developers.cloudflare.com/d1/platform/pricing/) and [R2](https://developers.cloudflare.com/r2/pricing/).
2. Store complete database and object backups in private storage outside Git. Retain a separately controlled recovery copy.
3. Restore to private staging and verify inventory, authentication, permissions and media playback. Keep the migration gate and write protection enabled during verification.
4. Agree on a write pause and rollback plan. Follow the [migration runbook](RUNBOOK.md) for the final snapshot, verification and traffic switch.
