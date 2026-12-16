import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/roadmap")({
  head: () => detailHead("roadmap"),
  component: () => <DetailPage slug="roadmap" />,
});
