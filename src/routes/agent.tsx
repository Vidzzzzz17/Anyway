import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/agent")({
  head: () => detailHead("agent"),
  component: () => <DetailPage slug="agent" />,
});
