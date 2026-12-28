// Template self-test: sets up a throwaway project for every build approach and proves each one gets
// exactly its modules and passes the checks; then tests go-live, team on/off, a kit update over a
// project's own files, the health check's "two runs in a row" rule, the minutes budget, and the proof
// parts (app test, live look, same-morning alarm).
//   node template/test-approaches.js        (template-only; writes nothing in this repo)
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');

const tpl = path.join(__dirname, '..');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-test-'));
let bad = 0;
const ok = (cond, what) => { console.log((cond ? 'ok    ' : 'FAILED') + '  ' + what); if (!cond) bad++; };
const sh = (cwd, cmd, args, env = {}) => spawnSync(cmd, args, { cwd, encoding: 'utf8', env: { ...process.env, GITHUB_EVENT_PATH: '', ...env, GH_TOKEN: '', GITHUB_TOKEN: '' } });
const node = (cwd, ...a) => sh(cwd, process.execPath, a);
const has = (dir, f) => fs.existsSync(path.join(dir, f));

function freshProject(name) {
  const dir = path.join(tmp, name);
  const files = (sh(tpl, 'git', ['ls-files', '--cached', '--others', '--exclude-standard']).stdout || '').split('\n').filter(f => f && has(tpl, f));
  for (const f of files) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.copyFileSync(path.join(tpl, f), path.join(dir, f)); }
  sh(dir, 'git', ['init', '-q', '-b', 'main']);
  sh(dir, 'git', ['remote', 'add', 'origin', 'https://github.com/example/' + name + '.git']);
  return dir;
}
const commitAll = dir => { sh(dir, 'git', ['add', '-A']); sh(dir, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'x', '--no-verify']); };
const check = dir => { commitAll(dir); const r = node(dir, 'kit/check.js'); return { pass: r.status === 0, out: r.stdout + r.stderr }; };

