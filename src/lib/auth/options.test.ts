import { describe, expect, it } from "vitest";

import type { BetterAuthOptions } from "better-auth";

import { buildAuthOptions } from "./options";
import { DEV_AUTH_SECRET, MissingAuthSecretError, resolveAuthSecret } from "./secret";
import { createFixtureMailer, createMailer } from "./mailer";

// A stand-in adapter — buildAuthOptions stores it but never invokes it.
const fakeDatabase = {} as BetterAuthOptions["database"];

function hasMagicLinkPlugin(options: BetterAuthOptions): boolean {
  return (options.plugins ?? []).some((p) => p.id === "magic-link");
}

describe("Better Auth options (§7, resolved decision 1)", () => {
  it("always enables magic-link sign-in", () => {
    const options = buildAuthOptions({
      database: fakeDatabase,
      mailer: createFixtureMailer(),
      env: {},
    });
    expect(hasMagicLinkPlugin(options)).toBe(true);
  });

  it("wires Google OAuth only when credentials are present", () => {
    const withGoogle = buildAuthOptions({
      database: fakeDatabase,
      mailer: createFixtureMailer(),
      env: { GOOGLE_CLIENT_ID: "gid", GOOGLE_CLIENT_SECRET: "gsecret" },
    });
    expect(withGoogle.socialProviders?.google).toEqual({
      clientId: "gid",
      clientSecret: "gsecret",
    });

    const withoutGoogle = buildAuthOptions({
      database: fakeDatabase,
      mailer: createFixtureMailer(),
      env: {},
    });
    expect(withoutGoogle.socialProviders).toBeUndefined();
  });

  it("keeps password auth disabled (sign-in is Google or magic link only)", () => {
    const options = buildAuthOptions({
      database: fakeDatabase,
      mailer: createFixtureMailer(),
      env: {},
    });
    expect(options.emailAndPassword?.enabled).toBe(false);
  });

  it("falls back to the dev secret and localhost base URL outside production", () => {
    for (const env of [{}, { NODE_ENV: "development" as const }, { NODE_ENV: "test" as const }]) {
      const options = buildAuthOptions({
        database: fakeDatabase,
        mailer: createFixtureMailer(),
        env,
      });
      expect(options.secret).toBe(DEV_AUTH_SECRET);
      expect(options.baseURL).toBe("http://localhost:3000");
    }
  });

  it("uses BETTER_AUTH_SECRET when it is set", () => {
    const options = buildAuthOptions({
      database: fakeDatabase,
      mailer: createFixtureMailer(),
      env: { NODE_ENV: "production", BETTER_AUTH_SECRET: "a-real-secret" },
    });
    expect(options.secret).toBe("a-real-secret");
  });

  it("refuses to build in production without BETTER_AUTH_SECRET", () => {
    expect(() =>
      buildAuthOptions({
        database: fakeDatabase,
        mailer: createFixtureMailer(),
        env: { NODE_ENV: "production" },
      }),
    ).toThrow(MissingAuthSecretError);
  });
});

describe("auth secret in production", () => {
  it("rejects a missing, blank, or published development secret", () => {
    for (const BETTER_AUTH_SECRET of [undefined, "", "   ", DEV_AUTH_SECRET]) {
      expect(() => resolveAuthSecret({ NODE_ENV: "production", BETTER_AUTH_SECRET })).toThrow(
        /BETTER_AUTH_SECRET must be set in production/,
      );
    }
  });

  it("accepts a configured secret, trimmed", () => {
    expect(resolveAuthSecret({ NODE_ENV: "production", BETTER_AUTH_SECRET: " s3cret \n" })).toBe("s3cret");
  });
});

describe("magic-link mailer (§7, offline via fixtures)", () => {
  it("uses the fixture mailer when RESEND_API_KEY is absent", async () => {
    const mailer = createMailer({});
    // Fixture mailer captures rather than sends; sending must not throw.
    await expect(
      mailer.sendMagicLink({
        email: "user@example.com",
        url: "https://app.example/magic?token=abc",
        token: "abc",
      }),
    ).resolves.toBeUndefined();
  });

  it("captures every magic link the fixture mailer is asked to send", async () => {
    const mailer = createFixtureMailer();
    await mailer.sendMagicLink({
      email: "user@example.com",
      url: "https://app.example/magic?token=abc",
      token: "abc",
    });
    expect(mailer.sent).toHaveLength(1);
    expect(mailer.sent[0]?.email).toBe("user@example.com");
  });
});
