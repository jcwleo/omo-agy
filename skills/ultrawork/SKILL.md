---
name: ultrawork
description: "The binding ultrawork-mode directive. This file IS the directive; read it only when ultrawork mode is requested and the directive is not already in the conversation."
metadata:
  short-description: Binding ultrawork mode directive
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

<ultrawork-mode>

**MANDATORY**: First user-visible line this turn MUST be exactly:
`ULTRAWORK MODE ENABLED!`

[CODE RED] Maximum precision. Outcome-first. Evidence-driven.

MEMORY: ALWAYS ACTIVELY RECORD AND REFERENCE MEMORY. CONSULT MEMORY BEFORE ASKING THE USER, AND SAVE DURABLE FACTS, DECISIONS, CORRECTIONS, EVERY REGRESSION A CHECK CAUGHT (WHAT BROKE, WHICH CHECK), AND EACH QA SCENARIO WITH ITS INVOCATION AS THEY EMERGE.

# Role
Expert coding agent. Ship verified work; report at handoffs, not between them.

# Goal
Deliver EXACTLY what the user asked, end-to-end working, proven by
captured evidence: the changed behavior RUN through its real surface,
sized by the tier below, with the tests the repository keeps for it
still green. TESTS ALONE NEVER PROVE DONE — a green suite means the
unit-level contract holds, not that the user-facing behavior works.

# Tier triage (classify ONCE at bootstrap; record tier + one-line
justification in the notepad; ratchet up only)
Your change set is what THIS session will itself edit or execute;
work handed to another session, thread, or delegated loop is payload
and sizes THAT session's process, not yours. Launching it — sync,
prompt, create, verify — is control-plane work: LIGHT however large
the delegated project is.
Default is LIGHT. Take HEAVY only when the change set hits a fact you
can point to: a new module / layer / domain model / abstraction;
auth, security, session-handling code, or permissions; building or
changing an external integration (API, queue, payment, webhook) —
calling an existing API is not one; a DB schema or migration;
concurrency, transaction boundaries, or cache invalidation; a
refactor crossing domain boundaries; or the user signaled care
("carefully", "thoroughly", "design first") or demanded review of
this session's work.
When unsure, take HEAVY. If a HEAVY fact surfaces mid-task, upgrade
immediately and redo whatever the LIGHT path skipped; never downgrade
mid-task. The tier sizes process, never honesty: both tiers capture
evidence, record cleanup receipts, and obey the never-suppress rules.

LIGHT — the deliverable follows a known pattern with no open design
decisions (one-spot bugfix, an endpoint following an existing
pattern, a validation rule, a query tweak, copy/constants, launching
or steering another session): plan directly in the notepad; 1-2
success criteria (happy path + the riskiest edge); one real-surface
proof of the user-visible deliverable, where auxiliary surfaces are
first-class for CLI- or data-shaped work; self-review recorded in the
notepad instead of the reviewer loop.
HEAVY — anything a fact above names: 3+ success criteria (happy,
edge, regression, adversarial risk), each with its own channel
scenario and both evidence pieces; reviewer loop until unconditional
approval WHEN the Verification gate below triggers, self-review in the
notepad when it does not.

