import { describe, expect, test } from "bun:test";
import type { Board } from "./board";
import { lastActivity, parseBaton, routeBatons, toEffort } from "./notebook";
import { parseSheet } from "./sheet";

const withHeader = `# Handoff: the aldea de agentes. The design is closed

Written 2026-12-14, evening.

Project: yunque. The effort's code will live in \`repos/aldea\`.

## World-state

Something.

## Live delta: the marching order

**1. Write the spec** with \`yun-write-spec\`. He agreed this is next.

2. Then slice it.
`;

const older = `# Handoff — Tenaza v0.3.0 released

## Next steps

- Cut the release.
`;

const workshops = [
  { project: "yunque", name: "yunque" },
  { project: "tenaza", name: "tenaza" },
  { project: "fragua", name: "fragua" },
  { project: "fragua-web", name: "fragua-web" },
];

describe("parseBaton", () => {
  test("reads the title, the Project line and the first item of the marching order", () => {
    const baton = parseBaton("handoff-aldea-agentes.md", withHeader, 10);
    expect(baton).toMatchObject({
      title: "the aldea de agentes. The design is closed",
      project: "yunque",
      firstStep: "Write the spec with yun-write-spec. He agreed this is next.",
      mtimeMs: 10,
    });
  });

  test("an older baton has no project and no marching order", () => {
    const baton = parseBaton("handoff-tenaza.md", older, 5);
    expect(baton.title).toBe("Tenaza v0.3.0 released");
    expect(baton.project).toBeUndefined();
    expect(baton.firstStep).toBeUndefined();
  });

  test("a baton with no heading is titled by its file", () => {
    expect(parseBaton("handoff-crisol.md", "text", 1).title).toBe("crisol");
  });

  test("a long first step is cut", () => {
    const baton = parseBaton("handoff-x.md", `## Marching order\n- ${"word ".repeat(80)}`, 1);
    expect(baton.firstStep!.length).toBeLessThanOrEqual(220);
    expect(baton.firstStep!.endsWith("…")).toBe(true);
  });
});

describe("routeBatons", () => {
  const batons = [
    parseBaton("handoff-aldea-agentes.md", withHeader, 30),
    parseBaton("handoff-tenaza-glance.md", older, 20),
    parseBaton("handoff-fragua-web.md", older, 25),
    parseBaton("handoff-memory-wiki.md", older, 10),
    parseBaton("handoff-fragua-install.md", older, 15),
  ];
  const routed = routeBatons(batons, workshops);

  test("a Project line names the owner, whatever the file is called", () => {
    expect(routed.byProject.get("yunque")?.map((b) => b.file)).toEqual(["handoff-aldea-agentes.md"]);
  });

  test("an older baton maps by its file name prefix, the longest workshop name winning", () => {
    expect(routed.byProject.get("tenaza")?.map((b) => b.file)).toEqual(["handoff-tenaza-glance.md"]);
    expect(routed.byProject.get("fragua-web")?.map((b) => b.file)).toEqual(["handoff-fragua-web.md"]);
    expect(routed.byProject.get("fragua")?.map((b) => b.file)).toEqual(["handoff-fragua-install.md"]);
  });

  test("a baton nobody owns goes to the Outskirts", () => {
    expect(routed.outskirts.map((b) => b.file)).toEqual(["handoff-memory-wiki.md"]);
  });

  test("a Project line naming an unknown project is not rescued by the file name", () => {
    const lone = parseBaton("handoff-tenaza-x.md", "# T\n\nProject: elsewhere\n", 1);
    const result = routeBatons([lone], workshops);
    expect(result.outskirts).toHaveLength(1);
    expect(result.byProject.size).toBe(0);
  });

  test("efforts come newest first", () => {
    const owned = routeBatons(
      [parseBaton("handoff-tenaza.md", older, 1), parseBaton("handoff-tenaza-glance.md", older, 9)],
      workshops,
    );
    expect(
      owned.byProject
        .get("tenaza")
        ?.map(toEffort)
        .map((e) => e.file),
    ).toEqual(["handoff-tenaza-glance.md", "handoff-tenaza.md"]);
  });
});

describe("lastActivity", () => {
  const board: Board = {
    sessions: [
      { id: "a", project: "yunque", ticket: "01", lastEventTs: "2026-12-14T10:00:00.000Z" },
      {
        id: "b",
        project: "yunque",
        ticket: "02",
        lastEventTs: "2026-12-14T12:00:00.000Z",
        endedAt: "2026-12-14T12:00:00.000Z",
      },
      { id: "c", project: "/work/yunque", lastEventTs: "2026-12-14T09:00:00.000Z" },
      { id: "d", project: "tenaza", lastEventTs: "2026-12-14T13:00:00.000Z" },
    ],
  };
  const parsed = parseSheet('[yunque]\nrepo = "me/yunque"\n');
  const sheet = parsed.ok ? parsed.sheet : new Map();

  test("is the project's latest event, ended sessions included", () => {
    expect(lastActivity(board, sheet, "yunque")).toEqual({ ts: "2026-12-14T12:00:00.000Z", ticket: "02" });
  });

  test("is absent for a project with no events", () => {
    expect(lastActivity(board, sheet, "fragua")).toBeUndefined();
  });
});
