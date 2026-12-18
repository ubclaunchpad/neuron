import { notFound } from "next/navigation";
import { SidebarPreview } from "./sidebar-preview";

export default function SidebarPreviewPage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <SidebarPreview />;
}
