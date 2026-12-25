import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, DM_Sans, Onest } from "next/font/google";
import Script from "next/script";
import "./globals.css";

// Fonts are wired into Tailwind in app/globals.css (@theme → --font-sans / --font-display).
// DM Sans has every Latin letter we need, ə included; Bricolage lacks only ə and takes it from DM Sans. Onest is there for Cyrillic.
const body = DM_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-dm", display: "swap" });
const display = Bricolage_Grotesque({ subsets: ["latin", "latin-ext"], variable: "--font-brico", display: "swap" });
const cyrillic = Onest({ subsets: ["cyrillic"], variable: "--font-onest", display: "swap", preload: false });

export const metadata: Metadata = {
  title: "Tasker",
  description: "Tasker — task assignment, voice reminders, and team planning.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon-192.png", apple: "/icon-192.png" },
  appleWebApp: { capable: true, title: "Tasker" },
};

// cover: without it a phone reports no room for the clock and the camera (env(safe-area-inset-*) stays 0)
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${body.variable} ${display.variable} ${cyrillic.variable}`} suppressHydrationWarning>
      <body className="font-sans antialiased">
        <Script
          id="jarwis-theme-init"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var d=localStorage.getItem('jarwis_theme')==='dark'&&(sessionStorage.getItem('leyla_token')||localStorage.getItem('leyla_token'))&&location.hash.indexOf('#invite=')!==0;document.documentElement.dataset.theme=d?'dark':'light';}catch(e){}})();`,
          }}
        />
        {children}
      </body>
    </html>
  );
}
