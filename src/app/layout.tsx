import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Loteamento Vale do Andeiro · Azeitão — Modelo 3D",
  description: "Modelo 3D do Loteamento Vale do Andeiro. O acesso é reservado a endereços autorizados.",
  robots: { index: false, follow: false },
  icons: { icon: "/favicon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-PT">
      <head>
        <meta property="og:title" content="Loteamento Vale do Andeiro · Azeitão — Modelo 3D" />
        <meta property="og:image" content="/og.jpg" />
        <meta property="og:image:type" content="image/jpeg" />
        <meta property="og:image:width" content="1200" />
        <meta property="og:image:height" content="630" />
        <meta name="twitter:card" content="summary_large_image" />
      </head>
      <body>{children}</body>
    </html>
  );
}
