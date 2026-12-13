import type { Metadata, Viewport } from "next";
import "./globals.css";
import { Footer } from "@/components/footer";
import { LocaleProvider } from "@/components/locale-provider";
import { PwaRegister } from "@/components/pwa-register";

export const metadata: Metadata = {
  title: "Dev-News",
  applicationName: "Dev-News",
  description: "Developer news from Hacker News, Lobsters, DEV.to, GitHub Releases and RSS — with in-app reading, comments and date filters",
  icons: { icon: "/favicon.png", apple: "/icons/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "Dev-News", statusBarStyle: "default" },
  other: { "color-scheme": "light dark" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f97316" },
    { media: "(prefers-color-scheme: dark)", color: "#0c0a09" },
  ],
};

const themeScript = `
  (function() {
    var key = "devnews-theme";
    var theme;
    try { theme = localStorage.getItem(key); } catch(e) {}
    if (!theme) theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    document.documentElement.classList.toggle("dark", theme === "dark");

    // Language: ?lang= in the URL → saved choice → browser preference. Applied
    // before paint so <html lang> is right for screen readers on first load.
    var lang;
    try {
      var fromUrl = new URL(window.location.href).searchParams.get("lang");
      if (fromUrl === "en" || fromUrl === "es") lang = fromUrl;
      if (!lang) lang = localStorage.getItem("devnews-lang");
    } catch(e) {}
    if (lang !== "en" && lang !== "es") {
      lang = (navigator.language || "en").toLowerCase().indexOf("es") === 0 ? "es" : "en";
    }
    document.documentElement.lang = lang;
  })();
`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-screen antialiased flex flex-col">
        <LocaleProvider>
          <div className="flex-1">{children}</div>
          <Footer />
        </LocaleProvider>
        <PwaRegister />
      </body>
    </html>
  );
}
