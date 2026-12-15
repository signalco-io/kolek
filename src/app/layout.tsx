import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import { description, product, publicMetadata, site } from "../lib/public-site";
import "./base.css";

export const metadata: Metadata = {
  metadataBase: site,
  ...publicMetadata("/", "Kolek · Software inventory for AI agents", description),
  title: { default: "Kolek · Software inventory for AI agents", template: "%s · Kolek" },
  other: { "is-agentic-site-type": "app" },
  icons: { icon: "/brand/mark.svg", apple: "/brand/touch.png" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.className} suppressHydrationWarning>
      <head>
        <script>{`try{const theme=localStorage.getItem('kolek.appearance');if(theme==='light'||theme==='dark')document.documentElement.dataset.theme=theme}catch{}`}</script>
      </head>
      <body>
        <script type="application/ld+json">
          {JSON.stringify(product).replace(/</g, "\\u003c")}
        </script>
        {children}
      </body>
    </html>
  );
}
