import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Inter } from "next/font/google";
import { Toaster } from "@/components/ui/toaster";
import { Header } from "@/components/Header";
import { BackgroundEffects } from "@/components/BackgroundEffects";
import { AUTH_ENABLED } from "@/lib/features";
import { SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], display: "swap", variable: "--font-inter" });

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} – ${SITE_TAGLINE}`, template: `%s | ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  alternates: { canonical: "/" },
  openGraph: {
    type: "website",
    siteName: SITE_NAME,
    url: SITE_URL,
    title: `${SITE_NAME} – ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "MockupVid turns any website into device mockups" }],
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} – ${SITE_TAGLINE}`,
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
  icons: { icon: "/favicon.ico" },
};

export const viewport: Viewport = { themeColor: "#0b1120" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable}`}>
      <body className="min-h-screen relative overflow-x-hidden font-sans antialiased">
        <BackgroundEffects />
        <Header />
        <main className="relative z-10 container mx-auto px-4 py-8">{children}</main>
        <footer className="relative z-10 py-8 text-center text-sm text-muted-foreground border-t border-border/50">
          <nav className="flex justify-center gap-6 mb-3" aria-label="Footer">
            <Link href="/" className="hover:text-foreground">Mockup generator</Link>
            <Link href="/pricing" className="hover:text-foreground">Pricing</Link>
            {AUTH_ENABLED && <Link href="/account" className="hover:text-foreground">Account</Link>}
          </nav>
          <p>© {new Date().getFullYear()} MockupVid. Generate beautiful website device mockups.</p>
        </footer>
        <Toaster />
      </body>
    </html>
  );
}
