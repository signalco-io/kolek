import type { Metadata } from "next";

import { hostedOrigin, siteOrigin } from "./site";
export const site = new URL(siteOrigin);

export const repo = "https://github.com/signalco-io/kolek";
export const description =
  "Kolek is an open-source software inventory for people and AI agents. Track apps, repositories, package versions and services, then plan upgrades through MCP.";
export const publicPages = ["/", "/developers/", "/brand/"];

export function publicMetadata(path: string, title: string, summary: string): Metadata {
  const url = new URL(path, site);
  const image = {
    url: new URL("/brand/mark.png", site),
    width: 512,
    height: 512,
    type: "image/png",
    alt: "Kolek · Software inventory for people and AI agents",
  };
  return {
    title,
    description: summary,
    alternates: {
      canonical: url,
      ...(publicPages.includes(path)
        ? {
            types: {
              "text/markdown": new URL(path === "/" ? "/home.md" : `${path.slice(0, -1)}.md`, site)
                .href,
            },
          }
        : {}),
    },
    openGraph: {
      title,
      description: summary,
      type: "website",
      siteName: "Kolek",
      url,
      images: [image],
    },
    twitter: { card: "summary", title, description: summary, images: [image] },
  };
}

export const product = {
  "@context": "https://schema.org",
  "@type": "SoftwareApplication",
  name: "Kolek",
  applicationCategory: "DeveloperApplication",
  operatingSystem: "Web",
  description,
  keywords: ["Software inventory", "Model Context Protocol", "Dependency management"],
  url: site.href,
  image: new URL("/brand/mark.png", site).href,
  sameAs: repo,
  ...(siteOrigin === hostedOrigin
    ? {
        author: {
          "@type": "Organization",
          name: "Signalco",
          url: "https://github.com/signalco-io",
          contactPoint: {
            "@type": "ContactPoint",
            contactType: "Kolek support",
            email: "kolek@signalco.io",
          },
        },
      }
    : {}),
  license: `${repo}/blob/main/LICENSE`,
  featureList: [
    "Project and app inventory",
    "Agent access through MCP",
    "Version-based suggestions",
  ],
};
