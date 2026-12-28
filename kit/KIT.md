# How we work (shared kit, v1)
Assume the owner is new to coding unless they say otherwise: plain words, define a technical word once, one recommendation (main alternative in a line).

**Rule 1, always: pull `main` first**, before reading, planning or coding. The session-start summary does it when safe; on MAIN MOVED, pull at once.

## Phrases
- **"Let's code"** (`/next`): the next task. Small tasks are batched; "Let's code, solo" does exactly one.
- **"Help me decide"** (`/decide`); **"release"**, **"tune-up"**, **"update the kit"**, **"crash course"**: the skill of that name. A new project (summary says NEW PROJECT) runs `/kickoff` first.

## Deciding
- One question per pop-up (`AskUserQuestion`), 2 to 4 options, your pick first, labelled "(Recommended)", with a one-line why. No pop-up: a numbered list. Never a list of problems: one at a time. A choice about looks: a mockup of each option, never words alone (`kit/guides/planning.md`).
- Check the **Standing decisions** at the top of `docs/DECISIONS.md` before asking (search the log below; never read it whole). Log each answer at once.
- Check new ideas against the Mission there. Off-mission: one pop-up, **Park it (Recommended)** (an issue labelled `parked`) / **Add it now** (say the cost) / **Drop it**.
- Reuse before writing (this project, a widely used library); anything reused passes the reuse rule in `RULES.md`. Say in a line if there is a much simpler way.
- Settings live in `kit.json`; guides in `kit/guides/` (open only the one needed).

## Code home
- GitHub is the only live copy. Tasks are GitHub Issues, closed once settled (`kit/guides/tasks.md`). Work on a branch, never `main` (the push guard refuses): the one the session gave you (often the only one it can push to); a skill's suggested name is only for when none was given.
- Run `node kit/check.js` until it prints `ALL GOOD` before every push. Never weaken a check to pass it. A change in what the app does comes with a test proving it (`kit/guides/proof.md`).
- Never commit secrets or personal data (`.gitignore` top list). Names in `.env.example`; paid keys only at the host, never GitHub.
- No new workflow, trigger or schedule without the owner's yes; never a `push` trigger. Every workflow is in the check's budget table.
- If anything fails, do not work around it: say plainly what failed and what was and was not pushed.

## Shipping
- How to open and merge a pull request: `kit/guides/shipping.md`, every time.
- `kit.json` `goLive` is the owner's choice: `on-green` merges once Checks pass; `after-tap` waits for their merge when users could notice the change.
- A failing or unfinished check never merges. Merge only pull requests this project's own sessions opened, unless the owner says otherwise.
- User-facing change: add `changes/<short-name>.md` (one plain line per change); "release" folds them into `CHANGELOG.md` and sets the version. Behind-the-scenes: nothing.
- Never turn on auto-merge for a pull request that loosens a check, the ruleset or a workflow budget: say so instead.
