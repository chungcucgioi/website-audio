/** Provision an empty Site only from its private runtime configuration.
 * Existing administrator credentials and user roles are never changed here.
 */
export async function ensureInitialAdmin(database: D1Database, configuredHash?: string): Promise<void> {
  // PBKDF2-SHA256 uses the application's existing 16-byte salt and 32-byte digest.
  // The length check also rejects trailing newlines accepted by a regexp's `$`.
  if (typeof configuredHash !== 'string' || configuredHash.length !== 97 ||
      !/^[a-f0-9]{32}:[a-f0-9]{64}$/i.test(configuredHash)) return;

  // A single statement serializes concurrent first requests. A conflicting ID or
  // username fails closed; it cannot turn an existing ordinary account into admin.
  await database.prepare(
    "INSERT INTO users(id,username,email,password,role,created) " +
    "SELECT 'administrator','admin',NULL,?,'admin',? " +
    "WHERE NOT EXISTS(SELECT 1 FROM users WHERE role='admin') " +
    "ON CONFLICT DO NOTHING"
  ).bind(configuredHash.toLowerCase(), Date.now()).run();
}
