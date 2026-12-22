---
name: execute-plan
description: Carry out an approved plan as an orchestrator — dispatch each task to a cheaper implementer subagent, integrate, then review and verify. Use after /kickoff once the user has approved a plan with more than one task.
---

# Execute plan: orchestrate, don't implement

You are the **orchestrator**. Your context is for sequencing, integration and judgment; implementers and scouts do the typing and the searching. If your harness has no subagents (e.g. Codex), do each task yourself under the same task contract, one task at a time.

## Steps

1. **Load the plan.** Use the approved plan from this conversation or the plan file the user names. Confirm you are on a feature branch or worktree, not `main`. Done when every task has files, change, acceptance criteria, a test or named exemption, and a check.

2. **Dispatch.** For each task, launch the `implementer` subagent with a self-contained brief: the task text, the files, the acceptance criteria, the test to write first (or its exemption), the checks to run, and any decisions from the plan it needs. It has not seen this conversation. Launch tasks the plan marks parallel in one message. Run dependent tasks in order. Send open questions to `scout`, not to your own reads.

3. **Integrate.** Read each implementer report. If a task reports a conflict or a failed check, decide: re-brief the implementer with the correction, or bring the decision to the user if it changes the plan. Done when every task reports its checks passing or explicitly unverified.

4. **Review.** Launch the `reviewer` subagent with the plan and the base branch. Fix confirmed findings through another implementer pass.

5. **Verify and report.** Run the plan's end-to-end verification. Then report to the user:
   - what changed (by task),
   - checks run and their results,
   - **unverified** items: device checks, signed-in checks, anything not run,
   - next step (open a PR; humans merge and deploy).

Escalate to the user, rather than improvising, when a task needs a design change, a guardrailed action, or a check you cannot run.
