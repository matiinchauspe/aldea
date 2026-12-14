import { afterEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { Board } from "../model/board";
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
  return root;
}

function snapshot(sheetText: string): Snapshot {
  const parsed = parseSheet(sheetText);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const board: Board = {
    sessions: [{ id: "s1", project: "yunque", ticket: "01", lastEventTs: "2026-12-14T10:00:00.000Z" }],
  };
  const village = buildVillage(board, { sheet: parsed.sheet, slots: {}, commits: {}, outside: new Set() });
  return { village, board, sheet: parsed.sheet };
}

const service = (options: WorkshopOptions) => createWorkshopService({ ...options });

describe("workshop panel data", () => {
  test("an artifacts project reads notebook, tickets and last activity from the workspace", async () => {
    const payload = await service({ workspace: workspace() }).workshop(
      snapshot('[yunque]\ntickets = "artifacts:yunque"\n'),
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
      status: "ok",
      items: [{ id: "feat/D01", title: "The question", status: "open" }],
    });
    expect(payload?.pulls).toEqual({ status: "none" });
  });

  test("the Outskirts hold the batons no workshop owns", async () => {
    const payload = await service({ workspace: workspace() }).workshop(snapshot(""), undefined, false);
    const files = payload!.notebook.efforts.status === "ok" ? payload!.notebook.efforts.items.map((e) => e.file) : [];
    expect(files).toEqual(["handoff-stray.md"]);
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
    }).workshop(snapshot('[yunque]\ntickets = "artifacts:yunque"\nrepo = "me/yunque"\n'), "yunque", false);
    expect(payload?.pulls).toEqual({ status: "unavailable", reason: "gh: not logged in" });
    expect(payload?.tickets.status).toBe("ok");
    expect(payload?.notebook.efforts.status).toBe("ok");
  });

  test("no workspace makes batons and artifact tickets unavailable, and gh still answers", async () => {
    const payload = await service({
      listPulls: async () => [{ number: 1, url: "u", title: "t", statusCheckRollup: [] }],
    }).workshop(snapshot('[yunque]\ntickets = "artifacts:yunque"\nrepo = "me/yunque"\n'), "yunque", false);
    expect(payload?.notebook.efforts.status).toBe("unavailable");
    expect(payload?.tickets.status).toBe("unavailable");
    expect(payload?.pulls.status).toBe("ok");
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

  test("serves a baton by its listed name only", () => {
    const svc = service({ workspace: workspace() });
    expect(svc.baton("handoff-yq.md")).toContain("yunque effort");
    expect(svc.baton("../../etc/passwd")).toBeUndefined();
    expect(svc.baton("handoff-missing.md")).toBeUndefined();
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
    expect(issues).toEqual([{ id: "DZS-1", title: "Map", status: "Todo", url: "https://l/DZS-1" }]);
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
    const sheet = snapshot('[yunque]\ntickets = "linear:A"\n');
    const withKey = await service({ workspace: root, linearKey: "k", fetcher }).workshop(sheet, "yunque", false);
    expect(withKey?.tickets).toMatchObject({ status: "ok", items: [{ id: "A-1" }] });
    const without = await service({ workspace: root, fetcher }).workshop(sheet, "yunque", false);
    expect(without?.tickets).toEqual({ status: "unavailable", reason: "LINEAR_API_KEY is not set" });
    expect(without?.notebook.efforts.status).toBe("ok");
  });
});
