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
- The `gh` CLI for commit counts and pull requests.

## Run it locally

1. Install the dependencies:

   ```sh
   bun install
   ```

2. Start the Tenaza daemon. Age of Agents reads it at `TENAZA_URL`, default
   `http://127.0.0.1:4747`. Without it the page says Tenaza is not running.

3. Optionally, describe your projects in `talleres.toml` inside `ALDEA_HOME` (default
   `~/.aldea`). Each table is a Tenaza project label:

   ```toml
   [reservee]
   repo = "owner/reservee"          # commit count sets the building's size
   tickets = "linear:RES"           # or "artifacts:<folder>" under .yun/artifacts
   color = "#3366cc"

   [tenaza]
   barrio = "herreria"              # stands inside The Forge
   ```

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
| `ALDEA_WORKSPACE` | unset | The Yunque workspace root. Without it the workshop panel has no batons or artifact tickets, and "Create agent" is unavailable. |
| `LINEAR_API_KEY` | unset | Your Linear API key, for workshops whose tickets are `linear:<team>`. |
| `ALDEA_COMMITS` | unset | A JSON file of `{ "owner/repo": count }` used instead of asking GitHub through `gh`. Useful for previews. |
| `ALDEA_CLAUDE` | `claude` | The command "Create agent" launches. |
| `ALDEA_TMUX_SESSION` | `aldea` | The tmux session whose windows the terminal opens. |
| `ALDEA_TMUX_SOCKET` | unset | A separate tmux socket, so a preview never touches your own tmux server. |

## Features

- Every live session is a villager at its project's workshop, wearing that project's colour, so each project's agents read as one tribe.
- Plates, tooltips and the workshop panel name each workshop's tribe and its size.
- Agents waiting on you are flagged; `N` jumps to the next one.
- Click an agent to open its terminal in the page, through tmux.
- The workshop panel shows where you left off, open tickets, and pull requests with their checks, with merge and "Send to Fragua" actions.
- Workshops grow from cabin to house to hall with the repo's commit count.
- A day and night cycle follows the local hour.
- English and Spanish.

## Development

```sh
bun test
bun run typecheck
```
