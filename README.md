<img src="src/web/logo.svg" alt="Age of Agents logo" width="72" height="72">

# Age of Agents

Age of Agents draws your live coding-agent sessions as a village: each project is a workshop, and
each agent is a villager working at it, waiting on you, or stalled. It is a local web app for
one person running many agents at once, and it reads its sessions from the Tenaza daemon.

The repo is the whole app: a Bun server and a React page with a canvas renderer. Its internal
name is still `aldea`.

## Stack

- [Bun](https://bun.sh) serves the page, bundles it, and runs the tests.
- React 19 for the panels; the village itself is drawn on a 2D canvas.
- xterm.js for the in-page terminal, attached to tmux windows.
- The `gh` CLI for commit counts, issues and pull requests.

## Run it locally

1. Install the dependencies:

   ```sh
   bun install
   ```

2. Start the Tenaza daemon. Age of Agents reads it at `TENAZA_URL`, default
   `http://127.0.0.1:4747`. Without it the page says Tenaza is not running.

3. Set `ALDEA_WORKSPACE` to your Yunque workspace root. Most workshops need nothing else; the
   exceptions go in `talleres.toml`, as [Configuring the village](#configuring-the-village)
   says. Left unset, the app prints one line at startup naming what that disables.

4. Start the app:

   ```sh
   bun run dev
   ```

   It serves on `http://127.0.0.1:4790`.

### Environment

| Variable | Default | What it sets |
| -------- | ------- | ------------ |
| `ALDEA_PORT` | `4790` | The port the app serves on. |
| `ALDEA_HOME` | `~/.aldea` | Where `talleres.toml` and the remembered plots live. |
| `TENAZA_URL` | `http://127.0.0.1:4747` | The Tenaza daemon to read sessions from. |
| `ALDEA_WORKSPACE` | unset | The Yunque workspace root. Without it the workshop panel has no batons or artifact tickets, Delegate and Resume are unavailable, and a workshop's repo is found only through `path` or an agent running inside it. |
| `LINEAR_API_KEY` | unset | Your Linear API key, for workshops whose tickets are `linear:<team>`. |
| `ALDEA_COMMITS` | unset | A JSON file of `{ "owner/repo": count }` used instead of asking GitHub through `gh`. Useful for previews. |
| `ALDEA_CLAUDE` | `claude` | The command Delegate launches. |
| `ALDEA_TMUX_SESSION` | `aldea` | The tmux session whose windows the terminal opens. |
| `ALDEA_TMUX_SOCKET` | unset | A separate tmux socket, so a preview never touches your own tmux server. |

## Configuring the village

Each Tenaza project is a workshop. A workshop stands while an agent of that project is live, or
while `talleres.toml` (inside `ALDEA_HOME`) has a table for it — so a project you want standing
with nobody working there needs its table, even an empty one:

```toml
[reservee]
```

### What works with no configuration

With `ALDEA_WORKSPACE` set, each workshop's panel lists, with no table at all:

- **Artifact tickets** from `.yun/artifacts/<project>/` in the workspace.
- **GitHub issues and pull requests** of the repo its `origin` remote points to. The village
  finds the workshop's repo at `repos/<project>/` in the workspace (the workspace root itself for
  `yunque`), or, for an agent with no project label, the git repo it runs in. Issues read as
  `GH-<number>`. A git worktree of the wrapper, such as an Orca workspace, shares the wrapper's
  `origin` and so gets no deduced repo; set `repo` to give it one. A separate clone keeps its own. Its artifacts are read from
  `.yun/artifacts/<folder>/`.
- **Batons** from `.yun/handoffs/`, under "Where you left off".

Each row is marked with its source, and a source that fails says why without hiding the others.

### The exceptions

Set a key on the project's table only when the default above is wrong for it:

| Key | Set it when |
| --- | ----------- |
| `linear = "RES"` | The project's tickets live in Linear. A team cannot be deduced, so Linear is read only when declared, and it needs `LINEAR_API_KEY`. |
| `repo = "owner/name"` | The GitHub repo is not the `origin`, such as a fork, or the `origin` is not on GitHub. It wins over the deduced one. Its commit count, like the deduced repo's, grows the building from Cabin to House to Hall. |
| `path = "~/code/app"` | The repo is not at `repos/<project>/`. Absolute, or starting with `~/`. An agent labelled with the project, as Delegate's are, does not tell the village where its repo is. |
| `artifacts = "<folder>"` | The `.yun/artifacts` folder is named differently from the project. |
| `color = "#3366cc"` | You want the tribe in a colour of your own. |
| `edificio = "tower"` | You want a building style of your own: `house`, `mill`, `tower`, `barn`, `hall` or `forge`. |
| `barrio = "herreria"` | The workshop stands inside The Forge. |

`tickets = "linear:<TEAM>"` and `tickets = "artifacts:<folder>"` are the older form of `linear`
and `artifacts`, still read; a table may not declare the same source both ways. Any other key,
or a malformed value, is reported on the page with its line, and the village ignores the whole
sheet until it is fixed.

When the village cannot find a workshop's repo, its tickets and PRs say so: *Can't find this
workshop's repo: set `path` on its table in talleres.toml*. Set `path` there, or `repo` when you
only need GitHub.

### Delegate, Open and Resume

- **Delegate**, on a ticket nobody holds, hands it to a new agent: a claude window opens at the
  workspace root in the rail, labelled with the project and the ticket, and the agent
  reads the ticket through the harness.
- **Open** replaces Delegate on a ticket an agent already holds, next to that agent's state. It
  opens the agent's window. A ticket is held when a live session's project is the workshop's and
  its `ticket` label is the ticket's id.
- **Resume**, on a baton, opens a new agent that reads it, checks it against git, reports where
  the work was left, and waits for you. Batons in the Outskirts have no project, so they offer no
  Resume.

## Features

- Every live session is a villager at its project's workshop, wearing that project's colour, so each project's agents read as one tribe. Zoomed out, an agent carries a banner in that colour and each workshop flies a flag in it.
- An agent is named by its `ticket` label, or by a given name its session id always maps to when it has none (two sharing one add their id's head), and shows when it started, how long it has waited on you, or, while working, what it last did.
- A workshop's plate shows its name, and marks only while it needs you: agents waiting, with their count, a ready PR, failing checks. A Forge station's marks ride its pill on The Forge's plaque. A waiting agent's "!" and a marked plate show at every zoom. Tooltips and the workshop panel name the workshop's tribe and its size.
- Selecting a workshop or an agent opens one rail on the right, its width dragged and remembered. An agent's terminal runs the rail's full height, through tmux, under a strip of the workshop's agents to switch between; "← workshop" returns to the workshop.
- The workshop panel puts first what needs you: agents (longest wait first), pull requests (ready, failing, running) with their checks, tickets, then where you left off, with older batons folded. Its actions are Resume, Delegate, Open and merge.
- "Send to Fragua" appears only on pull requests of repos whose default branch has `.fragua/lock`. The check is cached for ten minutes, and a failed check keeps the last answer for a minute before asking again; the panel's Refresh repeats it. Sending a pull request checks the lock again and refuses where there is none.
- Clicking The Forge lists its stations by urgency; a station, or a pill on The Forge's plate, opens that station, and "← The Forge" goes back to the list.
- The top-bar counters are buttons that cycle through what is in their state: Next waiting (`N`), PRs ready, failing (shown only while some checks fail) and working.
- Each control's tooltip names its shortcut, and `?` lists them all. On the first visit a hint line shows for a few seconds and fades.
- Activity lines fade in at the bottom left and leave; 📜 opens the full history.
- Workshops grow from cabin to house to hall with their repo's commit count, whether the repo is declared or deduced. Counts are read again every fifteen minutes, or at once when a workshop's repo changes.
- A day and night cycle follows the local hour.
- English and Spanish.

## Development

```sh
bun test
bun run typecheck
```
