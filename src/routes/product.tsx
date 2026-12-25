import { createFileRoute } from "@tanstack/react-router";
import { SiteFooter, SiteHeader } from "@/components/site-chrome";
import { ProductPage, pageHead } from "@/components/website-pages";

function ProductRoute() {
  return (
    <>
      <SiteHeader />
      <ProductPage />
      <SiteFooter />
    </>
  );
}

export const Route = createFileRoute("/product")({
  head: () => pageHead("Product", "Explore Anyway's review-first coding workspace."),
  component: ProductRoute,
});
