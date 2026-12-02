#!/usr/bin/env node
import {
  isUltraworkRequest,
  loadUltraworkDirective,
  matchSkillPointers,
  renderSkillPointer,
  ULTRAWORK_REMINDER,
} from "../lib/keywords.mjs";
import { computeMemoryTurnNotice } from "../lib/memory-state.mjs";
import { renderModelMainPrompt, resolveAgyPreset, ultraworkVariantFor } from "../lib/presets.mjs";
import {
  readConversationState,
  readStdinJson,
  recordLatestSession,
  writeConversationState,
  writeStdoutJson,
} from "../lib/state.mjs";

function isNewUserTurn(input, state) {
  const hasSteps = typeof input.initialNumSteps === "number";
  const lastUserInput = typeof input.lastUserInput === "string" ? input.lastUserInput : "";
  if (hasSteps) {
    const fingerprint = `${input.initialNumSteps}:${lastUserInput}`;
    return fingerprint !== state.lastPromptTurnFingerprint;
  }
  if (typeof input.invocationNum === "number") {
    return input.invocationNum <= 1;
  }
  return lastUserInput !== state.lastUserInput;
}

async function main() {
  const input = await readStdinJson();
  const conversationId = String(input.conversationId || "default");
  const workDir = String(input.cwd || input.workspacePaths?.[0] || process.cwd());
  const modelName = typeof input.modelName === "string" ? input.modelName : "";
  const lastUserInput = typeof input.lastUserInput === "string" ? input.lastUserInput : "";
  const state = readConversationState(conversationId);
  const injectSteps = [];

  // 1. Always flush post-edit feedback (comment-checker & LSP diagnostics) immediately before the next model call.
  if (Array.isArray(state.pendingFeedback) && state.pendingFeedback.length > 0) {
    injectSteps.push({
      systemMessage: {
        systemMessage: state.pendingFeedback.join("\n\n"),
      },
    });
    state.pendingFeedback = [];
  }

  const newTurn = isNewUserTurn(input, state);

  if (newTurn) {
    state.userTurns = (state.userTurns || 0) + 1;
    state.lastUserInput = lastUserInput;
    if (typeof input.initialNumSteps === "number") {
      state.lastPromptTurnFingerprint = `${input.initialNumSteps}:${lastUserInput}`;
    }
    state.reportedCommentFiles = [];
    state.continuationConsecutive = 0;
    state.continuationSignature = "";
    state.cwd = workDir;

    // 2. Detect mid-session model family change (e.g. user ran /model) and inject the updated Senpi preset if needed.
    if (process.env.OMO_AGY_MAIN_PROMPT !== "0" && modelName) {
      const resolved = resolveAgyPreset(modelName);
      if (state.injectedPreset && resolved.preset !== state.injectedPreset) {
        const rendered = renderModelMainPrompt(modelName);
        state.injectedPreset = rendered.preset;
        injectSteps.push({
          systemMessage: {
            systemMessage: `<omo-model-preset-update model="${modelName}" preset="${rendered.preset}">\n${rendered.text}\n</omo-model-preset-update>`,
          },
        });
      }
    }
    state.modelName = modelName || state.modelName;

    // 3. Keyword detection: ulw / ultrawork + ulw-plan / ulw-research pointers.
    const trimmed = lastUserInput.trim();
    const explicitUltraworkSlash = /^\/ultrawork(?:\s|$)/i.test(trimmed);
    const explicitPlanSlash = /^\/ulw-plan(?:\s|$)/i.test(trimmed);
    const explicitResearchSlash = /^\/ulw-research(?:\s|$)/i.test(trimmed);

    const turnNotes = [];
    const desiredVariant = ultraworkVariantFor(state.modelName);

    if (explicitUltraworkSlash) {
      state.ulwArmed = true;
      state.ulwVariant = desiredVariant;
    } else if (isUltraworkRequest(lastUserInput)) {
      if (state.ulwArmed) {
        turnNotes.push(ULTRAWORK_REMINDER);
      } else {
        try {
          turnNotes.push(loadUltraworkDirective(desiredVariant));
          state.ulwArmed = true;
          state.ulwVariant = desiredVariant;
        } catch (error) {
          process.stderr.write(`[omo-agy pre-invocation] ultrawork load failed: ${error instanceof Error ? error.message : String(error)}\n`);
        }
      }
    }

    const pointers = matchSkillPointers(lastUserInput).filter(
      (p) => !(p.skill === "ulw-plan" && explicitPlanSlash) && !(p.skill === "ulw-research" && explicitResearchSlash),
    );
    for (const pointer of pointers) {
      turnNotes.push(renderSkillPointer(pointer));
    }

    // 4. Memory notice (commits from other sessions + save nudge).
    try {
      const { notice, statePatch } = await computeMemoryTurnNotice(workDir, state);
      Object.assign(state, statePatch);
      if (notice) turnNotes.push(notice);
    } catch (error) {
      process.stderr.write(`[omo-agy pre-invocation] memory notice skipped: ${error instanceof Error ? error.message : String(error)}\n`);
    }

    if (turnNotes.length > 0) {
      injectSteps.push({
        systemMessage: {
          systemMessage: turnNotes.join("\n\n"),
        },
      });
    }

    recordLatestSession({
      conversationId,
      cwd: workDir,
      modelName: state.modelName,
      userTurns: state.userTurns,
    });
  }

  writeConversationState(conversationId, state);
  writeStdoutJson(injectSteps.length > 0 ? { injectSteps } : {});
}

main().catch((error) => {
  process.stderr.write(`[omo-agy pre-invocation] ${error instanceof Error ? error.message : String(error)}\n`);
  writeStdoutJson({});
});
