import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { ModelLabelExtractor, SYSTEM_PROMPT, USER_INSTRUCTION } from "./prompt";
import type { ExtractionInput } from "./types";

/**
 * Local label reader that asks the Claude Code CLI on this computer to read
 * the photo, so a developer can use the photo flows with the Claude login they
 * already have and no API key (`LABEL_READER=claude-code`, local development
 * only; a deployed server has no CLI and needs `ANTHROPIC_API_KEY`).
 *
 * The app never sees a credential: it starts `claude -p` and the CLI signs its
 * own requests. The photo goes to the CLI on standard input as one message and
 * is never written to disk here, the CLI is told to keep no session file
 * (`--no-session-persistence`), and it runs with no tools, no MCP servers and
 * no slash commands from a scratch directory, so it can only answer (§8).
 */

/** How long one photo may take before the read is abandoned. */
const TIMEOUT_MS = 120_000;

const NOT_INSTALLED =
  "Claude Code isn't installed on this computer, so photos can't be read here. Install it and run `claude` once to sign in, or set ANTHROPIC_API_KEY.";
const NOT_SIGNED_IN =
  "Claude Code isn't signed in on this computer. Run `claude` in a terminal, sign in, and try the photo again.";

interface ResultMessage {
  type: "result";
  subtype?: string;
  is_error?: boolean;
  result?: string;
  modelUsage?: Record<string, unknown>;
}

/** The CLI's final message from its line-delimited JSON output, or null. */
export function parseCliResult(stdout: string): ResultMessage | null {
  for (const line of stdout.split("\n").reverse()) {
    if (!line.trim().startsWith("{")) continue;
    try {
      const message = JSON.parse(line) as { type?: string };
      if (message.type === "result") return message as ResultMessage;
    } catch {
      // A partial or non-JSON line: keep looking.
    }
  }
  return null;
}

export class ClaudeCodeLabelExtractor extends ModelLabelExtractor {
  constructor(
    /** The CLI to run; `CLAUDE_CODE_BIN` overrides the `claude` on PATH. */
    private readonly bin: string = process.env.CLAUDE_CODE_BIN?.trim() || "claude",
    private readonly timeoutMs: number = TIMEOUT_MS,
  ) {
    super();
  }

  protected ask(input: ExtractionInput): Promise<{ text: string; model: string }> {
    // The CLI reads with whatever model that login uses; none is named here.
    const args = [
      "-p",
      "--input-format", "stream-json",
      "--output-format", "stream-json",
      "--verbose",
      "--no-session-persistence",
      "--tools", "",
      "--strict-mcp-config",
      "--disable-slash-commands",
      "--system-prompt", SYSTEM_PROMPT,
    ];
    const message = {
      type: "user",
      message: {
        role: "user",
        content: [
          { type: "image", source: { type: "base64", media_type: input.mediaType, data: input.imageBase64 } },
          { type: "text", text: USER_INSTRUCTION },
        ],
      },
    };

    return new Promise((resolve, reject) => {
      const child = spawn(this.bin, args, { cwd: tmpdir(), stdio: ["pipe", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      let settled = false;
      const finish = (error: Error | null, value?: { text: string; model: string }) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        if (error) reject(error);
        else resolve(value!);
      };
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        finish(new Error("Reading that photo took too long. Try again, or try a closer photo of the facts panel."));
      }, this.timeoutMs);

      child.stdout.setEncoding("utf8").on("data", (chunk: string) => { stdout += chunk; });
      child.stderr.setEncoding("utf8").on("data", (chunk: string) => { stderr += chunk; });
      child.on("error", (error: NodeJS.ErrnoException) =>
        finish(new Error(error.code === "ENOENT" ? NOT_INSTALLED : `Claude Code could not start: ${error.message}`)));
      // A CLI that exits before reading its input closes the pipe; the exit handler reports why.
      child.stdin.on("error", () => {});
      child.on("close", () => {
        const result = parseCliResult(stdout);
        const said = `${result?.result ?? ""} ${stderr}`;
        if (/\/login|not logged in|invalid api key|authentication/iu.test(said) && (!result || result.is_error)) return finish(new Error(NOT_SIGNED_IN));
        if (!result || result.is_error || typeof result.result !== "string") {
          return finish(new Error("Claude Code could not read that photo. Try again in a moment."));
        }
        finish(null, { text: result.result, model: `claude-code:${Object.keys(result.modelUsage ?? {})[0] ?? "default"}` });
      });

      child.stdin.end(`${JSON.stringify(message)}\n`);
    });
  }
}
