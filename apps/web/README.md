# Kanbo

**A playful, pastel project & task management dashboard for small product teams.** Kanban board, gantt timeline, team workload and an inbox, all animated with bouncy springs, squash-and-stretch and a stretchy blob tab indicator.

## Views

- **Board**: the hero. A **Kanbo AI copilot** band with a glowing particle-sphere orb "types" *Plan sprint 15 from the backlog*, then visibly orchestrates the board: it scans the backlog, pops story-point stickers onto every card, makes three cards hop into their new columns, fills a bold capacity gauge and streams a summary. Below it is a four-column kanban (Backlog, In progress, Review, Done) with clay task cards: tag chips, avatars, due dates, checklist progress, priority flags and live "is editing" presence. Done is a 3D stack of finished cards that fans out on click, with a "shipped this sprint" mini chart.
- **Timeline**: a gantt chart grouped by epic, with clay bars that grow from their start dates, milestone diamonds, dependency lines that draw themselves and a "today" line with a travelling light beam. The view arrives as a floating 3D roadmap plane that lands flat. Toggle **3D roadmap** to tilt it back into the isometric view at any time. 2-week and 4-week ranges.
- **Team**: a bold "booked hours" block next to calm KPI tiles, a stacked workload bar per person (hours by project against capacity, over-capacity hatched, availability for each weekday), a **team orbit** (people circle the sprint core on a tilted CSS-3D plane: ring = load, bubble = hours) and a sprint burndown chart.
- **Inbox**: an activity feed with unread dots, and a thread view with an **AI summary** that streams in word by word. **Draft reply** types a suggested answer into the composer. Also includes attachments, a typing indicator and a working reply box.

## Features

**Motion**
- About 2 s of intro choreography. The sheet tilts up into place, project rows hop in and the title letters bounce up one by one. Particles converge into the copilot orb while the prompt types itself. Kanban columns rise, cards drop in a stagger, counters roll and rings draw.
- The copilot sequence: the orb swirls and ripples while it "thinks", and a light sweep crosses the band. Steps stream in as chips, estimate stickers pop onto the cards, cards squash, leap along an arc and land with a confetti burst, and the gauge springs to 85%. When the plan lands, a ring wave pulses out of the orb.
- Blob tab underline: its two edges travel on different springs, so it stretches toward the new tab and squashes back into a chunky pill.
- Clay materials everywhere: puffy inner highlights, soft long shadows, mesh-gradient surfaces and subtle grain. Cards tilt in 3D under the pointer and wobble on hover.
- Each view has its own entrance: Timeline's 3D swoop, the orbit avatars flying out of the core, AI text streaming.
- Ambient loops run as CSS keyframes, so they stay smooth under load: a bobbing, blinking mascot, the rotating orb, the orbit, typing dots, pulsing markers and drifting background glows.
- Respects `prefers-reduced-motion`: the copilot shows the finished plan, loops stop and the canvas renders a single frame.

**Interactions**
- Copilot: **Run again** resets the board and replays the whole plan.
- Board: filter (All / Mine / Bugs), move any card to the next column with the arrow button that appears on hover (it hops there), and fan out or restack the Done pile.
- Switch projects in the left column. The header, sticker and progress ring update.
- Timeline: toggle the 3D roadmap and the dependency lines, and switch between 2 and 4 weeks. Hover a bar for details.
- Team: switch between this week and next week (people change orbit rings). Hover the orbit to pause it, and hover the burndown for values.
- Inbox: filter (All / Mentions / Unread), open a thread to mark it read, draft a reply with AI, send a reply or a quick reply, and get an answer back.

## Stack

Next.js (App Router) · React 19 · TypeScript (strict) · Tailwind CSS v4 · framer-motion · lucide-react. Charts are hand-made SVG, the copilot orb is a single Canvas 2D element with its own 3D projection (paused when off-screen), and the 3D effects are CSS transforms. No chart or 3D library, no external assets.

## Getting started

```bash
npm install
npm run dev
```

Then open http://localhost:3000.

## Customize

- **Design tokens**: colours, fonts and radii live in `app/globals.css` under `@theme` (`--color-canvas`, `--color-ink`, the pastel and `*-deep` / `*-ink` tones…).
- **Demo data**: everything (people, projects, tasks, timeline, workload, burndown, inbox threads) is in `lib/data.ts`.
- **Avatars**: edit the names, style and background colours in `scripts/generate-avatars.mjs`, then run `node scripts/generate-avatars.mjs` (DiceBear, CC0 styles). Files are written to `public/avatars/`.
- **Fonts**: Bricolage Grotesque (headings, numbers) and DM Sans (UI) are loaded in `app/layout.tsx` with `next/font/google` and mapped in `@theme` (`--font-display`, `--font-sans`).
- **Motion**: shared springs (`BOUNCY`, `JELLY`, `SOFT`), the hover `WOBBLE`, `Pop`, `BounceText`, `CountUp` and `Burst` are in `components/motion.tsx`. The card hop keyframes are at the top of `components/views/Board.tsx`, and the ambient CSS keyframes and material utilities (`.clay`, `.mesh-copilot`, `.grain`, `.ai-border`) are in `app/globals.css`.
- **Copilot**: the prompt, steps, summary, capacity and the card moves it performs are in `PLAN` in `lib/data.ts`. The orb (particle count, colours, speed) lives in `components/hero/CopilotOrb.tsx`.

## License

See [`LICENSE.md`](./LICENSE.md).

---

Made by **Build Index**, [buildindex.dev](https://buildindex.dev)
