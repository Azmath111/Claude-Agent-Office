import assert from 'node:assert/strict';
import { spawn, execFile } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const FLOOR = process.env.FLOOR_DIR || path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const win = process.platform === 'win32';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

function sandbox(t) {
  const root = fs.realpathSync.native(fs.mkdtempSync(path.join(os.tmpdir(), 'floor test ')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  return { root, home, claude: path.join(home, '.claude'), config: path.join(root, 'config.json'), log: path.join(root, 'floor.log') };
}

async function env(box, extra = {}) {
  return {
    ...process.env, HOME: box.home, USERPROFILE: box.home, CLAUDE_CONFIG_DIR: '', AGENT_FLOOR_REPO: '', AGENT_FLOOR_ROOT: '',
    AGENT_FLOOR_CONFIG: box.config, AGENT_FLOOR_LOG: box.log, AGENT_FLOOR_PORT: String(await freePort()),
    AGENT_FLOOR_USAGE: '0', AGENT_FLOOR_NO_GH: '1', AGENT_FLOOR_NO_BROWSER: '1', ...extra,
  };
}

let seq = 0;
const line = (o) => JSON.stringify({ timestamp: new Date().toISOString(), ...o });
const tool = (name, input) => line({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 'toolu_' + ++seq, name, input }] } });
const prompt = (cwd) => line({ type: 'user', cwd, message: { role: 'user', content: 'go' } });

function session(box, cwd, lines = [], { id = 'sess-' + ++seq, dir, claude = box.claude } = {}) {
  const folder = path.join(claude, 'projects', dir || cwd.replace(/[^a-zA-Z0-9]/g, '-'));
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, id + '.jsonl'), [prompt(cwd), ...lines].join('\n') + '\n');
  return id;
}

async function start(t, box, extra) {
  const e = await env(box, extra);
  const child = spawn(process.execPath, [path.join(FLOOR, 'server.mjs')], { env: e, stdio: ['ignore', 'pipe', 'pipe'] });
  const out = { text: '', code: null };
  child.stdout.on('data', (d) => (out.text += d));
  child.stderr.on('data', (d) => (out.text += d));
  const exit = new Promise((r) => child.on('exit', (c) => { out.code = c ?? 'killed'; r(); }));
  t.after(async () => { child.kill(); await exit; });
  return { port: Number(e.AGENT_FLOOR_PORT), out };
}

async function state(port) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 2500);
  try {
    const r = await fetch(`http://127.0.0.1:${port}/events`, { signal: ctl.signal });
    let buf = '';
    for await (const c of r.body) {
      buf += Buffer.from(c).toString('utf8');
      const m = buf.match(/event: state\ndata: (.*)\n\n/);
      if (m) return JSON.parse(m[1]);
    }
  } catch {} finally { clearTimeout(timer); ctl.abort(); }
  return { agents: [] };
}

async function until(fn, what, ms = 8000) {
  const end = Date.now() + ms;
  let last;
  while (Date.now() < end) {
    last = await fn();
    if (last) return last;
    await sleep(200);
  }
  assert.fail('timed out waiting for ' + what);
}
const agent = (port, id) => until(async () => (await state(port)).agents.find((a) => a.id === id), 'agent ' + id);
const ids = async (port) => (await state(port)).agents.map((a) => a.id).sort();

test('no config, no ~/.claude yet: a session that appears later is shown', async (t) => {
  const box = sandbox(t);
  const { port, out } = await start(t, box);
  await until(() => /does not exist yet/.test(out.text), 'the empty-office message');
  const id = session(box, path.join(box.root, 'work'), [tool('Read', { file_path: 'a.txt' })]);
  await agent(port, id);
});

test('without repo, file tools do not drop the lines that follow', async (t) => {
  const box = sandbox(t);
  const cwd = path.join(box.root, 'work');
  const file = path.join(cwd, 'a.txt');
  const id = session(box, cwd, [tool('Read', { file_path: file }), tool('Edit', { file_path: file }), tool('Bash', { command: 'echo done' })]);
  const { port } = await start(t, box);
  await until(async () => (await agent(port, id)).toolCount === 3, 'three tool calls');
});

