import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Faq } from "@/components/site-sections";
import { PageIntro, pageHead } from "@/components/website-pages";

function FaqRoute() {
  return (
    <>
      <SiteHeader />
      <main className="website-page">
        <PageIntro
          label="Help"
          title="Questions, answered"
          text="How Anyway's early-access workspace works today."
        />
        <Faq />
      </main>
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/faq")({
  head: () =>
    pageHead("FAQ", "Answers about Anyway's browser workspace and early-access release."),
  component: FaqRoute,
});
