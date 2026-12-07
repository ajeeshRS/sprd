import type { Metadata, Viewport } from "next";
import { Geist_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { Toaster } from "sonner";
import { Providers } from "@/components/providers";
import { SiteHeader } from "@/components/site-header";
import { BRAND, CATEGORY, SHORT } from "@/lib/brand";
import "./globals.css";

// Brand typeface: a crisp geometric grotesk (variable, 200–800). Self-hosted by next/font at build time.
const brandSans = Plus_Jakarta_Sans({
  variable: "--font-brand-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const SITE = process.env.NEXT_PUBLIC_SITE_URL ?? "https://sprd-flax.vercel.app";
const DESCRIPTION = "Trade where a price will land, on one live curve. Your max loss is set before you sign, and Pyth settles it about a minute after the close.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  openGraph: { type: "website", siteName: `${SHORT}.`, title: `${SHORT}. · ${CATEGORY}`, description: DESCRIPTION, url: "/" },
  twitter: { card: "summary_large_image", title: `${SHORT}. · ${CATEGORY}`, description: DESCRIPTION },
  title: `${SHORT}. · ${CATEGORY}`,
  description: `${BRAND}: ${CATEGORY}. Every price is one live forecast curve: trade it in one click or set your own range, see your max loss before you sign, and Pyth settles it about a minute after close.`,
};

export const viewport: Viewport = {
  themeColor: "#0a0a0a",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${brandSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      {/* Browser extensions (e.g. ColorZilla) add attributes to <body> before hydration. */}
      <body className="flex min-h-full flex-col" suppressHydrationWarning>
        <Providers>
          <SiteHeader />
          <main className="flex flex-1 flex-col">{children}</main>
        </Providers>
        <Toaster position="bottom-right" richColors theme="dark" />
      </body>
    </html>
  );
}
