import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Board, BoardSession } from "../model/board";
import { parseSheet } from "../model/sheet";
import { buildVillage } from "../model/village";
import { fetchOpenIssues, type Fetcher } from "./linear";
import { createWorkshopService, type Snapshot, type WorkshopOptions } from "./workshop";

const cleanup: (() => void)[] = [];
afterEach(() => {
  while (cleanup.length) cleanup.pop()!();
});

function workspace() {
  const root = mkdtempSync(join(tmpdir(), "aldea-ws-"));
  cleanup.push(() => rmSync(root, { recursive: true, force: true }));
  const put = (path: string, text: string) => {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  put(
    ".yun/handoffs/handoff-yq.md",
    "# Handoff: yunque effort\n\nProject: yunque\n\n## Marching order\n\n1. Do the thing\n",
  );
  put(".yun/handoffs/handoff-yunque-old.md", "# Old one\n");
  put(".yun/handoffs/handoff-stray.md", "# Stray\n");
  put(".yun/artifacts/yunque/feat/map.md", "# Map");
  put(
    ".yun/artifacts/yunque/feat/decisions/01-q.md",
    "# 01 — The question\n\n**Blocked by:** None\n\n**Status:** open\n",
  );
  put(".yun/artifacts/yunque/feat/01-build.md", "# 01 — Build\n\n**Blocked by:** None\n\n**Status:** resolved\n");
  put(".yun/artifacts/elsewhere/v2/03-other.md", "# 03 — Other\n\n**Blocked by:** None\n\n**Status:** open\n");
  return root;
}

function snapshot(
  sheetText: string,
  sessions: BoardSession[] = [{ id: "s1", project: "yunque", ticket: "01", lastEventTs: "2026-12-14T10:00:00.000Z" }],
): Snapshot {
  const parsed = parseSheet(sheetText);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const board: Board = { sessions };
  const village = buildVillage(board, { sheet: parsed.sheet, slots: {}, commits: {}, outside: new Set() });
  return { village, board, sheet: parsed.sheet };
}

const service = (options: WorkshopOptions) => createWorkshopService({ ...options });

describe("workshop panel data", () => {
  test("an artifacts project reads notebook, tickets and last activity from the workspace", async () => {
    const payload = await service({ workspace: workspace() }).workshop(
      snapshot('[yunque]\nartifacts = "yunque"\n'),
      "yunque",
      false,
    );
    expect(payload?.notebook.efforts).toMatchObject({ status: "ok" });
    const efforts =
      payload!.notebook.efforts.status === "ok" ? payload!.notebook.efforts.items.map((e) => e.file).sort() : [];
    expect(efforts).toEqual(["handoff-yq.md", "handoff-yunque-old.md"]);
    expect(payload?.notebook.next).toEqual({
      status: "ok",
      items: { feature: "feat", number: "01", title: "The question" },
    });
    expect(payload?.notebook.lastActivity).toEqual({ ts: "2026-12-14T10:00:00.000Z", ticket: "01" });
    expect(payload?.tickets).toEqual({
      items: [{ id: "feat/D01", title: "The question", status: "open", afk: false, source: "artifacts" }],
      unavailable: [],
    });
    expect(payload?.pulls).toEqual({ status: "none" });
    expect(payload?.sources).toEqual({ artifacts: "yunque" });
  });

  test("the sources name the artifacts folder, the GitHub repo and the Linear team the workshop reads", async () => {
    const payload = await service({ workspace: workspace() }).workshop(
      snapshot('[yunque]\nartifacts = "elsewhere"\nrepo = "me/yunque"\nlinear = "YUN"\n'),
      "yunque",
      false,
    );
    expect(payload?.sources).toEqual({ artifacts: "elsewhere", github: "me/yunque", linear: "YUN" });
  });

  test("the Outskirts hold the batons no workshop owns", async () => {
    const payload = await service({ workspace: workspace() }).workshop(snapshot(""), undefined, false);
    const files = payload!.notebook.efforts.status === "ok" ? payload!.notebook.efforts.items.map((e) => e.file) : [];
    expect(files).toEqual(["handoff-stray.md"]);
  });

  test("plates give each workshop its open tickets' board and its PRs with checks, from the same sources as the panel", async () => {
    const plates = await service({
      workspace: workspace(),
      listPulls: async () => [{ number: 9, url: "u", title: "t", statusCheckRollup: [] }],
    }).plates(snapshot('[yunque]\nrepo = "me/yunque"\n'));
    expect(plates).toEqual({
      yunque: {
        board: [false],
        pulls: [{ number: 9, checks: "none", draft: false }],
      },
    });
  });

  test("a source that cannot answer leaves its part of the plate empty", async () => {
    const plates = await service({}).plates(snapshot('[yunque]\nrepo = "me/yunque"\n'));
    expect(plates).toEqual({
      yunque: { board: [], pulls: [] },
    });
  });

  test("an unknown workshop is undefined", async () => {
    expect(await service({}).workshop(snapshot(""), "nope", false)).toBeUndefined();
  });

  test("a failing gh shows the pulls unavailable while the rest of the panel works", async () => {
    const payload = await service({
      workspace: workspace(),
      listPulls: async () => {
        throw new Error("gh: not logged in");
      },
    }).workshop(snapshot('[yunque]\nrepo = "me/yunque"\n'), "yunque", false);
    expect(payload?.pulls).toEqual({ status: "unavailable", reason: "gh: not logged in" });
    expect(payload?.tickets.items).toHaveLength(1);
    expect(payload?.notebook.efforts.status).toBe("ok");
  });

  test("no workspace makes batons and artifact tickets unavailable, and gh still answers", async () => {
    const payload = await service({
      listPulls: async () => [{ number: 1, url: "u", title: "t", statusCheckRollup: [] }],
      listIssues: async () => [],
    }).workshop(snapshot('[yunque]\nrepo = "me/yunque"\n'), "yunque", false);
    expect(payload?.notebook.efforts.status).toBe("unavailable");
    expect(payload?.tickets).toEqual({
      items: [],
      unavailable: [{ source: "artifacts", reason: "ALDEA_WORKSPACE is not set" }],
    });
    expect(payload?.pulls.status).toBe("ok");
    expect(payload?.sources).toEqual({ github: "me/yunque" });
  });

  test("PR answers are reused within the ttl and the manual refresh skips it", async () => {
    let calls = 0;
    const svc = service({
      workspace: workspace(),
      listPulls: async () => {
        calls++;
        return [];
      },
    });
    const sheet = snapshot('[yunque]\nrepo = "me/yunque"\n');
    await svc.workshop(sheet, "yunque", false);
    await svc.workshop(sheet, "yunque", false);
    expect(calls).toBe(1);
    await svc.workshop(sheet, "yunque", true);
    expect(calls).toBe(2);
  });

  describe("Fragua's lock", () => {
    const open = async () => [{ number: 1, url: "u", title: "t", statusCheckRollup: [] }];
    const sheet = snapshot('[yunque]\nrepo = "me/yunque"\n');

    test("a found lock marks the repo as having Fragua, a missing one does not", async () => {
      const asked: string[] = [];
      const lockChecker = async (repo: string) => {
        asked.push(repo);
        return repo === "me/yunque";
      };
      expect((await service({ listPulls: open, lockChecker }).workshop(sheet, "yunque", false))?.fragua).toBe(true);
      const other = snapshot('[yunque]\nrepo = "me/other"\n');
      expect((await service({ listPulls: open, lockChecker }).workshop(other, "yunque", false))?.fragua).toBe(false);
      expect(asked).toEqual(["me/yunque", "me/other"]);
    });

    test("a check that fails reads as not installed rather than showing the button", async () => {
      const lockChecker = async () => {
        throw new Error("gh: HTTP 502");
      };
      expect((await service({ listPulls: open, lockChecker }).workshop(sheet, "yunque", false))?.fragua).toBe(false);
    });

    test("it is not asked for a repo with no open PRs", async () => {
      let calls = 0;
      const lockChecker = async () => {
        calls++;
        return true;
      };
      const payload = await service({ listPulls: async () => [], lockChecker }).workshop(sheet, "yunque", false);
      expect(payload?.fragua).toBe(false);
      expect(calls).toBe(0);
    });

    test("it is reused within its own ttl, longer than the PRs', and the refresh forces it", async () => {
      let calls = 0;
      let installed = false;
      const svc = service({
        listPulls: open,
        ttlMs: 0,
        lockChecker: async () => {
          calls++;
          return installed;
        },
      });
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(false);
      installed = true;
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(false);
      expect(calls).toBe(1);
      expect((await svc.workshop(sheet, "yunque", true))?.fragua).toBe(true);
      expect(calls).toBe(2);
    });

    test("a failed check keeps the last ok answer until the short ttl has passed", async () => {
      let calls = 0;
      let failing = false;
      const lockChecker = async () => {
        calls++;
        if (failing) throw new Error("gh: HTTP 502");
        return true;
      };
      const svc = service({ listPulls: open, lockTtlMs: 0, lockChecker });
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(true);
      failing = true;
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(true);
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(true);
      expect(calls).toBe(2);
    });

    test("a failed check is retried after the short ttl even while the lock's own ttl holds", async () => {
      let calls = 0;
      let failing = true;
      const lockChecker = async () => {
        calls++;
        if (failing) throw new Error("gh: HTTP 502");
        return true;
      };
      const svc = service({ listPulls: open, ttlMs: 0, lockChecker });
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(false);
      failing = false;
      expect((await svc.workshop(sheet, "yunque", false))?.fragua).toBe(true);
      expect(calls).toBe(2);
    });

    test("it is asked again once its ttl has passed", async () => {
      let calls = 0;
      const svc = service({
        listPulls: open,
        lockTtlMs: 0,
        lockChecker: async () => {
          calls++;
          return true;
        },
      });
      await svc.workshop(sheet, "yunque", false);
      await svc.workshop(sheet, "yunque", false);
      expect(calls).toBe(2);
    });
  });

  test("serves a baton by its listed name only", () => {
    const svc = service({ workspace: workspace() });
    expect(svc.baton("handoff-yq.md")).toContain("yunque effort");
    expect(svc.baton("../../etc/passwd")).toBeUndefined();
    expect(svc.baton("handoff-missing.md")).toBeUndefined();
  });
});

describe("ticket sources", () => {
  const linear: Fetcher = async () =>
    Response.json({ data: { issues: { nodes: [{ identifier: "A-1", title: "T", state: { name: "Todo" } }] } } });
  const ids = (payload: Awaited<ReturnType<ReturnType<typeof service>["workshop"]>>) =>
    payload?.tickets.items.map((t) => [t.id, t.source]);

  test("a workshop the sheet never names lists its own artifacts folder", async () => {
    const payload = await service({ workspace: workspace() }).workshop(snapshot(""), "yunque", false);
    expect(ids(payload)).toEqual([["feat/D01", "artifacts"]]);
    expect(payload?.tickets.unavailable).toEqual([]);
  });

  test("a folder key redirects the artifacts source, in either spelling", async () => {
    for (const sheet of ['[yunque]\nartifacts = "elsewhere"\n', '[yunque]\ntickets = "artifacts:elsewhere"\n']) {
      const payload = await service({ workspace: workspace() }).workshop(snapshot(sheet), "yunque", false);
      expect(ids(payload)).toEqual([["v2/03", "artifacts"]]);
    }
  });

  test("a workshop that declares Linear lists Linear's tickets and its folder's together", async () => {
    for (const sheet of ['[yunque]\nlinear = "A"\n', '[yunque]\ntickets = "linear:A"\n']) {
      const payload = await service({ workspace: workspace(), linearKey: "k", fetcher: linear }).workshop(
        snapshot(sheet),
        "yunque",
        false,
      );
      expect(ids(payload)).toEqual([
        ["A-1", "linear"],
        ["feat/D01", "artifacts"],
      ]);
    }
  });

  test("a failing Linear leaves the artifact tickets listed, with its own reason", async () => {
    const payload = await service({ workspace: workspace(), fetcher: linear }).workshop(
      snapshot('[yunque]\nlinear = "A"\n'),
      "yunque",
      false,
    );
    expect(ids(payload)).toEqual([["feat/D01", "artifacts"]]);
    expect(payload?.tickets.unavailable).toEqual([{ source: "linear", reason: "LINEAR_API_KEY is not set" }]);
  });

  test("failing artifacts leave Linear's tickets listed, with their own reason", async () => {
    const payload = await service({ linearKey: "k", fetcher: linear }).workshop(
      snapshot('[yunque]\nlinear = "A"\n'),
      "yunque",
      false,
    );
    expect(ids(payload)).toEqual([["A-1", "linear"]]);
    expect(payload?.tickets.unavailable).toEqual([
      { source: "artifacts", reason: "ALDEA_WORKSPACE is not set" },
      { source: "github", reason: "no-repo" },
    ]);
  });

  test("plates board every source's tickets, and a failed source boards none", async () => {
    const sheet = snapshot('[yunque]\nlinear = "A"\n');
    const both = service({ workspace: workspace(), linearKey: "k", fetcher: linear });
    expect(await both.plates(sheet)).toEqual({
      yunque: { board: [false, false], pulls: [] },
    });
    const linearDown = service({ workspace: workspace(), fetcher: linear });
    expect((await linearDown.plates(sheet)).yunque?.board).toEqual([false]);
  });
});

describe("a ticket's live agent", () => {
  const linear: Fetcher = async () =>
    Response.json({ data: { issues: { nodes: [{ identifier: "A-1", title: "T", state: { name: "Todo" } }] } } });
  const agents = (payload: Awaited<ReturnType<ReturnType<typeof service>["workshop"]>>) =>
    payload?.tickets.items.map((t) => [t.id, t.agent]);
  const yunque = () => service({ workspace: workspace(), linearKey: "k", fetcher: linear });

  test("a ticket whose id a live session carries is marked with that session, of any source", async () => {
    const payload = await yunque().workshop(
      snapshot('[yunque]\nlinear = "A"\n', [
        { id: "orca-run", project: "yunque", ticket: "feat/D01" },
        { id: "village-run", project: "yunque", ticket: "A-1" },
      ]),
      "yunque",
      false,
    );
    expect(agents(payload)).toEqual([
      ["A-1", "village-run"],
      ["feat/D01", "orca-run"],
    ]);
  });

  test("a dispatched run's `ticket=<feature>/<NN>` marks the matching implementation ticket", async () => {
    const payload = await service({ workspace: workspace() }).workshop(
      snapshot('[yunque]\nartifacts = "elsewhere"\n', [{ id: "build-plan-run", project: "yunque", ticket: "v2/03" }]),
      "yunque",
      false,
    );
    expect(agents(payload)).toEqual([["v2/03", "build-plan-run"]]);
  });

  test("the same ticket label in another project does not mark the ticket", async () => {
    const payload = await yunque().workshop(
      snapshot('[yunque]\nlinear = "A"\n', [
        { id: "rudy-run", project: "rudy", ticket: "feat/D01" },
        { id: "rudy-linear", project: "rudy", ticket: "A-1" },
      ]),
      "yunque",
      false,
    );
    expect(agents(payload)).toEqual([
      ["A-1", undefined],
      ["feat/D01", undefined],
    ]);
  });

  test("the run is the agent, not a subagent that carries its labels", async () => {
    const payload = await yunque().workshop(
      snapshot("", [
        { id: "helper", parentId: "run", project: "yunque", ticket: "feat/D01" },
        { id: "run", project: "yunque", ticket: "feat/D01" },
      ]),
      "yunque",
      false,
    );
    expect(agents(payload)).toEqual([["feat/D01", "run"]]);
  });

  test("once the session has ended or left the board, the ticket is not marked", async () => {
    for (const sessions of [[{ id: "run", project: "yunque", ticket: "feat/D01", endedAt: "2026-12-17T10:00:00.000Z" }], []]) {
      const payload = await yunque().workshop(snapshot("[yunque]\n", sessions), "yunque", false);
      expect(agents(payload)).toEqual([["feat/D01", undefined]]);
      expect(payload?.tickets.items[0]).not.toHaveProperty("agent");
    }
  });
});

describe("PR actions", () => {
  const run = (status: string, conclusion: string) => ({ status, conclusion, name: "ci" });
  const pr = (number: number, rollup: unknown[], labels: { name: string }[] = []) => ({
    number,
    title: `PR ${number}`,
    url: `u${number}`,
    isDraft: false,
    labels,
    statusCheckRollup: rollup,
  });
  const sheet = snapshot('[yunque]\nrepo = "me/yunque"\n');

  function harness(listed: unknown[], fail?: "label" | "merge", lock: () => Promise<boolean> = async () => true) {
    const calls: string[] = [];
    const svc = service({
      listPulls: async () => listed,
      lockChecker: lock,
      pullActions: {
        async addLabel(repo, number, label) {
          if (fail === "label") throw new Error("gh: no permission");
          calls.push(`label ${repo}#${number} ${label}`);
        },
        async merge(repo, number) {
          if (fail === "merge") throw new Error("gh: not mergeable");
          calls.push(`merge ${repo}#${number}`);
        },
      },
    });
    return { svc, calls };
  }

  test("adds the Fragua label to the PR of the sheet's repo", async () => {
    const { svc, calls } = harness([pr(7, [run("COMPLETED", "FAILURE")])]);
    expect(await svc.actOnPull(sheet, "yunque", 7, "fragua")).toEqual({ ok: true });
    expect(calls).toEqual(["label me/yunque#7 agent:review"]);
  });

  test("sending to Fragua checks the lock, and a repo without one or a failed check gets no label", async () => {
    const none = harness([pr(7, [])], undefined, async () => false);
    expect(await none.svc.actOnPull(sheet, "yunque", 7, "fragua")).toEqual({
      ok: false,
      status: 409,
      error: "Fragua is not installed on me/yunque: no .fragua/lock",
    });
    const failed = harness([pr(7, [])], undefined, async () => {
      throw new Error("gh: HTTP 502");
    });
    expect(await failed.svc.actOnPull(sheet, "yunque", 7, "fragua")).toEqual({ ok: false, status: 502, error: "gh: HTTP 502" });
    const unchecked = service({ listPulls: async () => [pr(7, [])], pullActions: { addLabel: async () => {}, merge: async () => {} } });
    expect(await unchecked.actOnPull(sheet, "yunque", 7, "fragua")).toMatchObject({ ok: false, status: 503 });
    expect([...none.calls, ...failed.calls]).toEqual([]);
  });

  test("merges only a PR whose checks are green, judged on a fresh read", async () => {
    for (const rollup of [[run("IN_PROGRESS", "")], [run("COMPLETED", "FAILURE")], []]) {
      const { svc, calls } = harness([pr(7, rollup)]);
      expect(await svc.actOnPull(sheet, "yunque", 7, "merge")).toMatchObject({ ok: false, status: 409 });
      expect(calls).toEqual([]);
    }
    const { svc, calls } = harness([pr(7, [run("COMPLETED", "SUCCESS")])]);
    expect(await svc.actOnPull(sheet, "yunque", 7, "merge")).toEqual({ ok: true });
    expect(calls).toEqual(["merge me/yunque#7"]);
  });

  test("a PR that is not open, a project with no repo and a missing gh change nothing", async () => {
    const { svc, calls } = harness([pr(7, [])]);
    expect(await svc.actOnPull(sheet, "yunque", 8, "merge")).toMatchObject({ ok: false, status: 404 });
    expect(await svc.actOnPull(snapshot('[yunque]\n'), "yunque", 7, "fragua")).toMatchObject({ ok: false, status: 404 });
    expect(await service({}).actOnPull(sheet, "yunque", 7, "fragua")).toMatchObject({ ok: false, status: 503 });
    expect(calls).toEqual([]);
  });

  test("a failed gh call surfaces its reason", async () => {
    const label = harness([pr(7, [])], "label");
    expect(await label.svc.actOnPull(sheet, "yunque", 7, "fragua")).toEqual({
      ok: false,
      status: 502,
      error: "gh: no permission",
    });
    const merge = harness([pr(7, [run("COMPLETED", "SUCCESS")])], "merge");
    expect(await merge.svc.actOnPull(sheet, "yunque", 7, "merge")).toMatchObject({ ok: false, error: "gh: not mergeable" });
  });

  test("an action drops the cached PR list so the next read shows its effect", async () => {
    let listings = 0;
    const svc = service({
      workspace: workspace(),
      listPulls: async () => {
        listings++;
        return [pr(7, [])];
      },
      lockChecker: async () => true,
      pullActions: { addLabel: async () => {}, merge: async () => {} },
    });
    await svc.workshop(sheet, "yunque", false);
    await svc.actOnPull(sheet, "yunque", 7, "fragua");
    const before = listings;
    await svc.workshop(sheet, "yunque", false);
    expect(listings).toBe(before + 1);
  });
});

describe("the Linear source", () => {
  const ok =
    (body: unknown): Fetcher =>
    async () =>
      Response.json(body);

  test("lists a team's open issues from Linear's answer, sending the key as given", async () => {
    let seen: RequestInit | undefined;
    const fetcher: Fetcher = async (_url, init) => {
      seen = init;
      return Response.json({
        data: {
          issues: { nodes: [{ identifier: "DZS-1", title: "Map", url: "https://l/DZS-1", state: { name: "Todo" } }] },
        },
      });
    };
    const issues = await fetchOpenIssues("DZS", "lin_key", fetcher);
    expect(issues).toEqual([{ id: "DZS-1", title: "Map", status: "Todo", url: "https://l/DZS-1", source: "linear" }]);
    expect((seen?.headers as Record<string, string>).authorization).toBe("lin_key");
    expect(JSON.parse(seen?.body as string).variables).toEqual({ team: "DZS" });
  });

  test("no key, an error status, an unreachable host and an errors body each say why", async () => {
    await expect(fetchOpenIssues("DZS", undefined, ok({}))).rejects.toThrow("LINEAR_API_KEY is not set");
    await expect(fetchOpenIssues("DZS", "k", async () => new Response("no", { status: 401 }))).rejects.toThrow("401");
    await expect(
      fetchOpenIssues("DZS", "k", async () => {
        throw new Error("down");
      }),
    ).rejects.toThrow("unreachable");
    await expect(fetchOpenIssues("DZS", "k", ok({ errors: [{ message: "bad" }] }))).rejects.toThrow("no issues");
  });

  test("a linear project's panel lists the issues, or is unavailable without a key, with the rest intact", async () => {
    const root = workspace();
    const fetcher = ok({ data: { issues: { nodes: [{ identifier: "A-1", title: "T", state: { name: "Todo" } }] } } });
    const sheet = snapshot('[yunque]\nlinear = "A"\n');
    const withKey = await service({ workspace: root, linearKey: "k", fetcher }).workshop(sheet, "yunque", false);
    expect(withKey?.tickets.items[0]).toMatchObject({ id: "A-1", source: "linear" });
    const without = await service({ workspace: root, fetcher }).workshop(sheet, "yunque", false);
    expect(without?.tickets.unavailable).toEqual([{ source: "linear", reason: "LINEAR_API_KEY is not set" }]);
    expect(without?.notebook.efforts.status).toBe("ok");
  });
});

describe("the GitHub source", () => {
  function gitRepo(dir: string, origin?: string) {
    mkdirSync(dir, { recursive: true });
    Bun.spawnSync(["git", "init", "-q", dir]);
    if (origin) Bun.spawnSync(["git", "-C", dir, "remote", "add", "origin", origin]);
  }
  const issue = (number: number, kind: "issues" | "pull" = "issues") => ({
    number,
    title: `#${number}`,
    url: `https://github.com/x/y/${kind}/${number}`,
  });

  function listers() {
    const asked: string[] = [];
    return {
      asked,
      listIssues: async (repo: string) => {
        asked.push(`issues ${repo}`);
        return [issue(42), issue(43, "pull")];
      },
      listPulls: async (repo: string) => {
        asked.push(`pulls ${repo}`);
        return [{ number: 43, url: "u", title: "t", statusCheckRollup: [] }];
      },
    };
  }

  test("a repo's origin gives the repo, and both issues and PRs are read from it", async () => {
    const root = workspace();
    gitRepo(join(root, "repos", "aldea"), "git@github.com:me/aldea.git");
    const { asked, ...gh } = listers();
    const payload = await service({ workspace: root, ...gh }).workshop(snapshot("[aldea]\n"), "aldea", false);
    expect(asked.sort()).toEqual(["issues me/aldea", "pulls me/aldea"]);
    expect(payload?.tickets.items.map((t) => [t.id, t.source])).toEqual([["GH-42", "github"]]);
    expect(payload?.pulls).toMatchObject({ status: "ok", items: [{ number: 43 }] });
  });

  test("the sheet's repo wins over the origin", async () => {
    const root = workspace();
    gitRepo(join(root, "repos", "aldea"), "git@github.com:me/aldea.git");
    const { asked, ...gh } = listers();
    await service({ workspace: root, ...gh }).workshop(snapshot('[aldea]\nrepo = "fork/aldea"\n'), "aldea", false);
    expect(asked.sort()).toEqual(["issues fork/aldea", "pulls fork/aldea"]);
  });

  test("no directory and no repo give the set-path reason while the other sources still list", async () => {
    const root = workspace();
    const { asked, ...gh } = listers();
    const payload = await service({ workspace: root, ...gh }).workshop(
      snapshot('[aldea]\nartifacts = "elsewhere"\n'),
      "aldea",
      false,
    );
    expect(asked).toEqual([]);
    expect(payload?.tickets.items.map((t) => [t.id, t.source])).toEqual([["v2/03", "artifacts"]]);
    expect(payload?.tickets.unavailable).toEqual([{ source: "github", reason: "no-repo" }]);
    expect(payload?.pulls).toEqual({ status: "unavailable", reason: "no-repo" });
  });

  test("a repo with no GitHub origin has no GitHub source, which is not a failure", async () => {
    const root = workspace();
    gitRepo(join(root, "repos", "aldea"));
    const { asked, ...gh } = listers();
    const payload = await service({ workspace: root, ...gh }).workshop(snapshot("[aldea]\n"), "aldea", false);
    expect(asked).toEqual([]);
    expect(payload?.tickets.unavailable).toEqual([]);
    expect(payload?.pulls).toEqual({ status: "none" });
  });

  test("an origin that could not be read fails the resolve instead of reading as no repo", async () => {
    const root = workspace();
    gitRepo(join(root, "repos", "aldea"), "git@github.com:me/aldea.git");
    const { asked, ...gh } = listers();
    const svc = service({
      workspace: root,
      ...gh,
      origin: async () => {
        throw new Error("git: index.lock exists");
      },
    });
    await expect(svc.repo(snapshot("[aldea]\n"), "aldea")).rejects.toThrow("index.lock");
    const payload = await svc.workshop(snapshot("[aldea]\n"), "aldea", false);
    expect(payload?.pulls).toEqual({ status: "unavailable", reason: "git: index.lock exists" });
    expect(asked).toEqual([]);
  });

  test("a failing issue list leaves the other sources listed, with its own reason", async () => {
    const payload = await service({
      workspace: workspace(),
      listIssues: async () => {
        throw new Error("gh: not logged in");
      },
    }).workshop(snapshot('[yunque]\nrepo = "me/yunque"\n'), "yunque", false);
    expect(payload?.tickets.items.map((t) => t.source)).toEqual(["artifacts"]);
    expect(payload?.tickets.unavailable).toEqual([{ source: "github", reason: "gh: not logged in" }]);
  });

  test("plates count the deduced repo's issues", async () => {
    const root = workspace();
    gitRepo(join(root, "repos", "aldea"), "https://github.com/me/aldea.git");
    const { asked: _, ...gh } = listers();
    const plates = await service({ workspace: root, ...gh }).plates(snapshot("[aldea]\n"));
    expect(plates.aldea).toMatchObject({ board: [false] });
  });

  describe("a worktree of the wrapper", () => {
    const git = (dir: string, ...args: string[]) =>
      Bun.spawnSync(["git", "-C", dir, "-c", "user.email=t@t", "-c", "user.name=t", ...args]);

    /** The worktree is a sibling folder of the wrapper, as Orca lays them out. */
    function wrapperWithWorktree() {
      const root = workspace();
      gitRepo(root, "git@github.com:me/wrapper.git");
      git(root, "commit", "--allow-empty", "-q", "-m", "init");
      const folder = join(mkdtempSync(join(tmpdir(), "aldea-orca-")), "estudio-legal");
      cleanup.push(() => rmSync(join(folder, ".."), { recursive: true, force: true }));
      git(root, "worktree", "add", "-q", "-b", "estudio-legal", folder);
      mkdirSync(join(root, ".yun", "artifacts", "estudio-legal", "v1"), { recursive: true });
      writeFileSync(
        join(root, ".yun", "artifacts", "estudio-legal", "v1", "01-brief.md"),
        "# 01 — Brief\n\n**Blocked by:** None\n\n**Status:** open\n",
      );
      return { root, folder: realpathSync(folder) };
    }
    const session = (project: string): BoardSession[] => [{ id: "o1", project, lastEventTs: "2026-12-14T10:00:00.000Z" }];

    test("gets no deduced GitHub source, and its artifacts are found under its folder name", async () => {
      const { root, folder } = wrapperWithWorktree();
      const { asked, ...gh } = listers();
      const payload = await service({ workspace: root, ...gh }).workshop(snapshot("", session(folder)), folder, false);
      expect(asked).toEqual([]);
      expect(payload?.name).toBe("estudio-legal");
      expect(payload?.repo).toBeUndefined();
      expect(payload?.pulls).toEqual({ status: "none" });
      expect(payload?.tickets.unavailable).toEqual([]);
      expect(payload?.tickets.items.map((t) => [t.id, t.source])).toEqual([["v1/01", "artifacts"]]);
    });

    test("keeps the sheet's repo when it declares one", async () => {
      const { root, folder } = wrapperWithWorktree();
      const { asked, ...gh } = listers();
      await service({ workspace: root, ...gh }).workshop(
        snapshot('[estudio-legal]\nrepo = "me/estudio"\n', session(folder)),
        "estudio-legal",
        false,
      );
      expect(asked.sort()).toEqual(["issues me/estudio", "pulls me/estudio"]);
    });

    test("a labelled session keeps the deduced GitHub, even with its path on a worktree of the wrapper", async () => {
      const { root, folder } = wrapperWithWorktree();
      const { asked, ...gh } = listers();
      const labelled: BoardSession[] = [{ id: "l1", project: "estudio", lastEventTs: "2026-12-14T10:00:00.000Z" }];
      await service({ workspace: root, ...gh }).workshop(
        snapshot(`[estudio]\npath = "${folder}"\n`, labelled),
        "estudio",
        false,
      );
      expect(asked.sort()).toEqual(["issues me/wrapper", "pulls me/wrapper"]);
    });

    test("a separate clone sharing the wrapper's origin keeps its deduced GitHub", async () => {
      const { root } = wrapperWithWorktree();
      const clone = join(root, "repos", "yunque-copy");
      Bun.spawnSync(["git", "clone", "-q", root, clone]);
      git(clone, "remote", "set-url", "origin", "git@github.com:me/wrapper.git");
      const { asked, ...gh } = listers();
      const path = realpathSync(clone);
      await service({ workspace: root, ...gh }).workshop(snapshot("", session(path)), path, false);
      expect(asked.sort()).toEqual(["issues me/wrapper", "pulls me/wrapper"]);
    });

    test("the wrapper itself keeps its deduced GitHub", async () => {
      const { root } = wrapperWithWorktree();
      const { asked, ...gh } = listers();
      await service({ workspace: root, ...gh }).workshop(snapshot("[yunque]\n"), "yunque", false);
      expect(asked.sort()).toEqual(["issues me/wrapper", "pulls me/wrapper"]);
    });

    test("gets no deduced GitHub when its folder name matches a sheet key", async () => {
      const { root, folder } = wrapperWithWorktree();
      const { asked, ...gh } = listers();
      const payload = await service({ workspace: root, ...gh }).workshop(
        snapshot("[estudio-legal]\n", session(folder)),
        "estudio-legal",
        false,
      );
      expect(asked).toEqual([]);
      expect(payload?.repo).toBeUndefined();
      expect(payload?.pulls).toEqual({ status: "none" });
    });

    test("skips the session rung and resolves the convention clone's GitHub", async () => {
      const { root, folder } = wrapperWithWorktree();
      gitRepo(join(root, "repos", "estudio-legal"), "git@github.com:me/estudio.git");
      const { asked, ...gh } = listers();
      await service({ workspace: root, ...gh }).workshop(snapshot("[estudio-legal]\n", session(folder)), "estudio-legal", false);
      expect(asked.sort()).toEqual(["issues me/estudio", "pulls me/estudio"]);
    });

    test("answers no repo when the convention clone is absent too", async () => {
      const { root, folder } = wrapperWithWorktree();
      const { asked, ...gh } = listers();
      const payload = await service({ workspace: root, ...gh }).workshop(snapshot("[estudio-legal]\n", session(folder)), "estudio-legal", false);
      expect(asked).toEqual([]);
      expect(payload?.repo).toBeUndefined();
    });

    test("a real clone among the session roots wins over the wrapper's worktree", async () => {
      const { root, folder } = wrapperWithWorktree();
      const clone = join(root, "repos", "estudio-legal");
      gitRepo(clone, "git@github.com:me/estudio.git");
      const { asked, ...gh } = listers();
      const both: BoardSession[] = [...session(folder), { id: "o2", project: realpathSync(clone), lastEventTs: "2026-12-14T10:00:00.000Z" }];
      await service({ workspace: root, ...gh }).workshop(snapshot("[estudio-legal]\n", both), "estudio-legal", false);
      expect(asked.sort()).toEqual(["issues me/estudio", "pulls me/estudio"]);
    });

    test("asks the workspace's common dir once across calls, and each dir's once", async () => {
      const { root, folder } = wrapperWithWorktree();
      const spawned: string[] = [];
      const svc = service({
        workspace: root,
        origin: async () => "git@github.com:me/wrapper.git",
        commonDir: async (dir) => (spawned.push(dir), join(root, ".git")),
      });
      const snap = snapshot("", session(folder));
      await Promise.all([svc.repo(snap, folder), svc.repo(snap, folder)]);
      await svc.repo(snap, folder);
      expect(spawned.sort()).toEqual([folder, root].sort());
    });
  });

  test("a PR action goes to the deduced repo", async () => {
    const root = workspace();
    gitRepo(join(root, "repos", "aldea"), "git@github.com:me/aldea.git");
    const calls: string[] = [];
    const svc = service({
      workspace: root,
      listPulls: async () => [{ number: 7, url: "u", title: "t", isDraft: false, labels: [], statusCheckRollup: [] }],
      lockChecker: async () => true,
      pullActions: {
        addLabel: async (repo, number) => void calls.push(`${repo}#${number}`),
        merge: async () => {},
      },
    });
    expect(await svc.actOnPull(snapshot("[aldea]\n"), "aldea", 7, "fragua")).toEqual({ ok: true });
    expect(calls).toEqual(["me/aldea#7"]);
  });
});
