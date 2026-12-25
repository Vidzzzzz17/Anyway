import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { Recommender } from "@/components/site-sections";
import { PageIntro, pageHead } from "@/components/website-pages";

function RecommendRoute() {
  return (
    <>
      <SiteHeader />
      <main className="website-page">
        <PageIntro
          label="Feature finder"
          title="Find your workflow"
          text="Share what you work on to get a short, catalog-based feature recommendation."
        />
        <Recommender />
      </main>
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/recommend")({
  head: () => pageHead("Feature finder", "Find Anyway features for your workflow."),
  component: RecommendRoute,
});