test('one unreadable line does not drop the rest', async (t) => {
  const box = sandbox(t);
  const bad = line({ type: 'assistant', message: { role: 'assistant', content: [null] } });
  const id = session(box, path.join(box.root, 'work'), [bad, tool('Bash', { command: 'echo' })]);
  const { port } = await start(t, box);
  await until(async () => (await agent(port, id)).toolCount === 1, 'the line after the bad one');
});

test('a finished subagent leaves its desk', async (t) => {
  const box = sandbox(t);
  const cwd = path.join(box.root, 'work');
  const id = session(box, cwd, [tool('Agent', { subagent_type: 'general-purpose', description: 'x', prompt: 'x' })]);
  const subs = path.join(box.claude, 'projects', cwd.replace(/[^a-zA-Z0-9]/g, '-'), id, 'subagents');
  fs.mkdirSync(subs, { recursive: true });
  fs.writeFileSync(path.join(subs, 'agent-a1.jsonl'), tool('Read', { file_path: 'a.txt' }) + '\n');
  fs.writeFileSync(path.join(subs, 'agent-a1.meta.json'), JSON.stringify({ agentType: 'general-purpose', finished: true }));
  const { port } = await start(t, box);
  assert.equal((await agent(port, 'a1')).state, 'lounge');
});

test('config mistakes are named and the office still works', async (t) => {
  const cases = [
    ['the example text left in', '{"repo":"/path/to/your/project"}', /still the example text/],
    ['single backslashes', '{"repo":"C:\\Work\\app"}', /could not be read/],
    ['not an object', '[]', /one JSON object/],
    ['unknown key', '{"repoPath":"x"}', /Unknown setting/],
    ['bad regex', '{"reviewers":"(","ciBlocks":[["a","("]],"ruleIdPattern":"["}', /not a valid regular expression/],
    ['odd findings file name', '{"findingsFile":"[x.md","x":1}', /Unknown setting/],
  ];
  for (const [name, text, said] of cases) {
    await t.test(name, async (t) => {
      const box = sandbox(t);
      fs.writeFileSync(box.config, text);
      const id = session(box, path.join(box.root, 'work'));
      const { port } = await start(t, box);
      await agent(port, id);
      assert.match(fs.readFileSync(box.log, 'utf8'), said);
    });
  }
});

test('a config saved with a BOM is read', async (t) => {
  const box = sandbox(t);
  const mine = path.join(box.root, 'mine');
  fs.mkdirSync(mine);
  fs.writeFileSync(box.config, '\uFEFF' + JSON.stringify({ repo: mine }));
  const a = session(box, mine);
  session(box, path.join(box.root, 'other'));
  const { port } = await start(t, box);
  await agent(port, a);
  assert.deepEqual(await ids(port), [a]);
});

test('repo covers its subfolders, worktrees and links, and nothing beside it', async (t) => {
  const box = sandbox(t);
  const repo = path.join(box.home, 'my app');
  const sub = path.join(repo, 'web');
  const tree = path.join(box.root, 'tree');
  fs.mkdirSync(sub, { recursive: true });
  fs.mkdirSync(tree);
  fs.writeFileSync(path.join(tree, '.git'), `gitdir: ${repo}/.git/worktrees/tree\n`);
  const link = path.join(box.root, 'link');
  fs.symlinkSync(repo, link, win ? 'junction' : 'dir');
  const inside = [
    session(box, repo),
    session(box, sub, [tool('Read', { file_path: path.join(sub, 'page.js') })]),
    session(box, tree),
    session(box, path.join(repo, 'x'.repeat(40)), [], { dir: 'shortened-abc123' }),
  ];
  session(box, repo + '-2');
  session(box, box.home);
  for (const [name, value] of [['absolute', repo], ['with ~', '~/my app'], ['through a link', link]]) {
    await t.test(name, async (t) => {
      const { port } = await start(t, box, { AGENT_FLOOR_REPO: value });
      await until(async () => (await ids(port)).join() === [...inside].sort().join(), 'exactly the sessions inside the repo');
      assert.equal((await agent(port, inside[1])).path, 'web/page.js');
    });
  }
});

