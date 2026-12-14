import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/source-control")({
  head: () => detailHead("source-control"),
  component: () => <DetailPage slug="source-control" />,
});
