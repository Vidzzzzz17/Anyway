import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { DocsPage, pageHead } from "@/components/website-pages";

function DocsRoute() {
  return (
    <>
      <SiteHeader />
      <DocsPage />
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/docs")({
  head: () => pageHead("Getting started", "Learn how to open, edit and review files in Anyway."),
  component: DocsRoute,
});
