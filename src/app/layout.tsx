import type { Metadata, Viewport } from "next";
import { Archivo } from "next/font/google";
import "./globals.css";

// Archivo variable con eje de ancho: normal para la interfaz, expandido para números (teléfonos, precios).
const archivo = Archivo({
  subsets: ["latin"],
  axes: ["wdth"],
  variable: "--font-archivo",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Central de llamadas",
  description: "Reparto y registro de las llamadas que llegan desde Google Ads",
};

export const viewport: Viewport = {
  themeColor: "#141a24",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="es" className={archivo.variable}>
      <body className="min-h-dvh">{children}</body>
    </html>
  );
}
