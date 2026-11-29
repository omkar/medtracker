/**
 * Better Auth configuration (§7, §9 resolved decision 1): Google OAuth + Resend
 * magic links, anonymous-first. The options are built by a pure function so the
 * shape is unit-testable without a live database — Google is wired only when its
 * credentials are present, and magic-link delivery is injected as a `Mailer`.
 */
import type { BetterAuthOptions } from "better-auth";
import { magicLink } from "better-auth/plugins";

import type { Mailer } from "./mailer";
import { resolveAuthSecret } from "./secret";

export interface AuthDeps {
  /** A Better Auth database adapter (e.g. `drizzleAdapter(db, …)`). */
  database: BetterAuthOptions["database"];
  /** Magic-link delivery (Resend in prod, fixture mailer offline). */
  mailer: Mailer;
  /** Defaults to `process.env`; injected in tests. */
  env?: Partial<NodeJS.ProcessEnv>;
}

export function buildAuthOptions(deps: AuthDeps): BetterAuthOptions {
  const env = deps.env ?? process.env;

  const options: BetterAuthOptions = {
    database: deps.database,
    // Throws in production without a real secret (see ./secret.ts).
    secret: resolveAuthSecret(env),
    baseURL: env.BETTER_AUTH_URL ?? "http://localhost:3000",
    // Password auth is deliberately off — sign-in is Google or magic link only.
    emailAndPassword: { enabled: false },
    plugins: [
      magicLink({
        sendMagicLink: async ({ email, url, token }) => {
          await deps.mailer.sendMagicLink({ email, url, token });
        },
      }),
    ],
  };

  // Google is optional so the app boots (and tests run) without OAuth creds.
  const clientId = env.GOOGLE_CLIENT_ID;
  const clientSecret = env.GOOGLE_CLIENT_SECRET;
  if (clientId && clientSecret) {
    options.socialProviders = {
      google: { clientId, clientSecret },
    };
  }

  return options;
}
