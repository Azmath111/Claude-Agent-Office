import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { execFile } from 'node:child_process';
import { APP, CLAUDE_HOME, CONFIG_FILE, HERE, folder, loadConfig, say } from './config.mjs';

process.on('uncaughtException', (e) => { say('stopped by an error: ' + (e.stack || e.message)); process.exit(1); });
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const { cfg: CFG, port: PORT, problems } = loadConfig();
for (const p of problems) say(p);
const PROJECTS = path.join(CLAUDE_HOME, 'projects');
const RAW_REPO = process.env.AGENT_FLOOR_REPO || CFG.repo || '';
const REPO = folder(RAW_REPO);
const realPath = (p) => { try { return fs.realpathSync.native(p); } catch { return p; } };
const REPO_PATHS = REPO ? [...new Set([REPO, realPath(REPO)])] : [];
// Claude Code keeps a project's transcripts in <claude home>/projects/<its path with every non-alphanumeric character as "-">.
const REPO_DIRS = new Set(REPO_PATHS.map((p) => p.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase()));
const FIXED_ROOT = folder(process.env.AGENT_FLOOR_ROOT || CFG.projectsDir);
const LIMITS_DIR = process.env.AGENT_FLOOR_LIMITS_DIR || CFG.limitsDir || path.join(CLAUDE_HOME, 'hooks');
const HOST = '127.0.0.1';
const DEV = process.env.AGENT_FLOOR_DEV === '1' && PORT !== 4317;
const NO_GH = process.env.AGENT_FLOOR_NO_GH === '1' || CFG.ci === false || !REPO;
function regex(key, value, flags, fallback) {
  if (value) {
    try { return new RegExp(value, flags); } catch (e) { say(`"${key}" is not a valid regular expression and is ignored: ${e.message}`); }
  }
  return fallback === null ? null : new RegExp(fallback, flags);
}
const CI_WF = regex('ciWorkflow', CFG.ciWorkflow, 'i', null);
const POLL_MS = 1500;
const IDLE_MS = 60_000;
const DONE_MS = 10 * 60_000, RESUME_MS = 15_000;
const OWNER_MS = 30 * 60_000;
const PERM_MS = 8000;
const DROP_MS = 30 * 60_000;
const WINDOW_MS = 6 * 3600_000;
const CHUNK = 4 * 1024 * 1024;
const PUB = path.join(HERE, 'public');
const STARTED = Date.now();

