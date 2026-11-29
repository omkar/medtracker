/**
 * Runs once when a Next.js server instance starts. A production server with no
 * BETTER_AUTH_SECRET refuses to start instead of signing sessions with the
 * development fallback that ships in this repository.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  const { resolveAuthSecret } = await import("./lib/auth/secret");
  resolveAuthSecret(process.env);
}
