# Proof it works: the app test, the live look, the same-morning alarm
*For Claude. Why: a pull request can merge and publish by itself once Checks pass (`kit.json` `goLive`), and the owner may not read code. So the checks, and one look after the merge, are the only eyes on a change.*

## 1. The app test (before the merge)
Every project needs at least one test that fails when the app is broken. Without one, a green check only proves the repo is tidy. Two places hold them, and `node kit/check.js` runs both:
- **Pages: `tools/smoke.js`** (any app with screens). Say how the app runs on a computer (`serve` a folder of plain files, or `start` a command that serves it on the `PORT` it is given), then list each main page with words it must show. Start with two: the home screen, and the screen for the one moment in the Mission. Pick `expect` words that appear only when the page really worked (the app's name, a button's label), never a word an error page also has. If the file is missing, copy `kit/seed/smoke.js`.
- **Commands: `tools/checks.js`** (any project). For what a page cannot show: a server function, a calculation, a job's dry run. Use the test tool the language ships with, no new library: `node --test` (files named `*.test.js`) or `python -m pytest`. Call a server function directly with a made-up request. Replace any outside service (AI, database, payment) with a stand-in inside the test: a test never spends money or needs a key.
- **Every task:** when the issue's **Done when** can be proven by a command, the task adds or extends the test that proves it. A bug fix adds the test that would have caught the bug.
- Keep the whole check under a minute (GitHub bills whole minutes) and never run a browser on GitHub (about 4 times the cost).

## 2. The live look (after the merge)
Right after opening the pull request and turning on auto-merge: `node kit/live-look.js --pr <n>`. It waits for the merge, then reads the host's own report for that commit on GitHub (no minutes) and, if it may, opens the live address and every page in `tools/smoke.js`. Its last line is the verdict:
| Verdict | Do |
| :-- | :-- |
| `OK` | Say so in the hand-off. |
| `PROBLEM` | Undo it at once (below), then tell the owner. |
| `COULD NOT CHECK` | Say in the hand-off what could not be checked. The first time, offer the one-time setup below. |
| `NOT MERGED YET` | The check failed or auto-merge is off: fix that first (KIT.md, Shipping), then run it again. |
| `NOTHING LIVE YET`, `NOT NEEDED` | Nothing to do. |

### Undo
A broken live app is put back first and fixed afterwards, never fixed forward.
1. `git fetch origin main`, then restart your branch from it: `git checkout -B <your branch> origin/main`.
2. Run the `git revert` command the live look printed.
3. `node kit/check.js`, push, open the pull request "Undo #<n>: <what broke>", turn on auto-merge, and run the live look on it too.
4. Tell the owner in one plain sentence: what broke, and that the app is back to how it was. Reopen the task's issue with what you learned.

An undo puts the code back, not the data. If the change altered saved data (a new field, a database change), say so and stop for the owner before undoing.

### One-time setup (when the project goes live)
- **The address:** `node kit/setup.js go-live --url https://<the live address>` writes `liveUrl` in `kit.json`.
- **The host's report:** Vercel, Cloudflare Pages and Netlify report every publish to GitHub once the repo is connected through their GitHub app. Nothing more to set up.
- **Opening the address:** a cloud session may open only addresses its environment allows. If the look says it is not allowed, open one `owner-step` issue: "Allow <the live address> in the network settings of the Claude Code cloud environment this repo uses." Until then the look relies on the host's report alone, and says so.

### The preview look (before the merge, only where `kit.json` `previewCheck` is on)
The default for an app that holds personal data or takes money: `node kit/setup.js preview-check on`. From then on the pull request check on GitHub ends with one more step (`node kit/live-look.js --preview --ci`): it waits for the host to say this commit's preview is built, takes the address from the host's own report or comment on the pull request, and opens every page in `tools/smoke.js` there. It runs on GitHub because GitHub's computers may open any preview address and a cloud session may not; it uses no secret and no login. A broken preview fails "Checks pass", so the pull request cannot merge until it is fixed on the branch.

Open the pull request and turn on auto-merge as usual, then read what the step saw: `node kit/live-look.js --preview --pr <n> --wait 300`.
| Verdict | Do |
| :-- | :-- |
| `OK` | Nothing: it merges once Checks pass. Say in the hand-off that the preview was looked at. |
| `PROBLEM` | The check has failed. Fix it on the branch and push; the step runs again. |
| `COULD NOT CHECK` | It merges as usual. Say in the hand-off that the preview was not looked at, and why. The first time, open one `owner-step` issue with what the look printed. |
| `NOT NEEDED` | Nothing to do. |

Cost: the step waits for the host's build, about a minute and at most 3, on each push to an open pull request. Where `previewCheck` is off it ends at once.

**If the host asks for a login** before it shows a preview, the step says `COULD NOT CHECK` and the merge goes on. On Vercel a new project starts this way (the project's Deployment Protection page, Vercel Authentication). Getting past it is the owner's choice, one question with these options, and never done unasked:
- switch that protection off for previews, so anyone who has a preview's address can open it;
- give the check Vercel's key for automated tests (Protection Bypass for Automation). That is a secret in a workflow pull requests start, which the workflow rules refuse today, so it also takes the owner's yes to change that rule;
- leave it: previews stay unchecked and the live look after the merge is the proof.

## 3. The same-morning alarm
In `tools/health.js`, mark the check for the live site itself `alert: 'now'`. It is tried three times in one run and, if it still fails, reported that morning. Every other check keeps the two-runs rule, so an outside service that hiccups once stays quiet (`kit/guides/health.md`).
