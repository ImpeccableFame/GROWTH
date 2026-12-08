import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { ThemeProvider } from "next-themes";
import { ServiceWorkerRegistration } from "@/components/service-worker-registration";
import { FormPendingStates } from "@/components/form-pending-states";
import "./globals.css";

export const metadata: Metadata = {
  title: "GROWTH — Growing intentionally",
  description: "Your personal growth management system.",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
    shortcut: "/icon.svg",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f1f5" },
    { media: "(prefers-color-scheme: dark)", color: "#17181d" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const themeCookie = (await cookies()).get("growth-theme")?.value;
  const theme = themeCookie === "light" || themeCookie === "dark" || themeCookie === "system" ? themeCookie : "system";
  return (
    <html lang="en" suppressHydrationWarning>
      <body><ThemeProvider attribute="data-theme" defaultTheme={theme} forcedTheme={theme === "system" ? undefined : theme} enableSystem><ServiceWorkerRegistration/><FormPendingStates/>{children}</ThemeProvider></body>
    </html>
  );
}
