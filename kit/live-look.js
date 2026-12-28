// The live look: after a pull request merges, find out whether the change really went live and works.
// Merging publishes, so this is the look nobody else takes (kit/guides/proof.md).
//   node kit/live-look.js --pr <number>      waits for the merge, then looks (the usual way)
//   node kit/live-look.js [--sha <commit>]   looks at a commit already on main (default: the newest)
//   --wait <seconds>                         how long to wait in all (default 100; safe to run again)
//   node kit/live-look.js --preview --pr <number>   the preview look, where kit.json "previewCheck" is on: says what the
//                                            pull request's check on GitHub saw on the preview (or looks itself)
//   node kit/live-look.js --preview --ci --pr <number>   the look itself, as a step of the pull request check: opens the
//                                            preview the host built and tests the same pages; a broken preview fails the check
// It reads two things, and costs no GitHub minutes:
//   1. the host's own word on GitHub for that commit (hosts like Vercel and Cloudflare Pages report each publish);
//   2. the live address (kit.json "liveUrl") and the pages in tools/smoke.js, if this computer may open it.
// The last line is the verdict: LIVE LOOK: OK | PROBLEM | COULD NOT CHECK | NOTHING LIVE YET | NOT NEEDED,
// or NOT MERGED YET (for --preview: PREVIEW LOOK: OK | PROBLEM | COULD NOT CHECK | NOT NEEDED).
// It exits 1 only on PROBLEM. Kit file: replaced by updates.
'use strict';
const path = require('path');
const { root, exists, gh, git, config, modules, httpGet, pageProblem, previewFromComments } = require('./lib');
process.chdir(root);

const args = process.argv.slice(2);
const opt = k => { const i = args.indexOf('--' + k); return i < 0 ? '' : String(args[i + 1] || ''); };
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const api = p => { try { return JSON.parse(gh(p)); } catch (e) { return null; } };
const R = 'repos/{owner}/{repo}/';
const deadline = Date.now() + (+opt('wait') || 100) * 1000;
const step = +process.env.LIVE_LOOK_STEP_MS || 8000;
const left = () => deadline - Date.now();
const done = (verdict, lines = [], code = 0) => { console.log([...lines, verdict].join('\n')); process.exit(code); };

const siteOf = u => { try { return new URL(u).host; } catch (e) { return ''; } };
// Opens every page in tools/smoke.js at one address. A page is ok, bad, blocked (this computer may not open the
// address at all) or locked (the host asks for a login first).
async function openPages(base, lines, label) {
  const pages = [];
  let listed = [];
  try { listed = exists('tools/smoke.js') ? (require(path.join(root, 'tools/smoke.js')).pages || []) : []; } catch (e) {}
  for (const p of listed.length ? listed : [{ name: 'The address opens', path: '/' }]) {
    const res = await httpGet(base + (p.path || '/'));
    // A host that guards its previews answers 401 or 403, or sends the visitor to its login on another site.
    const moved = !res.unreachable && siteOf(res.url || base) !== siteOf(base);
    const locked = !res.unreachable && (moved || ([401, 403].includes(res.status) && (p.status || 200) === 200));
    const problem = locked ? '' : pageProblem(p, res);
    pages.push({ name: p.name || p.path || '/', state: res.unreachable ? 'blocked' : locked ? 'locked' : problem ? 'bad' : 'ok', problem });
    lines.push((res.unreachable || locked ? 'skip  ' : problem ? 'FAILED' : 'ok    ') + '  ' + (p.name || p.path || '/') + (locked ? ': the host asked for a login (' + (moved ? 'sent to ' + siteOf(res.url) : res.status) + ')' : problem ? ': ' + problem : ' (' + label + ')'));
    if (res.unreachable || locked) break;
  }
  return pages;
}

