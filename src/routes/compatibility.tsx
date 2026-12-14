import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/compatibility")({
  head: () => detailHead("compatibility"),
  component: () => <DetailPage slug="compatibility" />,
});
