import type { Metadata } from "next";
import { Be_Vietnam_Pro, Bricolage_Grotesque, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { RouteProgressBar } from "@/components/motion/route-progress-bar";
import { ServiceWorkerRegistrar } from "@/components/pwa/sw-registrar";
import { APP_URL_DEFAULT } from "@/lib/constants";
import { t } from "@/lib/i18n";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  weight: ["400", "500", "600", "700"],
  subsets: ["vietnamese", "latin"],
  variable: "--font-sans",
  display: "swap",
});

// Display face for H1/H2 + wordmark only; Vietnamese stacked diacritics verified.
const bricolageGrotesque = Bricolage_Grotesque({
  weight: ["500", "600", "700"],
  subsets: ["vietnamese", "latin"],
  variable: "--font-display",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  weight: ["400", "500", "600"],
  subsets: ["vietnamese", "latin"],
  variable: "--font-mono",
  display: "swap",
});

function resolveMetadataBase(): URL {
  const candidates = [process.env.NEXT_PUBLIC_APP_URL, process.env.APP_URL, APP_URL_DEFAULT];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (!trimmed) {
      continue;
    }
    try {
      return new URL(trimmed);
    } catch {
      continue;
    }
  }
  return new URL(APP_URL_DEFAULT);
}

const defaultTitle = `${t("common.brand")} — ${t("common.tagline")}`;
const defaultDescription = t("common.tagline");

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  manifest: "/manifest.webmanifest",
  title: {
    default: defaultTitle,
    template: `%s | ${t("common.brand")}`,
  },
  description: defaultDescription,
  openGraph: {
    title: defaultTitle,
    description: defaultDescription,
    siteName: t("common.brand"),
    locale: "vi_VN",
    type: "website",
    url: "/",
  },
  twitter: {
    card: "summary_large_image",
    title: defaultTitle,
    description: defaultDescription,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="vi"
      className={`${beVietnamPro.variable} ${bricolageGrotesque.variable} ${jetBrainsMono.variable}`}
    >
      <body className="min-h-dvh bg-[var(--bg-canvas)] font-sans text-[var(--text-primary)] antialiased">
        <RouteProgressBar />
        {children}
        <ServiceWorkerRegistrar />
        <Toaster
          position="top-right"
          toastOptions={{
            classNames: {
              toast:
                "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-raised)]",
              description: "text-[var(--text-secondary)]",
            },
          }}
        />
      </body>
    </html>
  );
}
