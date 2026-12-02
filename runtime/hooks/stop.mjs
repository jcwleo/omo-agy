#!/usr/bin/env node
import { join } from "node:path";
import { getPlanChecklist, getWorkForSession, resolveBoulderPlanPathForWork } from "../lib/core.generated.mjs";
import { AGY_SESSION_PREFIX } from "../lib/memory-state.mjs";
import { readConversationState, readStdinJson, writeConversationState, writeStdoutJson } from "../lib/state.mjs";

const CONTINUATION_LIMIT = 8;

function renderDirective(input) {
  const worktreeBlock =
    input.worktreePath === null ? "" : `\n- Worktree: \`${input.worktreePath}\` (all edits, tests, and commands run inside this directory)`;
  const nextLabel = input.checklist.nextTaskLabel ?? "none (final gate pending)";
  const finalGateHint =
    input.checklist.remaining === 0
      ? "\nAll top-level checkboxes are complete. Run the Final Verification Wave and mark the boulder work completed."
      : "";
  return [
    "<omo-ulw-execute-continuation>",
    "You are mid-flight on a ulw-execute work plan; this turn is an automatic continuation. Do NOT ask whether to continue: the contract is auto-continue until every top-level checkbox is `- [x]`.",
    "",
    "# State",
    "",
    `- Plan: \`${input.planName}\``,
    `- Plan file: \`${input.planPath}\``,
    `- Boulder state: \`${input.boulderPath}\``,
    `- Remaining top-level checkboxes: ${input.checklist.remaining} of ${input.checklist.total}`,
    `- [Status: ${input.checklist.completed}/${input.checklist.total}, next: ${nextLabel}]`,
    `- Ledger: \`${input.ledgerPath}\``,
    `- Your session id in boulder.json: ${input.sessionId}`,
    `${worktreeBlock}`,
    "",
    "# What to do this turn",
    "",
    "1. Read the plan file AND the ledger first with `read_file`: they are the only sources of truth for what remains and what evidence exists; do not trust your memory of prior turns.",
    `2. When the remaining count is \`0\`, skip checkbox execution and perform the Final gate now. Otherwise, pick the FIRST unchecked top-level checkbox in \`## TODOs\` or \`## Final Verification Wave\`.${finalGateHint}`,
    "3. Apply the checkbox's tier and verify with real-surface evidence. Decompose and dispatch sub-tasks in parallel through `invoke_subagent` (`omo-*` lanes) when safe.",
    "4. Honor the delivery mode recorded in the goal/ledger at session start: `--make-pr` finishes through the task-owned worktree and an opened PR, then hands off with the PR URL; `--ship` keeps working until that PR is MERGED, then removes the worktree and syncs `.omo/` state back.",
    "5. After verification, apply the checkbox, append a durable evidence record to the ledger, and continue.",
    "</omo-ulw-execute-continuation>",
  ].join("\n");
}

async function main() {
  if (process.env.OMO_AGY_ULW_CONTINUATION === "0") {
    writeStdoutJson({ decision: "allow" });
    return;
  }

  const input = await readStdinJson();
  // Only auto-continue normal turn completions; never override user cancellation, errors, or budget/invocation limits.
  if (input.terminationReason && input.terminationReason !== "NO_TOOL_CALL") {
    writeStdoutJson({ decision: "allow" });
    return;
  }

  const conversationId = String(input.conversationId || "");
  if (!conversationId) {
    writeStdoutJson({ decision: "allow" });
    return;
  }

  const workDir = String(input.cwd || input.workspacePaths?.[0] || process.cwd());
  const state = readConversationState(conversationId);
  if ((state.continuationConsecutive || 0) >= CONTINUATION_LIMIT) {
    writeStdoutJson({ decision: "allow" });
    return;
  }

  const boulderId = `${AGY_SESSION_PREFIX}${conversationId}`;
  const work = getWorkForSession(workDir, boulderId);
  if (work === null || (work.status !== undefined && work.status !== "active" && work.status !== "paused")) {
    if (state.continuationSignature) {
      state.continuationSignature = "";
      writeConversationState(conversationId, state);
    }
    writeStdoutJson({ decision: "allow" });
    return;
  }

  const planPath = resolveBoulderPlanPathForWork(workDir, work);
  const checklist = getPlanChecklist(planPath);
  if (checklist.total <= 0) {
    writeStdoutJson({ decision: "allow" });
    return;
  }

  // Dedupe guard: if nothing changed since the previous continuation, stop immediately instead of looping.
  const signature = `${work.work_id}:${work.updated_at ?? work.started_at}:${checklist.completed}/${checklist.total}`;
  if (state.continuationSignature === signature) {
    writeStdoutJson({ decision: "allow" });
    return;
  }

  state.continuationSignature = signature;
  state.continuationConsecutive = (state.continuationConsecutive || 0) + 1;
  writeConversationState(conversationId, state);

  writeStdoutJson({
    decision: "continue",
    reason: renderDirective({
      planName: work.plan_name,
      planPath,
      boulderPath: join(workDir, ".omo", "boulder.json"),
      ledgerPath: join(workDir, ".omo", "ulw-execute", "ledger.jsonl"),
      checklist,
      worktreePath: work.worktree_path ?? null,
      sessionId: boulderId,
    }),
  });
}

main().catch((error) => {
  process.stderr.write(`[omo-agy stop] ${error instanceof Error ? error.message : String(error)}\n`);
  writeStdoutJson({ decision: "allow" });
});