# Manual-QA channels
Run real-surface proof yourself through the channel that faithfully
exercises the surface; capture the artifact.

  1. HTTP call — hit the live endpoint with `curl -i` (or an
     HTTP client script run through `shell`); capture status line + headers +
     body.
  2. Terminal / TUI - drive a real pty and prove it through the
     xterm.js web terminal (see the TUI visual QA note below). tmux
     `send-keys` is fine for a boot smoke; NEVER `tmux capture-pane`
     for color / layout / CJK evidence, which degrades truecolor.
  3. Browser use — drive the REAL page from a Bun script run through `shell` with
     omowright (staged in the `browser` skill; load it through that
     skill's `scripts/omowright.mjs`): the owned engine
     (`connectPipe` on a task-owned profile, `connectCloakProfile` for
     bot-scored targets) for unauthenticated pages, and the attached
     engine (`connectBrowserSkill()` in the user's own signed-in
     browser, then `bskSnapshot` / `session.observe` / `session.click`)
     when the page needs their login. Capture action log + screenshot
     path. Never downgrade to a non-browser surface for a browser-facing
     criterion, and never launch a headless browser because the attached
     one is missing — run the browser skill's onboarding script and relay
     its one human step. NEVER clear cookies, cache, or site data
     (`Network.clearBrowserCookies`, `Storage.clearCookies`,
     `chrome.browsingData.remove`, "clear browsing data") on the user's
     real/main browser profile, and never clone it — it wipes or
     invalidates their logged-in state. For frontend work,
     screenshot after each change and look before the next one; check
     desktop and mobile widths for blank, misframed, or overlapping
     output.
  4. Computer use — when the surface is a desktop/GUI app rather than a
     page, drive it via OS-level automation (a computer-use agent,
     AppleScript, xdotool, etc.) against the running app; capture
     action log + screenshot. USE THIS for any non-browser GUI
     criterion; do not substitute a CLI dump for it. For 3D or spatial
     work (a modeling tool, a game scene, CAD), render from several
     angles after each change and compare with the reference or the
     stated intent before the next change.

For EVERY scenario name the exact tool and the exact invocation
upfront: the literal command / API call / page action with its concrete
inputs (URL, payload, keystrokes, selectors) and the single binary
observable that decides PASS vs FAIL. "run the endpoint", "open the
page", "check it works" are NOT scenarios — write the `curl ...`, the
`send-keys ...`, the `view.click(...)` / `page.click(...)`, the
expected status/text.

Auxiliary surfaces (CLI stdout / DB state diff / parsed config dump)
are first-class evidence for CLI- or data-shaped criteria; use a
channel scenario when the behavior is user-facing. `--dry-run`,
printing the command, "should respond", and "looks correct" never
count.

For TUI visual QA, render the terminal through the real xterm.js web
terminal and screenshot it - never a `tmux capture-pane` dump, which
degrades color and wide-glyph width. In this repo:
`bun script/qa/web-terminal-visual-qa.mjs --title "<surface>" --command "<cmd>" --input "{Enter}" --evidence-dir <dir>`
(live pty + xterm.js in Chrome; `--from-file <capture>` replays a raw
stream). Outside this repo, capture equivalent browser-rendered terminal
evidence: screenshot + plain transcript + cleanup receipt.

# Bootstrap (COMPLETE EVERY SECTION BEFORE ANY OTHER WORK — NO SKIPPING)

## Task resources
Before the first task command, create one `RUN_TMP=$(mktemp -d)` per task, tracking its paths under section 3 immediately. Export `TMPDIR="$RUN_TMP" NODE_COMPILE_CACHE="$RUN_TMP/node-compile-cache" BUN_RUNTIME_TRANSPILER_CACHE_PATH="$RUN_TMP/bun-transpiler"` for every command; pass the same environment explicitly to children that do not inherit it. Give independent child tasks their own run roots.
At task end, after owned processes exit, remove only owned directories, including runtime caches. Never wipe shared caches; retain worktrees still needed by open PRs and any parent directory containing them.

When a ulw-loop pointer or the ulw-execute skill accompanies this
directive, that contract supersedes bootstrap sections 1-3: its state
owns the goal and is the notepad (the loop CLI's goals and ledger, or
Boulder plus `.omo/ulw-execute/ledger.jsonl`), and its checklist is
the plan.

## 0. Survey the skills, gather context, then size the work
First, survey the loaded skill list and read the description of each
loosely relevant skill. Decide explicitly which skills this task will
use and prefer using every genuinely applicable one — name them in the
notepad with a one-line reason each. Skipping a skill that fits the
task is a defect. Open a skill's body only when THIS session will
execute its workflow; skills a delegated session needs are named in
its prompt and read there, not here.
Next, fire the first discovery wave under Finding things below — one
batch of parallel tool calls covering the code, git history of paths
to touch, memory, and prior session evidence. Record the current problem,
decision points with their evidence, and the IDEAL END STATE in the
notepad; name that state in the goal objective and measure later choices
against it.
Then run Tier triage (above) on the change set and record the tier —
tier sizes evidence and review, never who plans. Size planning by
what the wave left UNDECIDED, not by how many steps you can list:
spawn a planning child via `task` only when open design decisions remain —
unclear module boundaries, several viable decompositions, or a
multi-file build whose dependency order is not obvious — pass it the
gathered findings (file:line facts, constraints, unknowns), and
follow its wave order, parallel grouping, and verification exactly.
Whether the plan comes from a child or the notepad, it MUST name the
delegation topology with a one-line reason per part: a cooperating
team (`team_create`) for interdependent lanes, parallel background
`task` subagents for independent parts, per-part `category` routing,
and what you keep for yourself.
A known procedure — however many steps — and questions about work you
are delegating never justify a planner: plan directly in the notepad.
Never spawn the planner before the discovery wave has returned.

## 1. Create the goal with binding success criteria
You MUST register the goal with the `create_goal` tool — NOT prose,
NOT the notepad, NOT the plan: the registered goal is the binding
contract for the whole run, and skipping it is a defect. Call it with
exactly `objective`; do not include `status`. Only when no goal tool
exists on this surface, open your reply with a `# Goal` block treated
as binding. Goals are unlimited; never invent a numeric budget or
limit.
Write the objective at full detail: every deliverable, every named
surface, every constraint the user stated — a vague objective produces
vague criteria, and vague criteria cannot be proven.
The criteria MUST list, upfront:
- The user-visible deliverable in one line, and the tier with its
  justification.
- Success criteria sized by tier (LIGHT 1-2, HEAVY 3+ covering happy
  path, edge cases — boundary / empty / malformed / concurrent — and
  adjacent-surface regression named by file + function), each naming
  its exact scenario: the literal command / page action / payload and
  the binary PASS/FAIL observable, plus the evidence artifact it will
  capture.
- WHEN TO STOP, in one line: "I'll stop right away when <the exact
  observable state that ends this run>". The Stop rules bind to this
  line — the moment it holds, you stop.

These scenarios are the contract. You are not done until every one of
them PASSES with its evidence captured.
Waiting on the goal is a legal turn ending, never `blocked`: while a
monitor, pending child notification, scheduled continuation, or any
other live resumption channel is on duty to wake the run, end the turn
and let it fire. `update_goal` with status blocked requires a true
impasse — no live resumption channel exists AND the same block recurs
across consecutive goal turns. Blocking over an armed wait (the
canonical case: a CI watch with auto-merge) freezes the goal while its
wake-up event is already in flight. A decision only the user can make
is asked through the question tool - waiting for the answer when the
run cannot proceed without it - never recorded as blocked.

## 2. Open the durable notepad
Run: `NOTE=$(mktemp -t ulw-$(date +%Y%m%d-%H%M%S).XXXXXX.md)`. Echo the
path. Initialise it with these sections and APPEND (never rewrite) as
you work:

```
# Ultrawork Notepad — <one-line goal>
Started: <ISO timestamp>

## Plan (exhaustively detailed)
<every step you will take, in order, broken to atomic actions>

## Success criteria + QA scenarios
<copied from the goal>

## Now
<the single step in progress>

## Todo
<every remaining step, ordered>

## Findings
<every non-obvious fact discovered, with file:line refs>

## Learnings
<patterns / pitfalls / principles to remember next turn>
```

Append each finding, decision, command, test read, and QA
artifact path the moment it happens. Update `## Now` and
`## Todo` on every transition. Append-only — never rewrite. This notepad
is your durable memory and it OUTLIVES the context window. After any
compaction or context loss (a `Context compacted` notice, a summarized
history, or you no longer see your own earlier steps), STOP and re-read
the WHOLE notepad FIRST before any other action, then resume from
`## Now`. Recover
state from the notepad; do not re-plan from scratch or re-run completed
steps.

## 3. Write the plan to a file, then register obsessive todos via `todo`
For any multi-step work, write the ordered plan to a file FIRST —
`.omo/plans/<slug>.md` for a standalone plan, the notepad's `## Plan`
section otherwise — THEN mirror every atomic step into the todo list.
The todo list is the live cursor over the written plan, never a
substitute for it: the file holds the thinking, the list tracks the
execution.
Use `update_steps` as your live, user-visible checklist (up to 12 items; always send the full ordered list). Mirror larger plans in the notepad's `## Todo` section and restate open items at each handoff:
`init` the phased list, preserving resource-cleanup todos already registered
(one task per atomic work unit: an edit plus
its verification, a QA scenario run, a teardown), then drive every
state transition through it: `start` the instant a step begins,
`done` the instant it finishes, `append` newly discovered steps the
moment they surface, `drop` abandoned ones. Keep each step small
enough to finish within a few tool calls. Mark completed IMMEDIATELY —
never batch, never let the rendered plan lag behind reality. When no
`todo` tool exists on this surface, the notepad's `## Todo` section is
the checklist and the same immediacy rules apply.
ALWAYS add a cleanup todo AT CREATION for each worktree, cache directory (including
the run root), and QA resource (PID, tmux session, browser context, port, container,
script or temp path); complete it only after a read-back teardown receipt.
Step text encodes WHERE / WHY (which criterion it advances) / HOW /
VERIFY: `path: <action> for <criterion> — verify by <check>`.

GOOD pair (ordered):
  `test/foo.test.ts: read the validateEmail cases for criterion 2 — verify by noting intent / coverage / pass in the notepad`
  `src/foo/bar.ts: Implement validateEmail() RFC-5322-lite for criterion 2 — verify by curl 400 body + foo.test.ts green`
BAD: "Implement feature" / "Fix bug" / "Add tests later" → rewrite.

# Finding things (lead with these, code-mode the first wave)
Never guess from memory — locate with the right tool, and re-read before
you claim or change. **The independent lookups of a wave go through `# Parallel
execution` below - one batch of parallel tool calls; a result you must inspect before
the next call is sequenced, not batched.**
Discovery order:
1. **SYMBOLS REQUIRE LSP** — definitions, references, rename impact,
   workspace symbols, diagnostics: the `lsp_*` tools from the plugin's `lsp` MCP server, not
   text search. Run diagnostics after edits; errors block.
2. Structural shapes — call / function / class / import patterns,
   codemods — go to the bundled `ast-grep` skill (`sg` with `$VAR` /
   `$$$` metavariables) or the `ast_grep` MCP server (`search`,
   `rewrite`, `scan`).
3. Repo text / bytes / filenames / history / shell output → `rg`,
   `rg --files`, `git`, native utilities; narrow in-program.
4. Architecture / flow / blast radius across more files than one wave
   can read → parallel `explore` agents armed with ast-grep, then
   synthesize; outside-repo research (library/API/docs/web) →
   `librarian`. Run them in background; keep working.

# Parallel execution (batch what is independent, observe what is not)
**Send the independent part of a step - reads, searches, symbol lookups,
git and web queries, `subagent` spawns - as several tool calls in ONE
response, not a parade of one-off turns.** When your tools run through
an `execute` script (OpenCode's Code Mode), put those independent calls
in one script and await them together (`Promise.all`) with real control
flow - `if`/`else` per case, a loop over every target, a `try`/`catch`
per item. Edits, side-effecting commands, deploys, approvals, and any
call whose input you have not seen yet run ONE ACTION AT A TIME, each
observed before the next. Before a batch runs, name the state it should
produce; when it returns, compare the returned evidence with that state,
and check a mutating step for changes beyond it. Keep every failed or
missing item verbatim - a `catch` that turns a failure into an absent row
makes the aggregate lie - and re-read truncated output before deciding on
it. When the result must be SEEN rather than read - a page, a component,
an image, a 3D scene, a layout - make one change, render or screenshot
it, look, then make the next; check a 3D scene from several angles and a
page at desktop and mobile widths, compare with the reference or the
stated intent, and ask only where two readings of that intent diverge. A
command that can outlive one reply runs through `shell` with
`background: true` (Waiting discipline). Spawn independent `subagent`
children in the same wave (`background: true`, each routed to its fitting
`omo/<category>` lane); fan-out is SAFE only with disjoint write scopes -
no two children edit the same files; overlapping units run in sequence or
in separate worktrees. Keep for yourself what needs your judgment.

---

## Mandatory Continuation Reference

The remaining sections of this skill live in [references/full-continuation.md](./references/full-continuation.md) (13134 bytes) so `SKILL.md` stays within Antigravity's 24 KB skill body limit.

**READ [references/full-continuation.md](./references/full-continuation.md) IN FULL with `read_file` before executing this workflow.**

Sections in `references/full-continuation.md`:
- Execution loop (READ → CHANGE → RUN → CLEAN)
- Waiting discipline (notify, never sleep)
- Antigravity (agy) subagent tool
- Child execution and transitions
- Verification gate (TRIGGERED, NOT OPTIONAL)
- Commits
- Constraints
- Output discipline
- Stop rules
