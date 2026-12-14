import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/known-issues")({
  head: () => detailHead("known-issues"),
  component: () => <DetailPage slug="known-issues" />,
});
