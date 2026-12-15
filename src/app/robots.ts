import type { MetadataRoute } from "next";
import { site } from "../lib/public-site";
export const dynamic = "force-static";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: ["/api/cloud/", "/*?*project=", "/*?*app=", "/*?*entry="],
    },
    sitemap: new URL("/sitemap.xml", site).href,
  };
}
