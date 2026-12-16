"use client";

import { useState } from "react";
import { ArrowLeftRight } from "lucide-react";
import { Button } from "@/components/ui/button";

export function BodyFontToggle({
  initialFont,
}: {
  initialFont: "inter" | "roboto";
}) {
  const [font, setFont] = useState(initialFont);
  const nextFont = font === "inter" ? "roboto" : "inter";

  function toggleFont() {
    setFont(nextFont);
    document.documentElement.dataset.uiFont = nextFont;
    // Match the server-rendered font on reload, avoiding a preference flash.
    document.cookie = `neuron-body-font=${nextFont}; Path=/; Max-Age=31536000; SameSite=Lax`;
  }

  return (
    <div data-slot="body-font-toggle" className="fixed right-4 bottom-20 z-60">
      <Button
        variant="outline"
        size="sm"
        aria-label={`Body font: ${font === "inter" ? "Inter" : "Roboto"}. Switch to ${nextFont === "inter" ? "Inter" : "Roboto"}`}
        aria-pressed={font === "roboto"}
        onClick={toggleFont}
      >
        <ArrowLeftRight aria-hidden="true" />
        Font: {font === "inter" ? "Inter" : "Roboto"}
      </Button>
    </div>
  );
}
