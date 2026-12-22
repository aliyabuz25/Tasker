import type { Metadata } from "next";
import { Onest } from "next/font/google";
import Script from "next/script";
import "./globals.css";

// Fonts are wired into Tailwind in app/globals.css (@theme → --font-sans / --font-display).
// One family for all six languages: it has ə (Azerbaijani) and Cyrillic, which most display faces lack.
const body = Onest({ subsets: ["latin", "latin-ext", "cyrillic"], variable: "--font-onest", display: "swap" });

export const metadata: Metadata = {
  title: "Tasker",
  description: "Tasker — task assignment, voice reminders, and team planning.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={body.variable} suppressHydrationWarning>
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
            __html: `(function(){try{var d=localStorage.getItem('jarwis_theme')==='dark'&&localStorage.getItem('leyla_token')&&location.hash.indexOf('#invite=')!==0;document.documentElement.dataset.theme=d?'dark':'light';}catch(e){}})();`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
