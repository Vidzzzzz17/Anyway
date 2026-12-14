import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/changelog")({
  head: () => detailHead("changelog"),
  component: () => <DetailPage slug="changelog" />,
});
