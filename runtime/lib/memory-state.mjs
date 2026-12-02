import { existsSync, readFileSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import {
  buildDefaultSeedFiles,
  compileMemoryBlockAtRevision,
  createLockRecord,
  GitMemoryRepo,
  installHooks,
  isAutoAgentValue,
  isEmptyProjectedChanges,
  loadOmoConfig,
  markMemoryBlock,
  MEMORY_TOOL_DESCRIPTION,
  MemoryToolError,
  memoryWriterLockPath,
  OmoMemorySettingsSchema,
  PRE_COMMIT_HOOK_SCRIPT,
  projectedChangesBetween,
  renderProjectedChangesLine,
  resolveAutoIdentity,
  resolveClaimReceipt,
  resolveMemoryIdentity,
  runMemoryTool,
  USER_QUOTE_RULE,
  withLock,
} from "./core.generated.mjs";
import { pluginRootDir } from "./state.mjs";

export const AGY_SESSION_PREFIX = "agy:";
const LOCK_WAIT_MS = 5_000;
const NUDGE_TOKEN = "user turns since your last memory save";
const NUDGE_GIT_TIMEOUT_MS = 5_000;
const NUDGE_SCAN_LIMIT = 20;
const SESSION_START_MARGIN_MS = 60 * 60 * 1000;

export const MEMORY_TOOL_GUIDELINES = Object.freeze([
  "Record durable facts, preferences, and decisions with the memory tool as you learn them; every change is committed with the reason you provide.",
  "Pass source on every write. Record a user decision only as source user with one whole user message, verbatim, in user_quote; your own recommendations are source agent, never 'the user agreed'.",
  "Memory files are markdown with YAML frontmatter; keep each block's description accurate because the memory index surfaces it.",
  "When creating, renaming, or deleting memory files, update [[path]] references in other memory files so they stay discoverable.",
]);

export function memoryToolFullDescription() {
  return [MEMORY_TOOL_DESCRIPTION, "", ...MEMORY_TOOL_GUIDELINES.map((line) => `- ${line}`)].join("\n");
}

export { USER_QUOTE_RULE, MemoryToolError };

function memoryHookScriptPath() {
  return join(pluginRootDir(), "runtime", "memory-hook.js");
}

function knownKeys(script) {
  return /^ALL_KNOWN_KEYS="([^"]*)"/m.exec(script)?.[1]?.split(/\s+/);
}

const ENGINE_KEYS = knownKeys(PRE_COMMIT_HOOK_SCRIPT) ?? [];

function installMemoryHooks(dir) {
  installHooks(dir, { checker: { execPath: process.execPath, script: memoryHookScriptPath() } });
}

export function refreshStaleHooks(repoDir) {
  const hook = join(repoDir, ".git", "hooks", "pre-commit");
  if (!existsSync(hook)) return;
  const keys = knownKeys(readFileSync(hook, "utf8"));
  if (keys === undefined || ENGINE_KEYS.every((key) => keys.includes(key))) return;
  installMemoryHooks(repoDir);
}

export function loadMemorySettings(directory) {
  if (process.env.OMO_AGY_MEMORY === "0") {
    return { ...OmoMemorySettingsSchema.parse({}), enabled: false };
  }
  return loadOmoConfig({ cwd: directory, harness: "opencode" }).config.memory ?? OmoMemorySettingsSchema.parse({});
}

export function resolveAgyMemoryIdentity(directory, settings = loadMemorySettings(directory)) {
  return isAutoAgentValue(settings.agent)
    ? resolveAutoIdentity(directory, process.env, settings.auto_identity)
    : resolveMemoryIdentity(settings.agent, directory, process.env);
}

function withMemoryDir(block, repoPath) {
  const line = `- MEMORY_DIR: ${repoPath}`;
  const end = block.lastIndexOf("</memory_metadata>");
  const patched = block.replaceAll("`<recalled-memory>`", "`read_file` on `$MEMORY_DIR/...`");
  return end < 0 ? `${patched}\n${line}` : `${patched.slice(0, end)}${line}\n${patched.slice(end)}`;
}

export async function compileSessionMemoryBlock(directory) {
  const settings = loadMemorySettings(directory);
  if (!settings.enabled) return undefined;
  const identity = resolveAgyMemoryIdentity(directory, settings);
  const repo = new GitMemoryRepo({ dir: identity.paths.repo, agentId: identity.id });
  const head = await repo.head();
  const block = await compileMemoryBlockAtRevision(repo, head, { agentId: identity.id });
  return {
    identity,
    revision: head,
    block: markMemoryBlock(identity.id, withMemoryDir(block, identity.paths.repo)),
  };
}

function parseTurn(value) {
  return value !== undefined && /^\d+$/.test(value) ? Number(value) : undefined;
}

