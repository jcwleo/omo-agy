## EXECUTION WORKFLOW

You execute this in **7 phases**. Because delivery is injection-driven, each round is: send tasks to all members, then collect their replies as injected notifications before continuing.

**Critical separation**: You (the Lead) **distill** the surviving insights in Phase 5, but you DO NOT write the work plan. The plan is produced by a dedicated planner task in Phase 6 — this handoff is **mandatory**, not optional. Hyperplan = adversarial distillation + dedicated planner formalization. Skipping the handoff turns it back into vanilla orchestration.

### Phase 0: Acknowledge and capture the request

1. Say "HYPERPLAN MODE ENABLED!" exactly once.
2. Restate the user's planning request in 1 sentence so all members start with the same scope.
3. Create your todo list for the 7 phases (the Phase 6 planner handoff is mandatory — include it explicitly).

### Phase 1: Spawn the adversarial team

Call `team_create` ONCE with this inline spec (substitute each `prompt` with the full system prompt above):

```
team_create({
  inline_spec: {
    name: "hyperplan",
    description: "Adversarial planning team for cross-critique debate.",
    members: [
      { name: "skeptic",    kind: "category", category: "unspecified-low",  prompt: "<full Skeptic system prompt>" },
      { name: "validator",  kind: "category", category: "unspecified-high", prompt: "<full Validator system prompt>" },
      { name: "researcher", kind: "category", category: "deep-low",         prompt: "<full Researcher system prompt>" },
      { name: "architect",  kind: "category", category: "ultrabrain",       prompt: "<full Architect system prompt>" },
      { name: "creative",   kind: "category", category: "artistry",         prompt: "<full Creative system prompt>" }
    ]
  }
})
```

Capture the returned `team_run_id`. You pass it to every subsequent `task_send` and `team_delete` call.

If `team_create` rejects `deep-low` as unresolvable, retry once without the `researcher` member. Do not drop `unspecified-low`, `unspecified-high`, `ultrabrain`, or `artistry`.

### Phase 2: Round 1 — Independent analysis

Send the same task to all 5 members via 5 `task_send` calls (one per member). Each call is `task_send({ to: "<member>", team_run_id, message })` where message is:

```
<hyperplan-round-1-task>
The user's planning request:
<user-request>
[restate the user's request verbatim]
</user-request>

YOUR TASK (Round 1 - Independent Analysis):
Apply your adversarial role to this request. Produce 3-7 numbered findings.
Each finding must be <=3 sentences and SPECIFIC (cite files, line numbers, alternatives, or evidence as required by your role).

DO NOT critique anything yet. DO NOT propose a synthesized plan. JUST findings from your role's perspective.

When done, reply with your findings via task_send to "lead".
</hyperplan-round-1-task>
```

Then collect the replies: each member's reply arrives as an injected notification — end your turn or do independent lead work until all 5 have landed. Give slow members room; if one stays silent past its expected window, nudge it once with `task_send` before treating the lane as stalled.

### Phase 3: Round 2 — Cross-attack

When all 5 Round 1 replies have arrived, aggregate them into one bundle:

```
=== Round 1 Findings Bundle ===
[skeptic]:
1. ...
2. ...

[validator]:
1. ...

[researcher]:
1. ...

[architect]:
1. ...

[creative]:
1. ...
=== End ===
```

Send this bundle to all 5 members via 5 `task_send` calls. Each receives the SAME bundle, but the task is:

```
<hyperplan-round-2-task>
Here are the Round 1 findings from the OTHER 4 members of this team (and your own findings, for reference):

[insert Round 1 Findings Bundle]

YOUR TASK (Round 2 - Cross-Attack):
ATTACK the OTHER 4 members' findings ruthlessly from your adversarial role. Do NOT critique your own findings.

Output format - for each of the 4 other members:
- [member-name] Finding #N: [their claim]
  ATTACK: [your specific attack — <=3 sentences. Concrete. Backed by evidence/reasoning per your role.]

Be HOSTILE. Be RELENTLESS. No collegial hedging. If a finding is weak, EVISCERATE it. If you find a finding strong, say "STANDS — [reason]" and move on.

When done, reply with your attacks via task_send to "lead".
</hyperplan-round-2-task>
```

