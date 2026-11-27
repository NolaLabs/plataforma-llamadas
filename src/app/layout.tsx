import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Central de llamadas",
  description: "Enrutamiento de llamadas de Google Ads a comerciales",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es">
      <body className="antialiased">{children}</body>
    </html>
  );
}
