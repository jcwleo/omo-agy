import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { isUltraworkRequest, matchSkillPointers } from "../runtime/lib/keywords.mjs";
import { AGY_LEFTOVER_PATTERN, renderCategoryContext, renderModelMainPrompt, ultraworkVariantFor } from "../runtime/lib/presets.mjs";

const PLUGIN_ROOT = join(new URL("..", import.meta.url).pathname);

function runHook(hookScript, payload, envOverrides = {}) {
  const stdout = execFileSync(process.execPath, [join(PLUGIN_ROOT, "runtime", "hooks", hookScript)], {
    cwd: PLUGIN_ROOT,
    input: JSON.stringify(payload),
    encoding: "utf8",
    env: {
      ...process.env,
      PLUGIN_ROOT,
      ...envOverrides,
    },
  });
  return JSON.parse(stdout.trim());
}

test("agy plugin validate --strict passes with 0 errors and 0 warnings", () => {
  const out = execFileSync("agy", ["plugin", "validate", "--strict", "--json", PLUGIN_ROOT], { encoding: "utf8" });
  const report = JSON.parse(out);
  assert.equal(report.name, "omo-agy");
  assert.equal(report.components.skills, 19);
  assert.equal(report.components.agents, 18);
  assert.equal(report.components.rules, 1);
  assert.equal(report.components.hooks, 4);
  assert.equal(report.components.mcpServers, 5);
  const bad = (report.findings || []).filter((f) => f.severity === "error" || f.severity === "warning");
  assert.deepEqual(bad, []);
});

test("model-specific main prompts render cleanly across families with zero harness leftovers", () => {
  const models = [
    ["auto", "gemini-4-argon", "ultrawork"],
    ["Gemini 4 Neon (XHigh)", "gemini-4-argon", "ultrawork"],
    ["gemini-4-argon", "gemini-4-argon", "ultrawork"],
    ["claude-opus-4-6", "claude-opus-4-6", "ultrawork"],
    ["claude-opus-5-5", "claude-opus-5-5", "ultrawork"],
    ["claude-sonnet-5-5", "claude-sonnet-5-5", "ultrawork"],
    ["gpt-6.2-astra", "gpt-6-2", "ultrawork-gpt-6-2"],
    ["gpt-6-astra", "gpt-6-astra", "ultrawork-gpt-6-astra"],
    ["gpt-5.6", "gpt-5.6", "ultrawork"],
    ["glm-5.3", "glm-5.3", "ultrawork"],
    ["deepseek-v4-pro", "deepseek-v4-pro", "ultrawork"],
    ["kimi-k3-1", "kimi-k3-1", "ultrawork"],
    ["grok-4.7", "grok-4.7", "ultrawork"],
  ];

  for (const [modelName, expectedPreset, expectedUlw] of models) {
    const rendered = renderModelMainPrompt(modelName);
    assert.equal(rendered.preset, expectedPreset, `preset mismatch for ${modelName}`);
    assert.equal(ultraworkVariantFor(modelName), expectedUlw, `ultrawork variant mismatch for ${modelName}`);
    assert.equal(AGY_LEFTOVER_PATTERN.test(rendered.text), false, `leftover harness text in ${modelName}`);
    assert.match(rendered.text, /read_file/);
    assert.match(rendered.text, /invoke_subagent/);
    assert.match(rendered.text, /update_steps/);
  }

  for (const cat of ["architect", "artistry", "deep-high", "deep-low", "quick", "ultrabrain", "unspecified-high", "unspecified-low", "visual-engineering", "writing"]) {
    const ctx = renderCategoryContext(cat);
    assert.match(ctx, /<Category_Context/);
  }
});

