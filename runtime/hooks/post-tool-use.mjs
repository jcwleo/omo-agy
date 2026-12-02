#!/usr/bin/env node
import { existsSync, realpathSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  classifyPostEditFileLocation,
  collectPostEditDiagnostics,
  COMMENT_CHECKER_FEEDBACK_HEADER,
  createPostEditNotConfiguredCache,
  defaultRunCommentChecker,
  downloadSenpiCommentCheckerBinary,
  postEditOutcomeFromDaemonResult,
  resolveSenpiCommentCheckerBinary,
} from "../lib/core.generated.mjs";
import { pluginRootDir, readConversationState, readStdinJson, writeConversationState, writeStdoutJson } from "../lib/state.mjs";

const CONFIG_DIRS = [".omo", ".pi"];
const DIAGNOSTICS_TIMEOUT_MS = 6_000;

function resolveTargetPath(directory, args) {
  const raw = args?.Path ?? args?.path ?? args?.file_path ?? args?.TargetFile;
  if (typeof raw !== "string" || raw.trim().length === 0) return undefined;
  return isAbsolute(raw) ? raw : resolve(directory, raw);
}

function firstExistingOrBranded(root, file) {
  const candidates = CONFIG_DIRS.map((dir) => join(root, dir, file));
  return candidates.find((candidate) => existsSync(candidate)) ?? join(root, CONFIG_DIRS[0], file);
}

function requestContext(directory) {
  const cwd = existsSync(directory) ? realpathSync(directory) : resolve(directory);
  const home = resolve(process.env.HOME?.trim() || homedir());
  return {
    cwd,
    projectConfigPaths: CONFIG_DIRS.map((dir) => join(cwd, dir, "lsp-client.json")),
    userConfigPath: firstExistingOrBranded(home, "lsp-client.json"),
    installDecisionsPath: firstExistingOrBranded(home, "lsp-install-decisions.json"),
    capabilities: { installDecisionTool: false },
  };
}

function withTimeout(promise, ms) {
  return new Promise((resolvePromise, rejectPromise) => {
    const timer = setTimeout(() => rejectPromise(new Error(`timed out after ${ms}ms`)), ms);
    timer.unref?.();
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolvePromise(value);
      },
      (error) => {
        clearTimeout(timer);
        rejectPromise(error);
      },
    );
  });
}

async function runCommentCheck(toolName, args, filePath, workDir, conversationId) {
  if (process.env.OMO_AGY_COMMENT_CHECKER === "0") return undefined;
  let binaryPath = resolveSenpiCommentCheckerBinary();
  if (!binaryPath && process.env.OMO_AGY_COMMENT_CHECKER_DOWNLOAD === "1") {
    binaryPath = await downloadSenpiCommentCheckerBinary({ logger: { warn() {}, info() {}, debug() {} } }).catch(() => null);
  }
  if (!binaryPath) return undefined;

  let mappedTool = toolName === "write_file" ? "write" : "edit";
  let toolInput = { file_path: filePath };
  if (toolName === "write_file" && typeof args?.Content === "string") {
    toolInput = { file_path: filePath, content: args.Content };
  } else if (toolName === "edit_file" && typeof args?.Target === "string" && typeof args?.Replacement === "string") {
    toolInput = { file_path: filePath, old_string: args.Target, new_string: args.Replacement };
  }

  const result = await defaultRunCommentChecker({
    binaryPath,
    hookInput: {
      session_id: conversationId,
      tool_name: mappedTool,
      transcript_path: "",
      cwd: workDir,
      hook_event_name: "PostToolUse",
      tool_input: toolInput,
      tool_response: { content: "" },
    },
  });
  if (result.failure !== undefined) return undefined;
  const message = result.message.replace(/\r\n?/g, "\n").trim();
  if (!result.hasComments || message.length === 0) return undefined;
  return `${COMMENT_CHECKER_FEEDBACK_HEADER} ${filePath}:\n${message}`;
}

async function runLspDiagnostics(filePath, workDir, state) {
  if (process.env.OMO_AGY_LSP_DIAGNOSTICS === "0") return undefined;
  const clientPath = join(pluginRootDir(), "runtime", "lsp-daemon", "dist", "client.js");
  if (!existsSync(clientPath)) return undefined;

  const cache = createPostEditNotConfiguredCache();
  for (const key of state.notConfiguredLsp || []) {
    cache.add?.(key);
  }
  const daemon = await import(pathToFileURL(clientPath).href);
  if (typeof daemon.callToolViaDaemon !== "function") return undefined;

  const result = await withTimeout(
    collectPostEditDiagnostics({
      filePaths: [filePath],
      cache,
      maxConcurrency: 1,
      locateFile: (fp) => classifyPostEditFileLocation(fp, { cwd: workDir, agentDirs: [] }),
      runDiagnostics: async (fp) =>
        postEditOutcomeFromDaemonResult(await daemon.callToolViaDaemon("diagnostics", { filePath: fp, severity: "error" }, { context: requestContext(workDir) })),
    }),
    DIAGNOSTICS_TIMEOUT_MS,
  );
  if (!result || result.blocks.length === 0) return undefined;
  return result.blocks.map((block) => `LSP errors detected in ${block.filePath}, please fix:\n${block.diagnostics}`).join("\n\n");
}

async function main() {
  const input = await readStdinJson();
  if (input.error) {
    writeStdoutJson({});
    return;
  }
  const toolName = String(input.toolCall?.name || "");
  if (toolName !== "write_file" && toolName !== "edit_file") {
    writeStdoutJson({});
    return;
  }
  const conversationId = String(input.conversationId || "default");
  const workDir = String(input.cwd || input.workspacePaths?.[0] || process.cwd());
  const args = input.toolCall?.args && typeof input.toolCall.args === "object" ? input.toolCall.args : {};
  const filePath = resolveTargetPath(workDir, args);
  if (!filePath || !existsSync(filePath)) {
    writeStdoutJson({});
    return;
  }

  const state = readConversationState(conversationId);
  const reportedComments = new Set(state.reportedCommentFiles || []);

  const [commentMsg, lspMsg] = await Promise.all([
    reportedComments.has(filePath)
      ? Promise.resolve(undefined)
      : runCommentCheck(toolName, args, filePath, workDir, conversationId).catch(() => undefined),
    runLspDiagnostics(filePath, workDir, state).catch(() => undefined),
  ]);

  const additions = [];
  if (commentMsg) {
    reportedComments.add(filePath);
    additions.push(commentMsg);
  }
  if (lspMsg) {
    additions.push(lspMsg);
  }

  if (additions.length > 0) {
    state.reportedCommentFiles = [...reportedComments];
    state.pendingFeedback = [...(state.pendingFeedback || []), ...additions];
    writeConversationState(conversationId, state);
  }

  // Return {} so we never clobber the original tool result; PreInvocation injects state.pendingFeedback before the next model step.
  writeStdoutJson({});
}

main().catch((error) => {
  process.stderr.write(`[omo-agy post-tool-use] ${error instanceof Error ? error.message : String(error)}\n`);
  writeStdoutJson({});
});
