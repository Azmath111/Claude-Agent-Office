import { spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { APP, HERE, LOG_FILE, loadConfig, say } from './config.mjs';

// Hook mode prints nothing on stdout: Claude Code adds a SessionStart hook's stdout to the session's context.
const mode = process.argv[2] || '';
const { port, problems } = loadConfig();
const url = `http://127.0.0.1:${port}/`;
const taken = `Port ${port} is used by another program (or an older copy of the office). Stop it, or set "port" to another number in agent-floor.config.json.`;

// 'ours', 'other' (something else listens) or 'free'.
function probe() {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port, path: '/health', timeout: 1000, agent: false }, (res) => {
      let body = '';
      res.on('data', (d) => { if (body.length < 4096) body += d; });
      res.on('end', () => {
        try { const h = JSON.parse(body); if (h.app === APP) return resolve({ state: 'ours', pid: h.pid }); } catch {}
        resolve({ state: 'other' });
      });
    });
    req.on('timeout', () => { resolve({ state: 'other' }); req.destroy(); });
    req.on('error', (e) => resolve({ state: e.code === 'ECONNREFUSED' ? 'free' : 'other' }));
  });
}

function start() {
  try {
    const child = spawn(process.execPath, [path.join(HERE, 'server.mjs')], { cwd: HERE, detached: true, stdio: 'ignore', windowsHide: true });
    child.on('error', (e) => say('could not start the server: ' + e.message));
    child.unref();
  } catch (e) { say('could not start the server: ' + e.message); }
}

function openBrowser() {
  if (process.env.AGENT_FLOOR_NO_BROWSER === '1') return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  const c = spawn(cmd, args, { stdio: 'ignore', detached: true, windowsHide: true });
  c.on('error', () => console.log('Open ' + url + ' in your browser.'));
  c.unref();
}

const found = await probe();

if (mode === '--stop') {
  if (found.state === 'ours') { process.kill(found.pid); console.log(`Agent office stopped (PID ${found.pid}).`); }
  else console.log(found.state === 'free' ? `No office is running on port ${port}.` : `Something else is listening on port ${port}, so nothing was stopped.`);
} else if (mode === '--open') {
  for (const p of problems) console.log('agent-floor: ' + p);
  let state = found.state;
  if (state === 'free') {
    start();
    for (let i = 0; i < 40 && state !== 'ours'; i++) {
      await new Promise((r) => setTimeout(r, 250));
      state = (await probe()).state;
    }
  }
  if (state === 'ours') { console.log('Agent office is running at ' + url); openBrowser(); }
  else {
    if (found.state === 'other') say(taken);
    else {
      console.log('The office did not start. Last lines of ' + LOG_FILE + ':');
      try { console.log(fs.readFileSync(LOG_FILE, 'utf8').trim().split('\n').slice(-5).join('\n')); } catch { console.log('(no log yet: run "node server.mjs" to see the error)'); }
    }
    process.exitCode = 1;
  }
} else if (found.state === 'free') start();
else if (found.state === 'other') say(taken);
