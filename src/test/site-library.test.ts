import { describe, expect, it } from "vitest";
import { sitePages } from "@/lib/site-library";
import { routeTree } from "@/routeTree.gen";

describe("the public guide library", () => {
  it("has 22 unique pages with a page route and authored copy on each", () => {
    const pages = new Set(sitePages.map((page) => page.slug));
    expect(pages.size).toBe(22);
    for (const page of sitePages) {
      expect(
        Object.values(routeTree.children ?? {}).some(
          (route) => route.options.path === "/" + page.slug,
        ),
      ).toBe(true);
      expect(page.body).toHaveLength(3);
    }
  });
  it("only recommends other pages in the library", () => {
    const pages = new Set<string>(sitePages.map((page) => page.slug));
    for (const page of sitePages) {
      expect(new Set(page.related).size).toBe(page.related.length);
      for (const slug of page.related) {
        expect(slug).not.toEqual(page.slug);
        expect(pages.has(slug)).toBe(true);
      }
    }
  });
});
