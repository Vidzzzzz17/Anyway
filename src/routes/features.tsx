import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { pageHead } from "@/components/website-pages";

import { LibraryIndex } from "@/components/site-library";

function FeaturesRoute() {
  return (
    <>
      <SiteHeader />
      <main className="website-page">
        <LibraryIndex />
      </main>
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/features")({
  head: () =>
    pageHead(
      "Features",
      "Explore Anyway’s features, guides, release notes, and build compatibility.",
    ),
  component: FeaturesRoute,
});
