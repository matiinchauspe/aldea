import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { t } from "../../i18n";
import { RepoLink } from "./WorkshopPanel";

describe("a workshop's repo link", () => {
  test("a resolved GitHub repo links to it in a new tab", () => {
    const html = renderToStaticMarkup(<RepoLink sources={{ github: "rubber-ducky/aldea" }} lang="en" />);
    expect(html).toContain('href="https://github.com/rubber-ducky/aldea"');
    expect(html).toContain('target="_blank"');
    expect(html).toContain('rel="noreferrer"');
    expect(html).toContain(t("en", "repoOnGithub"));
  });

  test("no resolved GitHub repo renders no link", () => {
    expect(renderToStaticMarkup(<RepoLink sources={{ artifacts: "aldea", linear: "ALD" }} lang="en" />)).toBe("");
    expect(renderToStaticMarkup(<RepoLink sources={undefined} lang="en" />)).toBe("");
  });

  test("its label exists in both languages and stays apart from a pull request's", () => {
    expect(t("en", "repoOnGithub")).toBe("Repo on GitHub");
    expect(t("es", "repoOnGithub")).toBe("Repo en GitHub");
    expect(t("en", "repoOnGithub")).not.toBe(t("en", "openInGithub"));
  });
});
