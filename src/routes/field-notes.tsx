import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/field-notes")({
  head: () => detailHead("field-notes"),
  component: () => <DetailPage slug="field-notes" />,
});
