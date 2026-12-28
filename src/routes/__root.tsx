import { createRootRoute, HeadContent, Scripts, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { App } from "../ui/App.tsx";
import css from "../styles.css?url";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "kunkakunka" },
      { name: "description", content: "Voice notes, transcribed on your own device. Notas de voz que se transcriben en tu dispositivo." },
      { name: "theme-color", content: "#ffd21f" },
      { name: "apple-mobile-web-app-title", content: "kunkakunka" },
    ],
    links: [
      { rel: "stylesheet", href: css },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
    ],
  }),
  shellComponent: Document,
  component: Root,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><HeadContent /></head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

// Everything depends on this browser (its notes, its language): the prerendered page is just the frame
function Root() { return useHydrated() ? <App /> : null; }
