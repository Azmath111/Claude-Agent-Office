import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const APP = 'claude-agent-office';
export const CONFIG_FILE = process.env.AGENT_FLOOR_CONFIG || path.join(HERE, 'agent-floor.config.json');
export const LOG_FILE = process.env.AGENT_FLOOR_LOG || path.join(HERE, 'agent-floor.log');
export const CLAUDE_HOME = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
const PLACEHOLDER = '/path/to/your/project';
const KEYS = ['repo', 'projectsDir', 'limitsDir', 'usage', 'port', 'allowedHosts', 'ci', 'ciWorkflow', 'brand', 'reviewers', 'labTypes', 'ruleIdPattern', 'brakePattern', 'findingsFile', 'sections', 'ciBlocks', 'personas'];

export function say(msg) {
  console.error('agent-floor: ' + msg);
  try {
    const big = (fs.statSync(LOG_FILE, { throwIfNoEntry: false })?.size || 0) > 512 * 1024;
    fs[big ? 'writeFileSync' : 'appendFileSync'](LOG_FILE, `${new Date().toISOString()} ${msg}\n`);
  } catch {}
}

export function folder(raw) {
  if (typeof raw !== 'string' || !raw.trim() || raw.trim() === PLACEHOLDER) return '';
  let p = raw.trim().replace(/^~(?=$|[\\/])/, () => os.homedir());
  if (process.platform === 'win32') p = p.replace(/^\/(?:mnt\/)?([a-z])(?=\/|$)/i, '$1:/');
  return path.resolve(HERE, p);
}

export function loadConfig() {
  const problems = [];
  let cfg = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(CONFIG_FILE, 'utf8').replace(/^\uFEFF/, ''));
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) cfg = parsed;
    else problems.push(`${CONFIG_FILE} must hold one JSON object { ... }. Running on default settings.`);
  } catch (e) {
    if (e.code !== 'ENOENT') problems.push(`${CONFIG_FILE} could not be read, so it is ignored and default settings are used: ${e.message}. Check commas and quotes. In Windows paths use / or a doubled backslash, for example "C:/Work/My App".`);
  }
  const unknown = Object.keys(cfg).filter((k) => !k.startsWith('_') && !KEYS.includes(k));
  if (unknown.length) problems.push(`Unknown setting in ${CONFIG_FILE}: ${unknown.join(', ')}. See the Configuration table in README.md.`);
  for (const k of ['repo', 'projectsDir', 'limitsDir']) {
    if (cfg[k] != null && typeof cfg[k] !== 'string') { problems.push(`"${k}" must be text in quotes. It is ignored.`); delete cfg[k]; }
  }
  const wanted = process.env.AGENT_FLOOR_PORT || cfg.port;
  let port = 4317;
  if (wanted) {
    const n = Number(wanted);
    if (Number.isInteger(n) && n > 0 && n < 65536) port = n;
    else problems.push(`Port "${wanted}" is not a number from 1 to 65535. Using 4317.`);
  }
  return { cfg, port, problems };
}
