import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/testing-debugging")({
  head: () => detailHead("testing-debugging"),
  component: () => <DetailPage slug="testing-debugging" />,
});