const TEST_CMD = /\b(vitest|jest|playwright test|pnpm (run )?test|npm (run )?test|yarn test|pytest|turbo (run )?test)\b/i;
const GIT_COMMIT = /\bgit\s+(?:-[cC]\s+\S+\s+)*commit\b/;
const GIT_PUSH = /\bgit\s+(?:-[cC]\s+\S+\s+)*push\b([^;&|\r\n]*)/;
const QUICK_CMD = /^\s*(?:cd\s+\S+\s*&&\s*)?(?:git\s+(?:status|add|commit|log|diff|show|branch|checkout|switch|restore|rm|mv|stash|tag|rev-parse)\b|ls|cat|rm|mv|cp|mkdir|touch|echo|kill|taskkill|del|move|copy|Remove-Item|Move-Item|Copy-Item|Stop-Process|Set-Content|Get-Content)\b/i;
const NOT_WORK = /^(Agent|Task|Workflow|Monitor|AskUserQuestion|ScheduleWakeup|TaskOutput|BashOutput)$/;
const NEVER_PERM = /^(Agent|Task|Workflow|Monitor|AskUserQuestion|SendMessage|SubagentHandback|TodoWrite|ToolSearch|ListAgents|ScheduleWakeup|TaskOutput|BashOutput|WebFetch|WebSearch|mcp__.*)$/;
const RULE_RE = regex('ruleIdPattern', CFG.ruleIdPattern, '', '\\b[A-Z]{2,}(?:-[A-Z0-9]+)*-\\d+\\b');
const BRAKE_RE = regex('brakePattern', CFG.brakePattern, '', null);
const FINDINGS_RE = new RegExp('(^|[\\\\/])' + esc(String(CFG.findingsFile || 'FINDINGS.md')) + '$', 'i');
const HOOK_RE = /\bhook\b|PreToolUse|\bdenied\b/i;
const REVIEWER = regex('reviewers', CFG.reviewers, '', 'reviewer|auditor|advisor|red-team');
const ESCALATE = /\b(blocked|need(?:s)? (?:a|your|the owner'?s?) (?:decision|call|go)|cannot proceed|could not (?:restart|proceed|complete)|NEEDS-WORKFLOW|owner decision)\b/i;
const QUESTION = /\?\s*$|\b(please (?:confirm|advise|decide)|need (?:your )?(?:input|decision)|can you|could you|should I|which (?:one|option))\b/i;
const HELP = /\b(fix|unblock|finding|F-\d{6,}|broken|failing|blocked)\b/i;
const PASS = /\b(no findings|0 findings|zero findings|pass(?:ed|es)?|approved?|lgtm|clean|all green)\b/i;
const FAIL = /\b([1-9]\d* findings?|fail(?:ed|s|ing)?|blockers?|must fix|rejected?)\b/i;

function commitMsg(cmd) {
  const h = cmd.match(/<<-?\s*['"]?EOF['"]?\s*\r?\n\s*([^\r\n]+)/);
  if (h) return h[1];
  const q = cmd.match(/-m\s+(["'])([\s\S]*?)\1/);
  return q ? q[2].split(/\r?\n/)[0] : '';
}
function pushRef(cmd) {
  const m = cmd.match(GIT_PUSH);
  return m ? m[1].replace(/\s-{1,2}[\w-]+(=\S+)?/g, ' ').trim().split(/\s+/).pop() || '' : '';
}

const fxEvents = [];
let fxSeq = 0, fxSent = 0;
function pushFx(ev) {
  ev.seq = ++fxSeq;
  fxEvents.push(ev);
  if (fxEvents.length > 80) fxEvents.shift();
}
const files = new Map();
const byId = new Map();
const talks = [];
const briefs = new Map();
const runs = new Map();
const RUN_STALE_MS = 3 * 3600_000;
const folderHits = [];
const clients = new Set();
let lastSnapshot = '';
const global = { lastCommit: null, lastPush: null, brakeAt: 0, ci: null, deploy: null, ciAt: 0 };

const SECRET_KV = /\b([\w.-]*(?:key|token|secret|password|passwd|pwd|credential|auth)[\w.-]*)(\s*[:=]\s*|\s+)(["']?)[^\s"'&,;)]+/gi;
const BEARER = /\b(bearer|basic)\s+[A-Za-z0-9._~+\/=-]{8,}/gi;
const TOKEN_LIKE = /\b(?:sk-[A-Za-z0-9_-]{8,}|gh[pousr]_[A-Za-z0-9]{8,}|xox[abpr]-[A-Za-z0-9-]{8,}|AKIA[A-Z0-9]{12,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9._-]+)/g;
const URL_CREDS = /(\/\/[^\s:\/@]+:)[^\s@\/]+@/g;

function clean(s, max = 120) {
  if (typeof s !== 'string') return '';
  let t = s.replace(/<[^>]{1,60}>/g, ' ').replace(/[\u2013\u2014]/g, '-').replace(/\s+/g, ' ').trim();
  t = t.replace(URL_CREDS, '$1****@')
    .replace(BEARER, '$1 ****')
    .replace(TOKEN_LIKE, '****')
    .replace(SECRET_KV, (_m, k, sep, q) => `${k}${sep}${q}****`);
  return t.length > max ? t.slice(0, max - 1) + '\u2026' : t;
}

const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'out', 'coverage', '.next', '.turbo', '.cache', '.vercel']);
const repoPattern = (p) => {
  const m = p.match(/^([a-zA-Z]):[\\/]+(.*)$/);
  const rest = (m ? m[2] : p.replace(/^[\\/]+/, '')).split(/[\\/]+/).filter(Boolean).map(esc).join('[\\\\/]+');
  const head = m ? `(?:${m[1]}:[\\\\/]+|/${m[1]}/|/mnt/${m[1]}/)` : '/';
  return head + rest;
};
const REPO_RE = REPO ? new RegExp(`(?:${REPO_PATHS.map(repoPattern).join('|')})(?![\\w ])((?:[\\\\/]+[^\\s"'\`;|&<>*?]+)*)`, 'gi') : null;
const ABS_RE = /(?:\b[a-z]:[\\/]+|(?<![\w.~-])\/(?:[a-z]|mnt|home|users|tmp|usr|etc|var|opt|private)\/)[^\s"'`;|&<>]*/gi;

let roster = [];
let topDirs = [];
let relRe = null;
const pkgAlias = new Map();

async function scanRepo() {
  if (!REPO) return;
  let ents = [];
  try { ents = await fsp.readdir(REPO, { withFileTypes: true }); } catch {}
  topDirs = ents.filter((e) => e.isDirectory() && !SKIP.has(e.name)).map((e) => e.name).sort();
  pkgAlias.clear();
  for (const b of topDirs) {
    let sub = [];
    try { sub = await fsp.readdir(path.join(REPO, b), { withFileTypes: true }); } catch {}
    for (const s of sub) if (s.isDirectory() && fs.existsSync(path.join(REPO, b, s.name, 'package.json'))) pkgAlias.set(s.name.toLowerCase(), `${b}/${s.name}`);
  }
  relRe = topDirs.length ? new RegExp(`(?<![\\w./-])((?:${topDirs.map(esc).join('|')})(?:/[\\w.@[\\]-]+)*)`, 'i') : null;
  const dir = path.join(REPO, '.claude', 'agents');
  const out = [];
  let list = [];
  try { list = (await fsp.readdir(dir)).filter((f) => f.endsWith('.md')).sort(); } catch {}
  for (const f of list) {
    let txt = '';
    try { txt = await fsp.readFile(path.join(dir, f), 'utf8'); } catch { continue; }
    const fm = txt.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    const nm = fm && fm[1].match(/^name:\s*(.*)$/m);
    const name = clean((nm ? nm[1].trim().replace(/^["']|["']$/g, '') : '') || f.replace(/\.md$/, ''), 40);
    if (name) out.push({ name });
  }
  roster = out;
}

function relFromAbs(sub) {
  return sub.replace(/\\/g, '/').replace(/\/+/g, '/').replace(/^\//, '').replace(/\/$/, '');
}
function scrubPaths(s) {
  if (typeof s !== 'string') return s;
  if (REPO_RE) { REPO_RE.lastIndex = 0; s = s.replace(REPO_RE, (_m, sub) => relFromAbs(sub || '') || '.'); }
  return s
    .replace(ABS_RE, (m) => '\u2026/' + (m.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || ''));
}
function pathOf(name, input = {}) {
  const cands = [];
  for (const k of ['file_path', 'notebook_path', 'path']) if (typeof input[k] === 'string') cands.push(input[k]);
  if (name === 'Glob' && typeof input.pattern === 'string') cands.push(input.pattern);
  if (/^(Bash|PowerShell)$/.test(name) && typeof input.command === 'string') {
    const cmd = input.command;
    for (const m of REPO_RE ? cmd.matchAll(REPO_RE) : []) if (relFromAbs(m[1] || '')) cands.push(m[0]);
    const r = relRe && cmd.match(relRe);
    if (r) cands.push(r[1]);
    const f = cmd.match(/--filter[ =]+(?:@[\w-]+\/)?([\w.-]+)/);
    if (f && pkgAlias.has(f[1].toLowerCase())) cands.push(pkgAlias.get(f[1].toLowerCase()));
  }
  for (const c of cands) {
    let rel = null;
    let m = null;
    if (REPO_RE) { REPO_RE.lastIndex = 0; m = REPO_RE.exec(c); REPO_RE.lastIndex = 0; }
    if (m) rel = relFromAbs(m[1] || '');
    else if (!/^([a-z]:|[\\/~])/i.test(c)) {
      const r = relRe && c.replace(/\\/g, '/').match(relRe);
      if (r) rel = relFromAbs(r[1]);
      else if (/^[\w.-]+\.\w+$/.test(c)) rel = c;
    }
    if (rel) return rel;
  }
  return '';
}
function folderOf(rel) {
  if (!rel) return '';
  const segs = rel.split('/').filter(Boolean);
  if (segs.length === 1) return /\.[\w-]+$/.test(segs[0]) ? '~root' : segs[0];
  return topDirs.find((d) => d.toLowerCase() === segs[0].toLowerCase()) || '~root';
}
function deskOf(rel) {
  const segs = (rel || '').split('/').filter(Boolean);
  return segs.length > 2 ? segs.slice(0, 2).join('/') : segs.length === 2 && !/\.[\w-]+$/.test(segs[1]) ? segs.join('/') : segs[0] || '';
}
function describeTool(name, input = {}) {
  const base = (p) => (typeof p === 'string' ? p.split(/[\\/]/).pop() : '');
  switch (name) {
    case 'Bash': case 'PowerShell': return input.description || input.command;
    case 'Read': case 'Write': case 'Edit': case 'NotebookEdit': return base(input.file_path || input.notebook_path);
    case 'Grep': case 'Glob': return input.pattern;
    case 'Agent': case 'Task': return `Briefing ${input.subagent_type || 'agent'}: ${input.description || ''}`;
    case 'SendMessage': return input.summary || input.message;
    case 'SubagentHandback': return 'Handing back the report';
    case 'AskUserQuestion': return firstQuestion(input);
    case 'Workflow': return `Workflow ${input.name || ''}`;
    case 'Skill': return `Skill ${input.skill || ''}`;
    case 'WebFetch': return input.url;
    case 'WebSearch': return input.query;
    case 'TodoWrite': return 'Updating the plan';
    default: {
      const v = Object.values(input).find((x) => typeof x === 'string');
      return v || name;
    }
  }
}
function firstQuestion(input) {
  const q = input && Array.isArray(input.questions) && input.questions[0];
  return (q && (q.question || q.header)) || '';
}
function kindOf(name) {
  if (/^(Edit|Write|MultiEdit|NotebookEdit)$/.test(name)) return 'editing';
  if (/^(Bash|PowerShell|Monitor)$/.test(name)) return 'running';
  return 'reading';
}

function newAgent(file, sessionId, kind, agentId) {
  return {
    file, sessionId, kind, offset: 0, rest: '', id: kind === 'main' ? sessionId : agentId,
    agentType: kind === 'main' ? 'main' : 'agent', description: '', title: '', parentId: kind === 'main' ? null : sessionId,
    lastTool: '', activity: '', path: '', files: [], toolTimes: [], toolStart: 0, toolCount: 0, mtime: 0, lastAt: 0,
    pending: new Map(), endedOnText: false, ask: null, fail: null, handedBack: null, finished: false,
    interruptedAt: 0, compactAt: 0, recent: [], tests: new Map(), metaRead: false, spawnUid: '',
  };
}

function addTalk(t) {
  t.id = `${t.type}:${t.from || ''}:${t.at}:${talks.length}`;
  talks.push(t);
  if (talks.length > 120) talks.shift();
  if (t.at > STARTED) pushFx({ type: 'talk', talk: t });
  return t;
}
function resolveTo(a, to) {
  if (!to) return null;
  const s = String(to);
  if (byId.has(s)) return s;
  for (const k of byId.keys()) if (k.startsWith(s) && s.length >= 6) return k;
  if (a.kind === 'sub') return a.parentId;
  return null;
}
function hasQuestionFrom(asker, target, at) {
  for (let i = talks.length - 1; i >= 0; i--) {
    const t = talks[i];
    if (at - t.at > 30 * 60_000) break;
    if (t.type === 'question' && t.from === asker && t.to === target && !t.answered) { t.answered = true; return true; }
  }
  return false;
}
function verdictOf(text) {
  if (FAIL.test(text) && !/\b(no|0|zero) findings\b/i.test(text)) return 'findings';
  return PASS.test(text) ? 'pass' : 'findings';
}

function onAgentMessage(a, text, at) {
  const m = text.match(/<agent-message from="([^"]+)">/);
  if (!m) return;
  const from = m[1];
  if (/\[Subagent hand-back\]/.test(text)) {
    if (talks.some((t) => t.type === 'handback' && t.from === from && at - t.at < 10 * 60_000)) return;
    const body = clean(scrubPaths(text.split(/The report follows:/).pop() || ''), 160);
    addTalk({ type: 'handback', from, to: a.id, text: body, at, esc: ESCALATE.test(body), verdict: REVIEWER.test((byId.get(from) || {}).agentType || '') ? verdictOf(body) : '' });
    return;
  }
  if (talks.some((t) => t.from === from && t.to === a.id && at - t.at < 120_000)) return;
  const body = clean(scrubPaths(text.replace(/^[\s\S]*?<agent-message from="[^"]+">/, '')), 140);
  addTalk({ type: hasQuestionFrom(a.id, from, at) ? 'reply' : 'note', from, to: a.id, text: body, at });
}

function ingestLine(a, line) {
  if (!line || line.charCodeAt(0) !== 123) return;
  let o;
  try { o = JSON.parse(line); } catch { return; }
  if (o.type === 'ai-title' && a.kind === 'main') { a.title = clean(scrubPaths(o.aiTitle), 80); return; }
  const at = Date.parse(o.timestamp) || 0;
  if (o.type === 'system' && o.subtype === 'compact_boundary') {
    a.compactAt = at;
    if (at > STARTED) pushFx({ type: 'compact', id: a.id, at });
    return;
  }
  if (o.type === 'user' && o.message) {
    a.lastAt = Math.max(a.lastAt, at);
    const content = typeof o.message.content === 'string' ? [{ type: 'text', text: o.message.content }] : Array.isArray(o.message.content) ? o.message.content : [];
    for (const c of content) {
      if (!c) continue;
      if (c.type === 'text' && typeof c.text === 'string') {
        const t = c.text;
        if (/^\[Request interrupted by user/.test(t)) {
          a.interruptedAt = at; a.pending.clear(); a.endedOnText = false;
          if (at > STARTED) pushFx({ type: 'interrupt', id: a.id, at });
        } else if (t.includes('<agent-message from=')) {
          onAgentMessage(a, t, at);
        } else if (t.includes('<task-notification>')) {
          const uid = (t.match(/<tool-use-id>([^<]+)<\/tool-use-id>/) || [])[1];
          const run = uid && runs.get(uid);
          if (run && run.status === 'running') {
            const st = (t.match(/<status>([^<]+)<\/status>/) || [])[1] || 'completed';
            run.status = /fail|error|kill|stop/i.test(st) ? 'failed' : 'completed';
            run.finishedAt = at;
            run.summary = clean(scrubPaths((t.match(/<summary>([\s\S]*?)<\/summary>/) || [])[1] || ''), 160);
            for (const x of files.values()) if (x.wf && x.wf === run.runId) x.finished = true;
          }
        } else if (!/^(<system-reminder>|\[SYSTEM NOTIFICATION|<task-notification>|Base directory for this skill)/.test(t.trim())) {
          a.endedOnText = false;
          a.ask = null;
          const tt = t.trim();
          if (a.kind === 'main' && tt && !/^(<command-|<local-command|Caveat:|\[Workflow harness|This session is being continued|<user-prompt-submit-hook>|<session-start-hook>)/.test(tt)) addTalk({ type: 'instruction', from: 'owner', to: a.id, text: clean(scrubPaths(tt), 120), at });
        }
        continue;
      }
      if (c.type !== 'tool_result') continue;
      const p = a.pending.get(c.tool_use_id);
      a.pending.delete(c.tool_use_id);
      const wr = runs.get(c.tool_use_id);
      if (wr) {
        const t0 = typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.map((x) => (x && x.text) || '').join(' ') : '';
        wr.runId = (t0.match(/[\\/]workflows[\\/](wf_[\w-]+)/) || [])[1] || wr.runId;
        if (c.is_error === true) { wr.status = 'failed'; wr.finishedAt = at; }
      }
      a.endedOnText = false;
      const err = c.is_error === true;
      const txt = typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.map((x) => (x && x.text) || '').join(' ') : '';
      if (a.ask && a.ask.uid === c.tool_use_id) {
        const ans = typeof c.content === 'string' ? c.content : Array.isArray(c.content) ? c.content.map((x) => (x && x.text) || '').join(' ') : '';
        const picked = [...ans.matchAll(/="([^"]*)"/g)].map((m) => m[1]).join('; ');
        addTalk({ type: 'answer', from: 'owner', to: a.id, text: clean(scrubPaths(picked || ans.replace(/^User has answered[^:]*:\s*/i, '')), 120), at });
        a.ask = null;
      }
      if (p && p.quick && at - p.at > PERM_MS && c.is_error !== true) addTalk({ type: 'answer', permit: true, from: 'owner', to: a.id, text: 'Approved ' + p.name, at });
      const r = a.recent.find((x) => x.uid === c.tool_use_id);
      if (r) { r.err = err; r.end = at; }
      if (err) {
        const rule = (txt.match(RULE_RE) || [''])[0];
        const blocked = !!rule || HOOK_RE.test(txt);
        a.fail = { kind: blocked ? 'blocked' : 'error', rule, text: clean(scrubPaths(txt), 160), at };
        if (BRAKE_RE && BRAKE_RE.test(txt)) global.brakeAt = Math.max(global.brakeAt, at);
      } else {
        a.fail = null;
      }
      const tur = o.toolUseResult;
      if (tur && typeof tur === 'object' && !Array.isArray(tur)) {
        const childId = tur.agentId || tur.resumedAgentId;
        const b = briefs.get(c.tool_use_id);
        if (b && tur.agentId) b.to = tur.agentId;
        if (tur.resumedAgentId && at > STARTED) pushFx({ type: 'compact', id: tur.resumedAgentId, at, resume: true });
        if (childId && b && at > STARTED) pushFx({ type: 'resolve', uid: c.tool_use_id, id: childId });
      }
      const pend = a.tests.get(c.tool_use_id);
      if (pend) {
        a.tests.delete(c.tool_use_id);
        for (const q of pend) {
          if (q.k === 'test') { if (at > STARTED) pushFx({ type: err ? 'test_fail' : 'test_pass', id: a.id, at }); }
          else if (!err) {
            if (q.k === 'commit') global.lastCommit = { msg: q.msg, at, id: a.id };
            if (q.k === 'push') { global.lastPush = { msg: q.msg, at, id: a.id }; if (at > STARTED) watchCi(); }
            if (at > STARTED) pushFx({ type: q.k, id: a.id, at, msg: q.msg, path: a.path || '' });
          }
        }
      }
    }
    return;
  }
  if (o.type !== 'assistant' || !o.message || !Array.isArray(o.message.content)) return;
  if (o.isApiErrorMessage) { a.apiErrAt = at; return; }
  a.lastAt = Math.max(a.lastAt, at);
  let sawTool = false, sawText = false;
  for (const c of o.message.content) {
    if (c.type === 'tool_use') {
      sawTool = true;
      const input = c.input || {};
      a.toolCount++;
      a.lastTool = clean(c.name, 40);
      a.activity = clean(scrubPaths(describeTool(c.name, input)));
      a.toolStart = at;
      a.toolTimes.push(at);
      if (a.toolTimes.length > 40) a.toolTimes.shift();
      const p = clean(pathOf(c.name, input), 120);
      if (p) {
        a.path = p;
        a.files = [p, ...a.files.filter((f) => f !== p)].slice(0, 8);
        folderHits.push({ f: folderOf(p), at });
        if (folderHits.length > 600) folderHits.shift();
      }
      const cmd = typeof input.command === 'string' ? input.command : '';
      a.pending.set(c.id, { name: c.name, at, quick: /^(Bash|PowerShell)$/.test(c.name) ? QUICK_CMD.test(cmd) && !input.run_in_background : !NEVER_PERM.test(c.name) });
      if (/^(Bash|PowerShell)$/.test(c.name) && cmd && !/--dry-run/.test(cmd)) {
        const pend = [];
        if (TEST_CMD.test(cmd)) pend.push({ k: 'test' });
        if (GIT_COMMIT.test(cmd)) pend.push({ k: 'commit', msg: clean(scrubPaths(commitMsg(cmd)), 60) });
        if (GIT_PUSH.test(cmd)) pend.push({ k: 'push', msg: clean(pushRef(cmd), 40) });
        if (pend.length) a.tests.set(c.id, pend);
      }
      a.recent.push({ uid: c.id, tool: a.lastTool, text: a.activity, err: false, at, end: 0 });
      if (a.recent.length > 10) a.recent.shift();
      if (c.name === 'AskUserQuestion') a.ask = { uid: c.id, text: clean(scrubPaths(firstQuestion(input)), 200), at };
      if ((c.name === 'Agent' || c.name === 'Task') && c.id) {
        const prompt = typeof input.prompt === 'string' ? input.prompt : '';
        const ids = [...new Set(prompt.match(/\bF-\d{6,}-\d+\b|\bF-\d{6,}\b/g) || [])].slice(0, 6);
        const t = addTalk({ type: 'brief', from: a.id, to: null, toType: clean(input.subagent_type || 'general-purpose', 40), uid: c.id, text: clean(scrubPaths(input.description || prompt), 120), at, findings: ids, help: HELP.test(prompt.slice(0, 600)) && /reviewer|finding/i.test(prompt.slice(0, 600)) });
        briefs.set(c.id, t);
        if (briefs.size > 200) briefs.delete(briefs.keys().next().value);
      } else if (c.name === 'SendMessage') {
        const text = typeof input.message === 'string' ? input.message : '';
        const to = resolveTo(a, input.to);
        const sum = clean(scrubPaths(input.summary || text), 140);
        let type = 'note', verdict = '';
        if (to && hasQuestionFrom(to, a.id, at)) type = 'reply';
        else if (QUESTION.test(text.trim().slice(-300)) || QUESTION.test(String(input.summary || ''))) type = 'question';
        else if (REVIEWER.test(a.agentType)) { type = 'review'; verdict = verdictOf(text); }
        else if (HELP.test(text.slice(0, 600))) type = 'help';
        addTalk({ type, from: a.id, to, text: sum, at, verdict });
      } else if (c.name === 'SubagentHandback') {
        const text = clean(scrubPaths(typeof input.message === 'string' ? input.message : ''), 160);
        a.handedBack = { at, text };
        addTalk({ type: 'handback', from: a.id, to: a.parentId, text, at, esc: ESCALATE.test(text), verdict: REVIEWER.test(a.agentType) ? verdictOf(text) : '' });
      } else if (c.name === 'Workflow') {
        const name = clean(String(input.name || path.basename(String(input.scriptPath || 'workflow')).replace(/\.js$/, '')), 60);
        if (a.kind === 'main' && !(input.args && input.args.dryRun)) runs.set(c.id, { uid: c.id, runId: '', name, from: a.id, sessionId: a.sessionId, startedAt: at, finishedAt: 0, status: 'running', summary: '', phases: [], phase: '' });
        addTalk({ type: 'workflow', from: a.id, to: null, text: name, at, run: c.id });
      } else if (c.name === 'ReportFindings') {
        const n = Array.isArray(input.findings) ? input.findings.length : 0;
        addTalk({ type: 'finding', from: a.id, to: null, text: n ? `${n} findings reported` : 'Findings reported', at, n });
      } else if (/^(Edit|Write|MultiEdit)$/.test(c.name) && FINDINGS_RE.test(String(input.file_path || ''))) {
        const body = String(input.new_string || input.content || '');
        const row = body.split(/\r?\n/).find((l) => /\|\s*F-\d/.test(l) && /OPEN/.test(l));
        if (row) {
          const cells = row.split('|').map((s) => s.trim()).filter(Boolean);
          addTalk({ type: 'finding', from: a.id, to: null, text: clean(scrubPaths(cells.slice(0, 3).join(' ')), 90), at, rid: (row.match(/F-[\d-]+/) || [''])[0] });
        }
      }
    } else if (c.type === 'text' && c.text && c.text.trim()) {
      sawText = true;
      a.activity = clean(scrubPaths(c.text));
      a.recent.push({ tool: 'Said', text: clean(scrubPaths(c.text), 80), err: false, at, end: at });
      if (a.recent.length > 10) a.recent.shift();
    }
  }
  if (sawTool) a.endedOnText = false;
  else if (sawText) { a.endedOnText = true; a.textAt = at; }
}

async function readMeta(a) {
  try {
    const m = JSON.parse(await fsp.readFile(a.file.replace(/\.jsonl$/, '.meta.json'), 'utf8'));
    if (m.agentType) a.agentType = clean(m.agentType, 40);
    if (a.wf && a.agentType === 'workflow-subagent') { const ty = String(m.description || '').split(':').pop(); if (roster.some((r) => r.name === ty)) a.agentType = ty; }
    if (a.wf && m.workflowPhase) a.wfPhase = clean(m.workflowPhase, 40);
    if (m.description) a.description = clean(scrubPaths(m.description), 80);
    if (m.toolUseId) {
      a.spawnUid = m.toolUseId;
      const b = briefs.get(m.toolUseId);
      if (b && !b.to) b.to = a.id;
    }
    if (m.finished === true && !a.finished && !a.handedBack && a.lastAt && !talks.some((t) => t.type === 'handback' && t.from === a.id)) {
      const text = a.activity;
      addTalk({ type: 'handback', from: a.id, to: a.parentId, text, at: a.lastAt, esc: ESCALATE.test(text), verdict: REVIEWER.test(a.agentType) ? verdictOf(text) : '' });
    }
    if (m.finished === true && !a.finished) a.finishedAt = a.lastAt || Date.now();
    a.finished = m.finished === true;
    a.metaRead = true;
  } catch { a.metaTries = (a.metaTries || 0) + 1; a.metaRead = a.metaTries > 3; }
}

let badLine = false;
async function tail(a, st) {
  if (st.size < a.offset) { a.offset = 0; a.rest = ''; a.toolCount = 0; }
  a.mtime = st.mtimeMs;
  if (st.size === a.offset) return false;
  const fh = await fsp.open(a.file, 'r');
  try {
    while (a.offset < st.size) {
      const len = Math.min(CHUNK, st.size - a.offset);
      const buf = Buffer.alloc(len);
      const { bytesRead } = await fh.read(buf, 0, len, a.offset);
      if (!bytesRead) break;
      a.offset += bytesRead;
      const parts = (a.rest + buf.toString('utf8', 0, bytesRead)).split('\n');
      a.rest = parts.pop();
      for (const p of parts) {
        try { ingestLine(a, p); } catch (e) { if (!badLine) say(`skipped a transcript line it could not read, in ${a.file}: ${e.message}`); badLine = true; }
      }
    }
  } finally { await fh.close(); }
  return true;
}

// Run state comes from the Workflow tool call and its task-notification; phases and member states from the run file when present.
async function readRuns() {
  const now = Date.now();
  for (const [uid, r] of runs) {
    if (r.status === 'running' && now - r.startedAt > RUN_STALE_MS) { r.status = 'lost'; r.finishedAt = now; }
    if (r.status !== 'running' && now - (r.finishedAt || r.startedAt) > WINDOW_MS) { runs.delete(uid); continue; }
    if (!r.runId || (r.status !== 'running' && r.fileRead)) continue;
    if (now - (r.readAt || 0) < 4000) continue;
    r.readAt = now;
    try {
      const j = JSON.parse(await fsp.readFile(path.join(sessionRoot.get(r.sessionId) || FIXED_ROOT, r.sessionId, 'workflows', r.runId + '.json'), 'utf8'));
      r.fileRead = true;
      if (Array.isArray(j.phases)) r.phases = j.phases.map((p) => clean(String(p.title || ''), 40));
      const prog = Array.isArray(j.workflowProgress) ? j.workflowProgress : [];
      const ph = prog.filter((p) => p.type === 'workflow_phase').pop();
      if (ph) r.phase = clean(String(ph.title || ''), 40);
      for (const p of prog) {
        if (p.type !== 'workflow_agent' || !p.agentId) continue;
        const ag = byId.get(p.agentId);
        if (ag && /^(done|completed|error|failed|cancelled)$/i.test(String(p.state || ''))) ag.finished = true;
        if (ag && p.phaseTitle) ag.wfPhase = clean(String(p.phaseTitle), 40);
      }
      if (j.status && j.status !== 'running' && r.status === 'running') { r.status = /fail|error|kill/i.test(j.status) ? 'failed' : 'completed'; r.finishedAt = now; }
    } catch {}
  }
}
function runOf(a) { for (const r of runs.values()) if (r.status === 'running' && r.from === a.id) return r; return null; }

const fold = (p) => (process.platform === 'linux' ? p : p.toLowerCase());
function inRepo(dir) {
  return REPO_PATHS.some((r) => {
    const rel = path.relative(fold(r), fold(realPath(dir)));
    return !path.isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + path.sep);
  });
}
// A git worktree outside the repo still belongs to it: its .git file points back.
function worktreeOf(dir) {
  for (let d = dir; ; d = path.dirname(d)) {
    try { const m = fs.readFileSync(path.join(d, '.git'), 'utf8').match(/^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/); return m ? m[1] : ''; } catch {}
    if (path.dirname(d) === d) return '';
  }
}
// The launch folder recorded in a project folder's transcripts; its name is not always derivable from the path.
const cwds = new Map();
async function cwdOf(dir) {
  const hit = cwds.get(dir);
  if (hit && hit.cwd) return hit.cwd;
  let cwd = '', sig = '';
  try {
    const names = (await fsp.readdir(dir)).filter((n) => n.endsWith('.jsonl'));
    for (const n of names) {
      const st = await fsp.stat(path.join(dir, n));
      sig += `${n}:${st.size}:${st.mtimeMs};`;
    }
    // A miss is read again only when the folder's transcripts change.
    if (hit && hit.sig === sig) return '';
    for (const n of names) {
      const fh = await fsp.open(path.join(dir, n), 'r');
      try {
        const b = Buffer.alloc(1024 * 1024);
        const { bytesRead } = await fh.read(b, 0, b.length, 0);
        const m = b.toString('utf8', 0, bytesRead).match(/"cwd":("(?:[^"\\]|\\.)*")/);
        if (m) cwd = JSON.parse(m[1]);
      } finally { await fh.close(); }
      if (cwd) break;
    }
  } catch {}
  cwds.set(dir, { cwd, sig });
  return cwd;
}
async function projectDirs() {
  try { return (await fsp.readdir(PROJECTS, { withFileTypes: true })).filter((d) => d.isDirectory()).map((d) => d.name); } catch { return []; }
}
// projectsDir wins; else the folders whose sessions started in repo or below it; else every project.
async function roots() {
  if (FIXED_ROOT) return [FIXED_ROOT];
  const out = [];
  for (const name of await projectDirs()) {
    const dir = path.join(PROJECTS, name);
    if (REPO && !REPO_DIRS.has(name.toLowerCase())) {
      const cwd = await cwdOf(dir);
      if (!cwd || !(inRepo(cwd) || inRepo(worktreeOf(cwd) || cwd))) continue;
    }
    out.push(dir);
  }
  return out;
}
let lastHint = '';
async function recentCwds() {
  const seen = new Set();
  for (const name of await projectDirs()) {
    const dir = path.join(PROJECTS, name);
    const recent = (await fsp.readdir(dir).catch(() => [])).some((n) => n.endsWith('.jsonl') && Date.now() - (fs.statSync(path.join(dir, n), { throwIfNoEntry: false })?.mtimeMs || 0) < WINDOW_MS);
    const cwd = recent ? await cwdOf(dir) : '';
    if (cwd) seen.add(cwd);
  }
  return [...seen].slice(0, 6);
}
async function hint() {
  if (files.size) return;
  let msg;
  if (FIXED_ROOT && !fs.existsSync(FIXED_ROOT)) msg = `The office is empty: the transcript folder ${FIXED_ROOT} does not exist. Check "projectsDir".`;
  else if (FIXED_ROOT) msg = `The office is empty: no Claude Code session from the last 6 hours in ${FIXED_ROOT}.`;
  else if (!fs.existsSync(PROJECTS)) msg = `The office is empty: ${PROJECTS} does not exist yet. It appears with your first Claude Code session. If you use CLAUDE_CONFIG_DIR, start the office with the same value.`;
  else if (REPO) {
    const seen = await recentCwds();
    msg = `The office is empty: no Claude Code session from the last 6 hours started in ${REPO}.` + (seen.length ? ` Recent sessions started in: ${seen.join(', ')}. Set "repo" to one of these, or remove it to watch every project.` : '');
  } else msg = `The office is empty: no Claude Code session from the last 6 hours under ${PROJECTS}. Start one and it walks in.`;
  if (msg !== lastHint) { say(msg); lastHint = msg; }
}
const sessionRoot = new Map();
async function listSessions() {
  const out = [];
  const now = Date.now();
  for (const ROOT of await roots()) {
  let ents;
  try { ents = await fsp.readdir(ROOT, { withFileTypes: true }); } catch { continue; }
  for (const e of ents) {
    if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
    const sessionId = e.name.slice(0, -6);
    const file = path.join(ROOT, e.name);
    let st;
    try { st = await fsp.stat(file); } catch { continue; }
    const subs = [];
    try {
      for (const s of await fsp.readdir(path.join(ROOT, sessionId, 'subagents'))) {
        if (!/^agent-[\w-]+\.jsonl$/.test(s)) continue;
        const sf = path.join(ROOT, sessionId, 'subagents', s);
        try { subs.push({ file: sf, id: s.slice(6, -6), st: await fsp.stat(sf) }); } catch {}
      }
    } catch {}
    try {
      const wd = path.join(ROOT, sessionId, 'subagents', 'workflows');
      for (const runId of await fsp.readdir(wd)) {
        let names;
        try { names = await fsp.readdir(path.join(wd, runId)); } catch { continue; }
        for (const s of names) {
          if (!/^agent-[\w-]+\.jsonl$/.test(s)) continue;
          const sf = path.join(wd, runId, s);
          try { const fst = await fsp.stat(sf); if (now - fst.mtimeMs < WINDOW_MS) subs.push({ file: sf, id: s.slice(6, -6), st: fst, wf: runId }); } catch {}
        }
      }
    } catch {}
    const newest = Math.max(st.mtimeMs, ...subs.map((s) => s.st.mtimeMs));
    if (now - newest > WINDOW_MS) continue;
    sessionRoot.set(sessionId, ROOT);
    out.push({ sessionId, file, st, subs });
  }
  }
  return out;
}

// A subagent that handed back or finished counts as done until its transcript moves on again (a SendMessage resume).
function subDone(a) {
  if (!a.handedBack && !a.finished) return false;
  const end = a.handedBack ? a.handedBack.at : a.finishedAt || a.lastAt;
  return !(a.lastAt > end + RESUME_MS);
}
function liveKid(c, now) {
  if (subDone(c)) return false;
  const quiet = now - c.mtime;
  return quiet < DONE_MS || (c.pending.size > 0 && quiet < OWNER_MS);
}
function parentOf(c) {
  const b = c.spawnUid && briefs.get(c.spawnUid);
  return (b && b.from) || c.parentId;
}
function kidsOf(a) {
  const out = [];
  for (const c of files.values()) if (c.kind === 'sub' && c.id !== a.id && parentOf(c) === a.id) out.push(c);
  return out;
}

function stateOf(a, now, kids = []) {
  const quiet = now - (a.apiErrAt && a.apiErrAt >= a.lastAt && a.lastAt ? Math.min(a.mtime, a.lastAt) : a.mtime);
  if (a.ask && now - a.ask.at < OWNER_MS) return { s: 'owner', q: a.ask.text };
  if (a.kind === 'sub' && subDone(a)) return { s: 'lounge' };
  const live = kids.filter((c) => liveKid(c, now));
  const wf = a.kind === 'main' ? runOf(a) : null;
  if (quiet > DONE_MS && !a.pending.size && !live.length && !wf) return { s: 'lounge' };
  if (a.fail && now - a.fail.at < DONE_MS) return { s: a.fail.kind, rule: a.fail.rule, err: a.fail.text };
  let work = null;
  for (const p of a.pending.values()) {
    if (now - p.at > OWNER_MS) continue;
    if (p.quick && now - p.at > PERM_MS && quiet > PERM_MS) return { s: 'permission', tool: p.name };
    if (!NOT_WORK.test(p.name) && (!work || p.at < work.at)) work = p;
  }
  if (work) return { s: kindOf(work.name), since: work.at };
  if (wf) return { s: 'delegating', wf: wf.name, on: kids.filter((c) => c.wf === wf.runId && liveKid(c, now)).map((c) => ({ id: c.id, type: c.agentType, description: c.description })) };
  if (live.length) return { s: 'delegating', on: live.map((c) => ({ id: c.id, type: c.agentType, description: c.description })) };
  const kidEnd = Math.max(0, ...kids.map((c) => (c.handedBack ? c.handedBack.at : c.finished ? c.lastAt : 0)));
  if (a.kind === 'main' && a.endedOnText && quiet > 3000 && now - (a.textAt || 0) < OWNER_MS && (a.textAt || 0) >= kidEnd) return { s: 'owner', q: a.activity };
  if (quiet < IDLE_MS) return { s: a.endedOnText ? 'reading' : kindOf(a.lastTool), since: a.toolStart || a.lastAt };
  if (quiet < DONE_MS) return { s: 'idle' };
  return { s: 'lounge' };
}

function readLimits(now) {
  let d = null;
  try { d = JSON.parse(fs.readFileSync(path.join(LIMITS_DIR, 'limits.json'), 'utf8')); } catch {}
  const sec = now / 1000;
  const win = (w) => (w && typeof w.pct === 'number' && typeof w.resets_at === 'number' && w.resets_at > sec ? w.pct : 0);
  let out;
  if (!d) out = { s: null, w: null, stale: true, level: 0 };
  else {
    const stale = !(typeof d.updated === 'number' && sec - d.updated <= 1800);
    const s = win(d.five_hour), w = win(d.seven_day);
    const level = stale ? 0 : s >= 95 || w >= 99 ? 2 : s >= 90 ? 1 : 0;
    out = { s: Math.round(s), w: Math.round(w), stale, level, updated: d.updated ? d.updated * 1000 : 0 };
    if (!stale) {
      if (w >= 100) out.json = { kind: 'weekly', resetAt: d.seven_day.resets_at * 1000 };
      else if (s >= 100) out.json = { kind: 'session', resetAt: d.five_hour.resets_at * 1000 };
    }
  }
  out.hit = limitHit(now, out);
  if (out.json) delete out.json;
  out.usage = usageView(now, d);
  return out;
}

// Display-only usage: the OAuth usage endpoint (undocumented) every 5 min, else the newer of the last good reading
// and limits.json. The token is read fresh per poll, sent only to api.anthropic.com, never logged or stored.
const USAGE_URL = 'https://api.anthropic.com/api/oauth/usage';
const USAGE_MS = 5 * 60_000, USAGE_FRESH = 12 * 60_000;
const CRED_FILE = path.join(CLAUDE_HOME, '.credentials.json');
const USAGE_ON = CFG.usage !== false && process.env.AGENT_FLOOR_USAGE !== '0' && (!DEV || process.env.AGENT_FLOOR_USAGE === '1');
const usage = { s: null, w: null, at: 0, err: '', backoff: 0 };
function usageWin(x) {
  if (x === null) return { pct: 0, resetAt: 0 };
  if (!x || typeof x !== 'object' || typeof x.utilization !== 'number' || !Number.isFinite(x.utilization)) return undefined;
  const r = x.resets_at == null ? 0 : Date.parse(x.resets_at);
  return { pct: Math.max(0, Math.min(100, x.utilization)), resetAt: Number.isFinite(r) ? r : 0 };
}
async function pollUsage() {
  let token = '';
  try { const c = JSON.parse(await fsp.readFile(CRED_FILE, 'utf8')); token = (c && c.claudeAiOauth && c.claudeAiOauth.accessToken) || ''; } catch {}
  if (typeof token !== 'string' || !token) { usage.err = 'no sign-in token'; return USAGE_MS; }
  try {
    const r = await fetch(USAGE_URL, { headers: { Authorization: 'Bearer ' + token, 'anthropic-beta': 'oauth-2025-04-20', Accept: 'application/json' }, redirect: 'error', signal: AbortSignal.timeout(15_000) });
    token = '';
    if (r.status === 429) {
      const ra = Number(r.headers.get('retry-after')) * 1000;
      usage.backoff = Math.min(3600_000, Math.max(Number.isFinite(ra) ? ra : 0, (usage.backoff || USAGE_MS) * 2));
      usage.err = 'HTTP 429'; r.body && r.body.cancel().catch(() => {});
      return usage.backoff;
    }
    usage.backoff = 0;
    if (!r.ok) { usage.err = 'HTTP ' + r.status; r.body && r.body.cancel().catch(() => {}); return USAGE_MS; }
    const j = await r.json();
    const s = j && typeof j === 'object' && 'five_hour' in j ? usageWin(j.five_hour) : undefined;
    const w = j && typeof j === 'object' && 'seven_day' in j ? usageWin(j.seven_day) : undefined;
    if (!s || !w) { usage.err = 'unexpected reply'; return USAGE_MS; }
    Object.assign(usage, { s, w, at: Date.now(), err: '' });
  } catch (e) { token = ''; usage.err = e && e.name === 'TimeoutError' ? 'timeout' : 'network error'; }
  return USAGE_MS;
}
function usageLoop() {
  let lastErr = '';
  const run = async () => {
    const wait = await pollUsage().catch(() => USAGE_MS);
    if (usage.err !== lastErr) { lastErr = usage.err; console.log('agent-floor usage: ' + (usage.err ? usage.err + ', showing fallback' : 'live')); }
    setTimeout(run, wait).unref();
  };
  run();
}
function usageView(now, d) {
  const sec = now / 1000;
  const cut = (x) => (x && x.resetAt > now ? { pct: Math.round(x.pct), resetAt: x.resetAt } : { pct: 0, resetAt: 0 });
  const jw = (x) => (x && typeof x.pct === 'number' && typeof x.resets_at === 'number' && x.resets_at > sec ? { pct: Math.round(x.pct), resetAt: x.resets_at * 1000 } : { pct: 0, resetAt: 0 });
  const err = usage.err || (USAGE_ON ? '' : 'off');
  if (usage.at && now - usage.at < USAGE_FRESH) return { src: 'api', at: usage.at, s: cut(usage.s), w: cut(usage.w), err };
  const ju = d && typeof d.updated === 'number' ? d.updated * 1000 : 0;
  if (usage.at && usage.at >= ju) return { src: 'api', old: true, at: usage.at, s: cut(usage.s), w: cut(usage.w), err };
  if (ju) return { src: 'limits.json', old: true, at: ju, s: jw(d.five_hour), w: jw(d.seven_day), err };
  return { src: '', old: true, at: 0, s: null, w: null, err };
}

// Second, read-only limit signal: the 429 usage-limit records Claude Code writes into the transcripts
// ("You've hit your session limit · resets 4:30am"). Only file tails are read, incrementally, every 20 s.
const LIMIT_DAYS = 8, LIMIT_TAIL = 256 * 1024, LIMIT_GRACE = 90_000;
const limScan = new Map();
let limBusy = false;
const ORG_RE = /"type":"credential_org","organizationUuid":"([\w-]+)"/;
function limitKind(q, text) {
  const t = (q && q.rateLimitType) || '';
  if (/seven|week/i.test(t) || (!t && /weekly/i.test(text))) return 'weekly';
  if (/five|hour|session/i.test(t) || /session|5-hour/i.test(text)) return 'session';
  return '';
}
function resetFromText(text, at) {
  const m = String(text).match(/resets\s+(?:([A-Z][a-z]{2})\s+(\d{1,2}),\s*)?(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
  if (!m) return 0;
  let h = Number(m[3]) % 12; if (/pm/i.test(m[5])) h += 12;
  const d = new Date(at);
  if (m[1]) { const mo = 'JanFebMarAprMayJunJulAugSepOctNovDec'.indexOf(m[1]) / 3; if (mo >= 0) d.setMonth(mo, Number(m[2])); }
  d.setHours(h, Number(m[4] || 0), 0, 0);
  if (!m[1] && d.getTime() <= at) d.setDate(d.getDate() + 1);
  if (m[1] && d.getTime() < at - 86400_000) d.setFullYear(d.getFullYear() + 1);
  return d.getTime();
}
function limitLine(rec, line, want) {
  if (line.includes('"credential_org"')) { const m = line.match(ORG_RE); if (m) rec.org = m[1]; return false; }
  const err = line.includes('"isApiErrorMessage":true');
  if (!err && (!want || !line.includes('"role":"assistant"'))) return false;
  if (err && !/rate_limit|usage_limit_reached|hit your/.test(line)) return false;
  let o; try { o = JSON.parse(line); } catch { return false; }
  if (o.type !== 'assistant') return false;
  const at = Date.parse(o.timestamp) || 0;
  if (!err) { if (o.message && o.message.model === '<synthetic>') return false; if (at > rec.ok) rec.ok = at; return true; }
  const q = o.quotaLimits || (o.apiErrorParams && o.apiErrorParams.rate_limit_info) || null;
  const c = o.message && Array.isArray(o.message.content) ? o.message.content.find((x) => x && x.type === 'text') : null;
  const text = c ? String(c.text || '') : '';
  const kind = limitKind(q, text);
  if (!kind || !at) return false;
  const resetAt = q && typeof q.resetsAt === 'number' ? q.resetsAt * 1000 : resetFromText(text, at);
  const prev = rec.lim[kind];
  if (resetAt && (!prev || at >= prev.at)) rec.lim[kind] = { at, resetAt, text: clean(text.replace(/\u00b7/g, '-'), 90) };
  return false;
}
async function scanLimitFile(f, st) {
  let rec = limScan.get(f);
  if (rec && rec.mtime === st.mtimeMs && rec.size === st.size) return;
  if (!rec || st.size < rec.size) { rec = { f, mtime: 0, size: 0, org: null, lim: {}, ok: 0 }; limScan.set(f, rec); }
  const fh = await fsp.open(f, 'r');
  try {
    if (rec.org === null) {
      const n = Math.min(st.size, 65536), b = Buffer.alloc(n);
      await fh.read(b, 0, n, 0);
      const m = b.toString('utf8').match(ORG_RE); rec.org = m ? m[1] : '';
    }
    const from = Math.max(rec.size, st.size - LIMIT_TAIL), len = st.size - from;
    let end = rec.size;
    if (len > 0) {
      const b = Buffer.alloc(len);
      await fh.read(b, 0, len, from);
      const nl = b.lastIndexOf(10);
      if (nl >= 0) {
        const lines = b.toString('utf8', 0, nl).split('\n');
        if (from > 0 && from !== rec.size) lines.shift();
        let want = true;
        for (let i = lines.length - 1; i >= 0; i--) if (lines[i] && limitLine(rec, lines[i], want)) want = false;
        end = from + nl + 1;
      }
    }
    rec.mtime = st.mtimeMs;
    rec.size = end;
  } finally { await fh.close(); }
}
async function scanLimits() {
  if (limBusy) return;
  limBusy = true;
  try {
    const cutoff = Date.now() - LIMIT_DAYS * 86400_000, seen = new Set();
    const one = async (f) => { let st; try { st = await fsp.stat(f); } catch { return; } if (st.mtimeMs < cutoff) return; seen.add(f); try { await scanLimitFile(f, st); } catch {} };
    for (const ROOT of await roots()) {
    let ents = [];
    try { ents = await fsp.readdir(ROOT, { withFileTypes: true }); } catch {}
    for (const e of ents) {
      if (!e.isFile() || !e.name.endsWith('.jsonl')) continue;
      const main = path.join(ROOT, e.name);
      let st; try { st = await fsp.stat(main); } catch { continue; }
      if (st.mtimeMs < cutoff) continue;
      await one(main);
      const sd = path.join(ROOT, e.name.slice(0, -6), 'subagents');
      for (const n of await fsp.readdir(sd).catch(() => [])) {
        if (/^agent-[\w-]+\.jsonl$/.test(n)) await one(path.join(sd, n));
        else if (n === 'workflows') for (const run of await fsp.readdir(path.join(sd, n)).catch(() => [])) for (const x of await fsp.readdir(path.join(sd, n, run)).catch(() => [])) if (/^agent-[\w-]+\.jsonl$/.test(x)) await one(path.join(sd, n, run, x));
      }
    }
    }
    for (const k of limScan.keys()) if (!seen.has(k)) limScan.delete(k);
  } finally { limBusy = false; }
}
// Per account (the credential org of the most recently written transcript): a limit holds until its reset
// time, or until a successful reply lands more than 90 s after it (an in-flight reply can still finish).
function transcriptLimit(now) {
  let cur = '', curM = 0;
  for (const r of limScan.values()) if (r.org && r.mtime > curM) { curM = r.mtime; cur = r.org; }
  const best = {}; let ok = 0;
  for (const r of limScan.values()) {
    if (cur && r.org && r.org !== cur) continue;
    ok = Math.max(ok, r.ok);
    for (const k of ['weekly', 'session']) { const l = r.lim[k]; if (l && (!best[k] || l.at > best[k].at)) best[k] = l; }
  }
  for (const k of ['weekly', 'session']) {
    const l = best[k];
    if (l && l.resetAt > now && !(ok > l.at + LIMIT_GRACE)) return { kind: k, resetAt: l.resetAt, at: l.at, text: l.text, account: cur.slice(0, 8) };
  }
  return null;
}
function limitHit(now, lim) {
  if (lim.json && lim.json.resetAt > now) return { ...lim.json, at: lim.updated, source: 'limits.json', text: '' };
  const t = transcriptLimit(now);
  if (!t) return null;
  if (!lim.stale && lim.updated && t.at < lim.updated) return null;
  return { ...t, source: 'transcript' };
}

function districts(now) {
  const m = new Map();
  for (const h of folderHits) {
    const age = now - h.at;
    if (age > 3 * 3600_000 || !h.f) continue;
    m.set(h.f, (m.get(h.f) || 0) + Math.exp(-age / 3600_000));
  }
  return [...m].map(([id, w]) => ({ id, w: Math.round(w * 100) / 100 })).sort((x, y) => y.w - x.w).slice(0, 8);
}

function snapshot() {
  const now = Date.now();
  const agents = [];
  const live = new Set();
  for (const a of files.values()) if (now - a.mtime <= (a.kind === 'main' ? WINDOW_MS : DROP_MS)) live.add(a.id);
  for (const a of files.values()) {
    if (!live.has(a.id)) continue;
    const st = stateOf(a, now, kidsOf(a));
    const rate = a.toolTimes.filter((t) => now - t < 60_000).length;
    agents.push({
      id: a.id, sessionId: a.sessionId, kind: a.kind, agentType: a.agentType, description: a.description, title: a.title,
      parentId: a.parentId, spawnUid: a.spawnUid, state: st.s, q: st.q || '', rule: st.rule || '', err: st.err || '', tool: st.tool || a.lastTool,
      since: Math.round(st.since || 0), lastActivity: Math.round(a.mtime), activity: a.activity, path: a.path, folder: folderOf(a.path), desk: deskOf(a.path),
      files: a.files, rate, toolCount: a.toolCount, interruptedAt: a.interruptedAt, compactAt: a.compactAt,
      handback: a.handedBack ? a.handedBack.text : '', waitingOn: st.on || [], wfName: st.wf || '', wf: a.wf || '', wfPhase: a.wfPhase || '',
      recent: a.recent.map(({ tool, text, err, at, end }) => ({ tool, text, err, at, end })),
    });
  }
  const limits = readLimits(now);
  const braking = limits.level > 0 || now - global.brakeAt < 10 * 60_000;
  const tk = talks.filter((t) => now - t.at < WINDOW_MS && (live.has(t.from) || live.has(t.to))).slice(-60);
  return {
    roster, agents, talks: tk, districts: districts(now), limits, braking,
    workflows: [...runs.values()].filter((r) => r.runId || r.status === 'running').map((r) => ({ id: r.runId || r.uid, uid: r.uid, name: r.name, from: r.from, status: r.status, startedAt: r.startedAt, finishedAt: r.finishedAt, summary: r.summary, phases: r.phases, phase: r.phase, members: [...files.values()].filter((x) => x.wf && x.wf === r.runId && live.has(x.id)).map((x) => x.id) })),
    ci: global.ci, deploy: global.deploy, lastCommit: global.lastCommit, lastPush: global.lastPush, dev: DEV,
  };
}

let ciTimer = null, ciWatchFrom = 0, fastTimer = null;
const jobCache = new Map();
// Failing job and step names map to the office block that owns that work; step names win over job names.
// Blocks: backend, frontend, database, calc (platform pod), server, library, lab. Config ciBlocks replaces this list.
const BLOCK_DEFAULT = [
  ['database', 'migrat\\w*|prisma|db|database|schema|sql'],
  ['calc', 'packages?|libs?|core'],
  ['server', 'docker\\w*|images?|deploy\\w*|terraform|infra|backups?|security|audit|codeql|dependabot'],
  ['library', 'docs?|documentation|links?|markdown'],
  ['frontend', 'web|next|e2e|playwright|a11y|frontend|ui'],
  ['backend', 'api|backend|server'],
];
const BLOCK_RULES = (Array.isArray(CFG.ciBlocks) ? CFG.ciBlocks : BLOCK_DEFAULT).filter(Array.isArray).map(([b, re]) => [b, regex('ciBlocks', `(^|[^a-z])(${re})([^a-z]|$)`, 'i', '(?!)')]);
const blockOf = (text) => { for (const [b, re] of BLOCK_RULES) if (re.test(text || '')) return b; return ''; };
function mapJobs(r, jobs) {
  const failed = (jobs || []).filter((j) => /failure|timed_out/.test(j.conclusion || '')).slice(0, 8).map((j) => {
    const steps = (j.steps || []).filter((s) => /failure|timed_out/.test(s.conclusion || ''));
    const step = steps.length ? steps[0].name || '' : '';
    return { name: clean(j.name || '', 60), step: clean(step, 60), block: blockOf(step) || blockOf(j.name) };
  });
  let blocks = [...new Set(failed.map((j) => j.block).filter(Boolean))], fallback = false;
  if (!blocks.length) { blocks = [blockOf(r.name) || (/(^|[^a-z])(ci|tests?|checks?)([^a-z]|$)/i.test(r.name || '') ? 'lab' : 'server')]; fallback = true; }
  return { failJob: failed.length ? failed[0].name : '', failStep: failed.length ? failed[0].step : '', jobs: failed, blocks, fallback };
}
// One gh run view per failed run id (cached), only on failure.
function failingJob(r) {
  if (jobCache.has(r.id)) { Object.assign(r, jobCache.get(r.id)); return Promise.resolve(); }
  return new Promise((resolve) => {
    execFile('gh', ['run', 'view', String(r.id), '--json', 'jobs'], { cwd: REPO, timeout: 20_000, windowsHide: true }, (err, out) => {
      let jobs = null;
      if (!err) try { jobs = JSON.parse(out).jobs || []; } catch {}
      const v = mapJobs(r, jobs);
      if (jobs) { jobCache.set(r.id, v); if (jobCache.size > 50) jobCache.delete(jobCache.keys().next().value); }
      Object.assign(r, v); resolve();
    });
  });
}
function ghRuns() {
  return new Promise((resolve) => {
    execFile('gh', ['run', 'list', '--limit', '12', '--json', 'databaseId,status,conclusion,workflowName,headBranch,event,createdAt,updatedAt'], { cwd: REPO, timeout: 20_000, windowsHide: true }, (err, out) => {
      if (err) return resolve(null);
      try { resolve(JSON.parse(out)); } catch { resolve(null); }
    });
  });
}
function runState(r) {
  if (!r) return null;
  const st = r.status !== 'completed' ? 'running' : r.conclusion === 'success' ? 'green' : /failure|timed_out|startup_failure/.test(r.conclusion || '') ? 'red' : 'neutral';
  return { state: st, id: r.databaseId || 0, name: clean(r.workflowName || '', 40), branch: clean(r.headBranch || '', 40), at: Date.parse(r.updatedAt || r.createdAt) || 0 };
}
async function pollCi() {
  if (NO_GH) return;
  const runs = await ghRuns();
  if (!runs) return;
  const prev = global.ci && global.ci.state;
  const real = runs.filter((r) => r.event !== 'dynamic' && r.conclusion !== 'skipped');
  const cis = real.filter((r) => !/deploy/i.test(r.workflowName || ''));
  global.ci = runState((CI_WF && cis.find((r) => CI_WF.test(r.workflowName || ''))) || cis[0]);
  global.deploy = runState(real.find((r) => /deploy/i.test(r.workflowName || '')));
  global.ciAt = Date.now();
  if (global.ci && global.ci.state === 'red' && global.ci.id) await failingJob(global.ci);
  if (ciWatchFrom && prev && prev !== 'red' && global.ci && global.ci.state === 'red') pushFx({ type: 'ci_red', at: Date.now(), name: global.ci.name });
  const busy = [global.ci, global.deploy].some((r) => r && r.state === 'running');
  if (busy && !fastTimer) fastTimer = setInterval(() => pollCi().catch(() => {}), 20_000);
  if (!busy && fastTimer) { clearInterval(fastTimer); fastTimer = null; }
  if (ciWatchFrom && !busy && Date.now() - ciWatchFrom > 3 * 60_000) { clearInterval(ciTimer); ciTimer = null; ciWatchFrom = 0; }
}
function watchCi() {
  ciWatchFrom = Date.now();
  if (!ciTimer) ciTimer = setInterval(() => pollCi().catch(() => {}), 60_000);
  setTimeout(() => pollCi().catch(() => {}), 15_000);
}

async function poll() {
  const seen = new Set();
  for (const s of await listSessions()) {
    const entries = [{ file: s.file, st: s.st, kind: 'main', id: s.sessionId }, ...s.subs.map((x) => ({ ...x, kind: 'sub' }))];
    for (const e of entries) {
      seen.add(e.file);
      let a = files.get(e.file);
      if (!a) { a = newAgent(e.file, s.sessionId, e.kind, e.id); if (e.wf) a.wf = e.wf; files.set(e.file, a); byId.set(a.id, a); }
      if (a.kind === 'sub' && (!a.metaRead || !a.finished) && Date.now() - (a.metaAt || 0) > 10_000) { a.metaAt = Date.now(); await readMeta(a); }
      try { await tail(a, e.st); } catch {}
    }
  }
  for (const [k, a] of files) if (!seen.has(k)) { files.delete(k); byId.delete(a.id); }
  await readRuns();
  const snap = JSON.stringify(snapshot());
  const now = Date.now();
  if (snap !== lastSnapshot) { lastSnapshot = snap; broadcast('state', `{"now":${now},${snap.slice(1)}`); }
  const fresh = fxEvents.filter((f) => f.seq > fxSent);
  if (fresh.length) { broadcast('fx', JSON.stringify(fresh)); fxSent = fxSeq; }
}

function broadcast(event, data) {
  for (const res of clients) res.write(`event: ${event}\ndata: ${data}\n\n`);
}

const ALLOWED_HOSTS = new Set(['localhost', '127.0.0.1', ...(process.env.AGENT_FLOOR_ALLOWED_HOSTS ?? [CFG.allowedHosts || []].flat().join(','))
  .split(',').map((s) => s.trim().replace(/:\d+$/, '').toLowerCase()).filter(Boolean)]);

function hostOk(h) {
  if (!h) return false;
  return ALLOWED_HOSTS.has(h.replace(/:\d+$/, '').toLowerCase());
}

const SEC = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2' };
const ROUTES = /^\/(?:(index\.html)|(floor\.css)|js\/([\w-]+\.js)|vendor\/((?:addons\/[a-z]+\/)?[\w.-]+\.js)|vendor\/fonts\/([\w.-]+\.woff2))$/;
const cache = new Map();

async function asset(file) {
  const st = await fsp.stat(file);
  const hit = cache.get(file);
  if (hit && hit.mtime === st.mtimeMs) return hit;
  let raw = await fsp.readFile(file);
  let csp = '';
  if (file.endsWith('.html')) {
    const im = raw.toString('utf8').match(/<script type="importmap">([\s\S]*?)<\/script>/);
    const h = im ? `'sha256-${crypto.createHash('sha256').update(im[1]).digest('base64')}'` : '';
    csp = `default-src 'none'; script-src 'self' ${h}; style-src 'self'; font-src 'self'; connect-src 'self'; img-src 'self' data: blob:; media-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`;
  }
  const text = !file.endsWith('.woff2');
  const rec = { mtime: st.mtimeMs, raw, csp, br: text ? zlib.brotliCompressSync(raw, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 9 } }) : null, gz: text ? zlib.gzipSync(raw, { level: 9 }) : null };
  cache.set(file, rec);
  return rec;
}

async function serveStatic(req, res, url) {
  const m = (url === '/' ? '/index.html' : url).match(ROUTES);
  if (!m) return false;
  const rel = m[1] || m[2] || (m[3] && `js/${m[3]}`) || (m[4] && `vendor/${m[4]}`) || `vendor/fonts/${m[5]}`;
  const file = path.join(PUB, rel);
  let rec;
  try { rec = await asset(file); } catch { res.writeHead(404, SEC); res.end('Not found'); return true; }
  const ae = String(req.headers['accept-encoding'] || '');
  const head = { ...SEC, 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', Vary: 'Accept-Encoding' };
  if (rel.startsWith('vendor/')) head['Cache-Control'] = 'max-age=3600';
  if (rec.csp) head['Content-Security-Policy'] = rec.csp;
  let body = rec.raw;
  if (rec.br && /\bbr\b/.test(ae)) { body = rec.br; head['Content-Encoding'] = 'br'; }
  else if (rec.gz && /\bgzip\b/.test(ae)) { body = rec.gz; head['Content-Encoding'] = 'gzip'; }
  head['Content-Length'] = body.length;
  res.writeHead(200, head);
  res.end(body);
  return true;
}

function devRoute(url, res) {
  const q = new URLSearchParams(url.split('?')[1] || '');
  try {
    const body = JSON.parse(q.get('e') || '{}');
    if (body.op === 'ci') { global.ci = body.ci || null; if (global.ci && global.ci.state === 'red') { const raw = global.ci.jobs; delete global.ci.jobs; Object.assign(global.ci, mapJobs(global.ci, raw)); } global.deploy = body.deploy || global.deploy; if (body.red) pushFx({ type: 'ci_red', at: Date.now(), name: (body.ci && body.ci.name) || 'CI' }); }
    else if (body.op === 'usage') { if (body.fail) { usage.err = body.fail; usage.at = body.at || usage.at; } else Object.assign(usage, { s: body.s, w: body.w, at: body.at || Date.now(), err: '' }); }
    else if (body.op === 'push') { global.lastPush = { msg: body.msg || 'development', at: Date.now(), id: body.id || '' }; }
    lastSnapshot = '';
    res.writeHead(200, { ...SEC, 'Content-Type': 'text/plain' }); res.end('ok');
  } catch (e) { res.writeHead(400, SEC); res.end(String(e.message)); }
}

// Client settings only (branding, looks, lab and section rules); no paths leave the server.
const CLIENT_CFG = JSON.stringify({ brand: CFG.brand || {}, personas: CFG.personas || {}, labTypes: CFG.labTypes || '', sections: CFG.sections || {} });
const server = http.createServer((req, res) => {
  if (!hostOk(req.headers.host)) { res.writeHead(421, { ...SEC, 'Content-Type': 'text/plain; charset=utf-8' }); return res.end('Misdirected request'); }
  if (req.method !== 'GET') { res.writeHead(405, { ...SEC, Allow: 'GET' }); return res.end('Method not allowed'); }
  const url = req.url.split('?')[0];
  if (url === '/health') { res.writeHead(200, { ...SEC, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ app: APP, pid: process.pid })); }
  if (url === '/events') {
    res.writeHead(200, { ...SEC, 'Content-Type': 'text/event-stream; charset=utf-8', Connection: 'keep-alive' });
    res.write('retry: 3000\n\n');
    if (lastSnapshot) res.write(`event: state\ndata: {"now":${Date.now()},${lastSnapshot.slice(1)}\n\n`);
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }
  if (url === '/config.json') { res.writeHead(200, { ...SEC, 'Content-Type': 'application/json; charset=utf-8' }); return res.end(CLIENT_CFG); }
  if (DEV && url === '/dev/inject') return devRoute(req.url, res);
  if (DEV && url === '/dev/limits') { const best = {}; let ok = 0; for (const r of limScan.values()) { ok = Math.max(ok, r.ok); for (const k in r.lim) if (!best[k] || r.lim[k].at > best[k].at) best[k] = r.lim[k]; } res.writeHead(200, { ...SEC, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ files: limScan.size, best, ok, hit: readLimits(Date.now()).hit })); }
  serveStatic(req, res, url).then((ok) => { if (!ok) { res.writeHead(404, SEC); res.end('Not found'); } }, () => { res.writeHead(500, SEC); res.end('Error'); });
});

setInterval(() => { for (const res of clients) res.write(': ping\n\n'); }, 20_000).unref();

let busy = false;
async function loop() {
  if (busy) return;
  busy = true;
  try { await poll(); } catch (e) { say('reading transcripts failed: ' + e.message); }
  busy = false;
}

server.on('error', (e) => {
  say(e.code === 'EADDRINUSE' || e.code === 'EACCES'
    ? `Port ${PORT} is taken (${e.code}), so the office did not start. If it is already running, open http://127.0.0.1:${PORT}. Otherwise set "port" to another number in ${CONFIG_FILE}.`
    : `The server could not start: ${e.message}`);
  process.exit(1);
});
server.listen(PORT, HOST, async () => {
  console.log(`agent-floor on http://127.0.0.1:${PORT}${DEV ? ' (dev injector on)' : ''}`);
  if (RAW_REPO && !REPO) say('"repo" is still the example text, so every project is watched. Set it to your project folder, or leave it empty.');
  if (REPO && !fs.existsSync(REPO)) say(`"repo" points to ${REPO}, which does not exist. Check the spelling, or remove "repo" to watch every project.`);
  console.log(FIXED_ROOT ? `watching ${FIXED_ROOT}` : REPO ? `watching sessions started in ${REPO} or below it` : `watching every project under ${PROJECTS}`);
  await scanRepo().catch(() => {});
  setInterval(() => scanRepo().catch(() => {}), 60 * 60_000).unref();
  if (USAGE_ON) usageLoop();
  await scanLimits().catch(() => {});
  setInterval(() => scanLimits().catch(() => {}), DEV ? 3000 : 20_000).unref();
  await loop();
  setInterval(loop, POLL_MS);
  await hint().catch(() => {});
  setInterval(() => hint().catch(() => {}), 30_000).unref();
  pollCi().catch(() => {});
});