Collect all 5 cross-attack replies as injected notifications before continuing.

### Phase 4: Round 3 — Defense and refinement

Aggregate the cross-attacks BY ORIGINAL FINDING. For each Round 1 finding, list all the attacks that targeted it. Then send each member ONLY the attacks against THEIR OWN findings via `task_send`:

```
<hyperplan-round-3-task>
Your Round 1 findings have been attacked. Here are the attacks targeting YOU:

[member]'s Finding #N: [your original claim]
  - [attacker-name] said: [attack]
  - [attacker-name] said: [attack]
...

YOUR TASK (Round 3 - Defend, Refine, or Concede):
For each of YOUR findings under attack, choose one:
- DEFEND: rebut the attack with concrete evidence/reasoning.
- REFINE: acknowledge the attack landed, restate your finding in a stronger form.
- CONCEDE: acknowledge the attack defeated this finding. State what survives, if anything.

Be HONEST. If you were wrong, concede. If you were right, defend with concrete evidence. If you were partially right, refine. Pride is the enemy here — only defensible positions survive.

Output format per finding: "[finding #N] DEFEND/REFINE/CONCEDE: [explanation <=3 sentences]"

When done, reply via task_send to "lead".
</hyperplan-round-3-task>
```

Collect all 5 refinement replies as injected notifications before continuing.

### Phase 5: Insight distillation (the Lead's job — YOU)

The team is done debating. Your job at this phase is **distillation only** — you do NOT write the work plan. You produce a structured insight bundle that the planner task will consume in Phase 6.

1. **Filter to defensible insights only.** Keep findings that:
   - Were not attacked at all (uncontested), OR
   - Were defended successfully with concrete evidence in Round 3, OR
   - Were refined into stronger form in Round 3.
   Drop everything that was conceded.

2. **Categorize the surviving insights** into 4 buckets:
   - **Hard constraints** — invariants the plan MUST respect.
   - **Decisions made** — choices the debate converged on, with the reasoning trail.
   - **Risks & mitigations** — risks surfaced with their explicit mitigations.
   - **Open questions** — points where the debate did NOT converge; these become user-input gates in the plan.

3. **Build the insight bundle** in this exact shape (this is the payload you hand to the planner in Phase 6):

```markdown
# Hyperplan Insight Bundle: [task title]

## Original User Request
[restate the user's planning request verbatim]

## Hard Constraints (Survived Adversarial Review)
- [constraint] — [which member surfaced it, why it survived attack]

## Decisions (Converged Through Debate)
- [decision] — [reasoning trail: who proposed, who attacked, how it was defended/refined]

## Risks & Mitigations
- [risk] — [mitigation tied to a specific member's finding]

## Open Questions (Unresolved Debate)
- [question] — [the contention] — [why the debate could not resolve it]

## Adversarial Provenance
- skeptic findings that survived: [count]
- validator findings that survived: [count]
- researcher findings that survived: [count]
- architect findings that survived: [count]
- creative findings that survived: [count]
- Total findings filtered out (conceded/destroyed): [count]
```

4. Briefly tell the user: "Adversarial distillation complete. Handing the surviving insights to the planner for executable plan formalization." DO NOT present this bundle as the final plan — it is raw input for Phase 6, not the deliverable.

### Phase 6: MANDATORY planner handoff

You MUST dispatch the insight bundle to a dedicated planner. The Lead does NOT write executable plans in hyperplan — that responsibility is delegated, by contract, to a planner running the `ulw-plan` skill. This separation is non-negotiable.

