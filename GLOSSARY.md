# Glossary

## Terminals

**Agent window**:
The tmux window an agent runs in, opened in the terminal panel by selecting that agent.
_Avoid_: shell, agent terminal

**Shell**:
The human's own console for a workshop: one persistent tmux window named `sh:<project>`, never an agent.
_Avoid_: console, terminal

**Terminal panel**:
The village's xterm panel, which shows one agent window or one shell at a time.
_Avoid_: terminal, console

## Alerts

**Alert**:
A short sound, distinct per event, that the village plays when something needs the human: an agent starts waiting, a PR's checks fail, or a PR becomes ready.
_Avoid_: notification, ping

**Ready PR**:
An open pull request that is not a draft and whose checks all pass, so the village lets you merge it.
_Avoid_: green PR, mergeable PR
