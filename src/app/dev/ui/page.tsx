import { notFound } from "next/navigation";
import { CatalogueClient } from "./catalogue-client";

export default function UICataloguePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <CatalogueClient />;
}