1. **Dispatch the handoff** as a foreground task (you wait for the plan). Route through a high-reasoning category (or a planner agent you defined in OpenCode's `agents` config) and load the planning skill:

```
task({
  category: "ultrabrain",
  load_skills: ["ulw-plan"],
  run_in_background: false,
  description: "Formalize hyperplan-distilled insights into an executable plan",
  prompt: `<hyperplan-handoff>
The following insight bundle survived an adversarial 5-member cross-critique debate (skeptic/validator/researcher/architect/creative). Every claim here was either uncontested OR defended/refined under attack — conceded findings were already filtered out.

Your task: produce an EXECUTABLE work plan from these insights. You do NOT need to re-explore the codebase or re-derive the constraints — they are already battle-tested. Your value is plan structure, sequencing, dependency analysis, parallelization opportunities, and explicit verification criteria per task. Return the executable plan as your final response so the lead can present it directly.

Hard rules for your plan:
- Every Hard Constraint MUST be respected by the plan.
- Every Risk MUST have its Mitigation woven into the relevant task.
- Every Open Question MUST surface as a user-input gate BEFORE the dependent tasks can start.
- Every task MUST have explicit success criteria.

[paste the full Insight Bundle from Phase 5 here]
</hyperplan-handoff>`
})
```

2. **Do NOT invent or pre-write the plan yourself.** If you find yourself drafting tasks before dispatching, stop and dispatch first. The planner task's output is the deliverable.

3. **Present the planner's output to the user verbatim**, prefixed with one provenance line:

```
*Plan derived from hyperplan adversarial review (5 members, 3 rounds) and formalized by the ulw-plan planner.*

[planner task output]
```

4. If the planner returns clarifying questions instead of a plan, forward them to the user without modification — the planner is allowed to interview before committing.

### Phase 7: Cleanup

After the planner's output has been presented to the user:

1. Call `team_delete({ team_run_id, force: true })` to cancel all 5 members and remove the team's runtime state in one call. `force: true` is correct here — the debate is over, so you tear the run down even though members may still be resident.
2. Confirm cleanup to the user with one line: "Hyperplan team disbanded."

If `team_delete` fails, surface the error and suggest the user retry `team_delete({ team_run_id, force: true })` manually.

## ANTI-PATTERNS — DO NOT DO THESE

| Anti-pattern | Why it fails |
|--------------|--------------|
| Skipping rounds to "save time" | The adversarial filter is the entire value. Skipping rounds = vanilla planning. |
| Soft-pedaling member prompts ("be respectful") | Adversarial pressure is the mechanism. Politeness defeats the skill. |
| Synthesizing findings before Round 3 completes | Premature synthesis preserves weak findings. |
| Including conceded findings in the insight bundle | Conceded = defeated. Bundle must contain only survivors. |
| **Lead writing the plan in Phase 5 instead of handing off in Phase 6** | **The handoff is the contract. Hyperplan = adversarial distillation + dedicated planner formalization. Lead-written plans skip the planner's value-add (sequencing, dependencies, success criteria) and turn this back into vanilla orchestration.** |
| **Skipping the planner dispatch ("the bundle is already a plan")** | **The bundle is INPUT, not output. The planner owns sequencing, parallelization, and verification gates. Without the dispatch, hyperplan loses half its value.** |
| **Pre-writing tasks before dispatching to the planner** | **Anchors the planner to your draft and undermines its independent judgment. Dispatch raw insights, let the planner structure.** |
| Handing the bundle to a team member instead of a planner task | Members are the debate, not the planner. The bundle goes to a `task` with `load_skills: ["ulw-plan"]`, never to `task_send`. |
| Forgetting to clean up the team | Leaks runtime state. Always Phase 7 `team_delete`. |
| Proceeding to the next round before every reply arrived | Replies land one per member as injected notifications; never synthesize a round until every expected reply has arrived. |

## NOTES FOR THE LEAD (YOU)

- Each `task_send` is **fire-and-forget** — it enqueues a durable message and returns. Members reply asynchronously.
- After sending a round to all members, **collect every reply as an injected notification** before synthesizing. Silence is not a stall by itself — quiet members are usually still working; nudge with `task_send` only after a member stays silent past its expected window.
- Members do not see each other's replies directly — only the bundles you forward in Phases 3 and 4. You are the sole information broker.
- Keep bundles concise. If aggregated findings are very large, summarize before forwarding while preserving the spirit of each finding.
- Never soften the adversarial system prompts. The hostility IS the mechanism.
- The Phase 6 planner handoff runs **synchronously** (`run_in_background: false`) — you wait for the planner before Phase 7 cleanup, in case it needs you to forward a clarifying question. Do NOT disband the team until the planner has returned.
- The planner task does NOT share the team mailbox. Everything it needs must be in the handoff prompt. If it needs more context, gather it yourself and re-dispatch — do not route planner traffic through `task_send`.

