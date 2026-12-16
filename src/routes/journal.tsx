import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/journal")({
  head: () => detailHead("journal"),
  component: () => <DetailPage slug="journal" />,
});