(async () => {
const cases = [
  ['web-previews', ['--users', 'yes'], ['pr-check.yml'], ['health-check.yml', 'check-and-deploy.yml', 'triage-sweep.yml']],
  ['web-no-previews', [], ['pr-check.yml', 'check-and-deploy.yml'], ['health-check.yml', 'triage-sweep.yml']],
  ['scheduled', [], ['pr-check.yml'], ['health-check.yml', 'check-and-deploy.yml']],
  ['own-machines', ['--stack', 'python'], ['pr-check.yml'], ['health-check.yml', 'check-and-deploy.yml']],
  ['tool', [], ['pr-check.yml'], ['health-check.yml', 'check-and-deploy.yml', 'open-discussion.yml']],
];
for (const [approach, extra, want, notWant] of cases) {
  const dir = freshProject(approach);
  const r = node(dir, 'kit/setup.js', 'init', '--name', 'Test ' + approach, '--summary', 'A test.', '--approach', approach, '--use', 'personal', '--no-github', '--owner', 'tester', ...extra);
  ok(r.status === 0, approach + ': setup init runs' + (r.status ? ' -- ' + r.stderr : ''));
  const wf = has(dir, '.github/workflows') ? fs.readdirSync(path.join(dir, '.github/workflows')) : [];
  ok(want.every(w => wf.includes(w)) && notWant.every(w => !wf.includes(w)), approach + ': workflows are exactly what it needs (' + wf.join(', ') + ')');
  ok(!has(dir, 'template'), approach + ': template notes removed');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'));
  ok(cfg.project.name === 'Test ' + approach && !fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8').includes('<Project name>'), approach + ': names filled in');
  ok((cfg.onboarded || []).includes('tester'), approach + ': the owner is recorded as offered the crash course');
  if (approach === 'own-machines') ok(has(dir, 'docs/hardware/README.md') && /pr-check-python|setup-python/.test(fs.readFileSync(path.join(dir, '.github/workflows/pr-check.yml'), 'utf8')), approach + ': hardware sheets folder and Python PR check');
  if (approach === 'web-no-previews') ok(has(dir, 'tools/deploy.js'), approach + ': deploy script stub seeded');
  if (approach === 'web-previews') ok(cfg.modules.includes('errorlog'), approach + ': error log module on for an app with users');
  const c = check(dir);
  ok(c.pass, approach + ': node kit/check.js says ALL GOOD' + (c.pass ? '' : '\n' + c.out));
  const ss = node(dir, 'kit/session-start.js').stdout;
  ok(!/NEW PROJECT|THIS IS THE TEMPLATE/.test(ss), approach + ': session start sees a set-up project');
}

// Go-live, team on and off.
{
  const dir = path.join(tmp, 'web-previews');
  node(dir, 'kit/setup.js', 'go-live');
  ok(has(dir, '.github/workflows/health-check.yml') && has(dir, 'tools/health.js'), 'go-live installs the health check and seeds tools/health.js');
  node(dir, 'kit/setup.js', 'enable', 'team');
  ok(['open-discussion.yml', 'discussion-answered.yml', 'triage-sweep.yml'].every(f => has(dir, '.github/workflows/' + f)) && has(dir, '.github/STAKEHOLDERS'), 'team on installs its workflows and seeds STAKEHOLDERS');
  ok(check(dir).pass, 'checks pass with health and team on');
  node(dir, 'kit/setup.js', 'disable', 'team');
  ok(!has(dir, '.github/workflows/triage-sweep.yml') && has(dir, '.github/STAKEHOLDERS'), 'team off removes its workflows, keeps the project-owned list');
  ok(check(dir).pass, 'checks pass with team off again');
  fs.appendFileSync(path.join(dir, '.env.example'), '\n# DEPLOY_TOKEN=        # lets the deploy workflow publish\n\n# NEXT=\n');
  const ap = node(dir, 'kit/setup.js', 'apply');
  ok(/removed the unused DEPLOY_TOKEN/.test(ap.stdout) && !/DEPLOY_TOKEN/.test(fs.readFileSync(path.join(dir, '.env.example'), 'utf8')) && !/\n\n\n/.test(fs.readFileSync(path.join(dir, '.env.example'), 'utf8')), 'apply removes the deploy key line when the deploy module is off, with no double blank line');
}

// A kit update replaces the kit and never touches project files.
{
  const dir = path.join(tmp, 'tool');
  fs.writeFileSync(path.join(dir, 'tools/checks.js'), "module.exports = [['Project check', 'node', ['-e', '0']]];\n");
  fs.appendFileSync(path.join(dir, 'kit/guides/tasks.md'), '\nA hand edit that the update must remove.\n');
  const newer = freshProject('template-next');
  const man = JSON.parse(fs.readFileSync(path.join(newer, 'kit/manifest.json'), 'utf8'));
  man.version = '1.0.1';
  fs.writeFileSync(path.join(newer, 'kit/manifest.json'), JSON.stringify(man, null, 2));
  fs.appendFileSync(path.join(newer, 'kit/KIT.md'), '\n<!-- 1.0.1 marker -->\n');
  // An older project's kit.json lacks settings a newer kit added.
  const before = JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'));
  delete before.onboarded; delete before.notTasks; before.owner = 'test-owner';
  fs.writeFileSync(path.join(dir, 'kit.json'), JSON.stringify(before, null, 2));
  before.goLive = 'after-tap'; fs.writeFileSync(path.join(dir, 'kit.json'), JSON.stringify(before, null, 2));
  fs.appendFileSync(path.join(dir, '.env.example'), '# DEPLOY_TOKEN=        # lets the deploy workflow publish\n');
  const dryRun = node(dir, path.join(newer, 'kit/sync.js'), newer, '--dry-run', '--no-github');
  ok(/replaced kit\//.test(dryRun.stdout) && !/replaced \.github\/rulesets/.test(dryRun.stdout), 'sync dry run lists only files that change');
  ok(/would remove the unused DEPLOY_TOKEN/.test(dryRun.stdout), 'sync dry run says it would remove the unused deploy key line');
  ok(/added kit.json "onboarded"/.test(dryRun.stdout) && !('onboarded' in JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'))), 'sync dry run lists new settings and writes nothing');
  // The role section lives in CLAUDE.md, a project file: new repos get it, an update never carries it into an existing one.
  const tplClaude = fs.readFileSync(path.join(tpl, 'CLAUDE.md'), 'utf8');
  ok(/^## Your role$/m.test(tplClaude) && /^## Your role$/m.test(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8')), 'a new project starts with the role section in CLAUDE.md');
  // The expert prompt: the how-to is a kit guide (every project, by update); the always-read line is in CLAUDE.md (new repos only).
  const planning = fs.readFileSync(path.join(tpl, 'kit/guides/planning.md'), 'utf8');
  ok(/^## Expert prompt first$/m.test(tplClaude) && /^## Expert prompt first$/m.test(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8')) && /^## The expert prompt \(before a design change\)$/m.test(planning)
    && /professional app designer/.test(planning) && /senior software engineer/.test(planning) && /no prompt, just do it/.test(planning)
    && /starts with the expert prompt \(`kit\/guides\/planning\.md`/.test(fs.readFileSync(path.join(tpl, '.claude/skills/next/SKILL.md'), 'utf8')),
    'the expert prompt: a new project is told in CLAUDE.md, the guide says which expert for which ask (and none for a question), and "Let\'s code" points to it');
  const oldClaude = '# Test tool\nAn existing project whose CLAUDE.md has no role section.\n\nThe shared rules are in @kit/KIT.md.\n';
  const newClaude = fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), oldClaude);
  // The first-run walkthrough rule lives in RULES.md, a project file too: same promise.
  const newRules = fs.readFileSync(path.join(dir, 'RULES.md'), 'utf8');
  ok(/^- First-run walkthrough, for any app used by people other than the owner:/m.test(newRules), 'a new project starts with the first-run walkthrough rule in RULES.md');
  const oldRules = newRules.split('\n').filter(l => !l.startsWith('- First-run walkthrough')).join('\n');
  fs.writeFileSync(path.join(dir, 'RULES.md'), oldRules);
  const r = node(dir, path.join(newer, 'kit/sync.js'), newer, '--no-github');
  ok(fs.readFileSync(path.join(dir, 'RULES.md'), 'utf8') === oldRules && !sh(dir, 'grep', ['-rliE', 'first-run walkthrough', 'kit', '.claude', '.githooks', '.github', 'CLAUDE.md']).stdout.trim(), 'a kit update never carries the walkthrough rule into an existing project');
  fs.writeFileSync(path.join(dir, 'RULES.md'), newRules);
  ok(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8') === oldClaude && !sh(dir, 'grep', ['-rlE', '^## (Your role|Expert prompt first)$', 'kit', '.claude', 'RULES.md']).stdout.trim(), 'a kit update never carries the role or expert prompt sections into an existing project\'s always-read files');
  fs.writeFileSync(path.join(dir, 'CLAUDE.md'), newClaude);
  // With no owner in kit.json, the repo's GitHub owner counts as onboarded.
  const noOwner = freshProject('no-owner');
  const nc = JSON.parse(fs.readFileSync(path.join(noOwner, 'kit.json'), 'utf8')); delete nc.onboarded; nc.owner = '';
  fs.writeFileSync(path.join(noOwner, 'kit.json'), JSON.stringify(nc, null, 2));
  node(noOwner, path.join(newer, 'kit/sync.js'), newer, '--no-github');
  ok(JSON.stringify(JSON.parse(fs.readFileSync(path.join(noOwner, 'kit.json'), 'utf8')).onboarded) === '["example"]', 'sync counts the repo owner as onboarded when kit.json names no owner');
  const ec = JSON.parse(fs.readFileSync(path.join(noOwner, 'kit.json'), 'utf8')); ec.onboarded = []; ec.owner = 'empty-list-owner';
  fs.writeFileSync(path.join(noOwner, 'kit.json'), JSON.stringify(ec, null, 2));
  node(noOwner, path.join(newer, 'kit/sync.js'), newer, '--no-github');
  ok(JSON.stringify(JSON.parse(fs.readFileSync(path.join(noOwner, 'kit.json'), 'utf8')).onboarded) === '["empty-list-owner"]', 'sync fills an empty onboarded list with the owner');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'));
  ok(cfg.goLive === 'after-tap' && /kept kit.json "goLive": after-tap/.test(r.stdout), 'sync keeps a project the owner set to wait for their tap, and says so');
  ok(JSON.stringify(cfg.onboarded) === '["test-owner"]' && JSON.stringify(cfg.notTasks) === '["owner-step"]' && /added kit.json "onboarded"/.test(r.stdout), 'sync adds new kit.json settings, with the owner already onboarded');
  ok(r.status === 0 && cfg.kitVersion === '1.0.1' && cfg.project.name === 'Test tool', 'sync updates the kit version and keeps kit.json settings');
  ok(fs.readFileSync(path.join(dir, 'kit/KIT.md'), 'utf8').includes('1.0.1 marker') && !fs.readFileSync(path.join(dir, 'kit/guides/tasks.md'), 'utf8').includes('hand edit'), 'sync replaces the kit whole');
  ok(fs.readFileSync(path.join(dir, 'tools/checks.js'), 'utf8').includes('Project check'), 'sync leaves the project\'s own checks alone');
  const c = check(dir);
  ok(c.pass && /ok\s+Project check/.test(c.out), 'checks pass after the update and run the project check');
}

// The health check reports only a check that fails two runs in a row, and waits quietly for missing secrets.
{
  const dir = path.join(tmp, 'web-previews');
  fs.writeFileSync(path.join(dir, 'tools/health.js'), "module.exports = [\n { name: 'Broken thing', type: 'command', cmd: 'node', args: ['-e', 'process.exit(1)'] },\n { name: 'Key set', type: 'env', env: 'NOT_SET_YET_KEY' },\n];\n");
  const env = { HEALTH_PREV: path.join(dir, 'prev.json'), NOT_SET_YET_KEY: '' };
  fs.writeFileSync(env.HEALTH_PREV, '{"failed":[]}');
  const first = sh(dir, process.execPath, ['kit/health-check.js'], env);
  ok(first.status === 0 && /wait\s+Key set/.test(first.stdout), 'health: first failure is not reported, a missing key just waits');
  const state = (first.stdout.match(/HEALTH-STATE: (.*)/) || [])[1];
  fs.writeFileSync(env.HEALTH_PREV, state);
  const second = sh(dir, process.execPath, ['kit/health-check.js'], env);
  ok(second.status === 1 && /Broken thing/.test(second.stdout) && !/Key set:\*\*/.test(second.stdout), 'health: the same failure twice is reported, the missing key is not');
}

// The error log ignores the owner's test errors and counts only real ones above the limit.
{
  const dir = path.join(tmp, 'web-previews');
  const http = require('http');
  const body = JSON.stringify({ errors: [...Array(5)].map((_, i) => ({ where: 'test error button', message: 'Test error ' + i })).concat([{ where: 'save', message: 'real one' }]) });
  const srv = http.createServer((q, r) => { r.setHeader('content-type', 'application/json'); r.end(body); });
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  fs.writeFileSync(path.join(dir, 'tools/health.js'), "module.exports = [{ name: 'Users hit few errors', type: 'errors', url: 'http://127.0.0.1:" + srv.address().port + "/' }];\n");
  const env = { HEALTH_PREV: path.join(dir, 'prev.json') };
  fs.writeFileSync(env.HEALTH_PREV, '{"failed":["Users hit few errors"]}');
  const r = await new Promise(res => require('child_process').execFile(process.execPath, ['kit/health-check.js'], { cwd: dir, env: { ...process.env, ...env } }, (e, out) => res({ code: e ? e.code : 0, out })));
  ok(r.code === 0 && /ok\s+Users hit few errors/.test(r.out) && /5 test error/.test(r.out), 'error log: five test errors and one real one raise no alarm, and the test errors show in the run');
  fs.writeFileSync(path.join(dir, 'tools/health.js'), "module.exports = [{ name: 'Users hit few errors', type: 'errors', tests: 'alert', url: 'http://127.0.0.1:" + srv.address().port + "/' }];\n");
  fs.writeFileSync(env.HEALTH_PREV, '{"failed":[]}');
  const r2 = await new Promise(res => require('child_process').execFile(process.execPath, ['kit/health-check.js'], { cwd: dir, env: { ...process.env, ...env } }, (e, out) => res({ code: e ? e.code : 0, out })));
  srv.close();
  ok(r2.code === 1 && /Test alarm received/.test(r2.out) && /HEALTH-STATE: \{"failed":\[\]\}/.test(r2.out), 'error log: with tests set to alert, a test error sends the alarm at once and is not remembered as a failure');
}

// The minutes budget catches the classic mistakes.
{
  const dir = path.join(tmp, 'scheduled');
  fs.writeFileSync(path.join(dir, '.github/workflows/sneaky.yml'), 'name: x\non:\n  push:\n  schedule:\n    - cron: "0 * * * *"\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: windows-latest\n    steps:\n      - run: echo hi\n');
  const c = check(dir);
  ok(!c.pass && /never a push trigger/.test(c.out) && /timeout-minutes/.test(c.out) && /ubuntu-latest/.test(c.out), 'budget: a push trigger, a missing timeout and a Windows runner all fail');
  fs.writeFileSync(path.join(dir, '.github/workflows/sneaky.yml'), 'name: x\non:\n  schedule:\n    - cron: "0 6 * * *"\n  workflow_dispatch:\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: echo hi\n');
  const cfgFile = path.join(dir, 'kit.json');
  const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
  ok(!check(dir).pass, 'budget: a project schedule fails until kit.json allows it');
  cfg.workflowBudget = { 'sneaky.yml': { triggers: ['schedule', 'workflow_dispatch'], maxTimeout: 5, crons: 1, reason: 'test job' } };
  fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));
  ok(check(dir).pass, 'budget: passes once kit.json lists it with a reason');
}

// The template budget-checks the module workflows it ships, before any project installs them.
{
  const dir = freshProject('template-copy');
  sh(dir, 'git', ['remote', 'set-url', 'origin', 'https://github.com/example/app-starter.git']);
  fs.copyFileSync(path.join(dir, 'kit/seed/checks.js'), path.join(dir, 'tools/checks.js')); // no self-test inside the self-test
  ok(check(dir).pass, 'template copy: checks pass as shipped');
  const f = path.join(dir, 'kit/workflows/triage-sweep.yml');
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('  schedule:', '  push:\n  schedule:'));
  const c = check(dir);
  ok(!c.pass && /kit\/workflows\/triage-sweep\.yml.*push/.test(c.out), 'template copy: a push trigger in a module workflow fails the check');
}

// Which task is next: Needs lines hold a chain in order, and when nothing is ready the summary names the real blocker.
{
  const { planTasks } = require(path.join(tpl, 'kit/lib.js'));
  const I = (number, title, labels = [], body = '', assignees = []) => ({ number, title, body, labels: labels.map(name => ({ name })), assignees: assignees.map(login => ({ login })) });
  let p = planTasks([I(2, 'Build', ['P1'], '**Needs:** #1'), I(1, 'Set up', ['P2']), I(3, 'Idea', ['parked'])]);
  ok(p.next && p.next.number === 1, 'tasks: a task waits for the one on its Needs line, even when ranked higher');
  p = planTasks([I(13, 'Supabase setup', ['blocked']), I(14, 'Save gifts', ['P1'], '**Needs:** #13'), I(15, 'List', ['P1'], 'x\n**Needs:** #14'), I(20, 'CHECKPOINT', ['checkpoint'], '**Needs:** #15')]);
  ok(!p.next && p.roots.length === 1 && p.roots[0].number === 13 && /blocked/.test(p.why(p.roots[0])), 'tasks: when nothing is ready, the summary names the one step everything waits on');
  p = planTasks([I(5, 'Mine', ['P2'], '', ['sam']), I(4, 'Theirs', ['P1'], '', ['kim'])], { team: true, me: 'sam' });
  ok(p.next && p.next.number === 5, 'tasks: in a team, your own task comes before one assigned to someone else');
  p = planTasks([I(13, 'Add the Supabase keys', ['P1', 'owner-step']), I(14, 'Weekly summary', ['report']), I(15, 'Save gifts', ['P2'], '**Needs:** #13')], { notTasks: ['owner-step', 'report'] });
  ok(!p.next && p.ownerSteps.length === 1 && p.roots[0].number === 13 && /owner/.test(p.why(p.roots[0])), 'tasks: owner steps and job-made issues are never offered as Claude tasks, and a task waiting on an owner step says so');
  p = planTasks([I(51, 'Later key', ['P2', 'owner-step']), I(45, 'Do first', ['P1', 'owner-step']), I(49, 'Plan next set', ['checkpoint', 'owner-step'])]);
  ok(p.ownerSteps.map(i => i.number).join() === '45,51' && p.next && p.next.number === 49, 'tasks: owner steps list in order (P label, then number), and a checkpoint marked owner-step is still taken');
}

// After a move merges, its task list becomes issues: each new number is written back, so a re-run makes no copies.
{
  const dir = path.join(tmp, 'tool');
  const bin = path.join(tmp, 'fake-gh'); fs.mkdirSync(bin, { recursive: true });
  const log = path.join(bin, 'calls.log'), counter = path.join(bin, 'n');
  fs.writeFileSync(counter, '100');
  fs.writeFileSync(path.join(bin, 'gh'), '#!/usr/bin/env node\n' +
    "const fs=require('fs');const a=process.argv.slice(2).join(' ');fs.appendFileSync(" + JSON.stringify(log) + ",a+'\\n');\n" +
    "if(/-X POST repos\\/\\{owner\\}\\/\\{repo\\}\\/issues --input/.test(a)){const n=+fs.readFileSync(" + JSON.stringify(counter) + ",'utf8')+1;fs.writeFileSync(" + JSON.stringify(counter) + ",String(n));console.log(JSON.stringify({number:n}));}\n" +
    "else console.log('');\n");
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  fs.writeFileSync(path.join(dir, 'docs/migration-tasks.md'), '# Tasks\n\n| Row | Issue | Title | Labels | Needs | What |\n| :-- | :-- | :-- | :-- | :-- | :-- |\n| 1 | | Connect host | P1 | | first |\n| 2 | #41 | Check-in screen | P1, small | row 1 | |\n| 3 | | Dark mode | parked | row 2 | later |\n');
  const env = { PATH: bin + path.delimiter + process.env.PATH };
  const dry = sh(dir, process.execPath, ['kit/setup.js', 'tasks', '--dry-run'], env);
  ok(/would create: row 1/.test(dry.stdout) && !(fs.existsSync(log) && /-X POST/.test(fs.readFileSync(log, 'utf8'))), 'migration tasks: the dry run lists rows and creates nothing');
  // GitHub refuses the second new row: the first keeps its number in the file, so the re-run creates only the second.
  const stop = path.join(bin, 'stop'); fs.writeFileSync(stop, '');
  fs.writeFileSync(path.join(bin, 'gh'), fs.readFileSync(path.join(bin, 'gh'), 'utf8').replace("if(/-X POST", "if(a.includes('-X POST repos/{owner}/{repo}/issues --input')&&fs.existsSync(" + JSON.stringify(stop) + ")&&fs.readFileSync(" + JSON.stringify(counter) + ",'utf8')==='101')process.exit(1);\nif(/-X POST"));
  const first = sh(dir, process.execPath, ['kit/setup.js', 'tasks'], env);
  ok(first.status !== 0 && /\| 1 \| #101 \|/.test(fs.readFileSync(path.join(dir, 'docs/migration-tasks.md'), 'utf8')), 'migration tasks: a refused row stops the run, and the rows already made keep their numbers in the file');
  fs.rmSync(stop); if (fs.existsSync(log)) fs.rmSync(log);
  const real = sh(dir, process.execPath, ['kit/setup.js', 'tasks'], env);
  const calls = fs.readFileSync(log, 'utf8');
  ok(real.status === 0 && (calls.match(/-X POST repos\/\{owner\}\/\{repo\}\/issues --input/g) || []).length === 1 && /issues\/41\/labels/.test(calls) && !fs.existsSync(path.join(dir, 'docs/migration-tasks.md')), 'migration tasks: the re-run makes only the missing issue, labels the existing one, and deletes the file at the end');
}

// Task-file reading: ranges in Needs, the older layout refused, notes in Labels stopped.
{
  const { parseMigrationTasks, migrationLayoutProblem } = require(path.join(tpl, 'kit/lib.js'));
  const r = parseMigrationTasks('| Row | Issue | Title | Labels | Needs | What |\n| :-- |\n| 20 | | X | P2 | rows 13 to 15, row 18, #41 | |\n');
  ok(r[0].needsRows.join() === '13,14,15,18' && r[0].needsIssues.join() === '41', 'task file: Needs reads "rows 13 to 15, row 18" and "#41"');
  ok(/older layout/.test(migrationLayoutProblem('| Row | Title | Labels |\n|--|\n| 1 | A | P1 |\n')) && !migrationLayoutProblem('| Row | Issue | Title |\n'), 'task file: the older layout (no Issue column) is recognised');
  const dir = path.join(tmp, 'tool');
  fs.writeFileSync(path.join(dir, 'docs/migration-tasks.md'), '| Row | Issue | Title | Labels | Needs | What |\n| :-- |\n| 1 | | A | P1, (keep health-check) | | |\n| 2 | | B | P2 | soon | |\n');
  const bin = path.join(tmp, 'fake-gh');
  const t = sh(dir, process.execPath, ['kit/setup.js', 'tasks'], { PATH: bin + path.delimiter + process.env.PATH });
  ok(t.status !== 0 && /keep health-check/.test(t.stderr) && /names no row/.test(t.stderr) && !/created #/.test(t.stdout), 'task file: a note in Labels or an unreadable Needs stops the run before anything is created');
  fs.rmSync(path.join(dir, 'docs/migration-tasks.md'));
}

// Self-shipping (opt-in): the writer's pull requests may change only their folder, checked on GitHub by title.
{
  const { selfShipProblems } = require(path.join(tpl, 'kit/lib.js'));
  const S = { label: 'recipe-request', titlePrefix: 'Recipe: ', folder: 'public/recipes/' };
  ok(!selfShipProblems({ title: 'Recipe: Tart', changed: ['public/recipes/a.json', 'public/recipes/index.json'], selfShip: S }).length, 'self-ship: a writer pull request inside its folder passes');
  ok(/may change only public\/recipes\//.test(selfShipProblems({ title: 'recipe: Tart', changed: ['public/recipes/a.json', 'api/other.js'], selfShip: S })[0] || ''), 'self-ship: a writer pull request that changes anything else fails');
  ok(!selfShipProblems({ title: 'Add a settings page', changed: ['api/other.js'], selfShip: S }).length, 'self-ship: other pull requests are not limited');
  const dir = freshProject('selfship');
  sh(dir, 'git', ['remote', 'remove', 'origin']);
  node(dir, 'kit/setup.js', 'init', '--name', 'Self ship test', '--approach', 'web-previews', '--no-github');
  const en = node(dir, 'kit/setup.js', 'enable', 'selfship');
  const cfg = JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'));
  ok(cfg.selfShip && cfg.selfShip.folder === 'content/' && has(dir, 'docs/SELF-SHIP-WRITER.md') && has(dir, 'tools/open-request.js') && /placeholder/.test(en.stdout), 'self-ship: enabling seeds the writer file, the request helper and placeholder settings');
  ok(check(dir).pass, 'self-ship: checks pass once it is on');
  const base = sh(dir, 'git', ['rev-parse', 'HEAD']).stdout.trim();
  fs.mkdirSync(path.join(dir, 'content'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'content/a.md'), 'x\n'); fs.appendFileSync(path.join(dir, 'README.md'), '\nsneaky\n');
  commitAll(dir);
  const ev = path.join(tmp, 'event.json');
  fs.writeFileSync(ev, JSON.stringify({ pull_request: { title: 'Self-ship: Thing', base: { sha: base } } }));
  const bad = node(dir, 'kit/check.js');
  const onGitHub = sh(dir, process.execPath, ['kit/check.js'], { GITHUB_EVENT_PATH: ev });
  ok(bad.status === 0 && onGitHub.status !== 0 && /may change only content\/, but this one changes README\.md/.test(onGitHub.stdout), 'self-ship: on GitHub, a writer pull request that touches README.md fails the check');
  // The request helper: one issue per title, never twice, nothing without a token.
  const { openRequest } = require(path.join(dir, 'tools/open-request.js'));
  const calls = [];
  const fake = async (url, o = {}) => { calls.push([o.method || 'GET', url, o.body]); return { ok: true, json: async () => ((o.method || 'GET') === 'GET' ? [{ title: 'Recipe: Scones' }] : { number: 7 }) }; };
  const a = await openRequest({ token: '', repo: 'o/r', label: 'recipe-request', prefix: 'Recipe: ', name: 'Bread', fetchImpl: fake });
  const b = await openRequest({ token: 't', repo: 'o/r', label: 'recipe-request', prefix: 'Recipe: ', name: 'scones', fetchImpl: fake });
  const c = await openRequest({ token: 't', repo: 'o/r', label: 'recipe-request', prefix: 'Recipe: ', name: 'Bread', fetchImpl: fake });
  let refused = false; try { await openRequest({ token: 't', repo: 'o/r', label: 'x', prefix: 'P: ', name: '<script>', fetchImpl: fake }); } catch (e) { refused = true; }
  ok(a.queued === false && b.existed && c.number === 7 && JSON.parse(calls.find(x => x[0] === 'POST')[2]).title === 'Recipe: Bread' && refused, 'self-ship: the request helper opens one issue per title, never twice, and refuses odd names');
}

// Proof it works (kit/guides/proof.md): the app test fails a broken page, the check runs it, session start says
// when a project has none, the live look reads the host's word and the live pages, and a "now" check alarms the same morning.
{
  const http = require('http');
  const dir = freshProject('proof');
  node(dir, 'kit/setup.js', 'init', '--name', 'Proof App', '--approach', 'web-previews', '--no-github', '--owner', 'tester');
  const startLine = () => node(dir, 'kit/session-start.js').stdout;
  let c = check(dir);
  ok(has(dir, 'tools/smoke.js') && c.pass && /No app test yet/.test(c.out) && /NO APP TEST/.test(startLine()), 'app test: a new web project gets tools/smoke.js to fill in, and the check and session start both say there is no app test yet');
  fs.mkdirSync(path.join(dir, 'public'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'public/index.html'), '<h1>Proof App</h1><button>Add item</button>\n');
  const smoke = pages => fs.writeFileSync(path.join(dir, 'tools/smoke.js'), 'module.exports = ' + JSON.stringify(pages) + ';\n');
  smoke({ serve: 'public', pages: [{ name: 'Home screen opens', path: '/', expect: ['Proof App', 'Add item'] }] });
  c = check(dir);
  ok(c.pass && /ok\s+The app's main pages open/.test(c.out) && !/NO APP TEST/.test(startLine()), 'app test: with a page listed, the check opens it and session start stops asking');
  fs.writeFileSync(path.join(dir, 'public/index.html'), '<h1>Proof App</h1>\n');
  c = check(dir);
  ok(!c.pass && /did not show "Add item"/.test(c.out), 'app test: a page that lost its main button fails the check');
  fs.writeFileSync(path.join(dir, 'server.js'), "require('http').createServer((q, r) => r.end(q.url === '/' ? 'Proof App: Add item' : 'no')).listen(process.env.PORT, '127.0.0.1');\n");
  smoke({ start: ['node', 'server.js'], port: 4391, pages: [{ name: 'Home', path: '/', expect: 'Add item' }] });
  c = check(dir);
  ok(c.pass, 'app test: an app with its own server is started, tested and stopped' + (c.pass ? '' : '\n' + c.out));

  // The live look, with GitHub played by a small stand-in that answers from a table.
  const bin = path.join(tmp, 'fake-gh-live'); fs.mkdirSync(bin, { recursive: true });
  const table = path.join(bin, 'table.json');
  fs.writeFileSync(path.join(bin, 'gh'), '#!/usr/bin/env node\n' +
    "const a=process.argv.slice(2).join(' ');const t=JSON.parse(require('fs').readFileSync(" + JSON.stringify(table) + ",'utf8'));\n" +
    "const hit=t.find(([re])=>new RegExp(re).test(a));if(!hit)process.exit(1);console.log(JSON.stringify(hit[1]));\n");
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const env = { PATH: bin + path.delimiter + process.env.PATH, LIVE_LOOK_STEP_MS: '50' };
  const gh = (pr, deploys, state) => fs.writeFileSync(table, JSON.stringify([
    ['pulls/7$', pr], ['deployments\\?sha=abc123', deploys], ['deployments/1/statuses', state ? [{ state, environment_url: 'https://proof.example' }] : []],
    ['commits/abc123/check-runs', { check_runs: [{ name: 'Checks pass', app: { slug: 'github-actions' }, status: 'completed', conclusion: 'success' }] }],
    ['commits/abc123/status', { statuses: [] }], ['commits/abc123$', { parents: [{}, {}] }],
  ]));
  const look = (...a) => sh(dir, process.execPath, ['kit/live-look.js', '--pr', '7', '--wait', '1', ...a], env);
  const merged = { merged: true, state: 'closed', merge_commit_sha: 'abc123' };
  const setCfg = o => { const f = path.join(dir, 'kit.json'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), ...o }, null, 2)); };
  gh({ merged: false, state: 'open' }, [], '');
  let r = look();
  ok(r.status === 2 && /NOT MERGED YET/.test(r.stdout), 'live look: an open pull request is reported as not merged yet');
  gh(merged, [], '');
  r = look();
  ok(r.status === 0 && /LIVE LOOK: NOTHING LIVE YET/.test(r.stdout), 'live look: a project that is not live has nothing to look at');
  const gl = node(dir, 'kit/setup.js', 'go-live', '--url', 'https://proof.example/');
  ok(JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8')).liveUrl === 'https://proof.example' && /Live address noted/.test(gl.stdout), 'go-live notes the live address in kit.json');
  setCfg({ liveUrl: '' });
  r = look();
  ok(r.status === 0 && /LIVE LOOK: COULD NOT CHECK/.test(r.stdout) && /no "liveUrl"/.test(r.stdout), 'live look: a live project whose host reports nothing and has no address says it could not check, and why');
  gh(merged, [{ id: 1, environment: 'Production' }], 'success');
  r = look();
  ok(r.status === 0 && /LIVE LOOK: OK/.test(r.stdout) && /publish to Production: success/.test(r.stdout) && !/Checks pass/.test(r.stdout), 'live look: the host saying it published is OK, and our own check is not counted as the host');
  gh(merged, [{ id: 1, environment: 'Production' }], 'failure');
  r = look();
  ok(r.status === 1 && /LIVE LOOK: PROBLEM/.test(r.stdout) && /git revert --no-edit -m 1 abc123/.test(r.stdout), 'live look: a failed publish is a problem, with the undo command for a merge commit');
  let body = 'Proof App: Add item';
  const srv = http.createServer((q, res) => res.end(body));
  await new Promise(res => srv.listen(0, '127.0.0.1', res));
  setCfg({ liveUrl: 'http://127.0.0.1:' + srv.address().port });
  gh(merged, [], '');
  const lookAsync = () => new Promise(res => require('child_process').execFile(process.execPath, ['kit/live-look.js', '--pr', '7', '--wait', '1'], { cwd: dir, env: { ...process.env, ...env } }, (e, out) => res({ status: e ? e.code : 0, stdout: out })));
  r = await lookAsync();
  ok(r.status === 0 && /LIVE LOOK: OK/.test(r.stdout) && /live pages show what they should/.test(r.stdout), 'live look: with no word from the host, the live pages showing the right things is OK');
  body = 'Application error';
  r = await lookAsync();
  ok(r.status === 1 && /LIVE LOOK: PROBLEM/.test(r.stdout) && /did not show "Add item"/.test(r.stdout), 'live look: a live page that lost its content is a problem');

  // The preview look (kit.json "previewCheck"): before the merge, the pull request check on GitHub opens the preview
  // the host built and tests it there (--ci). A session reads what that step saw, and looks itself only without one.
  body = 'Proof App: Add item';
  const claudeMd = () => fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
  const wfFile = path.join(dir, '.github/workflows/pr-check.yml'), wfText = fs.readFileSync(wfFile, 'utf8');
  const STEP = require(path.join(tpl, 'kit/lib.js')).PREVIEW_STEP;
  ok(['kit/workflows/pr-check-node.yml', 'kit/workflows/pr-check-python.yml', '.github/workflows/pr-check.yml'].every(f => fs.readFileSync(path.join(tpl, f), 'utf8').includes('run: node ' + STEP + ' --pr "$PR_NUMBER"')) && wfText.includes(STEP)
    && !/secrets\./.test(wfText.replace(/^\s*#.*$/gm, '')) && !/:\s*write\b/.test(wfText), 'preview look: every copy of the pull request check ends with the preview step, with no secret and no write right');
  const prevCi = (extra = {}) => new Promise(res => require('child_process').execFile(process.execPath, ['kit/live-look.js', '--preview', '--ci', '--pr', '7', '--wait', '1'], { cwd: dir, env: { ...process.env, ...env, GITHUB_STEP_SUMMARY: '', ...extra } }, (e, out) => res({ status: e ? e.code : 0, stdout: out })));
  fs.writeFileSync(table, '[]');
  r = await prevCi();
  ok(r.status === 0 && /PREVIEW LOOK: NOT NEEDED/.test(r.stdout) && !/^::/m.test(r.stdout), 'preview look: where the setting is off the step ends at once, reads nothing and leaves no note');
  const pv = node(dir, 'kit/setup.js', 'preview-check', 'on'); node(dir, 'kit/setup.js', 'preview-check', 'on');
  ok(pv.status === 0 && JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8')).previewCheck === true && !claudeMd().includes('--preview') && check(dir).pass,
    'preview check: switching it on sets kit.json and adds nothing to the always-read files');
  fs.writeFileSync(wfFile, wfText.replace(STEP, 'kit/live-look.js --help'));
  c = check(dir);
  const refused = node(dir, 'kit/setup.js', 'preview-check', 'on');
  ok(!c.pass && /previewCheck" is on but the pull request check has no step that looks at the preview/.test(c.out) && refused.status !== 0, 'preview check: the check fails when the setting is on but the step has gone from the pull request check, and it cannot be switched on without the step');
  fs.writeFileSync(wfFile, wfText);
  const open = { merged: false, state: 'open', head: { sha: 'abc123' } };
  const local = 'http://127.0.0.1:' + srv.address().port;
  const quiet = [{ id: 9, name: 'Checks pass', app: { slug: 'github-actions' }, status: 'completed', conclusion: 'success', output: { annotations_count: 0 } }];
  // state/url: what the host reported for the commit. more: other marks on the commit, the host's comments, the checks GitHub ran, their notes.
  const ghPrev = (state, url, { statuses = [], comments = [], runs = quiet, notes = [], pr = open } = {}) => fs.writeFileSync(table, JSON.stringify([
    ['pulls/7$', pr], ['deployments\\?sha=abc123', state ? [{ id: 1, environment: 'Preview' }] : []], ['deployments/1/statuses', state ? [{ state, environment_url: url }] : []],
    ['commits/abc123/check-runs', { check_runs: runs }], ['check-runs/9/annotations', notes], ['commits/abc123/status', { statuses }], ['issues/7/comments', comments],
  ]));
  const sum = path.join(tmp, 'step-summary.md');
  ghPrev('success', local);
  r = await prevCi({ GITHUB_STEP_SUMMARY: sum });
  ok(r.status === 0 && /^::notice title=Preview look::PREVIEW LOOK: OK/m.test(r.stdout) && /PREVIEW LOOK: OK/.test(fs.readFileSync(sum, 'utf8')), 'preview look on GitHub: a preview that shows what it should passes and leaves its verdict as a note' + (r.status === 0 ? '' : '\n' + r.stdout));
  body = 'Application error';
  r = await prevCi();
  ok(r.status === 1 && /^::error title=Preview look::PREVIEW LOOK: PROBLEM/m.test(r.stdout) && /cannot merge, until the preview works/.test(r.stdout), 'preview look on GitHub: a broken preview fails the check, so the pull request cannot merge');
  body = 'Proof App: Add item';
  ghPrev('failure', local);
  r = await prevCi();
  ok(r.status === 1 && /PREVIEW LOOK: PROBLEM/.test(r.stdout) && /could not build the preview/.test(r.stdout), 'preview look on GitHub: a preview the host could not build fails the check');
  ghPrev('success', local, { statuses: [{ context: 'Some other tool', state: 'failure' }] });
  r = await prevCi();
  ok(r.status === 0 && /PREVIEW LOOK: OK/.test(r.stdout), 'preview look on GitHub: another tool\'s red mark on the commit is not a broken preview');
  const wall = http.createServer((q, res) => { res.statusCode = 401; res.end('Log in to Vercel'); });
  await new Promise(res => wall.listen(0, '127.0.0.1', res));
  ghPrev('success', 'http://127.0.0.1:' + wall.address().port);
  r = await prevCi();
  ok(r.status === 0 && /^::warning title=Preview look::PREVIEW LOOK: COULD NOT CHECK/m.test(r.stdout) && /asks for a login/.test(r.stdout) && /owner's choice/.test(r.stdout), 'preview look on GitHub: a host that asks for a login first is "could not check", never a pass and never a failure');
  // A host can also send the visitor to its login on another site. That page opens fine (200), and must not count as the app.
  const sso = http.createServer((q, res) => { res.statusCode = 302; res.setHeader('Location', 'http://127.0.0.1:' + wall2.address().port + '/login'); res.end(); });
  const wall2 = http.createServer((q, res) => { res.end('Proof App: Add item (log in)'); });
  await new Promise(res => wall2.listen(0, '127.0.0.1', res)); await new Promise(res => sso.listen(0, '127.0.0.1', res));
  ghPrev('success', 'http://127.0.0.1:' + sso.address().port);
  r = await prevCi();
  wall.close(); sso.close(); wall2.close();
  ok(r.status === 0 && /PREVIEW LOOK: COULD NOT CHECK/.test(r.stdout) && /asked for a login \(sent to 127\.0\.0\.1:/.test(r.stdout), 'preview look on GitHub: a preview that sends the visitor to a login on another site is "could not check", even when that page opens' + (/COULD NOT CHECK/.test(r.stdout) ? '' : '\n' + r.stdout));
  // A branch keeps one preview address, so the address alone says nothing about this commit: the host's word comes first.
  const vercelSays = [{ user: { login: 'vercel[bot]' }, body: '[Preview](https://proof-git-my-branch-acct.vercel.app)' }];
  ghPrev('', '', { comments: vercelSays });
  r = await prevCi();
  ok(r.status === 0 && /PREVIEW LOOK: COULD NOT CHECK/.test(r.stdout) && /said nothing on GitHub about this commit/.test(r.stdout) && !/\(preview\)|FAILED/.test(r.stdout), 'preview look on GitHub: with no word from the host on this commit, an older preview at the same address is never tested in its place');
  ghPrev('', '', { comments: vercelSays, statuses: [{ context: 'Vercel', state: 'pending' }] });
  r = await prevCi();
  ok(r.status === 0 && /PREVIEW LOOK: COULD NOT CHECK/.test(r.stdout) && /still building the preview when the wait ended/.test(r.stdout) && !/\(preview\)|FAILED/.test(r.stdout), 'preview look on GitHub: a preview the host has not finished is "could not check", and nothing is opened');

  // A session reads the note the step left, since it cannot open a preview itself.
  const prev = (...a) => new Promise(res => require('child_process').execFile(process.execPath, ['kit/live-look.js', '--preview', '--pr', '7', '--wait', '1', ...a], { cwd: dir, env: { ...process.env, ...env, GITHUB_STEP_SUMMARY: '' } }, (e, out) => res({ status: e ? e.code : 0, stdout: out })));
  const noted = message => ({ runs: [{ ...quiet[0], output: { annotations_count: 1 } }], notes: [{ title: 'Some other note', message: 'PREVIEW LOOK: OK. not ours' }, { title: 'Preview look', message }] });
  ghPrev('', '', noted('PREVIEW LOOK: PROBLEM. On the preview (x.example): Home answered 500 instead of 200'));
  r = await prev();
  ok(r.status === 1 && /PREVIEW LOOK: PROBLEM. On the preview \(x\.example\)/.test(r.stdout) && /Seen by the pull request's check on GitHub/.test(r.stdout) && !/::error/.test(r.stdout), 'preview look in a session: it reports the problem the check on GitHub found');
  ghPrev('', '', { ...noted('PREVIEW LOOK: OK. The preview shows what it should (x.example).'), pr: { merged: true, state: 'closed', head: { sha: 'abc123' } } });
  r = await prev();
  ok(r.status === 0 && /PREVIEW LOOK: OK/.test(r.stdout) && /Seen by the pull request's check/.test(r.stdout), 'preview look in a session: what the check saw can still be read after the pull request merged');
  ghPrev('', '', { runs: [{ ...quiet[0], status: 'in_progress', conclusion: null }] });
  r = await prev();
  const early = r;
  ghPrev('', '', { runs: [] });
  r = await prev();
  ok([early, r].every(x => x.status === 0 && /PREVIEW LOOK: COULD NOT CHECK/.test(x.stdout) && /had not finished when the wait ended/.test(x.stdout)), 'preview look in a session: while the check on GitHub is running or has not started, it says to run it again');
  // Without a note (an older pull request check, or a laptop), the session looks itself.
  ghPrev('success', local);
  r = await prev();
  ok(r.status === 0 && /PREVIEW LOOK: OK/.test(r.stdout) && /Turn on auto-merge/.test(r.stdout), 'preview look in a session: with no note from GitHub it opens the preview itself' + (r.status === 0 ? '' : '\n' + r.stdout));
  body = 'Application error';
  r = await prev();
  ok(r.status === 1 && /PREVIEW LOOK: PROBLEM/.test(r.stdout) && /Do not turn on auto-merge/.test(r.stdout), 'preview look in a session: a broken preview it opened itself is a problem, and auto-merge stays off');
  body = 'Proof App: Add item';
  const fromComments = require(path.join(tpl, 'kit/lib.js')).previewFromComments;
  ok(fromComments([{ user: { login: 'vercel[bot]' }, body: '| [Building](https://vercel.com/x/y) | [Preview](https://proof-git-my-branch-acct.vercel.app) |' }, { user: { login: 'someone-else' }, body: 'Try https://evil-site.vercel.app' }]) === 'https://proof-git-my-branch-acct.vercel.app'
    && fromComments([{ user: { login: 'someone-else' }, body: '[Preview](https://evil-site.vercel.app)' }]) === '', 'preview look: the address is taken only from the host\'s own comment, never from anyone else\'s link');
  ghPrev('success', 'http://127.0.0.1:1');
  r = await prev();
  ok(r.status === 0 && /PREVIEW LOOK: COULD NOT CHECK/.test(r.stdout) && /not allowed to open 127\.0\.0\.1:1/.test(r.stdout) && /left no word on the preview/.test(r.stdout) && /say in the hand-off/.test(r.stdout),
    'preview look in a session: an address this computer cannot open is "could not check", with the address named' + (/COULD NOT CHECK/.test(r.stdout) ? '' : '\n' + r.stdout));
  ghPrev('success', '');
  r = await prev();
  ok(r.status === 0 && /PREVIEW LOOK: COULD NOT CHECK/.test(r.stdout) && /posted no preview address/.test(r.stdout), 'preview look: no preview address from the host is "could not check"');
  const off = node(dir, 'kit/setup.js', 'preview-check', 'off');
  ok(off.status === 0 && JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8')).previewCheck === false && check(dir).pass, 'preview check: switching it off clears the setting');

  // The same-morning alarm: a check marked alert: 'now' is tried three times, then reported on its first bad run.
  let hits = 0;
  const down = http.createServer((q, res) => { hits++; res.statusCode = 500; res.end('down'); });
  await new Promise(res => down.listen(0, '127.0.0.1', res));
  const url = 'http://127.0.0.1:' + down.address().port + '/';
  fs.writeFileSync(path.join(dir, 'tools/health.js'), "module.exports = [{ name: 'Live site opens', type: 'url', alert: 'now', url: '" + url + "' }, { name: 'Outside service', type: 'url', url: '" + url + "' }];\n");
  const henv = { ...process.env, HEALTH_PREV: path.join(dir, 'prev.json'), HEALTH_RETRY_MS: '10' };
  fs.writeFileSync(henv.HEALTH_PREV, '{"failed":[]}');
  const h = await new Promise(res => require('child_process').execFile(process.execPath, ['kit/health-check.js'], { cwd: dir, env: henv }, (e, out) => res({ code: e ? e.code : 0, out })));
  srv.close(); down.close();
  ok(h.code === 1 && hits === 4 && /Live site opens \(down now\)/.test(h.out) && /Failed once.*Outside service/.test(h.out) && !/\*\*Outside service/.test(h.out), 'health: a check marked now is tried three times and reported the same morning; an ordinary check still waits for a second run');
}

// One command for all projects (template/fleet.js): status from GitHub, and an update that dry-runs every project,
// updates them one at a time and stops at the first whose checks fail.
{
  const next = freshProject('template-fleet');
  const man = JSON.parse(fs.readFileSync(path.join(next, 'kit/manifest.json'), 'utf8')); man.version = '9.9.9';
  fs.writeFileSync(path.join(next, 'kit/manifest.json'), JSON.stringify(man, null, 2));
  fs.writeFileSync(path.join(next, 'CHANGELOG.md'), '# Changelog\n\n## 9.9.9 — test\n- A change every project should hear about.\n\n' + fs.readFileSync(path.join(next, 'CHANGELOG.md'), 'utf8').replace('# Changelog\n\n', ''));
  fs.writeFileSync(path.join(next, 'template/PROJECTS.json'), JSON.stringify({ projects: [{ repo: 'example/fleet-a' }, { repo: 'example/fleet-b' }, { repo: 'example/fleet-c' }, { repo: 'example/gone' }] }));
  const bin = path.join(tmp, 'fake-gh-fleet'); fs.mkdirSync(bin, { recursive: true });
  const table = path.join(bin, 'table.json'), log = path.join(bin, 'calls.log');
  fs.writeFileSync(path.join(bin, 'gh'), '#!/usr/bin/env node\n' +
    "const fs=require('fs');const a=process.argv.slice(2).join(' ');fs.appendFileSync(" + JSON.stringify(log) + ",a.slice(0,200)+'\\n');const t=JSON.parse(fs.readFileSync(" + JSON.stringify(table) + ",'utf8'));\n" +
    "const hit=t.find(([re])=>new RegExp(re).test(a));if(!hit)process.exit(1);console.log(typeof hit[1]==='string'?hit[1]:JSON.stringify(hit[1]));\n");
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  // A stand-in npm that only notes it was called: the update must never install a project's packages by itself.
  fs.writeFileSync(path.join(bin, 'npm'), '#!/usr/bin/env node\nrequire("fs").appendFileSync(' + JSON.stringify(log) + ', "NPM " + process.argv.slice(2).join(" ") + "\\n");\n');
  fs.chmodSync(path.join(bin, 'npm'), 0o755);
  const env = { PATH: bin + path.delimiter + process.env.PATH, LIVE_LOOK_STEP_MS: '50' };
  const L = (...n) => n.map(name => ({ name }));
  fs.writeFileSync(table, JSON.stringify([
    ['repos/example/fleet-a/contents/kit.json', { kitVersion: '1.0.11', live: true, approach: 'web-previews' }],
    ['repos/example/fleet-a/issues', [{ number: 13, title: 'Add the Supabase keys', labels: L('owner-step', 'P1') }, { number: 14, title: 'Save gifts', labels: L('P1') }, { number: 20, title: 'Health check: something broke', labels: L('health-check') }]],
    ['repos/example/fleet-a/pulls', [{ number: 9, title: 'Old one', created_at: '2026-01-01T00:00:00Z' }]],
    ['repos/example/fleet-a/actions/runs.*status=skipped', { total_count: 4 }], ['repos/example/fleet-a/actions/runs', { total_count: 40 }],
    ['repos/example/fleet-a$', { name: 'fleet-a' }],
    ['repos/example/fleet-b/contents/kit.json', { kitVersion: '9.9.9', live: false, approach: 'tool' }], ['repos/example/fleet-b/(issues|pulls)', []], ['repos/example/fleet-b/actions', { total_count: 2 }], ['repos/example/fleet-b$', { name: 'fleet-b' }],
    ['repos/example/fleet-c$', { name: 'fleet-c' }],
  ]));
  const st = sh(next, process.execPath, ['template/fleet.js', 'status'], env);
  ok(/fleet-a: kit 1\.0\.11 \(BEHIND\) \| live \| your steps 1 \(#13 Add the Supabase keys\) \| health PROBLEM #20 .*open tasks 1 \| unmerged pull requests #9 Old one \| about 36 min/.test(st.stdout)
    && /fleet-b: kit 9\.9\.9 \| not live/.test(st.stdout) && /fleet-c: not on the kit yet/.test(st.stdout) && /gone: NOT REACHABLE/.test(st.stdout) && /TOTAL: about 36 GitHub minutes.*Your steps waiting: 1\. Health problems: 1\. Behind on the kit: 1\. Not reachable: gone/.test(st.stdout),
    'fleet status: one line per project with kit version, steps, health, unmerged pull requests and minutes; unreachable and not-yet-moved projects are named, never guessed' + (/TOTAL/.test(st.stdout) ? '' : '\n' + st.stdout + st.stderr));

  // Two stand-in projects, each with its own "GitHub" (a bare repo) to push to. The second has a failing check.
  const mk = (name, checks) => {
    const dir = freshProject(name);
    node(dir, 'kit/setup.js', 'init', '--name', name, '--approach', 'tool', '--no-github', '--owner', 'tester');
    if (checks) fs.writeFileSync(path.join(dir, 'tools/checks.js'), checks);
    commitAll(dir);
    const bare = path.join(tmp, 'remotes', name + '.git'); fs.mkdirSync(bare, { recursive: true });
    sh(bare, 'git', ['init', '-q', '--bare', '-b', 'main']);
    sh(dir, 'git', ['remote', 'set-url', 'origin', bare]); sh(dir, 'git', ['push', '-q', 'origin', 'main', '--no-verify']);
    return { dir, bare };
  };
  const a = mk('fleet-a'), b = mk('fleet-b', "module.exports = [['Always broken', 'node', ['-e', 'process.exit(1)']]];\n");
  const before = JSON.parse(fs.readFileSync(path.join(a.dir, 'kit.json'), 'utf8')).kitVersion;
  const dry = sh(next, process.execPath, ['template/fleet.js', 'update', '--root', tmp, '--dry-run'], env);
  ok(/ready\s+fleet-a: kit .* -> 9\.9\.9/.test(dry.stdout) && /skip\s+fleet-c: no checkout/.test(dry.stdout) && /A change every project should hear about/.test(dry.stdout) && /Dry run: nothing was written/.test(dry.stdout)
    && JSON.parse(fs.readFileSync(path.join(a.dir, 'kit.json'), 'utf8')).kitVersion === before, 'fleet update: the dry run says what is ready, what is skipped and why, shows the changelog once, and writes nothing');
  fs.writeFileSync(table, JSON.stringify([['-X POST repos/\\{owner\\}/\\{repo\\}/pulls', { number: 5, html_url: 'https://example/pull/5' }], ['auto_merge', { enabled: true }], ['pulls/5$', { merged: true, state: 'closed', merge_commit_sha: 'abc123' }]]));
  fs.writeFileSync(log, '');
  const up = sh(next, process.execPath, ['template/fleet.js', 'update', '--root', tmp, '--wait', '1'], env);
  const pushed = sh(a.bare, 'git', ['show', 'chore/kit-9.9.9:kit.json']).stdout || '{}';
  const calls = fs.readFileSync(log, 'utf8');
  ok(up.status === 1 && /pushed\s+fleet-a: pull request #5 .*auto-merge on/.test(up.stdout) && JSON.parse(pushed).kitVersion === '9.9.9' && /title=Update the kit to 9\.9\.9/.test(calls) && /pilot\s+fleet-a #5: LIVE LOOK/.test(up.stdout),
    'fleet update: the pilot is copied, checked, pushed and gets a pull request with auto-merge, then its live look before any other project' + (/pushed/.test(up.stdout) ? '' : '\n' + up.stdout + up.stderr));
  ok(/STOPPED at fleet-b: its checks did not pass/.test(up.stdout) && /Updated 1 of 2/.test(up.stdout) && JSON.parse(fs.readFileSync(path.join(b.dir, 'kit.json'), 'utf8')).kitVersion === before
    && sh(b.dir, 'git', ['status', '--porcelain']).stdout === '' && sh(b.bare, 'git', ['branch', '--list', 'chore/*']).stdout === '',
    'fleet update: a project whose checks fail stops the run, is put back as it was, and nothing is pushed for it');
  ok(fs.existsSync(path.join(a.dir, 'package-lock.json')) && !/^NPM /m.test(calls), 'fleet update: a project\'s packages are never installed unless --install is given');
  // An update that may loosen a check waits for the owner.
  {
    const { holdReasons, checkNames } = require(path.join(next, 'template/fleet.js'));
    const g = path.join(tmp, 'hold-test'); fs.mkdirSync(path.join(g, '.githooks'), { recursive: true });
    sh(g, 'git', ['init', '-q']); fs.writeFileSync(path.join(g, '.githooks/pre-push'), 'a\n'); fs.writeFileSync(path.join(g, 'notes.txt'), 'a\n');
    sh(g, 'git', ['add', '-A']); sh(g, 'git', ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-q', '-m', 'one']);
    const run = s => ({ stdout: s, stderr: '' });
    const was = checkNames(run('ok      Alpha\nFAILED  Beta\nnote    not a check\n\nALL GOOD.')), now = checkNames(run('ok      Alpha\nok      Gamma'));
    fs.appendFileSync(path.join(g, 'notes.txt'), 'b\n'); sh(g, 'git', ['add', '-A']);
    const plain = holdReasons(g, was, was);
    fs.appendFileSync(path.join(g, '.githooks/pre-push'), 'b\n'); sh(g, 'git', ['add', '-A']);
    const guarded = holdReasons(g, was, now);
    ok(!plain.length && guarded.some(r => /gone or renamed: Beta/.test(r)) && guarded.some(r => /guards merges: \.githooks\/pre-push/.test(r)),
      'fleet update: an update that drops a check or changes what guards merges waits for the owner; an ordinary one does not' + (plain.length ? '\n' + plain.join('; ') : ''));
  }
  // Paid keys live only at the host: a workflow that pull requests start gets no secret.
  {
    const { lintWorkflow } = require(path.join(next, 'kit/lint-workflows.js'));
    const wf = 'on:\n  pull_request:\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-latest\n    env:\n      K: ${{ secrets.AI_KEY }}\n      G: ${{ secrets.GITHUB_TOKEN }}\n';
    ok(lintWorkflow('a.yml', wf).some(m => /no secret except GITHUB_TOKEN/.test(m)) && !lintWorkflow('b.yml', wf.replace(/ +K:.*\n/, '')).length
      && !lintWorkflow('c.yml', wf.replace('pull_request', 'workflow_dispatch')).length,
      'workflow rules: a workflow that pull requests start may use only GITHUB_TOKEN; a click-started one may use its secrets');
  }
  // A project whose own rules are long: the dry run says so before anything is written.
  fs.appendFileSync(path.join(b.dir, 'RULES.md'), '\n' + '- A long rule of this project, with its why and its check.\n'.repeat(120));
  commitAll(b.dir); sh(b.dir, 'git', ['push', '-q', 'origin', 'HEAD:main', '--no-verify']);
  const big = sh(next, process.execPath, ['template/fleet.js', 'update', '--root', tmp, '--only', 'fleet-b', '--dry-run'], env);
  ok(/skip\s+fleet-b: the files every session reads would be \d+ characters with the new kit \(limit 9,000\)/.test(big.stdout) && /Nothing to update/.test(big.stdout),
    'fleet update: a project whose always-read files would pass the limit is skipped in the dry run, with the sizes' + (/skip/.test(big.stdout) ? '' : '\n' + big.stdout + big.stderr));
}

// Building blocks (template/blocks): a block is copied into a project without overwriting anything, its test joins the
// project's checks and passes straight away, and adding it twice changes nothing.
{
  const dir = freshProject('blocks');
  node(dir, 'kit/setup.js', 'init', '--name', 'Blocks App', '--approach', 'web-previews', '--no-github', '--owner', 'tester');
  fs.mkdirSync(path.join(dir, 'api'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'api/_auth.js'), "// this app's own sign-in helper\nmodule.exports = { signedIn: async () => false, allow: async () => true };\n");
  const add = (...a) => node(tpl, 'template/blocks/add.js', ...a, '--project', dir);
  const list = node(tpl, 'template/blocks/add.js', 'list').stdout;
  ok(/error-log: .*Proven in a live app/.test(list) && /ai-call: /.test(list), 'blocks: the list names each block, what it is and which app proved it');
  const dry = add('error-log', '--dry-run');
  ok(/DRY RUN/.test(dry.stdout) && !has(dir, 'api/_errorlog.js'), 'blocks: a dry run says what it would do and writes nothing');
  const a1 = add('error-log');
  const checks = () => fs.readFileSync(path.join(dir, 'tools/checks.js'), 'utf8');
  ok(a1.status === 0 && has(dir, 'api/errors.js') && has(dir, 'public/errors.js') && has(dir, 'supabase/error-log.sql') && /tools\/test-error-log\.js/.test(checks())
    && /^ERROR_LOG_TOKEN=/m.test(fs.readFileSync(path.join(dir, '.env.example'), 'utf8')) && JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8')).blocks['error-log'] === 1
    && /WIRING LEFT TO DO/.test(a1.stdout) && /THE OWNER'S STEPS/.test(a1.stdout), 'blocks: error-log is copied in, its settings and test are added, and the wiring and owner steps are printed');
  const a2 = add('ai-call');
  ok(/KEPT YOURS.*api\/_auth\.js/.test(a2.stdout) && /this app's own sign-in helper/.test(fs.readFileSync(path.join(dir, 'api/_auth.js'), 'utf8')) && has(dir, 'api/_ai.js'), 'blocks: a file the project already has is never overwritten');
  fs.copyFileSync(path.join(tpl, 'template/blocks/ai-call/files/api/_auth.js'), path.join(dir, 'api/_auth.js'));
  const c = check(dir);
  ok(c.pass && /ok\s+Error log: clean/.test(c.out) && /ok\s+AI call: key stays/.test(c.out), 'blocks: both blocks\' tests run in the project\'s check and pass straight after the copy' + (c.pass ? '' : '\n' + c.out));
  const before = checks();
  const again = add('error-log');
  ok(/already there: api\/_errorlog\.js/.test(again.stdout) && checks() === before, 'blocks: adding a block twice changes nothing');
  ok(node(tpl, 'template/blocks/add.js', 'error-log').status !== 0, 'blocks: refuses to copy a block into the template itself');
}

// Gaps found moving a real project onto the kit: a project's own permission lines survive an update, a project's own file is
// never deleted for carrying a kit file's name, "screenshots: false" is not a browser, and a project with its own deploy workflow needs no live look.
{
  const kitNow = freshProject('template-now');
  const dir = freshProject('perms');
  node(dir, 'kit/setup.js', 'init', '--name', 'Perms App', '--approach', 'web-no-previews', '--no-github', '--owner', 'tester');
  const sf = path.join(dir, '.claude/settings.json'), kf = path.join(dir, 'kit.json');
  const J = f => JSON.parse(fs.readFileSync(f, 'utf8'));
  const st = J(sf); st.permissions.deny.push('Read(./docs/archive/**)'); st.permissions.allow.push('Bash(npm test:*)');
  fs.writeFileSync(sf, JSON.stringify(st, null, 2) + '\n');
  const cfg0 = J(kf); delete cfg0.permissions; fs.writeFileSync(kf, JSON.stringify(cfg0, null, 2));   // as an older project
  const dry = node(dir, path.join(kitNow, 'kit/sync.js'), kitNow, '--dry-run', '--no-github');
  ok(/kept the "deny" line/.test(dry.stdout) && /NOT KEPT: "allow" line.*npm test/.test(dry.stdout) && J(sf).permissions.allow.includes('Bash(npm test:*)'), 'permissions: the dry run says which hand-added lines are kept and which are not, and writes nothing');
  node(dir, path.join(kitNow, 'kit/sync.js'), kitNow, '--no-github');
  ok(J(sf).permissions.deny.includes('Read(./docs/archive/**)') && !J(sf).permissions.allow.includes('Bash(npm test:*)') && J(kf).permissions.deny.join() === 'Read(./docs/archive/**)' && J(sf).permissions.allow.includes('Bash(node kit/check.js)'),
    'permissions: an update keeps a hand-added deny line (moved into kit.json), drops a hand-added allow line, and keeps the kit\'s own lines');
  const again = node(dir, path.join(kitNow, 'kit/sync.js'), kitNow, '--dry-run', '--no-github');
  ok(!/settings\.json/.test(again.stdout), 'permissions: a second update finds nothing to change in the settings file');
  const c1 = J(kf); c1.permissions.allow = ['Bash(npm test:*)']; fs.writeFileSync(kf, JSON.stringify(c1, null, 2));
  ok(!check(dir).pass, 'permissions: the check notices a kit.json permission line missing from the settings file');
  node(dir, 'kit/setup.js', 'apply');
  ok(J(sf).permissions.allow.includes('Bash(npm test:*)') && check(dir).pass, 'permissions: an allow line the owner put in kit.json is added by apply, and the check passes');

  // The project switches the deploy module off and keeps a deploy workflow of its own.
  node(dir, 'kit/setup.js', 'disable', 'deploy');
  const own = path.join(dir, '.github/workflows/check-and-deploy.yml');
  fs.writeFileSync(own, 'name: Mine\non:\n  workflow_dispatch:\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 5\n    steps:\n      - run: echo mine\n');
  const ap = node(dir, 'kit/setup.js', 'apply');
  ok(/LEFT ALONE .*check-and-deploy\.yml/.test(ap.stdout) && fs.readFileSync(own, 'utf8').includes('echo mine'), 'own files: apply never deletes a project\'s own file that carries a kit file\'s name, and says to rename it');
  fs.renameSync(own, path.join(dir, '.github/workflows/deploy-mine.yml'));
  const wf = body => fs.writeFileSync(path.join(dir, '.github/workflows/nightly.yml'), 'name: Nightly\non:\n  schedule:\n    - cron: "0 6 * * *"\n  workflow_dispatch:\npermissions:\n  contents: read\njobs:\n  a:\n    runs-on: ubuntu-latest\n    timeout-minutes: 2\n    steps:\n' + body);
  const c2 = J(kf); c2.workflowBudget = { 'deploy-mine.yml': { triggers: ['workflow_dispatch'], maxTimeout: 15, reason: 'own deploy' }, 'nightly.yml': { triggers: ['schedule', 'workflow_dispatch'], maxTimeout: 2, crons: 1, reason: 'test' } };
  fs.writeFileSync(kf, JSON.stringify(c2, null, 2));
  wf('      - run: node tools/deploy.js --target beta\n        env:\n          screenshots: false\n');
  let c = check(dir);
  ok(c.pass, 'browsers: a timed workflow that switches screenshots off passes' + (c.pass ? '' : '\n' + c.out));
  wf('      - run: npx playwright install chromium\n');
  ok(!check(dir).pass, 'browsers: a timed workflow that installs a browser still fails');
  wf('      - run: echo hi\n');
  const look = sh(dir, process.execPath, ['kit/live-look.js', '--sha', 'abc123', '--wait', '1'], { LIVE_LOOK_STEP_MS: '50' });
  ok(/LIVE LOOK: NOT NEEDED/.test(look.stdout), 'own deploy: a project that publishes by its own workflow (no deploy module) needs no live look after a merge');
}

// In a public repo, only the owner's and collaborators' issues are work, unless someone with access gave a P label.
{
  const { planTasks } = require(path.join(tpl, 'kit/lib.js'));
  const I = (number, assoc, labels = [], login = 'x') => ({ number, title: 't' + number, body: '', labels: labels.map(name => ({ name })), assignees: [], author_association: assoc, user: { login } });
  const p = planTasks([I(1, 'NONE'), I(2, 'CONTRIBUTOR', ['needs-input']), I(3, 'NONE', ['P2']), I(4, 'OWNER'), I(5, 'NONE', ['health-check'])], { me: 'me' });
  ok(p.next.number === 3 && p.outside.map(i => i.number).join() === '1,2' && !p.asks.length && p.health.length === 1,
    'public repos: outside people\'s issues are never offered or quoted, unless someone with access gave them a P label (the health check\'s own still count)');
  ok(planTasks([I(7, 'NONE', [], 'me')], { me: 'me' }).next.number === 7, 'public repos: your own issues always count');
}

// A stranger's first setup: nothing merges by itself until they choose it, the starter text goes, and the repo
// remembers which template it was made from.
{
  const dir = freshProject('starter');
  const bin = path.join(tmp, 'fake-gh-starter'); fs.mkdirSync(bin, { recursive: true });
  fs.writeFileSync(path.join(bin, 'gh'), "#!/usr/bin/env node\nconst a = process.argv.slice(2).join(' ');\nif (/template_repository/.test(a)) console.log('someone/app-starter');\n");
  fs.chmodSync(path.join(bin, 'gh'), 0o755);
  const before = fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8');
  ok(/<!-- starter:start -->/.test(fs.readFileSync(path.join(dir, 'README.md'), 'utf8')), 'starter: the template\'s front page explains how to start');
  ok(/## First session: run the kickoff/.test(before) && /kit\/guides\/kickoff\.md/.test(before) && has(dir, 'kit/guides/kickoff.md') && has(dir, '.claude/skills/kickoff/SKILL.md') && has(dir, 'LICENSE'),
    'starter: the file every session loads tells a new owner\'s Claude to run the kickoff');
  sh(dir, 'git', ['remote', 'set-url', 'origin', 'https://github.com/newperson/my-recipes.git']);
  ok(/NEW PROJECT: whatever the owner typed/.test(node(dir, 'kit/session-start.js').stdout), 'starter: the session summary of a fresh copy says to run the kickoff');
  // A copy that keeps the starter's own name is still a new project, because GitHub says it was made from a template.
  sh(dir, 'git', ['remote', 'set-url', 'origin', 'https://github.com/newperson/app-starter.git']);
  const fake0 = path.join(tmp, 'fake-gh-samename'); fs.mkdirSync(fake0, { recursive: true });
  fs.writeFileSync(path.join(fake0, 'gh'), "#!/usr/bin/env node\nconst a = process.argv.join(' ');\nif (/template_repository/.test(a)) console.log('someone/app-starter'); else if (/(issues|pulls)/.test(a)) console.log('[]');\n");
  fs.chmodSync(path.join(fake0, 'gh'), 0o755);
  const same = sh(dir, process.execPath, ['kit/session-start.js'], { PATH: fake0 + path.delimiter + process.env.PATH }).stdout;
  ok(/NEW PROJECT/.test(same) && !/THIS IS THE TEMPLATE/.test(same), 'starter: a copy named like the starter is still treated as a new project');
  sh(dir, 'git', ['remote', 'set-url', 'origin', 'https://github.com/newperson/my-recipes.git']);
  const r = sh(dir, process.execPath, ['kit/setup.js', 'init', '--name', 'My App', '--approach', 'tool'], { PATH: bin + path.delimiter + process.env.PATH });
  const c = JSON.parse(fs.readFileSync(path.join(dir, 'kit.json'), 'utf8'));
  const readme = fs.readFileSync(path.join(dir, 'README.md'), 'utf8');
  ok(r.status === 0 && c.goLive === 'after-tap', 'starter: a new project waits for the owner\'s tap unless they choose to merge by itself');
  ok(!/starter:|App starter/.test(readme) && readme.startsWith('# My App'), 'starter: setup removes the starter text from the project\'s own front page');
  ok(!/starter:|First session: run the kickoff/.test(fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8')) && !has(dir, 'LICENSE') && !/NEW PROJECT/.test(node(dir, 'kit/session-start.js').stdout),
    'starter: once set up, the kickoff note and the starter\'s licence are gone and the summary stops saying new');
  ok(c.templateRepo === 'someone/app-starter', 'starter: a repo made with "Use this template" remembers where updates come from');
  ok(check(dir).pass, 'starter: checks pass');
}

// What every session reads stays small.
{
  const dir = path.join(tmp, 'tool');
  const always = ['CLAUDE.md', 'kit/KIT.md', 'RULES.md'].reduce((n, f) => n + fs.readFileSync(path.join(dir, f), 'utf8').length, 0);
  const ss = node(dir, 'kit/session-start.js').stdout.length;
  console.log('note    Read at every session start: ' + always + ' characters of rules + ' + ss + ' of summary (about ' + Math.round((always + ss) / 4) + ' tokens)');
  ok(always + ss < 12000, 'session start stays under about 3,000 tokens');
  // The kit's own share has a ceiling, so a kit update can never push a project with long rules of its own over the limit.
  const kitMd = fs.readFileSync(path.join(tpl, 'kit/KIT.md'), 'utf8').length;
  ok(kitMd <= 3500, 'kit/KIT.md stays within 3,500 characters (it is ' + kitMd + '): a longer one blocks updates for projects with long rules; move detail into a guide');
}

fs.rmSync(tmp, { recursive: true, force: true });
console.log('\n' + (bad ? bad + ' FAILED' : 'ALL APPROACHES GOOD.'));
process.exitCode = bad ? 1 : 0;
})();
