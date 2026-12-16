import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/offline")({
  head: () => detailHead("offline"),
  component: () => <DetailPage slug="offline" />,
});
