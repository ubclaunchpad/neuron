import "@/styles/globals.css";
import type { Metadata, Viewport } from "next";
import { Montserrat, Inter } from "next/font/google";

import { ModalProvider } from "@/components/modal-wrapper";
import HydrationGate from "@/components/utils/hydration-gate";
import { Toaster } from "@/components/utils/toaster";
import { AuthProvider } from "@/providers/auth-provider";
import { TimeZoneProvider } from "@/providers/time-zone-provider";
import { TRPCReactProvider } from "@/trpc/client";
import { NuqsAdapter } from "nuqs/adapters/next/app";

const fontBody = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const fontDisplay = Montserrat({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-montserrat",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Neuron",
  description: "Manage classes, schedules, volunteers, and coverage in Neuron.",
  icons: [{ rel: "icon", url: "/favicon.ico" }],
};

export const viewport: Viewport = {
  colorScheme: "light",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${fontBody.variable} ${fontDisplay.variable} scroll-smooth`}
    >
      <body>
        <Toaster />
        <HydrationGate />
        <NuqsAdapter>
          <TRPCReactProvider>
            <AuthProvider>
              <TimeZoneProvider>
                <ModalProvider>{children}</ModalProvider>
              </TimeZoneProvider>
            </AuthProvider>
          </TRPCReactProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
