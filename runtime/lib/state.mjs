import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

export function pluginRootDir() {
  const fromEnv = process.env.PLUGIN_ROOT?.trim();
  if (fromEnv) return fromEnv;
  // runtime/lib/state.mjs -> plugin root is two directories up
  return join(dirname(new URL(import.meta.url).pathname), "..", "..");
}

export function pluginDataDir() {
  const fromEnv = process.env.PLUGIN_DATA?.trim() || process.env.OMO_AGY_DATA_DIR?.trim();
  const dir = fromEnv || join(tmpdir(), "omo-agy-data");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return dir;
}

function safeId(id) {
  return String(id || "default").replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

function conversationFilePath(conversationId) {
  const dir = join(pluginDataDir(), "conversations");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  return join(dir, `${safeId(conversationId)}.json`);
}

function latestSessionFilePath() {
  return join(pluginDataDir(), "latest-session.json");
}

function atomicWriteJson(filePath, value) {
  mkdirSync(dirname(filePath), { recursive: true, mode: 0o700 });
  const tmpPath = `${filePath}.${process.pid}.${Date.now()}.tmp`;
  writeFileSync(tmpPath, JSON.stringify(value, null, 2), { encoding: "utf8", mode: 0o600 });
  renameSync(tmpPath, filePath);
}

export function defaultConversationState(conversationId) {
  return {
    conversationId: String(conversationId || ""),
    startedAt: new Date().toISOString(),
    cwd: "",
    modelName: "",
    injectedPreset: "",
    ulwArmed: false,
    ulwVariant: "",
    userTurns: 0,
    lastUserInput: "",
    lastPromptTurnFingerprint: "",
    memoryPinRevision: undefined,
    memoryNoticedThrough: undefined,
    memorySaveScan: undefined,
    pendingFeedback: [],
    reportedCommentFiles: [],
    continuationConsecutive: 0,
    continuationSignature: "",
    notConfiguredLsp: [],
  };
}

export function readConversationState(conversationId) {
  const filePath = conversationFilePath(conversationId);
  if (!existsSync(filePath)) return defaultConversationState(conversationId);
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return { ...defaultConversationState(conversationId), ...(parsed && typeof parsed === "object" ? parsed : {}) };
  } catch {
    return defaultConversationState(conversationId);
  }
}

export function writeConversationState(conversationId, state) {
  const merged = { ...defaultConversationState(conversationId), ...state, conversationId: String(conversationId || "") };
  atomicWriteJson(conversationFilePath(conversationId), merged);
  return merged;
}

export function recordLatestSession(info) {
  try {
    atomicWriteJson(latestSessionFilePath(), {
      updatedAt: new Date().toISOString(),
      ...info,
    });
  } catch {
    // Non-fatal: MCP memory server can still operate with defaults
  }
}

export function readLatestSession() {
  const filePath = latestSessionFilePath();
  if (!existsSync(filePath)) return undefined;
  try {
    const parsed = JSON.parse(readFileSync(filePath, "utf8"));
    return parsed && typeof parsed === "object" ? parsed : undefined;
  } catch {
    return undefined;
  }
}

export async function readStdinJson() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk);
  }
  const raw = Buffer.concat(chunks).toString("utf8").trim();
  if (!raw) return {};
  return JSON.parse(raw);
}

export function writeStdoutJson(payload) {
  process.stdout.write(`${JSON.stringify(payload)}\n`);
}
