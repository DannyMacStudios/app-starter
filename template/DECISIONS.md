# Why the kit works this way
*Decisions about the template itself. A project's own decisions live in its `docs/DECISIONS.md`.*

## Standing decisions
- The starter is free to reuse with no credit needed (`LICENSE`, CC0). Setup removes that file from a new project.
- A new project's first message starts the kickoff: `CLAUDE.md` says so in every session, and so does the session-start summary.
- Tasks are GitHub Issues, solo or team: a task is claimed the moment it is taken, and the list reads well on a phone.
- Shared parts live in one `kit/` folder replaced whole on update; a project's choices live in `kit.json`, `tools/` and `RULES.md`, which updates never write.
- Whether a passing change merges by itself is the owner's choice per project (`goLive`). It waits for the owner until they choose. A failing check never merges.
- The required "Checks pass" check runs on GitHub (about 1 minute per push to a pull request), not reported by the session itself.
- Every project carries an app test, and every merge is followed by a live look (`kit/guides/proof.md`).
- The health check is installed only at go-live, ignores what is not set up yet, and reports only after two failures in a row (the live site itself: the same morning).
- Paid keys live only at the host, never in GitHub secrets. A workflow that pull requests start uses no secret but `GITHUB_TOKEN`.
- A question nobody answers waits for the owner. No default applies by itself.
- Kit updates go to one pilot project first. An update that may loosen a check waits for the owner's merge.
- Suggested rhythm for kit fixes: one round a week to your projects; a safety fix the same day.
- A design change starts with an expert prompt for that exact task. A settled issue is closed at once.

## Known limits
- A Claude session acts with your GitHub account, so the checks cannot tell its changes from yours: a change could weaken a check and still merge where `goLive` is `on-green`. The kit's rules forbid it; a second account for Claude, or your own review, is the stronger guard.
- A free private repo has no auto-merge and no ruleset, so nothing on GitHub itself stops a failing merge (`kit/guides/github-setup.md`).
