import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { FeaturesPage, pageHead } from "@/components/website-pages";

function FeaturesRoute() {
  return (
    <>
      <SiteHeader />
      <FeaturesPage />
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/features")({
  head: () => pageHead("Features", "See what Anyway's browser workspace can do today."),
  component: FeaturesRoute,
});