export async function computeMemoryTurnNotice(directory, state) {
  const settings = loadMemorySettings(directory);
  if (!settings.enabled) return { notice: undefined, statePatch: {} };
  const identity = resolveAgyMemoryIdentity(directory, settings);
  const repo = new GitMemoryRepo({ dir: identity.paths.repo, agentId: identity.id });
  const head = await repo.head();
  const commitSessionId = `${AGY_SESSION_PREFIX}${state.conversationId}`;
  const lines = [];
  let saveScan = state.memorySaveScan;

  if (settings.nudge.enabled && state.userTurns > 0) {
    let savedTurn = saveScan?.savedTurn;
    if (head !== null && saveScan?.head !== head) {
      const startedAtMs = Date.parse(state.startedAt) || Date.now();
      const commits = await repo.log({
        grep: ["Omo-Writer: memory-tool", `Omo-Session: ${commitSessionId}`],
        limit: NUDGE_SCAN_LIMIT,
        timeoutMs: NUDGE_GIT_TIMEOUT_MS,
        ...(saveScan?.head ? { range: `${saveScan.head}..${head}` } : { since: new Date(startedAtMs - SESSION_START_MARGIN_MS) }),
      });
      const save = commits.find(
        (commit) =>
          commit.trailers["Omo-Writer"] === "memory-tool" &&
          commit.trailers["Omo-Session"] === commitSessionId &&
          parseTurn(commit.trailers["Omo-Turn"]) !== undefined,
      );
      savedTurn = save === undefined ? saveScan?.savedTurn : parseTurn(save.trailers["Omo-Turn"]);
      saveScan = { head, savedTurn };
    }
    const turns = state.userTurns - (savedTurn ?? 0);
    if (turns >= settings.nudge.every_user_turns) {
      lines.push(`- ${turns} ${NUDGE_TOKEN}. Save durable facts now with \`omo-agy_memory\`, or decide nothing qualifies.`);
    }
  }

  let pinRevision = state.memoryPinRevision;
  let noticedThrough = state.memoryNoticedThrough;
  if (pinRevision === undefined) {
    pinRevision = head;
    noticedThrough = head;
  } else if (noticedThrough !== head) {
    const changes = await projectedChangesBetween(repo, noticedThrough, head, { excludeSessionId: commitSessionId });
    noticedThrough = head;
    if (!isEmptyProjectedChanges(changes)) {
      lines.push(renderProjectedChangesLine(changes, pinRevision));
    }
  }

  return {
    notice: lines.length > 0 ? ["<memory_notice>", ...lines, "</memory_notice>"].join("\n") : undefined,
    statePatch: {
      memoryPinRevision: pinRevision,
      memoryNoticedThrough: noticedThrough,
      memorySaveScan: saveScan,
    },
  };
}

export async function prepareMemoryEngine(identity) {
  await mkdir(identity.paths.locks, { recursive: true, mode: 0o700 });
  const repo = new GitMemoryRepo({ dir: identity.paths.repo, agentId: identity.id, installHooks: refreshStaleHooks });
  const lock = async (domain, operation) => {
    if (domain !== "memory-write") throw new MemoryToolError(`unsupported lock domain '${domain}'`);
    const record = await createLockRecord(`memory tool (${identity.id})`);
    return withLock(memoryWriterLockPath(identity.paths.locks), record, operation, { waitTimeoutMs: LOCK_WAIT_MS });
  };
  if (!existsSync(join(identity.paths.repo, ".git"))) {
    await lock("memory-write", async () => {
      if (existsSync(join(identity.paths.repo, ".git"))) return;
      await repo.init({
        seedFiles: buildDefaultSeedFiles(),
        installHooks: installMemoryHooks,
      });
    });
  }
  return { repo, lock };
}

export async function executeMemoryCommand(directory, params, sessionMeta = {}) {
  const settings = loadMemorySettings(directory);
  if (!settings.enabled) {
    throw new MemoryToolError("omo memory is disabled in config or via OMO_AGY_MEMORY=0");
  }
  const identity = resolveAgyMemoryIdentity(directory, settings);
  const { repo, lock } = await prepareMemoryEngine(identity);
  const consentExchange = Array.isArray(sessionMeta.consentExchange) ? sessionMeta.consentExchange : [];
  const claim = resolveClaimReceipt({ source: params.source, userQuote: params.user_quote }, consentExchange);
  const conversationId = sessionMeta.conversationId || "mcp";
  const commitSessionId = conversationId.startsWith(AGY_SESSION_PREFIX) ? conversationId : `${AGY_SESSION_PREFIX}${conversationId}`;
  const userTurns = typeof sessionMeta.userTurns === "number" ? sessionMeta.userTurns : 0;

  const result = await runMemoryTool({
    repo,
    lock,
    params: {
      ...params,
      command: String(params.command ?? ""),
      reason: typeof params.reason === "string" ? params.reason : "",
      author: { agentId: identity.id, authorName: identity.id },
      provenance: { sessionId: commitSessionId, userTurns, claim },
    },
  });

  return {
    identity: identity.id,
    repoPath: identity.paths.repo,
    message: result.message,
    commit: result.commit,
  };
}
