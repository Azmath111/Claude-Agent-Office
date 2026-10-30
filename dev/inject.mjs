import fs from 'node:fs';
import path from 'node:path';

const LIVE_ROOT = /[\\/]\.claude[\\/]projects[\\/]/i;

export class Injector {
  constructor(root, port = 4318) {
    if (!root || LIVE_ROOT.test(root)) throw new Error('Injector refuses a real projects folder');
    if (Number(port) === 4317) throw new Error('Injector refuses the live port');
    this.root = root; this.port = port; this.n = 0;
    fs.mkdirSync(root, { recursive: true });
  }
  file(a) { return a.sub ? path.join(this.root, a.session, 'subagents', `agent-${a.id}.jsonl`) : path.join(this.root, `${a.session}.jsonl`); }
  main(session, title) {
    const a = { session, id: session, sub: false };
    this.write(a, { type: 'ai-title', aiTitle: title || 'Test session' });
    return a;
  }
  sub(session, id, agentType, description, toolUseId, meta = {}) {
    const a = { session, id, sub: true, agentType };
    fs.mkdirSync(path.join(this.root, session, 'subagents'), { recursive: true });
    fs.writeFileSync(path.join(this.root, session, 'subagents', `agent-${id}.meta.json`), JSON.stringify({ agentType, description, toolUseId, ...meta }));
    this.write(a, { type: 'user', message: { role: 'user', content: [{ type: 'text', text: description }] } });
    return a;
  }
  finish(a) {
    const f = path.join(this.root, a.session, 'subagents', `agent-${a.id}.meta.json`);
    const m = JSON.parse(fs.readFileSync(f, 'utf8')); m.finished = true; fs.writeFileSync(f, JSON.stringify(m));
  }
  write(a, rec, at = Date.now()) {
    rec.timestamp = new Date(at).toISOString();
    fs.appendFileSync(this.file(a), JSON.stringify(rec) + '\n');
  }
  uid() { return `toolu_dev${Date.now().toString(36)}${(this.n++).toString(36)}`; }
  tool(a, name, input, at) {
    const id = this.uid();
    this.write(a, { type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id, name, input }] } }, at);
    return id;
  }
  result(a, id, text = 'ok', isError = false, extra = {}) {
    this.write(a, { type: 'user', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: text, is_error: isError }] }, ...extra });
  }
  say(a, text) { this.write(a, { type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } }); }
  userText(a, text) { this.write(a, { type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }); }
  limit(a, kind, resetAt, at = Date.now()) {
    const weekly = kind === 'weekly', type = weekly ? 'seven_day' : 'five_hour';
    const text = weekly ? "You've hit your weekly limit · resets " + new Date(resetAt).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : "You've hit your session limit · resets " + new Date(resetAt).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    const q = { status: 'rejected', resetsAt: Math.floor(resetAt / 1000), rateLimitType: type };
    this.write(a, { type: 'assistant', message: { model: '<synthetic>', role: 'assistant', type: 'message', content: [{ type: 'text', text }] }, apiError: 'usage_limit_reached', apiErrorParams: { rate_limit_info: q }, quotaLimits: q, error: 'rate_limit', isApiErrorMessage: true, apiErrorStatus: 429 }, at);
  }
  compact(a) { this.write(a, { type: 'system', subtype: 'compact_boundary', content: 'Conversation compacted' }); }
  age(a, ms) { const t = new Date(Date.now() - ms); fs.utimesSync(this.file(a), t, t); }
  async server(e) {
    const r = await fetch(`http://127.0.0.1:${this.port}/dev/inject?e=${encodeURIComponent(JSON.stringify(e))}`);
    return r.status;
  }
}
