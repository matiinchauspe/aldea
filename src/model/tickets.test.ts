import { describe, expect, test } from "bun:test";
import { nextTakeable, openTickets, parseArtifacts, type ArtifactFile } from "./tickets";

const ticket = (
  feature: string,
  kind: "decision" | "implementation",
  file: string,
  status: string,
  blocked: string,
  title = "A thing",
) =>
  ({
    feature,
    kind,
    file,
    text: `# ${file.slice(0, 2)} — ${title}\n\n**What to build:** x\n\n**Blocked by:** ${blocked}\n\n**Status:** ${status}\n`,
  }) satisfies ArtifactFile;

const files: ArtifactFile[] = [
  { feature: "v1", kind: "map", file: "map.md", text: "# Map" },
  { feature: "v1", kind: "implementation", file: "spec.md", text: "# Spec" },
  ticket("v1", "decision", "01-first.md", "resolved", "None — can start immediately", "First"),
  ticket("v1", "decision", "02-second.md", "open", "01", "Second"),
  ticket("v1", "decision", "03-third.md", "open", "02", "Third"),
  ticket("v1", "implementation", "01-build.md", "open", "None", "Build it"),
  ticket("plain", "implementation", "01-solo.md", "open", "None", "Solo"),
];

describe("artifact tickets", () => {
  const { tickets, charted } = parseArtifacts(files);

  test("spec and map files are not tickets, and the map marks its feature charted", () => {
    expect(tickets).toHaveLength(5);
    expect([...charted]).toEqual(["v1"]);
  });

  test("lists the open ticket files of both namespaces", () => {
    expect(openTickets(tickets).map((t) => [t.id, t.title])).toEqual([
      ["plain/01", "Solo"],
      ["v1/D02", "Second"],
      ["v1/D03", "Third"],
      ["v1/01", "Build it"],
    ]);
  });

  test("the next takeable decision is the first open one whose blockers are done", () => {
    expect(nextTakeable(tickets, charted)).toEqual({ feature: "v1", number: "02", title: "Second" });
  });

  test("a blocker in the other namespace does not count, and none is takeable while the chain is open", () => {
    const blocked = parseArtifacts([
      { feature: "v1", kind: "map", file: "map.md", text: "" },
      ticket("v1", "decision", "02-b.md", "open", "01"),
      ticket("v1", "implementation", "01-a.md", "resolved", "None"),
    ]);
    expect(nextTakeable(blocked.tickets, blocked.charted)).toBeUndefined();
  });

  test("an effort with no map has no next ticket", () => {
    const uncharted = parseArtifacts([ticket("v1", "decision", "01-a.md", "open", "None")]);
    expect(nextTakeable(uncharted.tickets, uncharted.charted)).toBeUndefined();
  });

  test("a ticket is AFK when no human is in its loop: research, a task stamped AFK, or an implementation ticket", () => {
    const typed = (kind: "decision" | "implementation", file: string, type?: string) =>
      ({ feature: "v1", kind, file, text: `# ${file.slice(0, 2)} — T\n\n${type ? `**Type:** ${type}\n\n` : ""}**Status:** open\n` }) satisfies ArtifactFile;
    const { tickets } = parseArtifacts([
      typed("decision", "01-a.md", "research"),
      typed("decision", "02-a.md", "task (AFK)"),
      typed("decision", "03-a.md", "task (HITL)"),
      typed("decision", "04-a.md", "grilling"),
      typed("decision", "05-a.md", "prototype"),
      typed("decision", "06-a.md"),
      typed("implementation", "01-a.md"),
    ]);
    expect(openTickets(tickets).map((t) => [t.id, t.afk])).toEqual([
      ["v1/D01", true],
      ["v1/D02", true],
      ["v1/D03", false],
      ["v1/D04", false],
      ["v1/D05", false],
      ["v1/D06", false],
      ["v1/01", true],
    ]);
  });
});
