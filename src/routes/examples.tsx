import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/examples")({
  head: () => detailHead("examples"),
  component: () => <DetailPage slug="examples" />,
});
