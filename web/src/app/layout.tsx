import type { Metadata } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import { ToastProvider } from "@/components/ui/Toast";
import { APP_BRAND, resolveMetadataBaseUrl } from "@/lib/app-config";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-sans",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
});

export const metadata: Metadata = {
  metadataBase: resolveMetadataBaseUrl(),
  title: `${APP_BRAND.name} · Portal Screening Kandidat HR`,
  description:
    "Platform internal tim HR untuk mengumpulkan, menyaring, memberi skor berbobot, dan berkolaborasi menilai kandidat dari Glints, JobStreet, LinkedIn, Facebook, dan Email.",
  icons: {
    icon: [
      { url: APP_BRAND.logoUrl, type: "image/svg+xml" },
      { url: APP_BRAND.logoPngUrl, sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: APP_BRAND.logoPngUrl, sizes: "512x512", type: "image/png" }],
  },
  openGraph: {
    title: "Portal Rekrutmen",
    description: "Kirim CV (PDF, DOCX, atau Foto) dengan cepat dan aman.",
    type: "website",
    locale: "id_ID",
    images: [
      {
        url: APP_BRAND.ogImageUrl,
        width: 1200,
        height: 630,
        alt: "Portal Rekrutmen",
      },
    ],
  },
  robots: { index: false, follow: false },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="id"
      className={`${inter.variable} ${plusJakarta.variable}`}
    >
      <body className="min-h-screen bg-zinc-50 text-zinc-900">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
