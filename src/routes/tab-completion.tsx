import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/tab-completion")({
  head: () => detailHead("tab-completion"),
  component: () => <DetailPage slug="tab-completion" />,
});
