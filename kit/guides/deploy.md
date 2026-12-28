# Deploy by click (deploy module)
*For hosts with no branch previews or rollback of their own: Google Apps Script, app stores, a plain server. Hosts like Vercel or Cloudflare Pages do not need this: merging publishes and their rollback is the undo.*

**How it works.** Merging publishes nothing. The owner runs **Actions > Check and deploy > Run workflow** on `main`:
1. Target **beta**: checks, then publishes to the test copy. The owner tries it on a real device.
2. Target **promote**: publishes the same version to real users and tags it `v<version>` (stable needs the owner's approval tap: `kit/guides/github-setup.md`, step 6).
3. Target **rollback**: puts the previous tag (or the version typed in) back for real users, without moving tags.
"Rehearsal only" is ticked by default: everything except the final upload. Untick it to really publish.

**`tools/deploy.js` belongs to the project.** It is called as `node tools/deploy.js --target beta|promote|rollback [--dry-run]` and must: publish to the right copy, refuse `promote` unless beta holds the same version, honour `--dry-run`, and read its tokens from secrets (names in `.env.example`). A deploy token is the one write token GitHub may hold, because only this click-started workflow on `main` uses it. Paid keys such as AI keys still live only at the host. Until Claude writes it for the host (an early issue), it refuses. On GitHub's free plan with a private repo, environment secrets are not available: use repository secrets with different names for beta and stable.

## A project with its own deploy workflow
Some publishes need more than one script can do (a second language's build, a publishing tool with its own login, an extra job). Then the project keeps a deploy workflow of its own, and the kit stays out of its way:
- Give it its own file name, like `deploy-<project>.yml`. Never `check-and-deploy.yml`: the kit owns that name.
- Leave the deploy module off (`node kit/setup.js disable deploy`), and keep `"approach": "web-no-previews"` so the kit knows merging publishes nothing.
- Add it to `kit.json` `workflowBudget` with `"triggers": ["workflow_dispatch"]`, its timeout and a reason. `node kit/check.js` holds it to that like any workflow. A job that runs a browser belongs only in a workflow started by a click.
- It should keep the same promises: a test copy before real users, a rehearsal that is on by default, and a way back to the last version.
