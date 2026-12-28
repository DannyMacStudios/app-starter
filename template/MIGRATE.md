# Moving an existing project onto the kit
*For Claude, in a session on the project with this template repo attached. For repos that were not made from this template. The rule: **swap the whole setup layer, never merge the new one on top of the old**, so no old rule survives to contradict a new one. The app's code, data, real decisions and deploy steps stay.*

One repo at a time, a low-stakes one first (the pilot), shared repos (several people) last and only with their say. **Nothing changes until the move merges:** the move is one pull request, and the only things done after the merge are creating the task issues (step 6) and nothing else.

A handed-off session may not be able to show pop-ups or reach the owner. Wherever this guide needs the owner's choice, it gives a default that keeps today's behaviour, and the choice goes in the pull request's **For the owner** list instead.

## 1. Stop the world
- Pull `main`. Work on any branch: the one the session gave you, or `chore/kit-<version>`.
- List open branches and pull requests (`git branch -r --no-merged origin/main`, open pull requests). Best is that each is merged or closed first: if the owner is in the session, walk through them one pop-up each (**Merge it (Recommended if its check is green)** / **Close it** / **Keep it**).
- **Kept or unanswered branches do not stop the move.** The move builds from `main` and never includes their work. List each under **For the owner** with what it holds and this note: after the move merges, that branch must merge `main` in and pass `node kit/check.js` before it merges, because its old setup files would otherwise come back. Stop only if a branch changes setup files itself (the old check scripts, workflows, `CLAUDE.md`): then the move waits for it.

## 2. Pull out what belongs to the project (read, write nothing yet)
Make a **Kept list** as you go; it becomes the pull request's body.
1. **Decisions:** from the old `docs/DECISIONS.md`, keep the project's own (Mission, must-haves, not-in-v1, publishing, runs on, use, budget, every product decision). Drop decisions about the template itself (auto-merge, GitHub Pro, Dependabot, minutes rules, batching): the kit carries those now. Each kept decision becomes one Standing decisions line; the old file moves whole to `docs/archive/decisions-before-kit.md`.
2. **Deploy steps:** how the app publishes today (host, workflow, `tools/deploy.js` or similar, environment names) and what must keep working.
3. **Secret names:** every secret the workflows and `.env.example` name. Names only, never values. The health workflow passes every secret in by itself; a project workflow keeps its own lines.
4. **Project checks:** the custom steps in the old check runner (build, tests, content checks) and the scripts they call. They move to `tools/checks.js`.
5. **Health checks:** the entries in the old health check list. They move to `tools/health.js`. If the app has a "send a test error" button, find out what it is for: proving the log works (keep the default `tests: 'note'`) or proving the alarm reaches the phone (set `tests: 'alert'` on the errors check). Put the choice under **For the owner**.
   Issues the project's own jobs open (alerts, weekly summaries) and owner-only steps: list their labels for `kit.json` `notTasks` (step 3.3), so "Let's code" never takes them. Owner-only steps get the `owner-step` label in step 6.
6. **Project workflows:** any workflow that is not one of the template's (a daily job, a database setup). Each stays and gets a `kit.json` workflowBudget line with its triggers, timeout and a reason. A deploy workflow the kit's own cannot replace stays too, under a name of its own (`kit/guides/deploy.md`, last section).
   **Permission lines:** any `allow` or `deny` line the old `.claude/settings.json` had beyond the template's goes in `kit.json` `permissions` (step 3.3), or the next kit update drops it.
