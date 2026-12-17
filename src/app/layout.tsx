import type { Metadata } from "next";
import { Be_Vietnam_Pro, JetBrains_Mono } from "next/font/google";
import { Toaster } from "sonner";
import { t } from "@/lib/i18n";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  weight: ["400", "500", "600", "700"],
  subsets: ["vietnamese", "latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetBrainsMono = JetBrains_Mono({
  weight: ["400", "500", "600"],
  subsets: ["vietnamese", "latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://vnitjobs.me"),
  manifest: "/manifest.webmanifest",
  title: {
    default: `${t("common.brand")} — ${t("common.tagline")}`,
    template: `%s | ${t("common.brand")}`,
  },
  description: t("common.tagline"),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={`${beVietnamPro.variable} ${jetBrainsMono.variable}`}>
      <body className="min-h-dvh bg-[var(--bg-canvas)] font-sans text-[var(--text-primary)] antialiased">
        {children}
        <Toaster
          position="top-right"
          toastOptions={{
            classNames: {
              toast:
                "border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-sm",
              description: "text-[var(--text-secondary)]",
            },
          }}
        />
      </body>
    </html>
  );
}
