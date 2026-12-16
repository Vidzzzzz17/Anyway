import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/troubleshooting")({
  head: () => detailHead("troubleshooting"),
  component: () => <DetailPage slug="troubleshooting" />,
});