test('a session started inside a worktree outside the repo is shown', async (t) => {
  const box = sandbox(t);
  const repo = path.join(box.root, 'app');
  const deep = path.join(box.root, 'tree', 'web');
  fs.mkdirSync(deep, { recursive: true });
  fs.writeFileSync(path.join(box.root, 'tree', '.git'), `gitdir: ${repo}/.git/worktrees/tree\n`);
  const id = session(box, deep);
  const { port } = await start(t, box, { AGENT_FLOOR_REPO: repo });
  await agent(port, id);
});

test('a crash while starting is written to the log', async (t) => {
  const box = sandbox(t);
  const copy = path.join(box.root, 'floor');
  fs.mkdirSync(copy);
  for (const f of ['config.mjs', 'server.mjs', 'package.json']) fs.copyFileSync(path.join(FLOOR, f), path.join(copy, f));
  const server = path.join(copy, 'server.mjs');
  fs.writeFileSync(server, fs.readFileSync(server, 'utf8').replace('const POLL_MS', "throw new Error('boom');\nconst POLL_MS"));
  await new Promise(async (r) => spawn(process.execPath, [server], { env: await env(box), stdio: 'ignore' }).on('exit', r));
  assert.match(fs.readFileSync(box.log, 'utf8'), /stopped by an error: Error: boom/);
});

test('a wrong repo says where the sessions really are', async (t) => {
  const box = sandbox(t);
  const real = path.join(box.root, 'real');
  session(box, real);
  const { out } = await start(t, box, { AGENT_FLOOR_REPO: path.join(box.root, 'typo') });
  await until(() => out.text.includes('does not exist') && out.text.includes('Recent sessions started in: ' + real), 'the hint');
});

test('CLAUDE_CONFIG_DIR is honoured', async (t) => {
  const box = sandbox(t);
  const claude = path.join(box.root, 'claude-elsewhere');
  const id = session(box, path.join(box.root, 'work'), [], { claude });
  const { port } = await start(t, box, { CLAUDE_CONFIG_DIR: claude });
  await agent(port, id);
});

const ensure = (e, ...args) => new Promise((resolve) => {
  execFile(process.execPath, [path.join(FLOOR, 'ensure-running.mjs'), ...args], { env: e, timeout: 20_000 }, (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr }));
});

test('a taken port is said in plain words, and the other program is left alone', async (t) => {
  const box = sandbox(t);
  const other = net.createServer((s) => s.on('error', () => {}).end('HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n'));
  await new Promise((r) => other.listen(0, '127.0.0.1', r));
  t.after(() => other.close());
  const extra = { AGENT_FLOOR_PORT: String(other.address().port) };
  const e = await env(box, extra);

  const hook = await ensure(e);
  assert.equal(hook.code, 0);
  assert.equal(hook.stdout, '');
  assert.match(fs.readFileSync(box.log, 'utf8'), /used by another program/);
  assert.equal((await ensure(e, '--open')).code, 1);
  assert.match((await ensure(e, '--stop')).stdout, /nothing was stopped/);

  const { out } = await start(t, box, extra);
  await until(() => out.code === 1, 'the server to give up');
  assert.match(out.text, /is taken \(EADDRINUSE\)/);
  assert.ok(other.listening);
});

test('open starts it, the hook mode stays silent, stop stops it', async (t) => {
  const box = sandbox(t);
  const e = await env(box);
  t.after(() => ensure(e, '--stop'));
  const open = await ensure(e, '--open');
  assert.equal(open.code, 0, open.stdout + open.stderr);
  const hook = await ensure(e);
  assert.equal(hook.stdout + hook.stderr, '');
  assert.match((await ensure(e, '--stop')).stdout, /stopped/);
  await until(async () => /No office is running/.test((await ensure(e, '--stop')).stdout), 'the port to be free');
});

test('a subfolder session whose launch folder is written late is shown at once', async (t) => {
  const box = sandbox(t);
  const repo = path.join(box.root, 'app');
  const folder = path.join(box.claude, 'projects', 'late');
  fs.mkdirSync(folder, { recursive: true });
  const file = path.join(folder, 'late-1.jsonl');
  fs.writeFileSync(file, line({ type: 'queue-operation' }) + '\n');
  const { port } = await start(t, box, { AGENT_FLOOR_REPO: repo });
  await sleep(2000);
  fs.appendFileSync(file, prompt(path.join(repo, 'web')) + '\n');
  await until(async () => (await ids(port)).includes('late-1'), 'the session', 4000);
});
