/**
 * Better Auth signing secret. Production must supply BETTER_AUTH_SECRET: the
 * development fallback below is published with the source, so a deployment
 * that used it would sign sessions with a value anyone can read. Local dev and
 * tests keep running with no keys (the offline baseline in AGENTS.md).
 */

/** Only for development and tests. Never accepted in production. */
export const DEV_AUTH_SECRET = "medtracker-dev-secret-change-me";

type SecretEnv = Partial<Pick<NodeJS.ProcessEnv, "BETTER_AUTH_SECRET" | "NODE_ENV">>;

export class MissingAuthSecretError extends Error {
  constructor() {
    super(
      "BETTER_AUTH_SECRET must be set in production. Generate one with `openssl rand -base64 32` and set it in the deployment's environment.",
    );
    this.name = "MissingAuthSecretError";
  }
}

/**
 * The secret to sign with. Throws in production when BETTER_AUTH_SECRET is
 * missing, blank, or the published development value.
 */
export function resolveAuthSecret(env: SecretEnv): string {
  const configured = env.BETTER_AUTH_SECRET?.trim();
  if (env.NODE_ENV === "production") {
    if (!configured || configured === DEV_AUTH_SECRET) throw new MissingAuthSecretError();
    return configured;
  }
  return configured || DEV_AUTH_SECRET;
}