// Where the host put a pull request's preview: its own word on GitHub first, then its comment on the pull request.
function previewAddress(pr, word) {
  const said = (word.find(w => /^publish to /.test(w.who) && !/prod/i.test(w.who) && /^https?:\/\//.test(w.url)) || {}).url;
  return said ? said.replace(/\/+$/, '') : previewFromComments(api(R + 'issues/' + pr + '/comments?per_page=100'));
}

// What the pull request's own check on GitHub said about the preview of one commit: the note the --ci look left.
const NOTE = 'Preview look';
function saidOnGitHub(sha) {
  const runs = ((api(R + 'commits/' + sha + '/check-runs?per_page=50') || {}).check_runs || []).filter(c => ((c.app || {}).slug || '') === 'github-actions');
  for (const c of runs.filter(c => c.status === 'completed' && (c.output || {}).annotations_count)) {
    const note = (api(R + 'check-runs/' + c.id + '/annotations?per_page=50') || []).find(a => a.title === NOTE && /^PREVIEW LOOK: /.test(a.message || ''));
    if (note) return { state: 'said', verdict: note.message };
  }
  // wait: a check is running. norun: GitHub has started none yet. silent: the checks finished and left no note
  // (an older pull request check without the step, or a check that failed before it reached the preview).
  return { state: runs.some(c => c.status !== 'completed') ? 'wait' : runs.length ? 'silent' : 'norun' };
}

// What the host says about one commit: its publishes, plus any check or status that is not ours. `host` marks
// the words that are the host's own (the preview look goes by those alone: another tool's red mark is not a broken preview).
const HOSTS = /vercel|cloudflare|netlify/i;
function hostWord(sha) {
  const out = [];
  for (const d of api(R + 'deployments?sha=' + sha + '&per_page=20') || []) {
    const s = (api(R + 'deployments/' + d.id + '/statuses?per_page=5') || [])[0] || {};
    const state = s.state === 'success' ? 'ok' : ['failure', 'error'].includes(s.state) ? 'bad' : s.state === 'inactive' ? 'skip' : 'wait';
    if (state !== 'skip') out.push({ who: 'publish to ' + (d.environment || 'the host'), state, said: s.state || 'no word yet', url: s.environment_url || '', host: true });
  }
  for (const c of ((api(R + 'commits/' + sha + '/check-runs?per_page=50') || {}).check_runs || []).filter(c => ((c.app || {}).slug || '') !== 'github-actions')) {
    const state = c.status !== 'completed' ? 'wait' : ['success', 'neutral', 'skipped'].includes(c.conclusion) ? 'ok' : 'bad';
    out.push({ who: c.name, state, said: c.conclusion || c.status, url: '', host: HOSTS.test((c.app || {}).slug || '') });
  }
  for (const s of (api(R + 'commits/' + sha + '/status') || {}).statuses || []) {
    out.push({ who: s.context, state: s.state === 'success' ? 'ok' : s.state === 'pending' ? 'wait' : 'bad', said: s.state, url: '', host: HOSTS.test(s.context + ' ' + ((s.creator || {}).login || '')) });
  }
  return out;
}

(async () => {
  const cfg = config();
  const pr = opt('pr');
  let sha = opt('sha');
  const lines = [];

  // The preview look, for projects whose owner asked for it (kit.json "previewCheck"). The look itself runs on
  // GitHub, as a step of the pull request check (--ci): GitHub's computers may open any preview address, a cloud
  // session may not. Without --ci this says what that step saw, and looks itself only where no such step ran.
  if (args.includes('--preview')) {
    const ci = args.includes('--ci');
    if (ci && cfg.previewCheck !== true) done('PREVIEW LOOK: NOT NEEDED. kit.json "previewCheck" is off in this project.');
    const go = ci ? ' The merge goes on. Say in the hand-off that the preview was not looked at, and why.' : ' Turn on auto-merge as usual and say in the hand-off that the preview was not looked at, and why.';
    const fix = ci ? '\nFix it on the branch: this check fails, and the pull request cannot merge, until the preview works.' : '\nFix it on the branch and run this again. Do not turn on auto-merge while the preview is broken.';
    // On GitHub the verdict is also left as a note on the check, where a session (and the owner) can read it later.
    const end = (verdict, ls = [], code = 0) => {
      if (ci) {
        const level = code ? 'error' : /COULD NOT CHECK/.test(verdict) ? 'warning' : 'notice';
        console.log('::' + level + ' title=' + NOTE + '::' + verdict.replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A'));
        if (process.env.GITHUB_STEP_SUMMARY) try { require('fs').appendFileSync(process.env.GITHUB_STEP_SUMMARY, '### Preview look\n```\n' + [...ls, verdict].join('\n') + '\n```\n'); } catch (e) {}
      }
      done(verdict, ls, code);
    };
    if (!pr) end('PREVIEW LOOK: COULD NOT CHECK. Give the pull request: node kit/live-look.js --preview --pr <number>.');
    if (cfg.approach !== 'web-previews') end('PREVIEW LOOK: NOT NEEDED. This project\'s host builds no preview for a pull request.');
    const p = api(R + 'pulls/' + pr);
    if (!p) end('PREVIEW LOOK: COULD NOT CHECK. GitHub could not be read from here (no gh or offline).' + go);
    const head = (p.head || {}).sha || '';
    if (!ci) {
      const due = st => st === 'wait' || (st === 'norun' && cfg.previewCheck === true && p.state === 'open');
      let said = saidOnGitHub(head);
      while (due(said.state) && left() > step) { sleep(step); said = saidOnGitHub(head); }
      if (said.state === 'said') done(said.verdict + '\n(Seen by the pull request\'s check on GitHub.)', [], /^PREVIEW LOOK: PROBLEM/.test(said.verdict) ? 1 : 0);
      if (due(said.state)) done('PREVIEW LOOK: COULD NOT CHECK. The pull request\'s check on GitHub had not finished when the wait ended. Run this again (--wait 300 gives it longer).');
    }
    if (p.merged || p.state === 'closed') end('PREVIEW LOOK: NOT NEEDED. Pull request #' + pr + ' is already ' + (p.merged ? 'merged' : 'closed') + '.');
    // The host's own word for this exact commit comes first: a branch keeps one preview address, so until the host
    // says this commit is built, that address still shows the commit before it.
    const firstBy = Date.now() + Math.min(45000, Math.max(0, left() - step));
    const hear = () => { const w = hostWord(head).filter(x => x.host); return [w, previewAddress(pr, w)]; };
    let [word, base] = hear();
    while (left() > step && !word.some(w => w.state === 'bad') && (word.some(w => w.state === 'wait') || (word.length ? !base : Date.now() < firstBy))) { sleep(step); [word, base] = hear(); }
    for (const w of word) lines.push((w.state === 'ok' ? 'ok    ' : w.state === 'bad' ? 'FAILED' : 'wait  ') + '  ' + w.who + ': ' + w.said);
    const badWord = word.filter(w => w.state === 'bad');
    if (badWord.length) end('PREVIEW LOOK: PROBLEM. The host could not build the preview: ' + badWord.map(w => w.who + ' said ' + w.said).join('; ').slice(0, 400) + '.' + fix, lines, 1);
    if (!word.length) end('PREVIEW LOOK: COULD NOT CHECK. The host said nothing on GitHub about this commit, so there is no telling whether a preview shows this change.' + go, lines);
    if (word.some(w => w.state === 'wait')) end('PREVIEW LOOK: COULD NOT CHECK. The host was still building the preview when the wait ended.' + go, lines);
    if (!base) end('PREVIEW LOOK: COULD NOT CHECK. The host posted no preview address for pull request #' + pr + '.' + go, lines);
    const host = base.replace(/^https?:\/\//, '');
    const pages = await openPages(base, lines, 'preview');
    const bad = pages.filter(x => x.state === 'bad');
    if (bad.length) end('PREVIEW LOOK: PROBLEM. On the preview (' + host + '): ' + bad.map(x => x.name + ' ' + x.problem).join('; ').slice(0, 600) + fix, lines, 1);
    if (pages.some(x => x.state === 'blocked')) end('PREVIEW LOOK: COULD NOT CHECK. ' + (ci ? 'GitHub could not reach ' + host + '.' : 'This session is not allowed to open ' + host + ', and this pull request\'s check on GitHub left no word on the preview (kit/guides/proof.md, The preview look).') + go, lines);
    if (pages.some(x => x.state === 'locked')) end('PREVIEW LOOK: COULD NOT CHECK. ' + host + ' asks for a login before it shows a preview, so nothing could be read. How the check gets past that login is the owner\'s choice (kit/guides/proof.md, The preview look).' + go, lines);
    end('PREVIEW LOOK: OK. The preview shows what it should (' + host + ').' + (ci ? '' : ' Turn on auto-merge.'), lines);
  }

  if (pr) {
    for (;;) {
      const p = api(R + 'pulls/' + pr);
      if (!p) done('LIVE LOOK: COULD NOT CHECK. GitHub could not be read from here (no gh or offline).');
      if (p.merged) { sha = p.merge_commit_sha; lines.push('Pull request #' + pr + ' is merged.'); break; }
      if (p.state === 'closed') done('NOT MERGED: pull request #' + pr + ' was closed without merging.', [], 2);
      if (left() < step) done('NOT MERGED YET: pull request #' + pr + ' is still open. Its check may be running or have failed, or auto-merge is off (kit/KIT.md, Shipping). Fix that first, then run this again.', [], 2);
      sleep(step);
    }
  }
  if (!sha) { git('fetch', 'origin', 'main', '--quiet'); sha = git('rev-parse', 'origin/main') || ''; }
  if (!sha) done('LIVE LOOK: COULD NOT CHECK. No commit to look at (give --pr or --sha).');
  // The deploy module, or a project that publishes with a workflow of its own (approach web-no-previews without the module).
  if (modules().has('deploy') || cfg.approach === 'web-no-previews') done('LIVE LOOK: NOT NEEDED. Merging publishes nothing in this project: the owner publishes by click (kit/guides/deploy.md).', lines);

  // 1. The host's word. A live project waits a little for the first word to appear, then for a final one.
  const expectsWord = cfg.live || cfg.liveUrl;
  const firstBy = Date.now() + Math.min(45000, Math.max(0, left() - step));
  let word = hostWord(sha);
  while (expectsWord && left() > step && !word.some(w => w.state === 'bad') && (word.some(w => w.state === 'wait') || (!word.length && Date.now() < firstBy))) { sleep(step); word = hostWord(sha); }
  for (const w of word) lines.push((w.state === 'ok' ? 'ok    ' : w.state === 'bad' ? 'FAILED' : 'wait  ') + '  ' + w.who + ': ' + w.said + (w.url ? ' (' + w.url + ')' : ''));

  // 2. The live address itself, when this computer may open it.
  const pages = [];
  if (cfg.liveUrl) {
    const base = String(cfg.liveUrl).replace(/\/+$/, '');
    let listed = [];
    try { listed = exists('tools/smoke.js') ? (require(path.join(root, 'tools/smoke.js')).pages || []) : []; } catch (e) {}
    for (const p of listed.length ? listed : [{ name: 'The live address opens', path: '/' }]) {
      const res = await httpGet(base + (p.path || '/'));
      const problem = pageProblem(p, res);
      pages.push({ name: p.name || p.path || '/', state: res.unreachable ? 'blocked' : problem ? 'bad' : 'ok', problem });
      lines.push((res.unreachable ? 'skip  ' : problem ? 'FAILED' : 'ok    ') + '  ' + (p.name || p.path || '/') + (problem ? ': ' + problem : ' (live)'));
      if (res.unreachable) break;
    }
  }

  const badWord = word.filter(w => w.state === 'bad'), badPages = pages.filter(p => p.state === 'bad');
  if (badWord.length || badPages.length) {
    const parents = ((api(R + 'commits/' + sha) || {}).parents || []).length;
    done('LIVE LOOK: PROBLEM. ' + [...badWord.map(w => w.who + ' said ' + w.said), ...badPages.map(p => p.name + ' ' + p.problem)].join('; ').slice(0, 600)
      + '\nUNDO IT NOW (kit/guides/proof.md, Undo): on your branch restarted from main, run   git revert --no-edit ' + (parents > 1 ? '-m 1 ' : '') + sha
      + '   then check, push, open the pull request "Undo #' + (pr || sha.slice(0, 7)) + '" and tell the owner in one plain sentence.', lines, 1);
  }
  const okWord = word.some(w => w.state === 'ok'), okPages = pages.some(p => p.state === 'ok');
  const blocked = pages.some(p => p.state === 'blocked');
  if (okWord || okPages) done('LIVE LOOK: OK. ' + [okWord && 'the host says it published', okPages && 'the live pages show what they should', blocked && 'this session may not open the live address itself (kit/guides/proof.md, One-time setup)', word.some(w => w.state === 'wait') && 'one host report was still running when the wait ended'].filter(Boolean).join('; ') + '.', lines);
  if (!expectsWord) done('LIVE LOOK: NOTHING LIVE YET. kit.json says this project is not live, and no host reported on the commit.', lines);
  const why = [];
  if (word.some(w => w.state === 'wait')) why.push('the host had not finished when the wait ended (run this again)');
  else if (!word.length) why.push('the host reports nothing to GitHub for this commit');
  if (!cfg.liveUrl) why.push('kit.json has no "liveUrl" to open');
  else if (blocked) why.push('this session is not allowed to open ' + cfg.liveUrl + ' (the owner can allow that address in the cloud environment\'s network settings)');
  done('LIVE LOOK: COULD NOT CHECK. ' + why.join('; ') + '. Say so in the hand-off, and see kit/guides/proof.md, One-time setup.', lines);
})();
