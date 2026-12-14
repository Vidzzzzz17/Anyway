import { createFileRoute } from "@tanstack/react-router";
import { DetailPage, detailHead } from "@/components/site-library";
export const Route = createFileRoute("/editor")({
  head: () => detailHead("editor"),
  component: () => <DetailPage slug="editor" />,
});
