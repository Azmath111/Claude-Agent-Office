# Claude Agent Office

A live 3D office in your browser that shows your Claude Code sessions and subagents at work, read from the transcripts Claude Code already writes on your machine.

![The office at work](docs/screenshot.png)

## Requirements

- Node.js 20 or newer. There are no npm dependencies; three.js and the fonts are vendored in `public/vendor`.
- Claude Code, used on the same machine (the office reads `~/.claude/projects`).
- Optional: the GitHub CLI `gh`, installed and signed in, for the CI board. Without it the CI board stays quiet and nothing else changes.

## Quick start

```sh
git clone https://github.com/Azmath111/Claude-Agent-Office.git
cd Claude-Agent-Office
node server.mjs
```

Open http://127.0.0.1:4317 and start a Claude Code session in any folder. The session and its subagents walk in within a few seconds. No settings file and no `npm install` are needed.

The command is the same on Windows, macOS and Linux. `npm start` does the same, but Windows PowerShell blocks `npm` under its default script policy, so `node` is the safer one.

To run it in the background and open the browser: `node ensure-running.mjs --open` (on Windows you can double-click `Start Agent Floor.cmd`). To stop it: `node ensure-running.mjs --stop` (or `Stop Agent Floor.cmd`).

### Show one project only

Copy `agent-floor.config.example.json` to `agent-floor.config.json` and set `repo` to your project folder. You then see the sessions started in that folder or below it (and in its git worktrees), agents sit at desks by folder, and the CI board works.

```json
{ "repo": "C:/Work/My App" }
```

