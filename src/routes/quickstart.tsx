import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/quickstart")({
  head: () => detailHead("quickstart"),
  component: () => <DetailPage slug="quickstart" />,
});
