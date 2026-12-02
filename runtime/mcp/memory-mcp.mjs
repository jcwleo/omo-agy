#!/usr/bin/env node
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  executeMemoryCommand,
  loadMemorySettings,
  memoryToolFullDescription,
  resolveAgyMemoryIdentity,
  USER_QUOTE_RULE,
} from "../lib/memory-state.mjs";
import { GitMemoryRepo } from "../lib/core.generated.mjs";
import { readConversationState, readLatestSession } from "../lib/state.mjs";

const PROTOCOL_VERSION = "2024-11-05";
const SERVER_INFO = { name: "omo-memory", version: "0.1.0" };
const HEADER_SEPARATOR = Buffer.from("\r\n\r\n");

const MEMORY_INPUT_SCHEMA = {
  type: "object",
  properties: {
    command: {
      type: "string",
      enum: ["create", "str_replace", "insert", "delete", "rename", "update_description", "apply_patch"],
      description: "The memory operation to perform.",
    },
    reason: { type: "string", description: "Git commit message recorded for this memory change." },
    file_path: {
      type: "string",
      description: "Target memory file: relative to the memory repo, or absolute inside it. Required by create, str_replace, insert, delete, and update_description.",
    },
    old_path: { type: "string", description: "Current path of the memory file. Required by rename." },
    new_path: { type: "string", description: "Destination path of the memory file. Required by rename." },
    old_string: { type: "string", description: "Exact text to replace. Required by str_replace." },
    new_string: { type: "string", description: "Replacement text. Required by str_replace." },
    insert_line: { type: "number", description: "1-based line number at which to insert text. Required by insert." },
    insert_text: { type: "string", description: "Text to insert. Required by insert." },
    description: { type: "string", description: "Frontmatter description of the memory block. Required by create and update_description." },
    file_text: { type: "string", description: "Initial body text for create." },
    input: { type: "string", description: "Codex-style patch text for apply_patch." },
    source: {
      type: "string",
      enum: ["user", "agent", "inferred"],
      description: "Who the saved content came from: user (the user said it), agent (your own suggestion), inferred (your conclusion). Omitted means inferred.",
    },
    user_quote: { type: "string", description: USER_QUOTE_RULE },
    cwd: { type: "string", description: "Optional workspace path used to resolve project-scoped auto memory identity." },
  },
  required: ["command", "reason"],
  additionalProperties: false,
};

const STATUS_INPUT_SCHEMA = {
  type: "object",
  properties: {
    cwd: { type: "string", description: "Optional workspace path used to resolve project-scoped auto memory identity." },
  },
  additionalProperties: false,
};

function listMarkdownFiles(rootDir, rel = "") {
  const dir = rel ? join(rootDir, rel) : rootDir;
  if (!existsSync(dir)) return [];
  const results = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const nextRel = rel ? `${rel}/${entry.name}` : entry.name;
    if (entry.isDirectory()) results.push(...listMarkdownFiles(rootDir, nextRel));
    else if (entry.name.endsWith(".md")) results.push(nextRel);
  }
  return results.sort();
}

function resolveSessionContext(explicitCwd) {
  const latest = readLatestSession();
  const cwd = (typeof explicitCwd === "string" && explicitCwd.trim()) || latest?.cwd || process.cwd();
  if (!latest?.conversationId) return { cwd, conversationId: "mcp", userTurns: 0, consentExchange: [] };
  const conv = readConversationState(latest.conversationId);
  const consentExchange = conv.lastUserInput ? [{ proposal: latest.lastProposal || "user-confirmed", reply: conv.lastUserInput }] : [];
  return {
    cwd,
    conversationId: latest.conversationId,
    userTurns: conv.userTurns || 0,
    consentExchange,
  };
}

async function handleToolCall(name, args) {
  const params = args && typeof args === "object" && !Array.isArray(args) ? args : {};
  if (name === "memory") {
    const ctx = resolveSessionContext(params.cwd);
    const { cwd: _ignoredCwd, ...toolParams } = params;
    const result = await executeMemoryCommand(ctx.cwd, toolParams, ctx);
    const shaSuffix = result.commit?.sha ? `\ncommit: ${result.commit.sha}` : "";
    return {
      content: [{ type: "text", text: `${result.message}${shaSuffix}` }],
    };
  }
  if (name === "memory_status") {
    const ctx = resolveSessionContext(params.cwd);
    const settings = loadMemorySettings(ctx.cwd);
    const identity = resolveAgyMemoryIdentity(ctx.cwd, settings);
    const repo = new GitMemoryRepo({ dir: identity.paths.repo, agentId: identity.id });
    const head = await repo.head().catch(() => null);
    const files = listMarkdownFiles(identity.paths.repo);
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              enabled: settings.enabled,
              agentId: identity.id,
              repoPath: identity.paths.repo,
              head,
              files,
            },
            null,
            2,
          ),
        },
      ],
    };
  }
  return {
    isError: true,
    content: [{ type: "text", text: `Unknown tool: ${name}` }],
  };
}