7. **Open tasks:** every row of any backlog file (next, upcoming, parked ideas) and every open issue. Do **not** create or change issues now. Write them, in order, into `docs/migration-tasks.md` (format at the end of this guide): title, the proposed P label, `small` / `claude-ready` / `checkpoint` / `parked` where they fit, and a **Needs** line naming earlier rows a task builds on (`Needs: row 3`). Labels go in the Labels column only (kit labels or ones the repo already has); notes go in the last column. A Needs cell says `row 3`, `rows 3 to 5` or `#41`. **A task that is already an open issue keeps it:** its row says `#<number>` in the Issue column, and step 6 only adds labels and a Needs line to it, never a second issue. A backlog row that repeats an open issue becomes that issue's row, not a new one. Count rows and open issues before and after: nothing quietly vanishes and nothing is doubled.
8. **Project rules:** the project-specific lines of `RULES.md`, `CLAUDE.md` and `README.md` (one-line description, run steps, real-device checklist, privacy notes, size limits). Template boilerplate is dropped.
9. **Project parts of old guides:** before any old doc is deleted in step 3, read it for sections about this project rather than the template (an error log's own table and endpoint, a host's setup steps, a data source's limits). Each moves to a project-owned file named after it (`docs/error-log.md`, `docs/<host>-setup.md`), and code comments that point at the old file are updated to the new one.
10. **Tests that read old setup files:** search the project's own tests and scripts for the old setup files, `.github/workflows/health-check.yml` and the old secret lines in it. Each must read the new place (`tools/health.js` for the checks list; secrets now reach the health check as `HEALTH_SECRETS`, so a test of "each secret is passed in" checks `tools/health.js` names instead).

## 3. Swap the layer
1. **Delete the setup the kit replaces**, whatever the project has of it: its own check runner and session hook scripts (project scripts they call stay), agent skills and git hooks that do the same jobs as the kit's, planning and backlog documents (after 2.7 to 2.9 kept what is the project's), and CI workflows, issue templates and pull request templates the kit installs its own version of. Delete only after its project-specific part is in the Kept list. When unsure whether a file is setup or the project's own, keep it and list it under **For the owner**.
2. **Copy the kit:** from the project folder, `node <template>/kit/sync.js <template>`. It copies the kit and creates `kit.json`.
3. **Fill `kit.json`:** `project`, `approach` and `stack` (`kit/guides/kickoff.md`, build approaches), `team`, `modules` (`health` only if the app is live today, `errorlog` if it has one; live means anything that runs for real now, even where GitHub can't see it, like an Apps Script, a store app or a job on the owner's machine: if unsure, ask the owner, and with no answer leave `health` off and list it under **For the owner**), `live`, `liveUrl` (the live address, if it is live), `use`, `owner`, `onboarded` (the owner, plus any logins from an old `docs/ONBOARDED.md`), `notTasks` (`owner-step` plus any labels from 2.5), `permissions` (the project's own allow and deny lines from 2.6, then `node kit/setup.js apply` puts them in `.claude/settings.json`), `workflowBudget` for each project workflow from 2.6. **`goLive`:** ask the owner; with no answer keep `after-tap`, so nothing users see merges without their tap.
4. **Write the new files from the Kept list:**
   - `CLAUDE.md`: the template's short version with this project's name and sentence, without its first-session block. Its "Your role" and "Expert prompt first" sections were written for new repos: in a move, keep each only where the owner wants it, and ask first for a repo shared with other people.
   - `RULES.md`: the template's version plus the project rules from 2.8.
   - `docs/DECISIONS.md`: the template's shape plus the Mission and Standing decisions from 2.1.
   - `README.md`: if the old one is mostly about the project (what it does, how to use it), keep it and change only its setup lines (run steps, old file names); otherwise use the template's version with the project's run steps from 2.8. Either way nothing may still point at a deleted file.
   - `package.json` scripts: `"check": "node kit/check.js"` and `"prepare": "node kit/session-start.js --quiet"`, replacing the old ones; the project's own scripts (build, test, dev) stay.
   - `.env.example`: keep every name from 2.3; replace its comments with the template's, and leave out the template's `DEPLOY_TOKEN` line unless the deploy module is on.
   - `.gitignore`: keep the project's lines; add the template's "Health check scratch files" block if missing.
   - `tools/checks.js` (2.4), `tools/health.js` (2.5), `changes/README.md` (from the template), `docs/migration-tasks.md` (2.7). Keep `CHANGELOG.md` and the version as they are.
5. `node kit/setup.js apply`. Labels wait for step 6.

## 4. Prove it
- `node kit/check.js` prints `ALL GOOD`. A failure is fixed in project files, never by editing `kit/` or loosening a check.
- Search the project for the name of every file step 3.1 deleted. Every hit must be harmless (`docs/migration-tasks.md` quoting old rows, an archive, a comment that only records history, or a file that records the past and must not change, such as an applied database migration). Anything that still **runs, reads or points to** a deleted file is fixed.
- The project's own tests pass (`node kit/check.js` runs them through `tools/checks.js`), including any found in step 2.10.
- Deploys: the host still publishes from `main` (previews), or `check-and-deploy.yml` still names the same secrets (deploy module).

## 5. One pull request
Title "Move to the kit". Body: the **Kept list** (decisions, deploy steps, secret names, project checks, health checks, project workflows, the task count), what was dropped, and **For the owner**: the task order in `docs/migration-tasks.md` and any one-time clicks (`kit/guides/github-setup.md`, above all the ruleset if it was never imported). Then ship it as KIT.md says for `goLive`; the owner can still change any P label afterwards. **The exception still holds:** a move swaps the checks, so first compare. Every old check (each step of the old check runner, each project test) must still run in `node kit/check.js` or `tools/checks.js`, no workflow may get a bigger minutes budget or a new trigger, and the ruleset must be the same or stricter. If anything is weaker or gone, leave auto-merge off, list exactly what under **For the owner**, and say so in your report. The move finishes no task, so the body mentions issues only as "see #12", never after close, fix or resolve in any form: GitHub closes any issue named that way when the pull request merges.

## 6. After the merge (the next session does this first; its start summary says so)
Run `node kit/setup.js tasks` (try `--dry-run` first). It refuses a task file in an older layout (no Issue column) and creates nothing; rewrite that file into the table below first. It creates the labels, then works down `docs/migration-tasks.md` in order: a row with an Issue number gets its labels and Needs line added to that issue; any other row becomes a new issue with its labels, and its number goes back into the file at once, so a re-run never makes copies. Each `Needs: row N` becomes the real `#number`. At the end it deletes the file: ship that deletion as its own small pull request, never inside a kit update's. The merged pull request fixes the order and the P labels; the owner can change any of them later (`kit/guides/tasks.md`, Who sets the order).

## Format of docs/migration-tasks.md
```markdown
# Tasks waiting to become issues
*Made by the move to the kit. After the move merges, the next session runs `node kit/setup.js tasks`, which makes one issue per row in order and then deletes this file.*

| Row | Issue | Title | Labels | Needs | What and why / Done when |
| :-- | :-- | :-- | :-- | :-- | :-- |
| 1 | | Connect the host | P1 | | Previews from every branch; done when a branch shows a test link |
| 2 | #41 | Daily check-in screen | P1, small | row 1 | Already an issue: add labels and Needs only |
| 9 | | CHECKPOINT: plan the next set | checkpoint | | |
| 10 | | Dark mode | parked | | From the old Parked ideas |
```
