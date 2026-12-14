import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/models-and-privacy")({
  head: () => detailHead("models-and-privacy"),
  component: () => <DetailPage slug="models-and-privacy" />,
});
