// Sets a project up from kit.json, and changes its modules later. Claude runs it; the owner never has to.
//   node kit/setup.js init --name "My App" --summary "..." --approach web-previews --stack node
//        --team no --golive after-tap --use personal [--users yes] [--owner <login>] [--no-github]
//   node kit/setup.js apply            install what kit.json asks for, remove what it does not (safe to re-run)
//   node kit/setup.js enable <module>  /  disable <module>
//   node kit/setup.js go-live [--url https://...]  the app is live: switch on the daily health check and note its address
//   node kit/setup.js preview-check on|off   a look at each pull request's preview before it merges (kit/guides/proof.md)
//   node kit/setup.js labels           create any missing issue labels on GitHub (needs gh)
//   node kit/setup.js tasks [--dry-run]  after a move to the kit merges: docs/migration-tasks.md becomes issues
// Kit file: replaced by updates.
'use strict';
const fs = require('fs');
const path = require('path');
const { PREVIEW_STEP, root, read, readJSON, exists, gh, run, parseMigrationTasks, migrationLayoutProblem, settingsWith } = require('./lib');
process.chdir(root);

const args = process.argv.slice(2);
const cmd = args[0];
const opt = (k, d) => { const i = args.indexOf('--' + k); return i < 0 ? d : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
const man = readJSON('kit/manifest.json');
const abs = f => path.join(root, f);
const write = (f, s) => { fs.mkdirSync(path.dirname(abs(f)), { recursive: true }); fs.writeFileSync(abs(f), s); };
const saveCfg = c => write('kit.json', JSON.stringify(c, null, 2) + '\n');
const say = s => console.log(s);
const fail = s => { console.error('setup: ' + s); process.exit(1); };

function apply() {
  const c = readJSON('kit.json');
  const on = new Set([...(c.modules || []), ...(c.team ? ['team'] : [])]);
  const stack = (man.stacks || {})[c.stack || 'node'] || fail('unknown stack "' + c.stack + '" (node or python)');
  const done = [];
  const install = (src, dest) => { if (read(dest) !== read(src)) { write(dest, read(src)); done.push('installed ' + dest); } };
  for (const [s, d] of Object.entries(stack.install)) install(s, d);
  for (const [name, m] of Object.entries(man.modules)) {
    if (on.has(name)) {
      for (const [s, d] of Object.entries(m.install)) install(s, d);
      for (const [s, d] of Object.entries(m.seed || {})) if (!exists(d)) { write(d, read(s).replace(/OWNER_LOGIN/g, c.owner || 'OWNER_LOGIN')); done.push('created ' + d); }
    } else {
      // Kit-installed copies go when a module is off. Seeded files are the project's and stay.
      // Only the kit's own copy is removed: a file of the project's that happens to carry the same name is never deleted.
      for (const [s, d] of Object.entries(m.install)) if (exists(d)) {
        if (read(d) === read(s)) { fs.rmSync(abs(d)); done.push('removed ' + d + ' (module ' + name + ' is off)'); }
        else done.push('LEFT ALONE ' + d + ': it carries the name of a kit file for the "' + name + '" module, which is off, but it is not the kit\'s copy. Rename it (the kit owns that name), and give it a kit.json workflowBudget line if it is a workflow');
      }
    }
  }
  // The template's own commented deploy-key line belongs only to projects with the deploy module.
  const env = read('.env.example');
  if (!on.has('deploy') && /^# DEPLOY_TOKEN=.*\n/m.test(env)) { write('.env.example', env.replace(/^# DEPLOY_TOKEN=.*\n/m, '').replace(/\n{3,}/g, '\n\n').replace(/\n+$/, '\n')); done.push('removed the unused DEPLOY_TOKEN line from .env.example (no deploy module)'); }
  // This project's own permission lines (kit.json "permissions") go back into the kit's settings file.
  const merged = settingsWith(read('.claude/settings.json'), c.permissions);
  if (merged !== read('.claude/settings.json')) { write('.claude/settings.json', merged); done.push('put kit.json "permissions" lines into .claude/settings.json'); }
  say(done.length ? done.join('\n') : 'Nothing to change: the project already matches kit.json.');
}

function labels() {
  // Only the missing labels are created, so an update can re-run this safely.
  const have = run('gh', ['api', 'repos/{owner}/{repo}/labels?per_page=100', '--jq', '.[].name'], { timeout: 10000 });
  if (have === null) { say('Labels: could not read them from GitHub (no gh or no access). Run "node kit/setup.js labels" where gh works.'); return; }
  const existing = new Set(have.split('\n').map(s => s.trim().toLowerCase()).filter(Boolean));
  const made = [], failed = [];
  const c0 = readJSON('kit.json', {});
  const want = { ...man.labels };
  if ((c0.modules || []).includes('selfship') && c0.selfShip && c0.selfShip.label) want[c0.selfShip.label] = ['0e8a16', 'Opened by the app for the self-ship writer (kit/guides/self-ship.md)'];
  for (const [name, [color, description]] of Object.entries(want)) {
    if (existing.has(name.toLowerCase())) continue;
    const r = run('gh', ['api', '-X', 'POST', 'repos/{owner}/{repo}/labels', '-f', 'name=' + name, '-f', 'color=' + color, '-f', 'description=' + description], { timeout: 10000 });
    (r !== null ? made : failed).push(name);
  }
  say('Labels: ' + (made.length ? 'created ' + made.join(', ') : 'all already there') + (failed.length ? '; GitHub refused ' + failed.join(', ') : '') + '.');
}

// After a move to the kit merges: every row of docs/migration-tasks.md becomes an issue (or labels and a
// Needs line on the issue it already is). Each new issue's number is written back into the file at once, so a re-run
// never makes a second copy. When all rows are done the file is deleted; commit that in a small pull request.
function tasks() {
  const F = 'docs/migration-tasks.md';
  if (!exists(F)) return say('No ' + F + ': nothing to turn into issues.');
  const dry = args.includes('--dry-run');
  const problem = migrationLayoutProblem(read(F));
  if (problem) fail(F + ' has an ' + problem + '. Nothing was created. Rewrite it into the table in template/MIGRATE.md (Format), with each task that is already an issue as #number in the Issue column, then run this again.');
  const rows = parseMigrationTasks(read(F));
  if (!rows.length) fail(F + ' has no task rows (format: template/MIGRATE.md).');
  // Check every row before anything is created: a note in the Labels column must not become a label,
  // and a Needs line that names no row or issue must not be skipped quietly.
  const ghLabels = (run('gh', ['api', 'repos/{owner}/{repo}/labels?per_page=100', '--jq', '.[].name'], { timeout: 10000 }) || '').split('\n').map(x => x.trim().toLowerCase()).filter(Boolean);
  const known = new Set([...Object.keys(man.labels), ...ghLabels].map(x => x.toLowerCase()));
  const rowNums = new Set(rows.map(r => r.row));
  const bad = [];
  for (const r of rows) {
    for (const l of r.labels) if (!known.has(l.toLowerCase())) bad.push('row ' + r.row + ': "' + l + '" is not a label (kit labels: ' + Object.keys(man.labels).join(', ') + '; move notes to the last column)');
    if (r.needsText.trim() && !r.needsRows.length && !r.needsIssues.length) bad.push('row ' + r.row + ': Needs "' + r.needsText + '" names no row or issue (write "row 3", "rows 3 to 5" or "#41")');
    for (const n of r.needsRows) if (!rowNums.has(n)) bad.push('row ' + r.row + ': Needs names row ' + n + ', which is not in the file');
  }
  if (bad.length) fail('Nothing was created. Fix these in ' + F + ' first:\n- ' + bad.join('\n- '));
  const api = (method, url, body) => run('gh', ['api', '-X', method, url, ...(body ? ['--input', '-'] : [])], { input: body ? JSON.stringify(body) : undefined, timeout: 15000 });
  if (!dry) labels();
  let text = read(F);
  for (const r of rows.filter(r => !r.issue)) {
    if (dry) { say('would create: row ' + r.row + ' "' + r.title + '" [' + r.labels.join(', ') + ']'); continue; }
    const made = api('POST', 'repos/{owner}/{repo}/issues', { title: r.title, body: r.what || r.title, labels: r.labels });
    const n = made && JSON.parse(made).number;
    if (!n) fail('GitHub refused to create row ' + r.row + ' ("' + r.title + '"). Rows done so far have their number in ' + F + '; fix the cause and re-run.');
    r.issue = n;
    text = text.replace(new RegExp('^(\\|\\s*' + r.row + '\\s*\\|)\\s*\\|', 'm'), '$1 #' + n + ' |');
    write(F, text);
    say('created #' + n + ' (row ' + r.row + ') ' + r.title);
  }
  const num = new Map(rows.map(r => [r.row, r.issue]));
  for (const r of rows) {
    const needs = [...r.needsRows.map(x => num.get(x)), ...r.needsIssues].filter(Boolean);
    if (dry) { if (r.issue) say('would update #' + r.issue + ': labels [' + r.labels.join(', ') + ']' + (needs.length ? ', Needs #' + needs.join(', #') : '')); continue; }
    if (r.labels.length) api('POST', 'repos/{owner}/{repo}/issues/' + r.issue + '/labels', { labels: r.labels });
    if (needs.length) {
      const body = (gh('repos/{owner}/{repo}/issues/' + r.issue, '--jq', '.body // ""') || '');
      if (!/^\**Needs:?/mi.test(body)) api('PATCH', 'repos/{owner}/{repo}/issues/' + r.issue, { body: body + '\n\n**Needs:** ' + needs.map(x => '#' + x).join(', ') });
    }
  }
  if (dry) return say('Dry run: nothing changed on GitHub.');
  fs.rmSync(abs(F));
  say('All ' + rows.length + ' rows are issues. Deleted ' + F + ': commit that in a small pull request (it finishes the move).');
}

if (cmd === 'apply') apply();
else if (cmd === 'tasks') tasks();
else if (cmd === 'labels') labels();
else if (cmd === 'enable' || cmd === 'disable') {
  const m = args[1];
  if (!man.modules[m]) fail('no module "' + m + '". Modules: ' + Object.keys(man.modules).join(', '));
  const c = readJSON('kit.json');
  if (m === 'team') c.team = cmd === 'enable';
  else c.modules = cmd === 'enable' ? [...new Set([...(c.modules || []), m])] : (c.modules || []).filter(x => x !== m);
  if (m === 'selfship' && cmd === 'enable' && !c.selfShip) {
    c.selfShip = { label: 'self-ship', titlePrefix: 'Self-ship: ', folder: 'content/', writer: 'docs/SELF-SHIP-WRITER.md' };
    say('Added kit.json "selfShip" with placeholder values: set its label, titlePrefix and folder, then fill docs/SELF-SHIP-WRITER.md (kit/guides/self-ship.md).');
  }
  saveCfg(c); apply();
} else if (cmd === 'go-live') {
  const c = readJSON('kit.json');
  c.live = true; c.modules = [...new Set([...(c.modules || []), 'health'])];
  const url = opt('url', '');
  if (typeof url === 'string' && /^https:\/\//.test(url)) c.liveUrl = url.replace(/\/+$/, '');
  saveCfg(c); apply();
  say('Health check on. Next: fill tools/health.js with one check per host, login and key (mark the live site check alert: \'now\').'
    + (c.liveUrl ? ' Live address noted: ' + c.liveUrl + '.' : ' No live address noted: set "liveUrl" in kit.json (or run this again with --url https://...) so the live look after each merge can open it.'));
} else if (cmd === 'preview-check') {
  // The owner's choice for an app that holds personal data or takes money. kit.json records it; the look itself is
  // a step of the pull request check on GitHub, so a broken preview fails the check every merge waits for.
  const want = args[1];
  if (want !== 'on' && want !== 'off') fail('say on or off: node kit/setup.js preview-check on');
  const c = readJSON('kit.json');
  if (want === 'on' && c.approach !== 'web-previews') fail('the preview check needs a host that builds a preview for every pull request (approach web-previews). This project is ' + c.approach + '.');
  if (want === 'on' && !read('.github/workflows/pr-check.yml').includes(PREVIEW_STEP)) fail('this project\'s pull request check has no step that looks at the preview yet (.github/workflows/pr-check.yml). Run node kit/setup.js apply first, then this again.');
  c.previewCheck = want === 'on';
  saveCfg(c);
  say(c.previewCheck ? 'Preview check on: the pull request check on GitHub now opens each preview and fails on a broken one. If the host asks for a login before showing a preview, the check says "could not check" and the merge goes on: how it gets past that login is the owner\'s choice (kit/guides/proof.md, The preview look).' : 'Preview check off: pull requests merge once Checks pass, as before.');
} else if (cmd === 'init') {
  const approach = opt('approach');
  const a = (man.approaches || {})[approach] || fail('--approach must be one of: ' + Object.keys(man.approaches).join(', '));
  const name = opt('name') || fail('--name is required');
  const c = readJSON('kit.json');
  const owner = opt('owner') || (opt('no-github') ? '' : (gh('user', '--jq', '.login') || ''));
  Object.assign(c, {
    project: { name, summary: opt('summary', '') },
    approach, stack: opt('stack', 'node'), team: opt('team', 'no') === 'yes',
    modules: [...new Set([...a.modules, ...(opt('users', 'no') === 'yes' ? ['errorlog'] : [])])],
    goLive: opt('golive', 'after-tap'), live: false, use: opt('use', 'maybe'), owner,
    onboarded: [...new Set([...(c.onboarded || []), ...(owner ? [owner] : [])])],
    lastTuneUp: new Date().toISOString().slice(0, 10),
  });
  if (!['on-green', 'after-tap'].includes(c.goLive)) fail('--golive must be on-green or after-tap');
  if (!['paid', 'personal', 'maybe'].includes(c.use)) fail('--use must be paid, personal or maybe');
  // A repo made with GitHub's "Use this template" knows where it came from: keep that address for kit updates.
  const from = opt('no-github') ? '' : (gh('repos/{owner}/{repo}', '--jq', '.template_repository.full_name // ""') || '');
  if (/^[\w.-]+\/[\w.-]+$/.test(from)) c.templateRepo = from;
  saveCfg(c);
  // Make it this project, not the template.
  const slug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const pkg = readJSON('package.json', null);
  if (pkg) { Object.assign(pkg, { name: slug, version: '0.1.0', description: c.project.summary }); write('package.json', JSON.stringify(pkg, null, 2) + '\n'); }
  const lock = readJSON('package-lock.json', null);
  if (lock) { lock.name = slug; lock.version = '0.1.0'; if (lock.packages && lock.packages['']) Object.assign(lock.packages[''], { name: slug, version: '0.1.0' }); write('package-lock.json', JSON.stringify(lock, null, 2) + '\n'); }
  const today = new Date().toISOString().slice(0, 10);
  write('CHANGELOG.md', '# Changelog\n\n## 0.1.0 — ' + today + '\n- Project created from the app template (kit ' + man.version + ').\n');
  const starter = /<!-- starter:start -->[\s\S]*?<!-- starter:end -->\n*/;
  // The starter is free to reuse (CC0). The new project's licence is its owner's own choice, so that file goes.
  if (/CC0 1\.0 Universal/.test(read('LICENSE'))) fs.rmSync(abs('LICENSE'));
  write('CLAUDE.md', read('CLAUDE.md').replace(starter, '').replace('<Project name>', name).replace(/<One sentence:[^>]*>/, c.project.summary || '<one sentence: what it is and who it is for>'));
  for (const f of ['README.md', 'RULES.md']) write(f, read(f).replace(/<Project name>/g, name));
  write('README.md', read('README.md').replace(starter, '').replace(/<One or two sentences:[^>]*>/, c.project.summary || '<what it is and who it is for>'));
  for (const f of fs.readdirSync(abs('changes'))) if (f !== 'README.md') fs.rmSync(abs('changes/' + f));
  write('tools/checks.js', read('kit/seed/checks.js'));
  // Apps with pages get the app test's list to fill in (kit/guides/proof.md); a tool or job tests itself in tools/checks.js.
  if (/^web-/.test(approach) && !exists('tools/smoke.js')) write('tools/smoke.js', read('kit/seed/smoke.js'));
  if (exists('template')) { fs.rmSync(abs('template'), { recursive: true }); say('removed template/ (the template\'s own notes)'); }
  apply();
  if (!opt('no-github')) labels();
  say('\nSet up "' + name + '" as ' + approach + ' (' + a.about + '). Modules: ' + ([...c.modules, ...(c.team ? ['team'] : [])].join(', ') || 'none') + '. Health check: switched on at go-live.');
} else {
  say(read('kit/setup.js').split('\n').filter(l => l.startsWith('//')).slice(0, 9).join('\n'));
}
