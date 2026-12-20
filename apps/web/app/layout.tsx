import type { Metadata } from "next";
import { Bricolage_Grotesque, DM_Sans } from "next/font/google";
import Script from "next/script";
import "./globals.css";

// Fonts are wired into Tailwind in app/globals.css (@theme → --font-sans / --font-display).
const body = DM_Sans({ subsets: ["latin"], variable: "--font-dm", display: "swap" });
const display = Bricolage_Grotesque({ subsets: ["latin"], variable: "--font-brico", display: "swap" });

export const metadata: Metadata = {
  title: "JARWIS — Structured AI",
  description: "JARWIS — Structured AI task assignment, voice reminders, and team planning.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable}`} suppressHydrationWarning>
      <head>
        <link
          rel="stylesheet"
          href="https://cdn.jsdelivr.net/npm/@chatscope/chat-ui-kit-styles@1.4.0/dist/default/styles.min.css"
        />
      </head>
      <body className="font-sans antialiased">
        <Script
          id="jarwis-theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var t=localStorage.getItem('jarwis_theme');if(t!=='dark'&&t!=='light'){t=window.matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';}document.documentElement.dataset.theme=t;}catch(e){}})();`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
