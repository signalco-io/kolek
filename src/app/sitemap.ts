import type { MetadataRoute } from "next";
import { publicPages, site } from "../lib/public-site";
export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return publicPages.map((path) => ({ url: new URL(path, site).href }));
}
