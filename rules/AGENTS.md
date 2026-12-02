# OmO for Antigravity (`omo-agy`) Rules

## Web Search & Page Retrieval (Exa-First Policy)

- For general web searches, prefer Exa's `web_search_exa` tool when an Exa MCP server is configured and available. For page content extraction, prefer Exa's `web_fetch_exa` under the same condition.
- If Exa is not configured, disconnected, requires authentication, or fails with authentication/quota/service errors, immediately fall back to `search_web` (or `curl` via `run_command` when direct raw HTTP fetch is needed) without retrying Exa repeatedly or asking the user to sign in. Never install or configure Exa just to finish an unrelated task.
- Keep specialized tools preferred for their purpose: `omo-agy_context7` for library documentation, `omo-agy_grep_app` for open-source code search, and `omo-agy_lsp` / `omo-agy_ast_grep` for local repository analysis.

## OmO Subagent Delegation (`invoke_subagent`)

- Prefer the bundled `omo-*` subagents (`omo-explore`, `omo-librarian`, `omo-plan-consultant`, `omo-plan-reviewer`, `omo-code-reviewer`, `omo-qa-executor`, `omo-gate-reviewer`, and category lanes `omo-quick`, `omo-deep-low`, `omo-deep-high`, `omo-unspecified-low`, `omo-unspecified-high`, `omo-ultrabrain`, `omo-visual-engineering`, `omo-writing`, `omo-artistry`, `omo-architect`) for parallel research, implementation, and review gates.
- `invoke_subagent` runs asynchronously; never poll in a loop. Continue an existing subagent with `send_message` using its `conversationId`.
- When running `ulw-execute`, use the exact session id (`agy:<conversationId>`) provided in `<omo-session-metadata>` inside `.omo/boulder.json` so the `Stop` continuation hook tracks progress automatically.

## Semantic & Structural Code Tools

- Prefer `omo-agy_lsp` (`lsp_goto_definition`, `lsp_find_references`, `lsp_symbols`, `lsp_diagnostics`, `lsp_rename`) for symbol navigation and diagnostics, and `omo-agy_ast_grep` (`search`, `rewrite`, `scan`) for structural AST matching and refactors.

## Shared OmO Memory Discipline

- When a `<memory>` block is injected at session start, consult it before asking the user questions already answered there. Read memory files referenced via `$MEMORY_DIR/...` using the concrete `MEMORY_DIR` path inside `<memory_metadata>` with `read_file`.
- Record durable facts, user preferences, architectural decisions, and corrections via the `omo-agy_memory` MCP tool (`command`: `create`, `str_replace`, `insert`, `delete`, `rename`, `update_description`, `apply_patch`).
- Always pass `source` (`user`, `agent`, or `inferred`) on every write. Use `source: "user"` ONLY when quoting one complete verbatim user message in `user_quote`; your own suggestions are `source: "agent"`.
