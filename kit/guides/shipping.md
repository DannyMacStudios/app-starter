# Shipping: from branch to live
*For Claude. Read it each time you open a pull request.*

## Who merges
`kit.json` `goLive` is the owner's choice, asked at kickoff. Change it only when they ask in words.
| `goLive` | A change users could notice | A behind-the-scenes change |
| :-- | :-- | :-- |
| `on-green` | merges by itself once Checks pass | merges by itself once Checks pass |
| `after-tap` (until they choose) | waits for the owner's merge; say how to try it first | merges by itself once Checks pass |

## Steps
With `P` for `repos/{owner}/{repo}/pulls`:
1. Open it yourself: `gh api P` (title, head, base, body).
2. Where it merges by itself, turn on auto-merge. In a Claude Code cloud session: `gh api -X PUT P/<n>/ccr/auto_merge -f merge_method=merge`. Elsewhere: `gh pr merge <n> --auto --merge`. If GitHub says "clean status" (nothing left to wait for), merge it: `gh api -X PUT P/<n>/merge`.
3. After any later push, check it is still on (`gh api P/<n> --jq .auto_merge` shows `null` when GitHub has switched it off) and turn it on again.

**No auto-merge** (a private repo on GitHub's free plan): wait until "Checks pass" is green on the latest commit, then merge. Never merge on red or while it is still running.

## Never
- Merge a failing check: fix it on the branch.
- Merge a pull request someone outside the project opened, unless the owner asks for that one.
- Turn on auto-merge for a pull request that loosens a check, the ruleset or a workflow budget: say so instead.

Merging publishes (except with the deploy module: `kit/guides/deploy.md`); the host's rollback is the undo. Then take the live look (`kit/guides/proof.md`).
