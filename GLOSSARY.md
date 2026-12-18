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

## Work

**Ticket**:
A unit of work from a tracker: a Linear issue, a `.yun/artifacts` ticket or a GitHub issue. An agent takes it.
_Avoid_: task, issue (for the general concept)

**Baton**:
The saved state of an unfinished session, a `.yun/handoffs` file shown under "Where you left off". An agent resumes it; it is never a ticket.
_Avoid_: handoff, effort

**Delegate**:
To hand one ticket to a new agent: a claude window opens in the terminal panel, labelled with the project and the ticket, and the harness takes the ticket from there.
_Avoid_: dispatch, create agent

**Train**:
To open a new agent in a workshop with no ticket: a claude window labelled with the project only, for work you will direct yourself.
_Avoid_: create agent, spawn
