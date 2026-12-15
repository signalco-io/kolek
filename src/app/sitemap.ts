import type { MetadataRoute } from "next";
import { publicPages } from "../lib/public-site";
import { policies, siteOrigin } from "../lib/site";

export const dynamic = "force-static";

export default function sitemap(): MetadataRoute.Sitemap {
  return [...publicPages, ...Object.values(policies).map(({ path }) => path)].map((path) => ({
    url: siteOrigin + path,
  }));
}
