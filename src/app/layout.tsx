import { GeistSans } from "geist/font/sans";
import type { Metadata } from "next";
import "./base.css";

export const metadata: Metadata = {
  title: { default: "Kolek · Projects", template: "%s · Kolek" },
  description:
    "Keep your apps, stack and project knowledge together. Open-source software inventory for people and AI agents.",
  icons: { icon: "/brand/mark.svg", apple: "/brand/touch.png" },
};
export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={GeistSans.className} suppressHydrationWarning>
      <head>
        <script>{`try{const theme=localStorage.getItem('kolek.appearance');if(theme==='light'||theme==='dark')document.documentElement.dataset.theme=theme}catch{}`}</script>
      </head>
      <body>{children}</body>
    </html>
  );
}
