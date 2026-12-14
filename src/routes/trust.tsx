import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/trust")({
  head: () => detailHead("trust"),
  component: () => <DetailPage slug="trust" />,
});
