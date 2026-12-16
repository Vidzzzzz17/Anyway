import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/compare")({
  head: () => detailHead("compare"),
  component: () => <DetailPage slug="compare" />,
});