async function handleRequest(message) {
  const { id, method, params } = message;
  if (method === "notifications/initialized" || method === "notifications/cancelled") return undefined;
  if (method === "initialize") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        protocolVersion: params?.protocolVersion || PROTOCOL_VERSION,
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
      },
    };
  }
  if (method === "ping") {
    return { jsonrpc: "2.0", id, result: {} };
  }
  if (method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id,
      result: {
        tools: [
          {
            name: "memory",
            description: memoryToolFullDescription(),
            inputSchema: MEMORY_INPUT_SCHEMA,
          },
          {
            name: "memory_status",
            description: "Inspect the resolved omo memory identity, repo path, HEAD commit, and markdown files.",
            inputSchema: STATUS_INPUT_SCHEMA,
          },
        ],
      },
    };
  }
  if (method === "tools/call") {
    try {
      const result = await handleToolCall(params?.name, params?.arguments);
      return { jsonrpc: "2.0", id, result };
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      return {
        jsonrpc: "2.0",
        id,
        result: { isError: true, content: [{ type: "text", text: `memory error: ${msg}` }] },
      };
    }
  }
  if (id === undefined) return undefined;
  return {
    jsonrpc: "2.0",
    id,
    error: { code: -32601, message: `Method not found: ${method}` },
  };
}

function startsWithContentLength(buffer) {
  const preview = buffer.subarray(0, Math.min(buffer.length, 64)).toString("ascii");
  return /^content-length\s*:/i.test(preview);
}

function readNextMessage(buffer) {
  if (buffer.length === 0) return { kind: "incomplete" };
  if (startsWithContentLength(buffer)) {
    const sepIdx = buffer.indexOf(HEADER_SEPARATOR);
    if (sepIdx === -1) return { kind: "incomplete" };
    const headers = buffer.subarray(0, sepIdx).toString("ascii");
    const match = /^content-length\s*:\s*(\d+)\s*$/im.exec(headers);
    if (!match) return { kind: "complete", remaining: buffer.subarray(sepIdx + 4), error: "Invalid Content-Length", mode: "framed" };
    const len = Number.parseInt(match[1], 10);
    const bodyStart = sepIdx + 4;
    if (buffer.length < bodyStart + len) return { kind: "incomplete" };
    const body = buffer.subarray(bodyStart, bodyStart + len).toString("utf8");
    return { kind: "complete", remaining: buffer.subarray(bodyStart + len), raw: body, mode: "framed" };
  }
  const nlIdx = buffer.indexOf(10);
  if (nlIdx === -1) return { kind: "incomplete" };
  const line = buffer.subarray(0, nlIdx).toString("utf8").replace(/\r$/, "");
  if (line.trim().length === 0) return { kind: "complete", remaining: buffer.subarray(nlIdx + 1) };
  return { kind: "complete", remaining: buffer.subarray(nlIdx + 1), raw: line, mode: "line" };
}

function writeResponse(response, mode) {
  const body = JSON.stringify(response);
  const payload = mode === "framed" ? `Content-Length: ${Buffer.byteLength(body, "utf8")}\r\n\r\n${body}` : `${body}\n`;
  process.stdout.write(payload);
}

async function main() {
  let buffer = Buffer.alloc(0);
  for await (const chunk of process.stdin) {
    buffer = Buffer.concat([buffer, typeof chunk === "string" ? Buffer.from(chunk, "utf8") : chunk]);
    while (true) {
      const next = readNextMessage(buffer);
      if (next.kind === "incomplete") break;
      buffer = next.remaining;
      if (!next.raw) continue;
      let parsed;
      try {
        parsed = JSON.parse(next.raw);
      } catch (error) {
        writeResponse({ jsonrpc: "2.0", id: null, error: { code: -32700, message: String(error) } }, next.mode);
        continue;
      }
      const response = await handleRequest(parsed);
      if (response !== undefined) writeResponse(response, next.mode);
    }
  }
}

main().catch((error) => {
  process.stderr.write(`[omo-memory-mcp] fatal: ${error instanceof Error ? error.stack || error.message : String(error)}\n`);
  process.exit(1);
});
