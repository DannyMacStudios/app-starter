# All projects at once (`template/fleet.js`)
*For Claude, in a session on the template repo. Why: a kit update used to take one session per project, and nothing showed what was waiting on the owner across all of them.*

The list is `template/PROJECTS.json`, in the order updates go out. The first project is the pilot. Add a project there when it is created or moved onto the kit.

## Where things stand: `node template/fleet.js status`
One line per project, read from GitHub: kit version (and whether it is behind), live or not, the owner's open steps, health problems, answers wanted, pull requests that have not merged, and an estimate of GitHub minutes used this month. Add `--md` for a table. Show the owner the result as a table; where the session can publish a page, publish one so it opens on the phone.
- A session reaches only the repos attached to it. A project listed as NOT REACHABLE needs attaching first; never guess its state.
- The minutes are an estimate (one per workflow run that was not skipped). The real number is under github.com > Settings > Billing and licensing > Usage, which only the owner can open.

## Update every project: `node template/fleet.js update --root <folder>`
`<folder>` holds one checkout per project, named after its repo, each attached with push access.
1. **Dry run first, always:** add `--dry-run`. It skips any project that is not ready (unsaved changes, unfinished move, already up to date, or its always-read files would pass 9,000 characters with the new kit) and says why, then prints the changelog since the oldest project's version. Read that once. Anything that needs the owner's choice goes to them (`/decide`) before the real run.
2. **The real run** updates one project at a time, pilot first: copy the kit, run that project's checks, commit, push, open the pull request, turn on auto-merge. It never installs a project's packages by itself; add `--install` only after the owner's yes, when a check needs them. It **stops at the first project whose checks fail**, puts that project back as it was and says why. Fix the cause in the template, never in a project's kit folder, then run it again: projects already updated are skipped.
   **The pilot comes first, on its own:** the run waits for the first project's pull request to merge and its live look to say OK (`--wait <seconds>`, default 300). PROBLEM, COULD NOT CHECK or NOT MERGED YET stops the run before the next project is touched. A pilot with nothing live (NOTHING LIVE YET, or NOT NEEDED where the owner publishes by click) passes on its green merge alone, so put a live project first in `template/PROJECTS.json` when one exists.
   **An update that may loosen a check waits for the owner:** its pull request opens without auto-merge and the run stops, when a check the project ran before is gone or renamed, when it changes the ruleset, the PR check, the push guard, the workflow rules or Claude's permissions (`.claude/settings.json`), or when `kit/manifest.json` has `holdForOwner` (set it, with the reason, whenever a kit version makes any check, rule or budget less strict). The owner reads and merges it by hand; then run again for the rest. Honest limit: a check made weaker inside, keeping its name, is caught only by `holdForOwner`.
3. After the pull requests merge it takes the live look in each of the other projects and creates any new labels.
4. Only one project: `--only <repo name>`. Use this for a pilot, or when a session's command time limit is short.
5. Hand off with one line per project: pull request, merged or not, the live look's verdict, and anything skipped or stopped.

A kit update changes nothing users see, so these pull requests merge once Checks pass, in either `goLive` setting. Never send a kit version to projects that the owner has not asked to roll out.

## How often to update
Your call. The suggested rhythm: kit fixes merge into the template as they are made, and projects get them in **one round a week**, everything since their last update in one pull request each.
- **A safety fix goes out the same day:** a leaked key or a way to leak one, a hole in a check, anything that can lose data or publish by mistake. Say why it cannot wait when offering it.
- A round starts on the owner's word. Nothing runs it by itself.
