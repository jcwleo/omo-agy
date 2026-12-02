#!/usr/bin/env node
import { compileSessionMemoryBlock, AGY_SESSION_PREFIX } from "../lib/memory-state.mjs";
import { renderModelMainPrompt } from "../lib/presets.mjs";
import {
  readConversationState,
  readStdinJson,
  recordLatestSession,
  writeConversationState,
  writeStdoutJson,
} from "../lib/state.mjs";

async function main() {
  const input = await readStdinJson();
  const conversationId = String(input.conversationId || "default");
  const workDir = String(input.cwd || input.workspacePaths?.[0] || process.cwd());
  const modelName = typeof input.modelName === "string" ? input.modelName : "";
  const state = readConversationState(conversationId);
  const injectSteps = [];

  if (process.env.OMO_AGY_MAIN_PROMPT !== "0") {
    const rendered = renderModelMainPrompt(modelName);
    state.injectedPreset = rendered.preset;
    const sessionMeta = `<omo-session-metadata>\nsession_id: ${AGY_SESSION_PREFIX}${conversationId}\npreset: ${rendered.preset}\n</omo-session-metadata>`;
    injectSteps.push({
      systemMessage: {
        systemMessage: `${rendered.text}\n\n${sessionMeta}`,
      },
    });
  } else {
    injectSteps.push({
      systemMessage: {
        systemMessage: `<omo-session-metadata>\nsession_id: ${AGY_SESSION_PREFIX}${conversationId}\n</omo-session-metadata>`,
      },
    });
  }

  try {
    const mem = await compileSessionMemoryBlock(workDir);
    if (mem !== undefined) {
      state.memoryPinRevision = mem.revision;
      state.memoryNoticedThrough = mem.revision;
      injectSteps.push({
        systemMessage: {
          systemMessage: mem.block,
        },
      });
    }
  } catch (error) {
    process.stderr.write(`[omo-agy session-start] memory skipped: ${error instanceof Error ? error.message : String(error)}\n`);
  }

  state.cwd = workDir;
  state.modelName = modelName;
  writeConversationState(conversationId, state);
  recordLatestSession({ conversationId, cwd: workDir, modelName });

  writeStdoutJson(injectSteps.length > 0 ? { injectSteps } : {});
}

main().catch((error) => {
  process.stderr.write(`[omo-agy session-start] ${error instanceof Error ? error.message : String(error)}\n`);
  writeStdoutJson({});
});
