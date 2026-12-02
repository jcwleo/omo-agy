import { buildPreset, categoryPromptAppend, isGpt6AstraModel, resolvePresetName } from "./model-variants.generated.mjs";

const KEPT_PARTS = new Set(["core", "tuning"]);

export const AGY_TOOL_SNIPPETS = Object.freeze({
  read_file: "Read a file (text, image, pdf, audio, video) with optional line/byte ranges",
  write_file: "Create a new file or overwrite/append to an existing file",
  edit_file: "Replace an exact contiguous block of text in an existing file",
  run_command: "Run a shell command in the workspace; set short WaitMsBeforeAsync or IsDaemon for long runs and manage via manage_task",
  manage_task: "List, inspect, send input to, or kill background shell tasks",
  search_web: "Search the web and return a cited summary",
  ask_question: "Ask the user structured multiple-choice clarification questions",
  update_steps: "Show and maintain the user-visible ordered checklist (3-12 items; send the full list on each transition)",
  invoke_subagent: "Launch a specialized background subagent (e.g. omo-explore, omo-librarian, omo-deep-low); wakes you with a message when done",
  send_message: "Send a follow-up or steering message to a running/previous subagent by its conversationId",
  manage_subagents: "List or terminate direct subagents",
  schedule: "Set a one-shot timer or recurring cron trigger",
  run_workflow: "Run a Python multi-agent orchestration workflow script for fan-outs or staged DAG pipelines",
});

export const AGY_TOOL_NAMES = Object.freeze(Object.keys(AGY_TOOL_SNIPPETS));

const AGY_TOOL_GUIDELINES = Object.freeze([
  "Prefer dedicated tools (`read_file`, `edit_file`, `write_file`) over shell text processing; fall back to `run_command` (`rg`, `fd`, `git`, tests, builds) when needed.",
  "Do not chain shell commands with noisy banner separators like `echo \"====\";` or `printf '---'`.",
  "Use `write_file` to create files or fully replace content; prefer `edit_file` for targeted edits with exact surrounding context.",
  "Use `invoke_subagent` with `omo-*` agents for parallel exploration, research, implementation lanes, and review gates; continue an existing child with `send_message` using its `conversationId` instead of spawning duplicates.",
  "Use `omo-agy_lsp` (`lsp_*`), `omo-agy_ast_grep`, `omo-agy_context7`, `omo-agy_grep_app`, and `omo-agy_memory` MCP tools when listed.",
]);

const ASYNC_PARAGRAPH = [
  "**ASYNCHRONOUS IS THE DEFAULT FORM OF EVERY CALL THAT OFFERS ONE: LONG `run_command` CALLS BACKGROUND AUTOMATICALLY (SET SHORT `WaitMsBeforeAsync` OR `IsDaemon: true`) AND EVERY CHILD TASK IS AN `invoke_subagent` CALL THAT RUNS ASYNCHRONOUSLY — NEVER POLL IN A LOOP, NEVER SPAWN A CHILD JUST TO WATCH.**",
  "Each returns at once and delivers its result later as a reactive notification; treat it like a pending async call and keep working on everything that does not need it.",
  "Block only on a fast call that finishes within seconds and decides your very next call, or on an approval-gated/destructive action you must observe directly.",
  "A child task runs asynchronously via `invoke_subagent` and wakes you when it completes.",
  "**THERE IS NO WAIT/SLEEP LOOP. END YOUR TURN WHEN THE NEXT STEP NEEDS A PENDING RESULT AND THE SYSTEM WILL WAKE YOU; WITH NOTHING PENDING AND WORK STILL OPEN, KEEP GOING.**",
  "Repeated status polling, shell `sleep`, and timed retries waste context; use `manage_task` only for a midpoint decision or `schedule` when a real timer is required.",
  "Steer or continue an existing subagent by calling `send_message` with its `conversationId` instead of launching a duplicate.",
].join(" ");

