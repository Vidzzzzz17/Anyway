import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/shortcuts")({
  head: () => detailHead("shortcuts"),
  component: () => <DetailPage slug="shortcuts" />,
});
