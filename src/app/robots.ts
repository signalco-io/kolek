import type { MetadataRoute } from "next";
import { siteOrigin } from "../lib/site";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/authorize/", "/api/cloud/", "/*?*project=", "/*?*app=", "/*?*entry="],
    },
    sitemap: `${siteOrigin}/sitemap.xml`,
  };
}
