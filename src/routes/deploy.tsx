import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/deploy")({
  head: () => detailHead("deploy"),
  component: () => <DetailPage slug="deploy" />,
});
