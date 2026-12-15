import type { Metadata } from "next";

// A static export has no request host. Use the same origin for all discovery files.
export const site = new URL(process.env.KOLEK_SITE_ORIGIN || "https://kolek-seven.vercel.app");
if (
  !["http:", "https:"].includes(site.protocol) ||
  site.username ||
  site.password ||
  site.href !== `${site.origin}/`
)
  throw new Error("Expected a public origin for KOLEK_SITE_ORIGIN.");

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
  license: `${repo}/blob/main/LICENSE`,
  featureList: [
    "Project and app inventory",
    "Agent access through MCP",
    "Version-based suggestions",
  ],
};
