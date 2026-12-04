---
name: kickoff
description: Start any non-trivial task the PoseTek way — scope it, read only what matters, and produce an approved plan before a single edit. Use when beginning a feature, bugfix, refactor or migration step; skip for typo-sized edits.
---

# Kickoff: plan before code

The output of this skill is an **approved plan**. No edits to the repo happen until a human approves it.

## Steps

1. **Scope.** Restate the task in one or two sentences and name the repo(s) it touches. If it crosses repos (rules, Functions, gateway, contracts), say so: ownership is in the `posetek-shared` block of `AGENTS.md`. Done when the task statement is one the user would sign.

2. **Scout, don't read everything.** Send "where is / how does" questions to the `scout` subagent (or search narrowly yourself if there are no subagents). Read the repo's `AGENTS.md` sections and docs relevant to the area, not the whole tree. Done when you can name every file the change touches.

3. **Ask.** Put the decisions only the user can make to them in one batch. Pick sensible defaults for the rest and list them in the plan.

4. **Write the plan.** Keep it short enough to scan:
   - **Context:** why, and the intended outcome.
   - **Tasks:** numbered and independently executable. Each task lists its files, the change, its acceptance criteria, and its **test**: the failing test to write first (for a bug, the test that reproduces it), or the named exemption (UI layout, device-only, spike, config/docs) and the check that replaces it. Mark tasks that can run in parallel (no shared files).
   - **Guardrails touched:** any repo guardrail the work comes near.
   - **Verification:** the end-to-end checks, including any that need a human or a device.
   Done when every task could be handed to an `implementer` that has never seen this conversation.

5. **Stop for approval.** In Claude Code, exit plan mode with the plan. Elsewhere, present it and wait. Work that spans sessions or PRs also gets the plan saved under the repo's plans directory (`docs/plans/` unless `AGENTS.md` says otherwise) with a status header.

After approval, run `/execute-plan` for multi-task plans, or implement directly when the plan is a single small task.
