import "@/styles/globals.css";
import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { Montserrat, Inter, Roboto } from "next/font/google";

import { BodyFontToggle } from "@/components/body-font-toggle";
import { ModalProvider } from "@/components/modal-wrapper";
import HydrationGate from "@/components/utils/hydration-gate";
import { Toaster } from "@/components/utils/toaster";
import { AuthProvider } from "@/providers/auth-provider";
import { TRPCReactProvider } from "@/trpc/client";
import { NuqsAdapter } from "nuqs/adapters/next/app";

const fontBody = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const fontRoboto = Roboto({
  subsets: ["latin"],
  variable: "--font-roboto",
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

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const bodyFont =
    (await cookies()).get("neuron-body-font")?.value === "roboto"
      ? "roboto"
      : "inter";

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      data-ui-font={bodyFont}
      className={`${fontBody.variable} ${fontRoboto.variable} ${fontDisplay.variable} scroll-smooth`}
    >
      <body>
        <Toaster />
        <HydrationGate />
        <BodyFontToggle initialFont={bodyFont} />
        <NuqsAdapter>
          <TRPCReactProvider>
            <AuthProvider>
              <ModalProvider>{children}</ModalProvider>
            </AuthProvider>
          </TRPCReactProvider>
        </NuqsAdapter>
      </body>
    </html>
  );
}
