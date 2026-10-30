import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const dir = path.dirname(fileURLToPath(import.meta.url));
let cfg = {};
try { cfg = JSON.parse(fs.readFileSync(process.env.AGENT_FLOOR_CONFIG || path.join(dir, 'agent-floor.config.json'), 'utf8')); } catch {}
const port = Number(process.env.AGENT_FLOOR_PORT) || Number(cfg.port) || 4317;

const sock = net.connect({ port, host: '127.0.0.1' });
const done = (code) => process.exit(code);

sock.once('connect', () => {
  sock.destroy();
  done(0);
});
sock.once('error', () => {
  try {
    const child = spawn(process.execPath, [path.join(dir, 'server.mjs')], {
      cwd: dir,
      detached: true,
      stdio: 'ignore',
      windowsHide: true,
    });
    child.unref();
  } catch {}
  done(0);
});
setTimeout(() => done(0), 1500);