On Windows write the path with `/` (a single `\` breaks the file). `~` works. A session started in a folder above `repo` is not shown.

## Start it with Claude Code

Add a SessionStart hook to `~/.claude/settings.json` so the office starts whenever Claude Code does. `ensure-running.mjs` returns at once and starts the server only if it is not running. Keep the quotes and use `/`, also on Windows:

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "node \"/path/to/Claude-Agent-Office/ensure-running.mjs\"" }] }
    ]
  }
}
```

On Windows the path looks like `node \"C:/Users/you/Claude-Agent-Office/ensure-running.mjs\"`. If your settings already have `hooks`, add the `SessionStart` entry inside it.

## Configuration

Settings live in `agent-floor.config.json` beside `server.mjs`. Every key is optional. Environment variables win over the file. Restart the server after a change.

| Key | Environment variable | Default | What it does |
|---|---|---|---|
| `repo` | `AGENT_FLOOR_REPO` | none | Your project folder. Picks the sessions started in it or below it, maps file paths to desks, reads the roster from `.claude/agents` and runs `gh` there. Unset: every project is watched, there are no folder desks and the CI board is off. |
| `projectsDir` | `AGENT_FLOOR_ROOT` | found from `repo` | Watch exactly this one transcript folder instead, for example `~/.claude/projects/D--Work-My-App`. Rarely needed. |
| `port` | `AGENT_FLOOR_PORT` | `4317` | Port on 127.0.0.1. |
| `allowedHosts` | `AGENT_FLOOR_ALLOWED_HOSTS` (comma separated) | localhost only | Extra Host names accepted, for a tunnel such as Tailscale Funnel. Others get 421. |
| `ci` | `AGENT_FLOOR_NO_GH=1` turns it off | `true` | CI and deploy state from `gh run list` in `repo`. |
| `ciWorkflow` | | none | Case-insensitive regex for the workflow the CI board shows, e.g. `^CI$`. Unset or no match: the newest non-deploy run. |
| `limitsDir` | `AGENT_FLOOR_LIMITS_DIR` | `~/.claude/hooks` | Folder of an optional `limits.json` with session and weekly usage percentages. |
| `usage` | `AGENT_FLOOR_USAGE=0` turns it off | `true` | Every 5 minutes, reads your 5-hour and 7-day usage from Anthropic's OAuth usage endpoint (undocumented) with the sign-in token in `~/.claude/.credentials.json`. macOS keeps the sign-in in the Keychain, which the office does not read, so there the usage chips stay empty unless you supply `limits.json`. On any failure the last good reading or `limits.json` is shown as "last known". Off in dev copies unless `AGENT_FLOOR_USAGE=1`. |
| `brand.product` | | `Claude Agent Office` | Name on the reception wall and the screen savers. |
| `brand.logo` | | a simple mark | Reception logo: three `[colour, SVG path]` layers in a 1024 box (tile, mark, accent). |
| `reviewers` | | `reviewer\|auditor\|advisor\|red-team` | Agent types whose hand-backs carry a pass or fail verdict (regular expression). |
| `labTypes` | | `^(uat\|qa)-` | Agent types that work in the test lab instead of at a desk. |
| `sections` | | see the example | Folder rules for the desk sections (`d:product`, `d:platform`, `d:library`, `d:server`); anything else sits in the Studio. |
| `ciBlocks` | | see the example | `[block, pattern]` pairs mapping failing CI job and step names to office blocks: `backend`, `frontend`, `database`, `calc`, `server`, `library`, `lab`. |
| `personas` | | common agent types | Look per agent type: `prop` (hat or accessory) and `outfit`. Unknown types get a stable outfit of their own. |
| `ruleIdPattern` | | IDs like `ABC-12` | Rule IDs shown when a hook blocks a tool call. |
| `brakePattern` | | none | Text in a hook denial that turns on the limit brake. |
| `findingsFile` | | `FINDINGS.md` | Edits to this file show as filed findings on the lab wall. |

If you set `CLAUDE_CONFIG_DIR` for Claude Code, the office uses it in place of `~/.claude`. Start the office with the same value.

## What you see

- **Desks:** an agent sits in the section for the folder it is working in. Green is editing or running, amber is waiting on you (a question or a permission prompt), red is blocked by a hook or erroring.
- **Lounge and games:** idle agents take breaks: coffee, foosball, table tennis, the library, the window.
- **Leaving:** a finished subagent or a finished extra session walks out through the front door. If it resumes, it walks back in.
- **Meeting room:** briefings and hand-backs fly as paper planes; a running workflow books the room and its members meet there.
- **CI board:** a running build gathers idle agents; green celebrates; red lights a small fire on each block that owns a failing job.
- **Usage:** the top bar shows the 5-hour and 7-day usage (amber from 90%, red from 95%) and a gauge on the reception wall shows both. Above 90% the office gets tired: slumps, yawns and coffee runs.
- **Limits:** a session limit dims the office and everyone naps until the reset time; a weekly limit sends everyone home on a bus.
- **Owner corner:** a streamer room where your figure plays games while his partner keeps him company. When an agent comes to the door he pauses the match, hurries over, then hurries back. He naps on his bed during a session limit. Up to three agents queue outside the door. The office also has three pets (a dog, a cat and a rabbit) and a gym wing where idle agents work out.

![The owner corner: the owner figure playing at a two-screen desk, his partner kneeling beside his chair](docs/streamer-room.png)

Keys: F overview, V plan or 3D, Esc close. Drag pans, right-drag turns, scroll zooms. Click a figure, pet or object to open its card. `?hour=` pins the clock, `?stats` shows frame cost.

## Privacy

- Read-only: it never writes to your transcripts, repo or settings.
- Bound to 127.0.0.1. A Host allowlist (`allowedHosts`) protects it behind a tunnel.
- Secrets in tool text (keys, tokens, bearer headers, URL credentials) are masked and absolute paths are shortened before anything reaches the page.
- The page makes no outside requests. The server calls only `api.anthropic.com` for usage; the token is read fresh for each call and never logged, stored or sent to the page.

## Troubleshooting

The server says what is wrong on the console and in `agent-floor.log` beside `server.mjs`. A start by the hook or a double-click shows no console, so look in that file.

- **Empty office:** only sessions active in the last 6 hours show. With `repo` set, the log names the folders your recent sessions really started in.
- **A settings mistake:** the log names it. An unreadable config file is ignored as a whole and the defaults are used.
- **Port in use:** set `port` to another number.
- **CI board says unknown:** run `gh auth status` in the repo; `gh` must be signed in and the repo must have GitHub Actions runs.
- **Usage says last known:** the usage endpoint failed (signed out, expired token, rate limited, or a changed reply); the chips show the last good reading or `limits.json`. Usage-limit errors in the transcripts still start the nap and bus scenes.
- **After `git pull`:** stop and start the office. A server started by an older version has to be closed once by hand (Task Manager, or `kill` its `node` process).

## Development

Run the tests with `node --test test/install.test.mjs`. Run a second copy with test data: `AGENT_FLOOR_PORT=4318 AGENT_FLOOR_DEV=1 AGENT_FLOOR_ROOT=<scratch folder> node server.mjs`. `dev/inject.mjs` writes synthetic transcripts into that folder (it refuses a real projects folder and port 4317). Design notes: DESIGN.md.

## Credits and licence

MIT, see LICENSE. Parts of the scene adapt code from develop212/agent-floor (MIT); details in THIRD-PARTY.md.
