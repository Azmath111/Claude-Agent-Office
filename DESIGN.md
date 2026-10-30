# Agent floor - rebuild spec (owner approved 2026-10-29)

## v3 direction: modern real office (owner, 2026-10-29 evening) - SUPERSEDES the "Look (direction A)" section below
Owner verdict on v2: clean but lifeless and stateless; wants a modern design that looks like a real office, with real animation and motion. Everything else in this file (principles of truthful state, colour = state, attention strip, panel, phone sheet, state table, inter-agent table, data hooks, motion tuning) stays and is kept from v2.
- Look: a contemporary open-plan tech office seen in a cinematic 3/4 view. Polished concrete or oak floor, glass-walled meeting rooms, acoustic panels, pendant lights, large windows, plants, sofas, kitchen with coffee machine, standing desks with dual monitors, whiteboards, a reception desk with the product logo on a feature wall.
- Rendering: PBR materials (MeshStandard/Physical), image-based lighting from three's RoomEnvironment (no download), soft shadows, ambient occlusion and subtle bloom via post-processing (vendored three/examples addons), ACES or AgX tone mapping, a gentle depth of field only on focus. Daylight through the windows follows the real local time (morning, noon, golden hour, night with desk lamps and city lights outside).
- Assets: real 3D models, not primitive boxes. Use CC0 packs vendored into public/vendor/models as glTF/GLB (for example Kenney Furniture Kit, Quaternius office or furniture packs, Poly Pizza CC0 items); record each source and licence in public/vendor/VENDOR.txt. Download once at build time; runtime makes no network fetches. Compress (Draco or meshopt, KTX2 where practical) and keep total payload reasonable (target under 8 MB compressed).
- People: rigged, animated human characters (CC0, for example Quaternius Ultimate Animated Character Pack or Kenney animated characters) driven by an AnimationMixer with crossfaded clips: walk, sit, type, talk, point, idle, stand with hand raised, arms crossed, head in hands, celebrate, sip coffee. Each persona keeps its fixed signature (outfit colour or accessory) across scene, panel and toasts.
- Life that stays honest: the environment is alive (daylight, monitor glow showing the agent's real current file or command, steam from the coffee machine, screen savers on idle monitors, plants with a slight sway, lights that dim in empty zones). Idle agents do clearly off-duty things (coffee in the kitchen, sitting on the sofa, looking out of the window, chatting at the lounge) so they never read as working; working agents only animate from real events per the state table.
- Layout: the folder tree maps to teams and zones of the office (apps = product floor, packages = platform pod, docs = library corner, infra = server room behind glass), not one building per folder. Meeting room, test lab, kitchen/lounge, owner's office door, CI status board on a big wall screen near reception.
- Camera: smooth cinematic dolly between stops (overview, attention, agent close-up), slight parallax drift on idle only if reduced motion is off. Phone keeps the 2D plan default plus a lighter 3D quality tier (no post-processing, baked lighting, lower pixel ratio).
- Quality tiers: high (desktop: post-processing, shadows), medium, low (phone); auto-pick by device and frame time.

Owner picks: direction A "Architect's model", full rebuild in one go, public URL privacy out of scope (temporary).

## Principles
- The floor answers, in order: who is waiting on me, who is blocked or erroring, who is working on what and for how long, session and weekly limit %, CI and deploy state, last commit and push.
- Nothing moves without a real transcript event in the last 60 s. Idle is still.
- Colour is reserved for state, used identically in scene, panel, strip and toasts: amber = waiting on the owner or a permission prompt, red = blocked or error or CI red, brand green = working. Everything else is neutral.
- Reduced motion: figures teleport to their new place; lamp and rim colours still change.

## Look (direction A)
- Warm white card and basswood maquette, soft ambient occlusion feel, one key light, no fog stack.
- Idle agents are pale, still pawns; a working agent lights up its room.
- One strong typeface printed on the floor for labels, a mono font for paths. Legible at overview zoom.
- Each persona has one fixed signature (colour accent or silhouette or prop) used in scene, panel and toasts.
- Districts sized by recent activity, not file count. Fewer, larger zones.
- Remove trees, weather, clouds, ping-pong and decorative gold night outlines (or put them behind a "toy mode" toggle, off by default).
- Fixed places: lounge (done/idle), desks per folder, meeting room (handoffs, briefings), test lab (UAT personas, findings as sticky notes on the wall), owner's door by reception, CI tower by the gate, orchestrator desk in the centre facing the owner's door with a board of open subagents. Keep the branded reception and logo (config brand).

## Chrome
- Attention strip as the main header: waiting on you, blocked, working with elapsed time, session and weekly limit %, CI and deploy dot, last commit/push.
- Side panel: "Now" plus elapsed time and files touched first, then "Recent". Drop zero-value tiles. On the phone it is a bottom sheet with detents.
- Remove the 14 unlabelled tool-icon circles. Hide key hints on touch devices.
- Notifications (browser) only for "waiting on you" and "CI failed"; one soft chime for amber, a low tone for red test results.

## Phone
- Default view is a flat 2D attention-first plan; 3D one tap away.
- Tap-to-focus stops (overview, attention, agent) instead of free orbit.
- Pixel ratio 1.5, shadows off, no layout collisions (header count, legend vs chips, bubbles vs dots), all text at least 11px.

## Performance
- Render on demand; about 30 fps cap for ambient; pause when hidden (already done).
- Serve brotli or gzip for html and vendor js.

## Motion tuning
- Camera easing and toast entry stay as they are.
- Legend pop 0.95 to 1 over 200 ms, no overshoot. Toast exit 160 ms ease-out. Selection pulses once, then a static ring. Alert is a single soft glow, never a fast sine scale.
- A state change interrupts walking at once: rotate toward target 150 ms, then walk. One-off gestures play to completion; a new state queues only if it starts within 300 ms.
- Amber and red preempt everything and appear on the strip before the figure arrives.
- Intensity: tool under 3 s only steps the screen; over 30 s adds a progress bar and elapsed label; over 5 min the label turns amber ("possibly stuck"). High tool rate speeds typing, capped at 1.5x. No particles for volume.

## State to behaviour
| State | Place | Pose / props | Colour, sound |
| --- | --- | --- | --- |
| Done or idle over 10 min | lounge | seated, still, dimmed 40% | none |
| Idle 1-10 min | own desk | leans back, still, static screen | none |
| Reading or searching | desk | head tilt, page flip every 4 s, screen text steps | none |
| Editing | desk | typing loop, desk lamp on | green rim |
| Running a command | desk | hands off keys, watching, terminal prop with slow progress bar | green rim |
| Test result | desk | one-off green tick or red cross rises from screen (600 ms) | red adds soft low tone |
| Waiting for permission | own desk | stands, hand raised, amber lamp over desk | amber, one chime |
| Waiting on the owner (AskUserQuestion or main session ended on text) | owner's door | faces the door holding a card with the question | amber, chime, notification |
| Blocked by a hook | desk | arms crossed, barrier prop labelled with the rule ID | red, no sound |
| Limit braking (RULE-OPS-09) | everyone | campus lights dim, lamps amber, figures half speed | strip banner |
| Error, not a hook | desk | head in hands, red dot on screen | red rim |
| Commit, push | truck, plane (already real) | keep | keep |
| CI running, red, green | CI tower by the gate | slow blink beacon, then holds red or green | red: chime and notification |
| Interrupted by owner | wherever it is | stops mid-action, small flinch, returns to desk | none |
| Compaction or resume | desk | brief "reshuffle papers" gesture | none |

## Inter-agent communication (owner priority)
Every interaction is real (from SendMessage, Agent/Task spawn, SubagentHandback, agent-message records, tool results) and shows the real text, trimmed, in the bubble or a carried prop. Sender walks to receiver (or meets in the meeting room for multi-party), 2 s gesture, then both return.
| Interaction | Detection | Behaviour |
| --- | --- | --- |
| Briefing / dispatch (orchestrator spawns an agent) | Agent/Task call with prompt | orchestrator walks to meeting room, hands over a folder labelled with the task description; new figure walks out to its desk |
| Submitting a report / hand-back | SubagentHandback or subagent's final text | agent walks to the parent's desk carrying a report sheet, places it on the desk (sheet stays on the desk until the parent's next turn), then walks to the lounge |
| Asking another agent a question | SendMessage whose text ends with "?" or asks for input | sender walks over, question card in hand, bubble with the question |
| Answering / replying | SendMessage reply or agent-message to the asker | short reply bubble, nod; card handed back |
| Helping another agent (fix, unblock) | SendMessage or dispatch that references another agent's work, or a builder dispatched on a reviewer's findings | helper pulls a chair to the other's desk, both face the screen |
| Advising / review verdict | messages from reviewers or the advisor, gate-review or uat checker results | reviewer stands behind the builder with a clipboard; thumbs up for pass, thumbs down plus sticky note for findings |
| Escalating to the owner | agent reports blocked or needs a decision | walks to the owner's door, amber card |
| Findings filed (FINDINGS.md rows, UAT findings) | edits to FINDINGS.md or uat result text | sticky note appears on the test lab wall, then moves to the owner's desk when dispatched |
| Workflow fan-out | Workflow tool call | meeting-room huddle; spawned agents fan out to desks |
Threads: a faint line or footprint trail links sender and receiver for 10 s after each exchange; the panel lists an agent's last 5 interactions with counterparts.

## Server data hooks needed (server.mjs ingestLine and snapshot)
1. Pending-tool map with start time; tool with no result after 8 s while the file is quiet and not a long Bash = waiting for permission.
2. Last record type: main session last record is assistant text with no tool call = waiting on owner; AskUserQuestion with no answer = waiting on owner, with question text.
3. Classify error text of failed results: "hook", "PreToolUse", "denied", RULE-[A-Z]+-\d+ = blocked, send rule ID; "RULE-OPS-09" = limit braking.
4. Session and weekly limit % from the limit files under ~/.claude/hooks (read only).
5. SubagentHandback or final subagent text = handed back, with report summary and parent.
6. "[Request interrupted by user]" = interrupted.
7. Summary or compact-boundary records = compaction or resume.
8. CI: after a push event, poll `gh run list` every 60 s until the run finishes, then stop.
9. Tool start and end timestamps for intensity scaling.
10. Inter-agent events: SendMessage (from, to, text, question or reply), agent-message records, spawn (parent, child, description), handback (child, parent, summary), workflow fan-out.

## Removals
- QUESTIONS list and scripted Q&A (index.html around L1752), persona-description "answers", idle wandering, idle screen scroll and light flicker (around L962, L2234), forever selection pulse (around L2101), frantic alert scale (around L956).
