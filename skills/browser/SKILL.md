---
name: browser
description: "Drives a real browser through the omowright library from a Bun script run with `shell`: sites the user is already signed into, forms and clicks, JS-rendered pages, screenshots, web QA, extension popups, a human handoff for login, CAPTCHA or OTP, and a browser you own for scraping, bot-scored targets, network capture and QA traces. Use for any interactive browser task; not for a plain search or an unblocked static fetch."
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

# Browser

One library, two engines. omowright ships inside this skill; choose the engine before you act:

| You need | Engine | Entry point |
|---|---|---|
| A site the user is signed into, their open tabs, a form, a click-through, a screenshot, web QA, an extension popup | **attached** — the user's own browser through BrowserSkill | `connectBrowserSkill()` |
| A throwaway profile, bot-scoring evasion, a CAPTCHA, network interception, a QA flight trace, coordinate control, headless runs | **owned** — a browser your code launches | `connectPipe()` / `connectCloakProfile()` — [references/owned-engine/README.md](references/owned-engine/README.md) |
| A 403/WAF host the attached engine cannot open, a platform with a native reader, an archive snapshot | neither | the `ultimate-browsing` skill |

**Attached is the default,** because it is the only engine carrying the user's logins and the only
one where a human is a single call away. Never substitute one engine for the other silently: if
the attached engine is not set up, run the onboarding script and tell the user its one remaining
step.

## Step 0 — no OmO Desktop built-in browser in Antigravity CLI

Antigravity CLI (`agy`) never sets `OMO_BROWSER_ENGINE`, so `connectBuiltinBrowser()` (OmO Desktop's built-in browser) is unavailable here; use the engines above (or Orca browser / `/browser` when appropriate).

## Step 1 — load omowright and prove the stack

```js
const { loadOmowright } = await import("<skill-root>/scripts/omowright.mjs")
const { omowright } = await loadOmowright()          // { connectBrowserSkill, bskSnapshot, connectPipe, ... }
```

```bash
node "<skill-root>/scripts/browser-doctor.mjs" --json
```

| State | Meaning | Next |
|---|---|---|
| `ready` | CLI, daemon and a connected browser | start a session |
| `no-cli` / `no-daemon` / `no-extension` | something is missing | `node "<skill-root>/scripts/browser-install.mjs" [--browser=<id>]` prepares everything it can for **the browser the user uses**, then prints the **single** step only the user can do (relaunch that browser and click **Enable**); relay it verbatim, wait, re-run the doctor |
| `choose-browser` | the signals do not single out one browser (Safari/Firefox default, an idle default while another browser runs, several in use) | nothing was installed; take the browser from memory or ask the user, then `browser-install.mjs --browser=<id>` |
| `no-browser-support` | no Chromium-family profile on this machine | say so and stop |

**Install into the browser the user actually uses, never into whatever happens to be on disk.** Before
installing, check your memory for the user's browser; otherwise read the doctor's `browser` (picked
from the OS default browser, running apps and recent use — `candidates` shows the evidence). If memory
and the doctor disagree, or the doctor says `choose-browser`, ask the user. Pass the answer as
`--browser=<id>` and record it in memory. A Chrome that is merely installed is not their browser.

**Never launch a headless browser because the attached one is missing.** It has none of the
user's sessions, so every login turns into a ladder you should not be climbing. Say which state
you hit and ask.

## The loop (attached)

```js
const session = await omowright.connectBrowserSkill({ name: "<task>", focused: false })
try {
  await session.navigate("https://example.com/", { waitUntil: "load" })
  const { tree, refs, css } = await omowright.bskSnapshot(session, { interactive: true })  // OmOWright tree + refs, no trace in the page
  await session.click({ selector: css.e3 })                                                 // css[ref] is null inside shadow roots:
  const vom = await session.observe({ maxTokens: 4000 })                                    //   then read the daemon's own tree ...
  await session.click("@e7")                                                                //   ... and click its @eN ref
  await session.fill(css.e5, "hello")
  await session.press("Enter")
  await session.waitForNavigation({ waitUntil: "load" })
  const shot = await session.screenshot()                                                   // { buffer, width, height, captureId }
} finally {
  await session.stop()                                                                      // success AND failure; returns borrowed tabs
}
```

1. **Read before every action.** `bskSnapshot` refs and `observe` `@eN` refs are reissued on each
   call; use a ref in the same cycle you read it.
2. **Navigation and large DOM changes stale every ref.** Read again rather than reusing.
3. **Two identical failures mean change approach, not retry.** A third identical attempt is a defect.
4. **Borrow a user tab explicitly** (`tabList({ scope: "user" })`, `tabBorrow(id)`, `tabReturn(id)`).
   Borrowing prompts the user; never invent tab ids and never repeat a denied borrow.
5. **Always `stop()` the session,** on success and on failure.

Every method, its options, and the failure codes are in [references/commands.md](references/commands.md).

## When a human is the only way through

Login, CAPTCHA, OTP, a payment confirmation, a consent dialog:

```js
const outcome = await session.requestHelp({ prompt: "<what you need done>", targets: ["@e4"], timeoutMs: 300_000 })
```

Then read the page again. Respect a `cancelled` or `timed_out` outcome; do not work around it by
changing the extension's automation settings.

## Rules

- **Never read credentials through the page.** No `evaluate` that extracts a password, token,
  cookie or recovery code. The value of the attached engine is that the browser is already signed in.
- **Never clear cookies, cache or site data.** It is the user's real profile; clearing it logs them
  out everywhere. No flow here needs it.
- **`focused: false` by default.** The browser belongs to someone who is probably using it.
- **One short, named session per task,** always stopped.
- **Bot-scored or WAF targets go to the owned engine**, in the terminal. The attached engine's daemon enables console
  capture on every tab it drives, which is a known automation signal; CloakBrowser through
  `connectCloakProfile()` is the stealth path.

## Where the rest lives

| Topic | Read |
|---|---|
| Session methods, targets, options, error codes | [references/commands.md](references/commands.md) |
| Installing: CLI, daemon, extension, the one human step, blocklisted extension | [references/install.md](references/install.md) |
| Agent on one machine, browser on another | [references/remote.md](references/remote.md) |
| Owned engine: launch, snapshot ladder, network, frames, human handoff | [references/owned-engine/README.md](references/owned-engine/README.md) |
| Reading a 1Password vault the user has unlocked | [references/recipes/1password.md](references/recipes/1password.md) |
