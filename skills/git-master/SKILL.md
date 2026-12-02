---
name: git-master
description: "MUST USE for ANY git operations: atomic commits, rebase/squash/fixup, and history search (blame, bisect, log -S, reflog). Load it before running git yourself, or pass load_skills=['git-master'] to the task that commits. Triggers: 'commit', 'rebase', 'squash', 'who wrote', 'when was X added', 'find the commit that'."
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

# Git Master

Use this skill when the user asks you to operate on Git history or answer a Git-history question. Be exact, conservative, and evidence-led. Read the repository state before you infer anything.

## Mode Gate

Classify the request first:

- `COMMIT`: stage and commit local changes.
- `REBASE`: rebase, squash, fixup, autosquash, reorder, split, or otherwise rewrite branch history.
- `HISTORY`: answer when, where, who, why, or which commit changed something.
- `STATUS`: inspect branch, diff, or working-tree state without changing it.

Do not commit, rebase, push, force-push, reset, stash-pop, or delete anything unless the user explicitly asked for that operation. If the request is only investigative, report findings and stop.

## Ground Truth

Gather independent facts in parallel when the tools allow it:

```bash
git status --short
git diff --stat
git diff --staged --stat
git branch --show-current
git log -30 --oneline
git log -30 --pretty=format:%s
git rev-parse --abbrev-ref @{upstream}
git merge-base HEAD origin/main
git merge-base HEAD origin/master
```

Missing upstream or missing `main`/`master` is normal. Fall back to the best available branch or report the missing fact. Never treat a failed lookup as proof.

## PR Body Evidence Attachments

When a PR body needs screenshots or terminal PNGs, use the repo reference at `docs/reference/github-attachment-upload.md`. The allowed hosting path is GitHub user attachments from the authenticated web attachment flow; never commit temporary images, never use GitHub Releases for PR evidence, and never use external image hosts. Do not log browser cookies, CSRF tokens, S3 form fields, or upload headers.

## Commit Mode

Commit only the user's requested changes. Preserve unrelated dirty work.

1. Detect message style from recent history. Use the dominant local pattern, language, and casing. Do not default to Conventional Commits unless the repo uses them.
2. Inspect the full diff, not only filenames. Separate unrelated user edits from the requested commit.
3. Build atomic groups by behavior, module, and revertability. Keep implementation and its direct tests together.
4. Prefer multiple commits for unrelated concerns. A single commit is acceptable only when the changed files form one indivisible behavior or the user explicitly asks for one commit.
5. Stage by path or hunk so each commit contains only its atomic group.
6. Before each commit, verify `git diff --staged --stat` and enough staged diff to prove the group is right.
7. Commit with the detected style. After each commit, verify `git log -1 --oneline`.

Grouping rules:

- Split different features, modules, generated artifacts, config, docs, and test-only changes unless they are inseparable.
- Keep generated files with the source change that produced them when omitting them would leave the repo inconsistent.
- Never hide failing or unrelated changes inside a broad commit.

Final report: list commit hashes, messages, and any remaining uncommitted files.

## Rebase Mode

History rewriting is a shared-impact operation.

- Never rebase or rewrite `main`, `master`, `dev`, release branches, or a protected branch unless the user explicitly named that exact operation.
- If commits may already be pushed, ask before force-pushing. Use `--force-with-lease`, never plain `--force`.
- If the worktree is dirty, preserve it intentionally before rebasing. Do not stash-pop over conflicts without checking what changed.
- For fixups, prefer `git commit --fixup=<hash>` followed by `GIT_SEQUENCE_EDITOR=: git rebase -i --autosquash <base>`.
- For conflicts, read the conflicting files and resolve by intent. Do not choose ours/theirs blindly.
- If a rebase goes wrong, use `git rebase --abort` first. Use reflog only after explaining the recovery path.

After rewriting, run the relevant tests or at least the project's cheapest smoke check, then show the new branch log from base to HEAD.

## History Mode

Choose the Git tool by the question:

- `git log -S "text"`: when the count of an exact string changed.
- `git log -G "regex"`: when diffs touched lines matching a pattern.
- `git blame -L start,end -- file`: who last changed specific lines.
- `git log --follow -- file`: history across renames for one file.
- `git show <hash>`: inspect the commit that appears relevant.
- `git bisect`: find the first bad commit when there is a deterministic pass/fail command and known good/bad bounds.
- `git reflog`: recover or explain recent local history movement.

Always cite the exact command evidence in the answer: commit hash, subject, file path, and line or diff context when relevant. If the evidence is ambiguous, say what remains unproven.

## Safety Checks

Before any write to Git history:

- Current branch is known.
- Dirty work is accounted for.
- Upstream/pushed status is known or explicitly unknown.
- The operation matches the user's request.
- Recovery path is known (`rebase --abort`, reflog hash, or untouched worktree).

Before finishing:

- Run the most relevant verification available for the changed behavior or history operation.
- Report commands that passed and any command you could not run.
- Leave the worktree state explicit.
