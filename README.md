<!-- starter:start -->
# App starter: build an app by talking to Claude
You say what you want. Claude asks you one question at a time, writes the code, checks it, and keeps the to-do list. No coding experience needed, and it works from a phone, a tablet or a computer.

## What you need
- A **GitHub** account (where your project lives).
- A **Claude** plan that includes **Claude Code**.
- For a web app, a free host such as Vercel, Cloudflare Pages or Netlify. Claude walks you through it when you get there.

## Start
1. On this page, tap **Use this template**, then **Create a new repository**. Name it and pick **Private** (only you) or **Public** (anyone can read it).
2. Open [claude.ai/code](https://claude.ai/code), connect GitHub, and start a session on your new repository.
3. **Type anything, even "hi".** Claude sees that the project is new and starts the **kickoff** by itself. (Claude can't speak first, so the first message is yours. If the kickoff ever doesn't start, say "kickoff".)

**What you'll see:** Claude says it will set your project up first, offers a 10-minute tour you can skip, then asks one question at a time, each with a suggested answer. Nothing gets built until you have seen the plan.

If you use Claude Code on your own computer, say yes when it asks whether you trust the folder, so the project's startup step can run.

After that, say **"Let's code"** for the next task. Also: **"help me decide"**, **"release"**, **"tune-up"**, **"update the kit"** and **"crash course"** (a 10-minute tour).

## What you get
- **Planning first:** what the app is for, what version 1 leaves out, mockups before a look is chosen.
- **A safety net:** checks on every change, a test that the app's main screens still open, a look at the live app after a change goes out (with undo), and a daily health check once it is live.
- **You stay in charge:** you choose whether a change you'd notice waits for your tap or goes live by itself. It waits until you say otherwise. Behind-the-scenes changes go through once the checks pass.
- **Care with money and data:** paid keys stay at your host, privacy and accessibility rules come built in, and apps other people use get a short first-time walkthrough.
- **Room to grow:** tasks as GitHub Issues, a team mode, building blocks, and one command to update several projects.

## Before you rely on it
- **GitHub plan:** in a **public** repository the safety net works on any plan. In a **private** one, GitHub only blocks a failing change and merges by itself on a paid plan (GitHub Pro or higher). On a free private repository Claude waits for the checks to pass before merging, but GitHub will not stop anyone who skips them.
- **Cost:** each change uses about a minute of GitHub Actions time. Your plan includes a monthly amount; set a spending limit in GitHub's billing settings. Claude usage comes out of your Claude plan.
- **Not a security audit:** the checks catch common mistakes. Get someone qualified to look before the app holds money or sensitive data.
- **Claude acts as you:** its changes carry your GitHub account. Read what it asks you to approve.

## Licence of this starter
Free to use, change and share, with no credit needed ([CC0](LICENSE)). Setting up your project removes that file: your own project's licence is your choice.
<!-- starter:end -->

# <Project name>
<One or two sentences: what it is and who it is for.>

## Work on it from anywhere
Open a Claude Code session on this repo (phone, tablet or browser) and say **"Let's code"**. Nothing to install. New to this? Say **"crash course"** first.

## Run it on your own computer (optional)
1. Install <runtime> and clone the repo.
2. `<install command, e.g. npm ci>` (this also switches on the push guard).
3. Settings or keys: copy `.env.example` to `.env` and fill in the values. `.env` never leaves your computer.
4. `<run command>`, then open <address>.

## How it is organised
- Tasks: this repo's GitHub Issues. Decisions and the mission: `docs/DECISIONS.md`. Project rules: `RULES.md`. Settings: `kit.json`.
- `kit/` is the shared kit from the app template (checks, session start, guides). It is replaced whole by "update the kit"; this project's own files are never touched by it.
- Say "Let's code", "help me decide about …", "release", "tune-up" once a month, and "crash course" any time.

## Licence
<Licence name, or "All rights reserved" if private or for sale>. Third-party assets and their licences: `<path>`.
