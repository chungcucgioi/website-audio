declare namespace Cloudflare {
  interface Env {
    GOOGLE_CLIENT_ID?: string;
    SEPAY_BANK_WEBHOOK_SECRET?: string;
    SEPAY_SANDBOX_KEY?: string;
    SEPAY_SANDBOX_IPN?: string;
    SEPAY_SANDBOX_MERCHANT?: string;
    CCG_SANDBOX?: string;
    CCG_CRON_SECRET?: string;
    DB?: D1Database;
    BUCKET?: R2Bucket;
    MIGRATION_READ_ONLY?: string;
    NGHE_BOOTSTRAP_ADMIN_PASSWORD_HASH?: string;
  }
}