export const AGY_PRESET_REWRITES = Object.freeze([
  {
    pattern: /through ask_user_question when it is available(?: \(waitForAnswer true when the next step depends on the answer\))?/g,
    with: "through `ask_question` when clarification is genuinely needed",
  },
  { pattern: /\bask_user_question\b/g, with: "ask_question" },
  { pattern: /call `todo` with atomic items before starting/g, with: "call `update_steps` with atomic items before starting" },
  { pattern: /start with `todo`:/g, with: "start with `update_steps`:" },
  { pattern: /for 2\+ call `todo`:/g, with: "for 2+ call `update_steps`:" },
  { pattern: /\btodowrite\b/g, with: "update_steps" },
  { pattern: /\bapply_patch\b/g, with: "edit_file" },
  { pattern: /via bash heredoc/g, with: "via `write_file` or `run_command`" },
  { pattern: /invoked through bash/g, with: "invoked through `run_command`" },
  { pattern: /through bash for the same purpose/g, with: "through `run_command` for the same purpose" },
  { pattern: /one bash call per command/g, with: "one `run_command` call per command" },
  {
    pattern: /- \*\*Delegate implementation via `bash`\.\*\* Spawn workers: [^\n]*?so you do not restate it\./g,
    with: "- **Delegate implementation via `invoke_subagent`.** Spawn workers with `invoke_subagent` (`TypeName: \"omo-*\"`, `Workspace: \"share\"` or `\"branch\"` when isolating edits; completions arrive automatically as messages).",
  },
  { pattern: /Spawn a separate `[^`\n]+ --print` review invocation/g, with: "Spawn a separate `omo-code-reviewer` or `omo-gate-reviewer` subagent via `invoke_subagent`" },
  { pattern: /\*\*ASYNCHRONOUS IS THE DEFAULT FORM OF EVERY CALL THAT OFFERS ONE: BASH SESSIONS[^\n]*/g, with: ASYNC_PARAGRAPH },
  { pattern: /\btool\.monitor\b/g, with: "`manage_task` / reactive background completion" },
  { pattern: /\beval cell that starts\b/g, with: "parallel tool wave that starts" },
  { pattern: /\bbash sessions\b/gi, with: "background `run_command` tasks" },
  { pattern: /\bweb_search\b/g, with: "search_web" },
  { pattern: /\bomo\/(explore|librarian|plan-consultant|plan-reviewer|code-reviewer|qa-executor|gate-reviewer|quick|deep-low|deep-high|unspecified-low|unspecified-high|ultrabrain|visual-engineering|writing|artistry|architect)\b/g, with: "omo-$1" },
]);

export const AGY_LEFTOVER_PATTERN = /ask_user_question|waitForAnswer|tool\.monitor|bash sessions|eval cell that starts|`[^`\n]* --print|call `todo`/i;

function normalizeModelId(modelName) {
  if (typeof modelName !== "string") return "";
  return modelName
    .trim()
    .replace(/\s*\([^)]*\)\s*/g, " ")
    .trim()
    .toLowerCase()
    .replace(/[\s_]+/g, "-");
}

export function resolveAgyPreset(modelName) {
  const raw = typeof modelName === "string" ? modelName.trim() : "";
  const normalized = normalizeModelId(raw);
  if (normalized && normalized !== "auto") {
    const direct = resolvePresetName({ providerID: "", modelID: normalized, name: raw });
    if (direct !== undefined) return { preset: direct, exact: true, displayModel: raw };
    if (normalized.includes("gemini")) return { preset: "gemini-4-argon", exact: false, displayModel: raw };
    if (normalized.includes("claude") && normalized.includes("haiku")) return { preset: "claude-haiku-5-5", exact: false, displayModel: raw };
    if (normalized.includes("claude") && normalized.includes("sonnet")) return { preset: "claude-sonnet-5-5", exact: false, displayModel: raw };
    if (normalized.includes("claude") && normalized.includes("fable")) return { preset: "claude-fable-5-5", exact: false, displayModel: raw };
    if (normalized.includes("claude")) return { preset: "claude-opus-5-5", exact: false, displayModel: raw };
    if (normalized.includes("gpt-6.2") || normalized.includes("gpt-6-2")) return { preset: "gpt-6-2", exact: false, displayModel: raw };
    if (normalized.includes("gpt-6")) return { preset: "gpt-6-astra", exact: false, displayModel: raw };
    if (normalized.includes("gpt-5") || normalized.includes("codex")) return { preset: "gpt-5.6", exact: false, displayModel: raw };
    if (normalized.includes("glm")) return { preset: "glm-5.3", exact: false, displayModel: raw };
    if (normalized.includes("deepseek")) return { preset: "deepseek-v4-pro", exact: false, displayModel: raw };
    if (normalized.includes("kimi")) return { preset: "kimi-k3-1", exact: false, displayModel: raw };
    if (normalized.includes("grok")) return { preset: "grok-4.7", exact: false, displayModel: raw };
  }
  return { preset: "gemini-4-argon", exact: false, displayModel: raw && normalized !== "auto" ? raw : "" };
}

export function ultraworkVariantFor(modelName) {
  const { preset } = resolveAgyPreset(modelName);
  if (preset === "gpt-6-2") return "ultrawork-gpt-6-2";
  const normalized = normalizeModelId(modelName);
  if (preset === "gpt-6-astra" || isGpt6AstraModel(normalized.replace(/gpt-6\.\d+-astra/i, "gpt-6-astra"))) {
    return "ultrawork-gpt-6-astra";
  }
  return "ultrawork";
}

function applyRewrites(text) {
  let out = text;
  for (const rewrite of AGY_PRESET_REWRITES) {
    out = out.replace(rewrite.pattern, () => rewrite.with);
  }
  return out;
}

function sanitizeOpeningIdentity(text, resolved) {
  if (resolved.exact) return text;
  const label = resolved.displayModel ? `running on ${resolved.displayModel}` : "operating in Antigravity CLI";
  return text.replace(
    /^You are [^\n.]+?\./,
    `You are omo (Sisyphus), a senior coding agent ${label}.`,
  );
}

const AGY_HARNESS_NOTE = [
  "## Antigravity CLI (`agy`) Integration",
  "",
  "- This omo system prompt layers on top of Antigravity CLI's built-in sandbox, artifact, and tool rules. Keep Antigravity's safety, sandbox, and `file://` link formatting intact.",
  "- Map `todo` / `todowrite` to `update_steps` (3-12 ordered steps; mirror larger multi-wave plans in the notepad or `.omo/plans/*.md`).",
  "- Map `subagent` delegation to `invoke_subagent` using the `omo-*` agents (`omo-explore`, `omo-librarian`, `omo-plan-consultant`, `omo-plan-reviewer`, `omo-code-reviewer`, `omo-qa-executor`, `omo-gate-reviewer`, and categories `omo-quick`, `omo-deep-low`, `omo-deep-high`, `omo-unspecified-low`, `omo-unspecified-high`, `omo-ultrabrain`, `omo-visual-engineering`, `omo-writing`, `omo-artistry`, `omo-architect`). Continue an existing subagent with `send_message` using its `conversationId`.",
].join("\n");

export function renderPresetByName(presetName, options = {}) {
  const exact = options.exact ?? true;
  const displayModel = options.displayModel ?? "";
  const preset = buildPreset(presetName, {
    cwd: "",
    selectedTools: [...AGY_TOOL_NAMES],
    toolSnippets: { ...AGY_TOOL_SNIPPETS },
    promptGuidelines: [...AGY_TOOL_GUIDELINES],
    contextFiles: [],
    skills: [],
    surface: "terminal",
    appName: "omo",
  });
  const rawText = preset.parts
    .filter((part) => KEPT_PARTS.has(part.name))
    .map((part) => part.text)
    .join("\n\n");
  const rewritten = applyRewrites(sanitizeOpeningIdentity(rawText, { exact, displayModel }));
  return `${rewritten.trimEnd()}\n\n${AGY_HARNESS_NOTE}`;
}

export function renderModelMainPrompt(modelName) {
  const resolved = resolveAgyPreset(modelName);
  return {
    preset: resolved.preset,
    exact: resolved.exact,
    text: renderPresetByName(resolved.preset, { exact: resolved.exact, displayModel: resolved.displayModel }),
  };
}

export function renderCategoryContext(category, modelName = "gemini-4-argon") {
  const raw = categoryPromptAppend(category, normalizeModelId(modelName) || undefined);
  if (!raw) return "";
  return applyRewrites(raw)
    .replace(/\bsubagent\b/g, "invoke_subagent")
    .replace(/\bshell\b/g, "run_command");
}
