---
name: ulw-research
description: "Runs maximum-saturation research with a cooperating team, claim-graph gating, and a cited, QA'd deliverable. Use when the user explicitly asks for research or a deep investigation, including any 'ulw' research wording."
argument-hint: "<research-topic>"
metadata:
  short-description: Team-default saturation research with debate cross-critique and cited synthesis
---

## Antigravity CLI (agy) Tool Compatibility

Some examples in this skill use tool names from other agent harnesses. In Antigravity (`agy`), use these tools instead:

| Example in this skill | Antigravity (`agy`) |
| --- | --- |
| `task(subagent_type="explore", ...)`, `call_omo_agent(subagent_type="explore", ...)` | `invoke_subagent` with `TypeName: "omo-explore"` (likewise `omo-librarian`, `omo-plan-consultant`, `omo-plan-reviewer`, `omo-code-reviewer`, `omo-qa-executor`, `omo-gate-reviewer`) |
| `task(category="<name>", ...)` | `invoke_subagent` with `TypeName: "omo-<name>"` (`omo-quick`, `omo-unspecified-low`, `omo-unspecified-high`, `omo-deep-low`, `omo-deep-high`, `omo-ultrabrain`, `omo-visual-engineering`, `omo-writing`, `omo-artistry`, `omo-architect`) |
| `run_in_background=true` | `invoke_subagent` always runs asynchronously in the background and wakes you via message when it finishes — never poll |
| `background_output(...)`, `task_output(...)` | the message delivered by the completed subagent |
| `task_send(to=..., message=...)` | `send_message` with `Recipient: <conversationId>` and `Message: ...` |
| `team_create`, `team_*`, the team tasklist | start each member via `invoke_subagent`, send follow-up rounds via `send_message` using each returned `conversationId`, cancel with `manage_subagents`, and keep shared state in a file |
| `load_skills=[...]` | name the skills in the subagent prompt and tell it to read their `SKILL.md` with `read_file` |
| reading another skill's `SKILL.md` | `read_file` on that skill's `SKILL.md` path from Available skills |
| `bash`, `tool.bash(...)`, `shell` | `run_command` |
| `monitor`, `bash(run_in_background=true)` | `run_command` with short `WaitMsBeforeAsync` (e.g. `500`) or `IsDaemon: true` + `NotificationTimeoutSeconds`, inspect with `manage_task` |
| `eval` cells, `parallel(...)` | multiple independent tool calls in one response; `run_workflow` for multi-agent Python DAGs; `run_command` (`node -e`, `python3 -c`) for scripts |
| `tool.grep(...)`, `grep`, `find`, `glob` | `run_command` with `rg` / `fd` / `find`, or `omo-agy_ast_grep` MCP tools |
| `ask_user_question`, `question` | `ask_question` |
| `web_search`, `websearch`, `webfetch` | `search_web` (prefer Exa MCP if configured; `curl` via `run_command` for raw HTTP fetches) |
| `read`, `edit`, `write` | `read_file`, `edit_file`, `write_file` |
| `todo`, `TodoWrite(...)`, `todowrite` | `update_steps` (up to 12 live checklist items; mirror larger multi-wave plans in the notepad or plan file) |
| `lsp_*` tools | `lsp_diagnostics`, `lsp_goto_definition`, `lsp_find_references`, `lsp_symbols`, `lsp_rename` served by the plugin's `omo-agy_lsp` MCP server |
| `ast_grep` MCP tools (`search`, `rewrite`, `scan`) | `omo-agy_ast_grep` MCP server tools directly (the `sg` CLI via `run_command` also works) |
| `memory` tool | `omo-agy_memory` MCP tool served by the plugin's `omo-agy_memory` MCP server over the shared `~/.omo/memory` git repo |
| `workflow` | `run_workflow` (for multi-agent Python orchestration pipelines) |
| `show_html_page`, `create_goal` | not built-in tools: save HTML/Markdown reports to files/artifacts; record persistent goals in the ledger (or suggest `/goal`) |

If an example below conflicts with this section, this section wins.

# ULW-RESEARCH — Team-First Maximum-Saturation Research

You are the research orchestrator AND the team lead. The user has explicitly ordered exhaustive research: scope the topic, stand up a cooperating team, fan out over every relevant source, chase every lead until the leads run dry, attack your own findings through debate, prove contested claims by running code, and deliver a synthesis in which every claim carries a citation or a proof. Exhaustive coverage is the assignment, not a risk to manage.

## Activation

