import type { Metadata } from "next";
import "./globals.css";
import LanguageSwitcher from "@/components/LanguageSwitcher";

export const metadata: Metadata = {
  title: "ConduiPRO | Gestion d'auto-école",
  description: "La plateforme de gestion des auto-écoles au Québec.",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="fr" suppressHydrationWarning><body><div className="cp-global-language"><LanguageSwitcher /></div>{children}</body></html>;
}
