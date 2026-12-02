import type { Metadata } from "next";
import "./learn/learning.css";
import "./admin/curriculum/admin-curriculum.css";
import "./admin/knowledge/knowledge.css";
import "./fonts.css";
import "./globals.css";
import "./design-tokens.css";
import SiteLanguageSync from "./SiteLanguageSync";

export const metadata: Metadata = {
  title: "GAME9K — Learn through Play",
  description: "A curated educational game universe: PLAY, LEARN, LOYALTY, LAUNCHPAD and STUDIO."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="vi">
      <body><SiteLanguageSync />{children}</body>
    </html>
  );
}
