import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/about")({
  head: () => detailHead("about"),
  component: () => <DetailPage slug="about" />,
});
