import { chmodSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { ClaudeCodeLabelExtractor, parseCliResult } from "./claudeCodeExtractor";
import { SYSTEM_PROMPT, USER_INSTRUCTION } from "./prompt";
import type { ExtractionInput } from "./types";

/**
 * The local reader that asks the Claude Code CLI to read a photo. No CLI and
 * no login are needed here: a stand-in script plays the CLI, records how it
 * was started and what it was sent, and answers as `FAKE_CLAUDE` says.
 */

const IMAGE: ExtractionInput = { imageBase64: "UEhPVE8tQllURVM=", mediaType: "image/jpeg" };
const LABEL = { turn: 0, serving: { quantity: 1, unit: "tablet" }, overall_confidence: 0.9, ingredients: [{
  name: "Zinc", amount: { value: 15, unit: "mg" }, quantity_status: "declared_exact", label_section: "active",
  provenance: { method: "claude_extraction", source_text: "15 mg", has_source_evidence: true },
  confidence: 0.95, is_proprietary_blend: false, children: [], region: [100, 200, 900, 240],
}] };

const FAKE_CLI = `#!/usr/bin/env node
const { writeFileSync } = require("node:fs");
let stdin = "";
process.stdin.setEncoding("utf8").on("data", (chunk) => { stdin += chunk; }).on("end", () => {
  writeFileSync(process.env.FAKE_CLAUDE_SEEN, JSON.stringify({ args: process.argv.slice(2), cwd: process.cwd(), stdin }));
  const say = (message) => process.stdout.write(JSON.stringify(message) + "\\n");
  const mode = process.env.FAKE_CLAUDE;
  if (mode === "hang") return void setTimeout(() => {}, 60_000);
  say({ type: "system", subtype: "init" });
  process.stdout.write("not json at all\\n");
  if (mode === "silent") return;
  if (mode === "signed-out") return void say({ type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" });
  if (mode === "failed") return void say({ type: "result", subtype: "error_during_execution", is_error: true, result: "Overloaded" });
  say({ type: "assistant", message: { content: [{ type: "text", text: "..." }] } });
  say({ type: "result", subtype: "success", is_error: false, result: process.env.FAKE_CLAUDE_REPLY, modelUsage: { "some-model": {} } });
});
`;

let dir: string;
let bin: string;
let seenPath: string;
const saved = { mode: process.env.FAKE_CLAUDE, reply: process.env.FAKE_CLAUDE_REPLY, seen: process.env.FAKE_CLAUDE_SEEN };

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "fake-claude-"));
  bin = join(dir, "claude");
  seenPath = join(dir, "seen.json");
  writeFileSync(bin, FAKE_CLI);
  chmodSync(bin, 0o755);
  process.env.FAKE_CLAUDE_SEEN = seenPath;
});

afterEach(() => {
  delete process.env.FAKE_CLAUDE;
  delete process.env.FAKE_CLAUDE_REPLY;
});

afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
  for (const [key, value] of [["FAKE_CLAUDE", saved.mode], ["FAKE_CLAUDE_REPLY", saved.reply], ["FAKE_CLAUDE_SEEN", saved.seen]] as const) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

const seen = () => JSON.parse(readFileSync(seenPath, "utf8")) as { args: string[]; cwd: string; stdin: string };

describe("ClaudeCodeLabelExtractor", () => {
  it("reads a photo through the CLI and reports which model answered", async () => {
    process.env.FAKE_CLAUDE_REPLY = JSON.stringify(LABEL);
    const { extraction, evidence } = await new ClaudeCodeLabelExtractor(bin).read(IMAGE);
    expect(extraction.ingredients.map((n) => [n.name, n.amount.value, n.amount.unit])).toEqual([["Zinc", 15, "mg"]]);
    expect(extraction.provenance.model).toBe("claude-code:some-model");
    expect(evidence.serving).toEqual({ quantity: 1, unit: "tablet" });
  });

  it("starts the CLI able only to answer: no tools, no servers, no commands, no session file", async () => {
    process.env.FAKE_CLAUDE_REPLY = JSON.stringify(LABEL);
    await new ClaudeCodeLabelExtractor(bin).read(IMAGE);
    const { args, cwd } = seen();
    expect(args).toContain("-p");
    expect(args).toContain("--no-session-persistence");
    expect(args).toContain("--strict-mcp-config");
    expect(args).toContain("--disable-slash-commands");
    expect(args[args.indexOf("--tools") + 1]).toBe("");
    expect(args[args.indexOf("--system-prompt") + 1]).toBe(SYSTEM_PROMPT);
    // The model is whatever that login uses; this app names none.
    expect(args).not.toContain("--model");
    // A scratch directory, so no project's instructions or settings are loaded.
    expect(realpathSync(cwd)).toBe(realpathSync(tmpdir()));
  });

  it("sends the photo on standard input, never as an argument or a file", async () => {
    process.env.FAKE_CLAUDE_REPLY = JSON.stringify(LABEL);
    await new ClaudeCodeLabelExtractor(bin).read(IMAGE);
    const { args, stdin } = seen();
    expect(args.join(" ")).not.toContain(IMAGE.imageBase64);
    expect(JSON.parse(stdin)).toEqual({ type: "user", message: { role: "user", content: [
      { type: "image", source: { type: "base64", media_type: "image/jpeg", data: IMAGE.imageBase64 } },
      { type: "text", text: USER_INSTRUCTION },
    ] } });
  });

  it("says in plain words when the CLI is not installed", async () => {
    await expect(new ClaudeCodeLabelExtractor(join(dir, "no-such-cli")).read(IMAGE)).rejects.toThrow("Claude Code isn't installed on this computer");
  });

  it("says in plain words when the CLI is not signed in", async () => {
    process.env.FAKE_CLAUDE = "signed-out";
    await expect(new ClaudeCodeLabelExtractor(bin).read(IMAGE)).rejects.toThrow("Claude Code isn't signed in on this computer");
  });

  it("fails without inventing a label when the CLI errors or says nothing", async () => {
    process.env.FAKE_CLAUDE = "failed";
    await expect(new ClaudeCodeLabelExtractor(bin).read(IMAGE)).rejects.toThrow("Claude Code could not read that photo");
    process.env.FAKE_CLAUDE = "silent";
    await expect(new ClaudeCodeLabelExtractor(bin).read(IMAGE)).rejects.toThrow("Claude Code could not read that photo");
  });

  it("refuses a reply that is not a label", async () => {
    process.env.FAKE_CLAUDE_REPLY = "I'm sorry, I can't make out this photo.";
    await expect(new ClaudeCodeLabelExtractor(bin).read(IMAGE)).rejects.toThrow("did not return a result");
  });

  it("gives up on a read that takes too long", async () => {
    process.env.FAKE_CLAUDE = "hang";
    await expect(new ClaudeCodeLabelExtractor(bin, 400).read(IMAGE)).rejects.toThrow("took too long");
  });
});

describe("parseCliResult", () => {
  it("takes the last result line and ignores everything else", () => {
    const out = ['{"type":"system"}', "warning: something", '{"type":"result","result":"first"}', '{"type":"result","result":"last"}', '{"type":"resu'].join("\n");
    expect(parseCliResult(out)?.result).toBe("last");
    expect(parseCliResult("no json here\n")).toBeNull();
    expect(parseCliResult("")).toBeNull();
  });
});
