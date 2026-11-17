import type { Metadata } from "next";
import "./globals.css";
import { themeInitScript } from "./lib/theme";
import { AppShell } from "./components/app-shell";

export const metadata: Metadata = {
  title: "Gym Manager | Nadzorna ploča",
  description: "Administracijsko sučelje za upravljanje teretanom, klijentima i treninzima.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="hr" className="h-full antialiased" suppressHydrationWarning>
      <head><script dangerouslySetInnerHTML={{ __html: themeInitScript }} /></head>
      <body className="min-h-full"><AppShell>{children}</AppShell></body>
    </html>
  );
}