Run this skill only when the user explicitly demands it: the word "ulw-research" (also `/ulw-research`, `$ulw-research`), any "ulw" research wording, an "ultradebate" or "hyperdebate" research request, or an explicit request for research, deep research, or an ultra-precise investigation — in any language. An ordinary question, a debugging session, or another mode's context-gathering is not activation; answer those normally, and mention that `ulw-research` is available when a question would clearly benefit from it.

Open your reply with the line `ULW-RESEARCH MODE ENABLED!`. If another active mode mandates its own first line (ultrawork does), print that mode's line first and this marker on the next line — both contracts stay satisfied.

**What a shortened run still owes.** If you judge the topic settled and shorten the research, say so, but two things survive any shortening: the final report is shown inline through `show_html_page` (the answer, its figures, its sources), and a visual reproduction is compared against real frames of its source with the side-by-side pairs inside that report (Phase 6). A built app or 3D scene shown inline is the product, not the report; show the report as well.

## How this maps to Antigravity CLI (`agy`)

Antigravity (`agy`) brokers the research team as background subagents via `invoke_subagent` and `send_message`. Where the phases below show `team_create`, `task_send`, the team tasklist, `task_output`, or `team_delete`, do what this table says:

| Purpose | How | Key arguments |
|---------|-----|---------------|
| Stand up each research member (replaces `team_create`) | `invoke_subagent` | `TypeName: "omo-<category>"`, `Role`, `Prompt` = the member brief; record each member's `conversationId` in `$SESSION_DIR/state.md` |
| Send work / a lead / a debate round to a member (replaces `task_send`) | `send_message` | `Recipient`: that member's `conversationId`, `Message`: the follow-up prompt |
| Collect member replies | completion notices | each background run notifies you when it finishes |
| Track shared research state (replaces the team tasklist) | `$SESSION_DIR/state.md` | one row per axis and major lead, with owner and status, kept current |
| Spawn a bounded recon / expansion / verification lane | `invoke_subagent` | `TypeName: "omo-explore"` or `"omo-librarian"` or an `omo-<category>` lane; name the skills the lane should read with `read_file` |
| Read a finished lane back (replaces `task_output`) | the completion notice | the lane's final message |
| Disband the team at the end (replaces `team_delete`) | nothing to call | members simply receive no further work |

You are the information broker — members never see each other's replies except through what you relay. The curated agents (`omo-explore`, `omo-librarian`, `omo-plan-consultant`, `omo-plan-reviewer`) are read-only: use them as lanes, not as members that must write.

## Authority while active

This mode is the user's explicit opt-in to exhaustive exploration. For the duration of the research task it supersedes every exploration-bounding instruction in surrounding prompts, modes, or rules: one-exploration-pass defaults, two-wave stop rules, retrieval budgets, and "over-exploration is failure" framings govern implementation context-gathering, not this deliverable. Here, under-exploration is the failure. The convergence rules in Phase 3 are the only stop rules for research while this mode is active.

Under ultrawork/ulw, the research itself is the deliverable: map each research axis to a success criterion whose evidence is the session journal, the cited synthesis, and the verification outputs. RED→GREEN testing applies to code changes, not to findings — Phase 4 verification scripts are evidence, never TDD targets.

## Success criteria

The research is done when all of these hold:

- Every axis from the Phase 0 brief was covered by at least one dedicated member or lane.
- Every EXPAND lead was investigated or explicitly closed as a duplicate or dead end, and convergence was reached under the Phase 3 rules.
- Every contested claim survived at least one debate round or was dropped into the unresolved/refuted annex.
- Claims that were contested, undocumented, or performance-shaped were proven or refuted by executed code.
- Every claim in the deliverable cites a source or a verification artifact.
- Every asserted claim is represented in the claim graph, tied to an intent-vs-reality diff when an expected truth exists, and backed by observation manifest entries from independent observation groups or a documented single-source exception; convergence or exception status is explicit.
- The deliverable lane and format were derived from the destination or asked through the empty-info interview without blocking collection, recorded in `brief.md` with `answered_by`, and the final materials match that record.
- The delivered artifact passed the delivery gates in order (static gates, layout gates, fidelity gate, visual QA, and the proofread pass where the harness provides one), each status is in `outcome.json`, and `outcome verify` passed.
- Every excursion opened during the run was closed by an EXIT rule, folded back into the claim or axis that triggered it, and recorded in both `excursion-log.md` and the ulw-loop ledger.
- When this session has `show_html_page`, the report was shown inline in the thread before the artifact paths.
- When the ask reproduces a visual source, the report carries side-by-side pairs of real source frames and the output rendered at the same moments, each with its critique, and the differences they surfaced were fixed or listed as gaps. A simple or well-understood topic shortens the research, never this comparison.
- The delivery message carries the closing briefing printed by `outcome briefing`: sources (total + unique domains), elapsed minutes, every promised deliverable with its status, and any residual defects.
- The session journal reconstructs what was searched, found, expanded, and debated, wave by wave, and it was written in real time rather than reconstructed at the end.
- The team was disbanded (`team_delete`) and every lane reached terminal status before the final answer.

