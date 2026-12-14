# PROTOTYPE — throwaway, never merge

This orphan branch archives the prototypes that settled aldea's design. Nothing here is
production code: the real aldea rewrites the winner from the spec.

| File | Question it answered | Verdict |
| ---- | -------------------- | ------- |
| `aldea-mapa.html` | What should the village map look like? | **Winner.** Ring plots, tiers by commits, RTS gathering, v11 villagers. Invented data and a simulation. Open it in a browser. |
| `colmena.html` | Would a hive skin read better than a village? | **Discarded.** The village won. |
| `aldea-tmux.ts` | Can a live tmux terminal live in a browser panel? | **Works.** Bun native pty + xterm.js + one grouped tmux session per viewer. `bun prototype/aldea-tmux.ts`, then `http://localhost:4790` (4747 is Tenaza's). |

`shots/` holds the screenshots behind each verdict: `v11-before-*` / `v11-after-*` for the
villager pass, and `v11-carry-walking-loads-and-tools.png` for the loads and tools.
