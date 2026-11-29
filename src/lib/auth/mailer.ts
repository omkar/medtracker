/**
 * Magic-link delivery (§7 auth: Resend magic links — elderly-friendly). Behind
 * a small `Mailer` interface so the app runs with no keys: when `RESEND_API_KEY`
 * is absent we return a fixture mailer that captures/logs the link instead of
 * sending it (everything must run offline via fixtures).
 */
import { Resend } from "resend";

export interface MagicLinkMessage {
  email: string;
  url: string;
  token: string;
}

export interface Mailer {
  sendMagicLink(message: MagicLinkMessage): Promise<void>;
}

export interface FixtureMailer extends Mailer {
  /** Every message the fixture mailer was asked to send, in order. */
  readonly sent: MagicLinkMessage[];
}

/**
 * A no-network mailer that records what it was asked to send. Used when there
 * is no Resend key, and by tests to assert the link was produced.
 */
export function createFixtureMailer(): FixtureMailer {
  const sent: MagicLinkMessage[] = [];
  return {
    sent,
    async sendMagicLink(message) {
      sent.push(message);
      // Visible in dev logs so a keyless local sign-in is still completable.
      console.info(`[medtracker] magic link for ${message.email}: ${message.url}`);
    },
  };
}

/** Resend-backed mailer for production. */
export function createResendMailer(apiKey: string, from: string): Mailer {
  const resend = new Resend(apiKey);
  return {
    async sendMagicLink({ email, url }) {
      await resend.emails.send({
        from,
        to: email,
        subject: "Your medtracker sign-in link",
        text: `Sign in to medtracker: ${url}\n\nThis link expires shortly. If you didn't request it, you can ignore this email.`,
      });
    },
  };
}

/**
 * Pick the mailer from the environment: Resend when a key is present, otherwise
 * the fixture mailer (keyless/offline).
 */
export function createMailer(env: Partial<NodeJS.ProcessEnv> = process.env): Mailer {
  const apiKey = env.RESEND_API_KEY;
  if (!apiKey) return createFixtureMailer();
  const from = env.MAGIC_LINK_FROM ?? "medtracker <login@medtracker.app>";
  return createResendMailer(apiKey, from);
}
