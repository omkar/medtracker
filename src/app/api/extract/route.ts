import { NextResponse } from "next/server";
import { FixtureLabelExtractor, getLabelExtractor, labelReaderMode, type ExtractionInput } from "@/lib/extraction";
import {
  EXTRACT_MAX_BODY_BYTES,
  extractClientLimiter,
  extractGlobalLimiter,
} from "@/lib/extraction/requestGuard";
import { clientKey } from "@/lib/http/rateLimit";
import { readJsonBody } from "@/lib/http/readJsonBody";

/**
 * Label extraction endpoint (docs/PLAN.md §5.2, §7.4, §8).
 *
 * The client posts a transient image (base64), or the key of a sample label;
 * the server selects the live reader (`labelReaderMode`): the Anthropic API
 * when `ANTHROPIC_API_KEY` is set, the local Claude Code CLI under the dev
 * server, deterministic fixtures otherwise — so the whole photo → review path
 * runs offline with no keys (§7). A sample label is always read from the
 * fixtures; a photo never is.
 *
 * It answers the validated `extraction` and its `evidence`: the serving line
 * and where each line sits in the photo, which the bottle check uses to show a
 * line beside the person's own picture of it.
 *
 * SAFETY (§8): the image is processed transiently and never persisted. Nothing
 * here writes the bytes anywhere; only the structured read (whose provenance
 * carries an image hash, never the image) is returned.
 *
 * COST: every live call spends API credit or the developer's own Claude usage,
 * so the body is capped at EXTRACT_MAX_BODY_BYTES and live calls are
 * rate-limited per client and globally (src/lib/extraction/requestGuard.ts).
 * The limits live in process memory, so on serverless they hold per instance,
 * not across the deployment.
 */

// The readers use the Node SDK and child processes; keep this off the edge runtime.
export const runtime = "nodejs";

const ALLOWED_MEDIA = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
]);

function tooManyRequests(retryAfterSeconds: number) {
  return NextResponse.json(
    { error: "Too many label reads right now. Wait a few minutes and try again, or add the item by search." },
    { status: 429, headers: { "retry-after": String(retryAfterSeconds) } },
  );
}

export async function POST(request: Request) {
  const mode = labelReaderMode();
  const live = mode !== "fixtures";

  // Only a live reader costs anything, so only live calls are counted.
  if (live) {
    const perClient = extractClientLimiter.check(clientKey(request.headers));
    if (!perClient.ok) return tooManyRequests(perClient.retryAfterSeconds);
    const global = extractGlobalLimiter.check("all");
    if (!global.ok) return tooManyRequests(global.retryAfterSeconds);
  }

  const read = await readJsonBody(request, EXTRACT_MAX_BODY_BYTES);
  if (!read.ok) {
    return read.reason === "too_large"
      ? NextResponse.json(
          { error: "That photo is too large to read. Try a smaller photo, under 5 MB." },
          { status: 413 },
        )
      : NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const body: Partial<ExtractionInput> =
    read.value && typeof read.value === "object" ? (read.value as Partial<ExtractionInput>) : {};

  const imageBase64 = typeof body.imageBase64 === "string" ? body.imageBase64 : "";
  const mediaType =
    typeof body.mediaType === "string" && ALLOWED_MEDIA.has(body.mediaType)
      ? (body.mediaType as ExtractionInput["mediaType"])
      : "image/png";
  const fixtureKey =
    typeof body.fixtureKey === "string" ? body.fixtureKey : undefined;

  // A named sample label and no photo: answered from the samples whichever
  // reader is live, so "try a sample label" works with a key or a local login.
  const sample = imageBase64.length === 0 && fixtureKey !== undefined;
  // Otherwise a live reader needs image bytes.
  if (live && !sample && imageBase64.length === 0) {
    return NextResponse.json({ error: "No image provided." }, { status: 400 });
  }
  // Without a live extractor, a real photo must never come back as a sample
  // label's canned contents (§8): say plainly that reading is unavailable.
  if (!live && !fixtureKey) {
    return NextResponse.json(
      { error: "Reading label photos isn't available here yet. Add the item by search instead, or try a sample label.", extractor: "fixture" },
      { status: 503 },
    );
  }

  try {
    const extractor = live && sample ? new FixtureLabelExtractor() : getLabelExtractor();
    const { extraction, evidence } = await extractor.read({
      imageBase64,
      mediaType,
      ...(fixtureKey ? { fixtureKey } : {}),
    });
    return NextResponse.json({ extraction, evidence, extractor: sample || !live ? "fixture" : mode === "api" ? "claude" : "claude-code" });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Extraction failed.";
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