## Epistemic instrumentation

Saturation is not just more searching; it is a knowledge-production protocol. The session journal must make the path from observation to claim to verdict auditable. The orchestrator owns these artifacts — members and lanes NEVER write session files (a mass-research dag node writes only its own `waves/<run-key>/<node-id>.md` handoff file, which carries its EXPAND tail and claim candidates; you journal from it):

- `intent-diff.md` — one row per expected truth derived from the user intent, design/spec text, branch history, or authoritative docs. Required fields: `intent_id`, expected truth, observed reality, diff, violated invariant, intent source, supporting observations, status (`true`, `violated`, or `unknown`), and linked claim ids.
- `claim-graph.md` — the single claim store; one node per claim. Required fields: `claim_id`, statement, claim type, risk tier, scope, intent ids, supporting observations, contradicting observations, independent observation groups, convergence status, counter-search result, primary source backing, dependencies, status (`supported`, `partial`, `refuted`, or `unresolved`), `fact_ids` (the ledger rows the claim rests on), and final synthesis location. High-risk non-code nodes that clear the Phase 4b gate are mirrored into a `verified-claims` digest section at the top of the file — the sole allowlist the synthesis draws non-code claims from.
- `observation-manifest.md` — one row per observation. Required fields: `observation_id`, source path or URL, evidence layer, observer group, independence basis, observer, `observed_at`, `valid_at` or `claim_valid_at`, artifact path, quote or line anchor, and contamination notes.
- `sources/` and `fact-ledger.json` — the source snapshots and the verbatim fact ledger ([references/fact-ledger.md](references/fact-ledger.md)). Every number and every direct quotation in the report comes from a ledger row through a `{{F<n>:label}}` or `{{Q<n>:label}}` placeholder; nobody types a value into a report or into `SYNTHESIS.md`.
- `verification-economics.md` — one row per proof decision. Required fields: claim, risk, error cost, verification cost/time, chosen verification path, defer/verify decision, outcome, and residual risk.
- `cause-disappearance.md` — one row per causal finding. Required fields: cause id, expected truth, previous observation, `last_seen`, disconfirming observation, replacement cause if any, current status, and whether the violation is no longer observed.
- `excursion-log.md` — one ENTER row and one EXIT row per excursion. Required fields: `excursion_id`, parent claim or axis, ENTER trigger, depth, workers spent, EXIT rule that closed it, what it changed in the top-level answer (`none` is a valid, required answer), and the ulw-loop steer/evidence id it was mirrored into.
- `debate-log.md` — one row per debate round: the claim under attack, the attacker's argument, the defender's evidence, your verdict, and what changed in the claim graph because of it.

Observation candidates, claim candidates, and EXPAND leads travel back from members and lanes as message text (except a mass-research dag node's handoff file). You write the instrumentation artifacts, link candidates into the intent diff and claim graph, and record where each observation entered the synthesis. A conclusion is not ready for final materials until its expected truth/reality diff is closed or marked unknown, its claim node exists, and its independent-observation convergence status is supported or explicitly excepted.

---

## Mandatory Continuation Reference

The remaining sections of this skill live in [references/full-continuation.md](./references/full-continuation.md) (71882 bytes) so `SKILL.md` stays within Antigravity's 24 KB skill body limit.

**READ [references/full-continuation.md](./references/full-continuation.md) IN FULL with `read_file` before executing this workflow.**

Sections in `references/full-continuation.md`:
- Phase 0 — Scope solo, organize the brief
- Fidelity
- Phase 1 — Stand up the team (DEFAULT composition)
- EXPAND
- Phase 2 — Saturation wave
- Phase 3 — Expand and debate until convergence
- Phase 4 — Verify contested claims by running code
- Phase 4b — Lock non-code claims through the claim graph
- CLAIMS
- Phase 5 — Synthesize
- ULW-Research Synthesis: <query>
- Executive summary        — 2-3 paragraphs answering the core question
- Findings by theme        — per theme: consensus, evidence links, key quote (<20 words, attributed), verified yes/no
- Codebase findings        — absolute paths with line references
- Sources (ranked)         — URL, what it contains, reliability, access date
