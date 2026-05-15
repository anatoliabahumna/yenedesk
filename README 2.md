# YeneDesk Remediation Bundle

Everything an autonomous Claude Code agent needs to execute the YeneDesk
remediation plan against the repository at HEAD of branch
`claude/stupefied-elbakyan-208b6a` (commit `679a8df`).

## What's inside

```
yenedesk-remediation-bundle/
├── README.md                         this file
├── IMPLEMENTATION_PLAN.md            the full plan (read me first)
├── PROGRESS.md                       starter progress tracker (every task TODO)
├── scripts/
│   └── verify-plan.sh                full plan-level verification suite
├── .claude/
│   └── commands/
│       └── goal.md                   the `/goal` slash command
└── reviews/
    ├── REVIEW.md                     source review #1 (architecture lens)
    └── REVIEW-2.md                   source review #2 (correctness lens)
```

## How to use

1. **Unzip the bundle into the repository root.**
   ```bash
   cd /path/to/YeneDesk
   unzip yenedesk-remediation-bundle.zip -d .
   # this places IMPLEMENTATION_PLAN.md, PROGRESS.md, scripts/, .claude/, and reviews/
   # at the repo root.
   ```
   If `.claude/` already exists in the repo, the merge keeps both — the
   command file is added without overwriting anything else.

2. **Make the verification script executable.**
   ```bash
   chmod +x scripts/verify-plan.sh
   ```

3. **Commit the bundle as the starting point.**
   ```bash
   git add IMPLEMENTATION_PLAN.md PROGRESS.md scripts/verify-plan.sh .claude/commands/goal.md
   git commit -m "chore: add remediation plan and /goal command"
   ```
   You can leave `reviews/` untracked or commit it separately — the executing
   agent doesn't need them in the tree (they're already in this bundle and
   referenced from the plan).

4. **Run a baseline verification.** This captures the pre-fix state.
   ```bash
   bash scripts/verify-plan.sh
   ```
   Expect failures: 1 critical advisory (`sanitize-html`), 2 moderate
   (`ip-address` via `express-rate-limit`), backend lint exits non-zero
   (no eslint config yet — that's task T-001). Record the result in
   `PROGRESS.md` § "Last verification".

5. **Invoke `/goal` in Claude Code.**
   ```
   /goal
   ```
   The agent will:
   - Read `IMPLEMENTATION_PLAN.md` and `PROGRESS.md`.
   - Pick the next unblocked task (starts at T-001).
   - Execute steps, run task verification, run regression tests, commit, update progress.
   - Loop until every task is DONE or DEFERRED and `verify-plan.sh` exits 0.

   You can target a specific task or milestone:
   ```
   /goal T-101     # jump to a specific task if its deps are satisfied
   /goal M3        # start at Milestone 3 if you've already finished earlier ones
   ```

## What `/goal` will and won't do

**Will:**
- Read the plan + progress every session.
- Follow per-task specs exactly: same files, same steps, same verification commands.
- Commit once per task with a traceable message: `T-XYZ: <goal> (I-NN)`.
- Stop cleanly on context limits via `HANDOFF-T-XYZ.md`.
- Stop on repeated failure via `BLOCKED-T-XYZ.md`.
- Stop entirely when success criteria pass.

**Will not:**
- Improvise new tasks.
- Refactor anything outside the plan's "Files to touch" list.
- Amend commits or force-push to "fix" hook failures.
- Ask you for confirmation between steps — the plan is the contract.
- Continue retrying a failing task more than twice.

If the agent hands off mid-task (`HANDOFF-T-XYZ.md`) or blocks
(`BLOCKED-T-XYZ.md`), open those files — they describe exactly what's needed.

## Resuming after a break

`/goal` is idempotent. In any new session, just invoke it again. The session
start ritual:

1. Validates the worktree (refuses to run from the wrong directory).
2. Re-reads the plan and progress (no memory reliance).
3. Reconciles state by running `verify-plan.sh` and updating `PROGRESS.md`
   if reality has drifted.
4. Picks the next unblocked task.

You can leave the agent overnight, on a fresh laptop, or after a crash, and
`/goal` resumes exactly where it stopped.

## Plan summary

- **40 tasks across 11 milestones** (M0 verification harness → M10 CI).
- **29 issues** from both reviews traced via the matrix in plan §2.
- **12 items deferred** with reasons in plan §7.
- **Success criteria** in plan §1 are objectively checkable; the script in
  `scripts/verify-plan.sh` runs them all.

Read `IMPLEMENTATION_PLAN.md` for full details before invoking `/goal` the
first time.
