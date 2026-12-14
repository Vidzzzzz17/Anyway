import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { LibraryIndex } from "@/components/site-library";
import { pageHead } from "@/components/website-pages";

export const Route = createFileRoute("/learn")({
  head: () => pageHead("Learn", "Explore hands-on guides for the Anyway editor."),
  component: () => (
    <>
      <SiteHeader />
      <main className="website-page">
        <LibraryIndex learn />
      </main>
      <SiteFooter />
    </>
  ),
});
