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
cp agent-floor.config.example.json agent-floor.config.json
# edit agent-floor.config.json: set "repo" to the folder you run Claude Code in
npm start
```

Open http://127.0.0.1:4317 and start a Claude Code session in that repo. Main sessions and subagents walk in within a few seconds.

On Windows, `copy` replaces `cp`, and you can double-click `Start Agent Floor.cmd` (starts the server if it is down and opens the browser) or `Stop Agent Floor.cmd`. On macOS or Linux use `node ensure-running.mjs && open http://127.0.0.1:4317` (`xdg-open` on Linux) to start, and stop it with `kill $(lsof -ti tcp:4317)`.

## Start it with Claude Code

Add a SessionStart hook to `~/.claude/settings.json` so the office starts whenever Claude Code does. `ensure-running.mjs` returns at once and starts the server only if nothing listens on the port.

```json
{
  "hooks": {
    "SessionStart": [
      { "hooks": [{ "type": "command", "command": "node /path/to/Claude-Agent-Office/ensure-running.mjs" }] }
    ]
  }
}
```

## Configuration

Settings live in `agent-floor.config.json` beside `server.mjs`. Every key is optional. Environment variables win over the file. Restart the server after a change.

| Key | Environment variable | Default | What it does |
|---|---|---|---|
| `repo` | `AGENT_FLOOR_REPO` | none | Your project folder. Picks its transcripts, maps file paths to desks, reads the roster from `.claude/agents` and runs `gh` there. Unset: every project is watched and the CI board is off. |
| `projectsDir` | `AGENT_FLOOR_ROOT` | derived from `repo` | Transcript folder to watch. Claude Code stores a project under `~/.claude/projects/<path with each non-alphanumeric character as ->`, for example `D:\Work\My App` becomes `D--Work-My-App`. |
| `port` | `AGENT_FLOOR_PORT` | `4317` | Port on 127.0.0.1. |
| `allowedHosts` | `AGENT_FLOOR_ALLOWED_HOSTS` (comma separated) | localhost only | Extra Host names accepted, for a tunnel such as Tailscale Funnel. Others get 421. |
| `ci` | `AGENT_FLOOR_NO_GH=1` turns it off | `true` | CI and deploy state from `gh run list` in `repo`. |
| `ciWorkflow` | | none | Case-insensitive regex for the workflow the CI board shows, e.g. `^CI$`. Unset or no match: the newest non-deploy run. |
| `limitsDir` | `AGENT_FLOOR_LIMITS_DIR` | `~/.claude/hooks` | Folder of an optional `limits.json` with session and weekly usage percentages. |
| `usage` | `AGENT_FLOOR_USAGE=0` turns it off | `true` | Every 5 minutes, reads your 5-hour and 7-day usage from Anthropic's OAuth usage endpoint (undocumented) with the sign-in token in `~/.claude/.credentials.json`. On any failure the last good reading or `limits.json` is shown as "last known". Off in dev copies unless `AGENT_FLOOR_USAGE=1`. |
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

## What you see

- **Desks:** an agent sits in the section for the folder it is working in. Green is editing or running, amber is waiting on you (a question or a permission prompt), red is blocked by a hook or erroring.
- **Lounge and games:** idle agents take breaks: coffee, foosball, table tennis, the library, the window.
- **Leaving:** a finished subagent or a finished extra session walks out through the front door. If it resumes, it walks back in.
- **Meeting room:** briefings and hand-backs fly as paper planes; a running workflow books the room and its members meet there.
- **CI board:** a running build gathers idle agents; green celebrates; red lights a small fire on each block that owns a failing job.
- **Usage:** the top bar shows the 5-hour and 7-day usage (amber from 90%, red from 95%) and a gauge on the reception wall shows both. Above 90% the office gets tired: slumps, yawns and coffee runs.
- **Limits:** a session limit dims the office and everyone naps until the reset time; a weekly limit sends everyone home on a bus.
- **Owner corner:** a streamer room where your figure plays games. When an agent comes to the door he pauses the match, hurries over, then hurries back. He naps on his bed during a session limit. Up to three agents queue outside the door.

Keys: F overview, V plan or 3D, Esc close. Drag pans, right-drag turns, scroll zooms. Click a figure, pet or object to open its card. `?hour=` pins the clock, `?stats` shows frame cost.

## Privacy

- Read-only: it never writes to your transcripts, repo or settings.
- Bound to 127.0.0.1. A Host allowlist (`allowedHosts`) protects it behind a tunnel.
- Secrets in tool text (keys, tokens, bearer headers, URL credentials) are masked and absolute paths are shortened before anything reaches the page.
- The page makes no outside requests. The server calls only `api.anthropic.com` for usage; the token is read fresh for each call and never logged, stored or sent to the page.

## Troubleshooting

- **Empty office:** check that `repo` is the folder you start Claude Code in, or set `projectsDir` to the matching folder under `~/.claude/projects`. Only sessions active in the last 6 hours show.
- **CI board says unknown:** run `gh auth status` in the repo; `gh` must be signed in and the repo must have GitHub Actions runs.
- **Port in use:** set `port`, or stop the other copy.
- **Usage says last known:** the usage endpoint failed (signed out, expired token, rate limited, or a changed reply); the chips show the last good reading or `limits.json`. Usage-limit errors in the transcripts still start the nap and bus scenes.

## Development

Run a second copy with test data: `AGENT_FLOOR_PORT=4318 AGENT_FLOOR_DEV=1 AGENT_FLOOR_ROOT=<scratch folder> node server.mjs`. `dev/inject.mjs` writes synthetic transcripts into that folder (it refuses a real projects folder and port 4317). Design notes: DESIGN.md.

## Credits and licence

MIT, see LICENSE. Parts of the scene adapt code from develop212/agent-floor (MIT); details in THIRD-PARTY.md.
