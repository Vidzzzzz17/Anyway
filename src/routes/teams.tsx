import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { TeamsPage, pageHead } from "@/components/website-pages";

function TeamsRoute() {
  return (
    <>
      <SiteHeader />
      <TeamsPage />
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/teams")({
  head: () => pageHead("Teams", "Explore Anyway's product direction for software teams."),
  component: TeamsRoute,
});
