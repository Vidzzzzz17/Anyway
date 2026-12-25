import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { DownloadGuide } from "@/components/site-sections";
import { pageHead } from "@/components/website-pages";

function DownloadRoute() {
  return (
    <>
      <SiteHeader />
      <main className="website-page">
        <DownloadGuide page />
      </main>
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/download")({
  head: () =>
    pageHead(
      "Install Anyway on Windows",
      "Download the unsigned Anyway Windows x64 desktop preview or install the browser workspace from Microsoft Edge.",
    ),
  component: DownloadRoute,
});