test("keyword detection honors quotes, code blocks, negations, and skill pointers", () => {
  assert.equal(isUltraworkRequest("ulw fix the failing test"), true);
  assert.equal(isUltraworkRequest("ultrawork please refactor auth"), true);
  assert.equal(isUltraworkRequest('do not use ulw on this task'), false);
  assert.equal(isUltraworkRequest('explain what "ulw" means'), false);
  assert.equal(isUltraworkRequest("check `ulw-plan.md`"), false);
  assert.equal(isUltraworkRequest("> ulw quoted line"), false);
  assert.equal(isUltraworkRequest("[REPORT] ulw finished"), false);
  assert.equal(isUltraworkRequest("do not use tmux, but ulw the fix"), true);

  assert.deepEqual(
    matchSkillPointers("please run ulw-plan for the new API").map((p) => p.skill),
    ["ulw-plan"],
  );
  assert.deepEqual(
    matchSkillPointers("let's do ulw-research on websocket perf").map((p) => p.skill),
    ["ulw-research"],
  );
  assert.deepEqual(matchSkillPointers('do not load ulw-research here'), []);
});

test("SessionStart and PreInvocation hooks inject main prompt, memory, ulw directive/reminder, and pointers", () => {
  const tmp = mkdtempSync(join(tmpdir(), "omo-agy-hooks-"));
  const dataDir = join(tmp, "data");
  const memHome = join(tmp, "omo-memory");
  const workDir = join(tmp, "workspace");
  mkdirSync(workDir, { recursive: true });
  const env = { PLUGIN_DATA: dataDir, OMO_MEMORY_HOME: memHome };

  try {
    // 1. SessionStart injects model preset + session metadata + pinned memory block
    const startRes = runHook(
      "session-start.mjs",
      { conversationId: "conv-1", cwd: workDir, workspacePaths: [workDir], modelName: "Gemini 4 Neon (XHigh)" },
      env,
    );
    assert.ok(Array.isArray(startRes.injectSteps) && startRes.injectSteps.length >= 2);
    const mainPromptText = startRes.injectSteps[0].systemMessage.systemMessage;
    assert.match(mainPromptText, /Gemini 4 Neon \(XHigh\)/);
    assert.match(mainPromptText, /session_id: agy:conv-1/);
    const memText = startRes.injectSteps[1].systemMessage.systemMessage;
    assert.match(memText, /<memory/);
    assert.match(memText, /MEMORY_DIR:/);

    // 2. First ulw turn arms ultrawork with full directive + ulw-plan pointer
    const pre1 = runHook(
      "pre-invocation.mjs",
      {
        conversationId: "conv-1",
        cwd: workDir,
        modelName: "Gemini 4 Neon (XHigh)",
        lastUserInput: "ulw make a ulw-plan for auth",
        invocationNum: 1,
        initialNumSteps: 2,
      },
      env,
    );
    const pre1Text = pre1.injectSteps.map((s) => s.systemMessage.systemMessage).join("\n");
    assert.match(pre1Text, /ULTRAWORK MODE ENABLED!/);
    assert.match(pre1Text, /<omo-ulw-plan-pointer>/);

    // 3. Intra-turn second invocation (same initialNumSteps) does NOT re-inject ultrawork
    const pre1Intra = runHook(
      "pre-invocation.mjs",
      {
        conversationId: "conv-1",
        cwd: workDir,
        modelName: "Gemini 4 Neon (XHigh)",
        lastUserInput: "ulw make a ulw-plan for auth",
        invocationNum: 2,
        initialNumSteps: 2,
      },
      env,
    );
    assert.equal(pre1Intra.injectSteps, undefined);

    // 4. Subsequent ulw turn injects concise reminder instead of full directive
    const pre2 = runHook(
      "pre-invocation.mjs",
      {
        conversationId: "conv-1",
        cwd: workDir,
        modelName: "Gemini 4 Neon (XHigh)",
        lastUserInput: "ulw continue with step 2",
        invocationNum: 1,
        initialNumSteps: 8,
      },
      env,
    );
    const pre2Text = pre2.injectSteps.map((s) => s.systemMessage.systemMessage).join("\n");
    assert.match(pre2Text, /<omo-ultrawork-reminder>/);
    assert.doesNotMatch(pre2Text, /# Tier triage/);

    // 5. Mid-session model switch injects updated preset
    const pre3 = runHook(
      "pre-invocation.mjs",
      {
        conversationId: "conv-1",
        cwd: workDir,
        modelName: "gpt-6.2-astra",
        lastUserInput: "now review the diff",
        invocationNum: 1,
        initialNumSteps: 14,
      },
      env,
    );
    const pre3Text = pre3.injectSteps.map((s) => s.systemMessage.systemMessage).join("\n");
    assert.match(pre3Text, /<omo-model-preset-update model="gpt-6\.2-astra" preset="gpt-6-2">/);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("Stop hook continues active ulw-execute boulder plan and stops on duplicate signature or user cancel", () => {
  const tmp = mkdtempSync(join(tmpdir(), "omo-agy-boulder-"));
  const dataDir = join(tmp, "data");
  const workDir = join(tmp, "workspace");
  mkdirSync(join(workDir, ".omo", "plans"), { recursive: true });
  const env = { PLUGIN_DATA: dataDir };

  try {
    const planPath = join(workDir, ".omo", "plans", "demo.md");
    writeFileSync(planPath, "# Demo Plan\n\n## TODOs\n\n- [x] 1. Step 1\n- [ ] 2. Step 2\n", "utf8");
    writeFileSync(
      join(workDir, ".omo", "boulder.json"),
      JSON.stringify({
        schema_version: 2,
        active_work_id: "w1",
        works: {
          w1: {
            work_id: "w1",
            active_plan: ".omo/plans/demo.md",
            plan_name: "demo",
            session_ids: ["agy:conv-boulder"],
            status: "active",
            started_at: "2026-12-01T00:00:00Z",
            worktree_path: null,
          },
        },
      }),
      "utf8",
    );

    // Normal completion with unchecked checkbox -> continue
    const stop1 = runHook(
      "stop.mjs",
      { conversationId: "conv-boulder", cwd: workDir, terminationReason: "NO_TOOL_CALL", continuationActive: false },
      env,
    );
    assert.equal(stop1.decision, "continue");
    assert.match(stop1.reason, /<omo-ulw-execute-continuation>/);
    assert.match(stop1.reason, /Status: 1\/2, next: 2\. Step 2/);

    // Same state without progress -> deduped, allows stop
    const stop2 = runHook(
      "stop.mjs",
      { conversationId: "conv-boulder", cwd: workDir, terminationReason: "NO_TOOL_CALL", continuationActive: true },
      env,
    );
    assert.equal(stop2.decision, "allow");

    // Progress made -> continues for final verification wave
    writeFileSync(planPath, "# Demo Plan\n\n## TODOs\n\n- [x] 1. Step 1\n- [x] 2. Step 2\n", "utf8");
    const stop3 = runHook(
      "stop.mjs",
      { conversationId: "conv-boulder", cwd: workDir, terminationReason: "NO_TOOL_CALL", continuationActive: true },
      env,
    );
    assert.equal(stop3.decision, "continue");
    assert.match(stop3.reason, /Final Verification Wave/);

    // User cancellation always stops
    const stopCancel = runHook(
      "stop.mjs",
      { conversationId: "conv-boulder", cwd: workDir, terminationReason: "USER_CANCELED", continuationActive: false },
      env,
    );
    assert.equal(stopCancel.decision, "allow");

    // Different session id is untouched
    const stopOther = runHook(
      "stop.mjs",
      { conversationId: "other-session", cwd: workDir, terminationReason: "NO_TOOL_CALL", continuationActive: false },
      env,
    );
    assert.equal(stopOther.decision, "allow");
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("omo_memory MCP server handles initialize, tools/list, create/str_replace commits, and status", async () => {
  const tmp = mkdtempSync(join(tmpdir(), "omo-agy-mcp-"));
  const dataDir = join(tmp, "data");
  const memHome = join(tmp, "omo-memory");
  const workDir = join(tmp, "workspace");
  mkdirSync(workDir, { recursive: true });

  const child = spawn(process.execPath, [join(PLUGIN_ROOT, "runtime", "mcp", "memory-mcp.mjs")], {
    cwd: workDir,
    env: {
      ...process.env,
      PLUGIN_ROOT,
      PLUGIN_DATA: dataDir,
      OMO_AGY_DATA_DIR: dataDir,
      OMO_MEMORY_HOME: memHome,
    },
    stdio: ["pipe", "pipe", "pipe"],
  });

  let stdoutBuf = "";
  const pending = new Map();
  child.stdout.on("data", (chunk) => {
    stdoutBuf += chunk.toString("utf8");
    let nl;
    while ((nl = stdoutBuf.indexOf("\n")) !== -1) {
      const line = stdoutBuf.slice(0, nl).trim();
      stdoutBuf = stdoutBuf.slice(nl + 1);
      if (!line) continue;
      const msg = JSON.parse(line);
      const resolver = pending.get(msg.id);
      if (resolver) {
        pending.delete(msg.id);
        resolver(msg);
      }
    }
  });

  const rpc = (id, method, params = {}) =>
    new Promise((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => rejectPromise(new Error(`RPC timeout for ${method}`)), 10_000);
      pending.set(id, (msg) => {
        clearTimeout(timer);
        resolvePromise(msg);
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });

  try {
    const init = await rpc(1, "initialize", { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    assert.equal(init.result.serverInfo.name, "omo-memory");

    const list = await rpc(2, "tools/list");
    const toolNames = list.result.tools.map((t) => t.name).sort();
    assert.deepEqual(toolNames, ["memory", "memory_status"]);

    const created = await rpc(3, "tools/call", {
      name: "memory",
      arguments: {
        command: "create",
        file_path: "notes/test-note.md",
        description: "Test note created by omo-agy MCP",
        file_text: "Hello from omo-agy!",
        reason: "Add test note",
        source: "agent",
        cwd: workDir,
      },
    });
    assert.equal(created.result.isError, undefined, JSON.stringify(created.result));
    assert.match(created.result.content[0].text, /commit:/);

    const status = await rpc(4, "tools/call", {
      name: "memory_status",
      arguments: { cwd: workDir },
    });
    const parsedStatus = JSON.parse(status.result.content[0].text);
    assert.ok(parsedStatus.head);
    assert.ok(parsedStatus.files.includes("notes/test-note.md"));
    assert.ok(existsSync(join(parsedStatus.repoPath, "notes/test-note.md")));
    const noteText = readFileSync(join(parsedStatus.repoPath, "notes/test-note.md"), "utf8");
    assert.match(noteText, /Hello from omo-agy!/);
  } finally {
    child.stdin.end();
    child.kill();
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("PostToolUse hook handles edits non-destructively and PreInvocation flushes queued feedback", () => {
  const tmp = mkdtempSync(join(tmpdir(), "omo-agy-post-"));
  const dataDir = join(tmp, "data");
  const workDir = join(tmp, "workspace");
  mkdirSync(workDir, { recursive: true });
  const targetFile = join(workDir, "sample.txt");
  writeFileSync(targetFile, "hello world\n", "utf8");
  const env = { PLUGIN_DATA: dataDir, OMO_AGY_MEMORY: "0" };

  try {
    // PostToolUse never overwrites tool output
    const postRes = runHook(
      "post-tool-use.mjs",
      {
        conversationId: "conv-post",
        cwd: workDir,
        toolCall: { name: "write_file", args: { Path: targetFile, Content: "hello world\n" } },
      },
      env,
    );
    assert.deepEqual(postRes, {});

    // Simulate queued post-edit feedback and verify PreInvocation flushes it immediately even mid-turn
    const convFile = join(dataDir, "conversations", "conv-post.json");
    mkdirSync(join(dataDir, "conversations"), { recursive: true });
    writeFileSync(
      convFile,
      JSON.stringify({
        conversationId: "conv-post",
        lastPromptTurnFingerprint: "4:edit sample",
        pendingFeedback: ["LSP errors detected in sample.ts, please fix:\nTS2322: Type mismatch"],
      }),
      "utf8",
    );
    const preFlush = runHook(
      "pre-invocation.mjs",
      {
        conversationId: "conv-post",
        cwd: workDir,
        lastUserInput: "edit sample",
        invocationNum: 2,
        initialNumSteps: 4,
      },
      env,
    );
    assert.equal(preFlush.injectSteps.length, 1);
    assert.match(preFlush.injectSteps[0].systemMessage.systemMessage, /LSP errors detected in sample\.ts/);

    // Subsequent call has an empty queue
    const preAgain = runHook(
      "pre-invocation.mjs",
      {
        conversationId: "conv-post",
        cwd: workDir,
        lastUserInput: "edit sample",
        invocationNum: 3,
        initialNumSteps: 4,
      },
      env,
    );
    assert.equal(preAgain.injectSteps, undefined);
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});

test("bundled stdio MCP servers (omo_ast_grep, omo_lsp, omo_memory framed) respond to initialize", async () => {
  const servers = [
    { name: "omo_ast_grep", args: [join(PLUGIN_ROOT, "runtime", "ast-grep-mcp", "cli.js"), "mcp"] },
    { name: "omo_lsp", args: [join(PLUGIN_ROOT, "runtime", "lsp-daemon", "dist", "cli.js"), "mcp"] },
    { name: "omo_memory", args: [join(PLUGIN_ROOT, "runtime", "mcp", "memory-mcp.mjs")] },
  ];

  for (const srv of servers) {
    const child = spawn(process.execPath, srv.args, {
      cwd: PLUGIN_ROOT,
      env: { ...process.env, PLUGIN_ROOT, OMO_AST_GREP_IDLE_TIMEOUT_MS: "0" },
      stdio: ["pipe", "pipe", "pipe"],
    });
    try {
      const payload = JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: { protocolVersion: "2024-11-05", capabilities: {}, clientInfo: { name: "test", version: "1" } },
      });
      const framed = `Content-Length: ${Buffer.byteLength(payload, "utf8")}\r\n\r\n${payload}`;
      const response = await new Promise((resolvePromise, rejectPromise) => {
        const timer = setTimeout(() => rejectPromise(new Error(`${srv.name} initialize timeout`)), 8_000);
        let buf = Buffer.alloc(0);
        child.stdout.on("data", (chunk) => {
          buf = Buffer.concat([buf, chunk]);
          const sep = buf.indexOf("\r\n\r\n");
          if (sep !== -1) {
            const header = buf.subarray(0, sep).toString("ascii");
            const m = /content-length:\s*(\d+)/i.exec(header);
            if (m && buf.length >= sep + 4 + Number(m[1])) {
              clearTimeout(timer);
              resolvePromise(JSON.parse(buf.subarray(sep + 4, sep + 4 + Number(m[1])).toString("utf8")));
            }
          } else {
            const nl = buf.indexOf(10);
            if (nl !== -1) {
              clearTimeout(timer);
              resolvePromise(JSON.parse(buf.subarray(0, nl).toString("utf8")));
            }
          }
        });
        child.stdin.write(framed);
      });
      assert.equal(response.id, 1, `${srv.name} bad response id`);
      assert.ok(response.result?.serverInfo?.name, `${srv.name} missing serverInfo`);
    } finally {
      child.stdin.end();
      child.kill();
    }
  }
});

test("no OpenCode 2 leftovers exist in any shipped skill or agent", () => {
  const dirs = [
    ...readdirSync(join(PLUGIN_ROOT, "skills")).map((d) => join(PLUGIN_ROOT, "skills", d, "SKILL.md")),
    ...readdirSync(join(PLUGIN_ROOT, "prompts")).map((d) => join(PLUGIN_ROOT, "prompts", d, "SKILL.md")),
    ...readdirSync(join(PLUGIN_ROOT, "agents")).map((f) => join(PLUGIN_ROOT, "agents", f)),
  ];
  for (const file of dirs) {
    const content = readFileSync(file, "utf8");
    assert.equal(/OpenCode 2|omo-opencode2|OPENCODE_SESSION_ID|opencode2:/.test(content), false, `Leftover found in ${file}`);
  }
});
