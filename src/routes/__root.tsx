import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, HeadContent, retainSearchParams, Scripts, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { App } from "../ui/App.tsx";
import { client } from "../lib/query.ts";
import { Splash } from "../ui/Splash.tsx";
import startup from "../../shared/startup.json";
import css from "../styles.css?url";

export const Route = createRootRoute({
  // The search of the list, kept while moving between notes
  validateSearch: (s: Record<string, unknown>): { q?: string } => (s.q === undefined || s.q === "" ? {} : { q: String(s.q) }),
  search: { middlewares: [retainSearchParams(["q"])] },
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      { title: "kunkakunka" },
      { name: "description", content: "Voice notes, transcribed on your own device." },
      { name: "apple-mobile-web-app-title", content: "kunkakunka" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
    ],
    links: [
      { rel: "stylesheet", href: css },
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "icon", href: "/icon.svg", type: "image/svg+xml" },
      { rel: "apple-touch-icon", href: "/icon-180.png" },
      // An iPhone wants an image with the exact size of its screen; without it, the app opens in white
      ...startup.flatMap(([w, h, dpr]) => (["light", "dark"] as const).map((c) => ({
        rel: "apple-touch-startup-image", href: `/startup/${w}x${h}@${dpr}-${c}.png`,
        media: `(device-width: ${w}px) and (device-height: ${h}px) and (-webkit-device-pixel-ratio: ${dpr}) and (orientation: portrait) and (prefers-color-scheme: ${c})`,
      }))),
    ],
  }),
  shellComponent: Document,
  component: Root,
});

function Document({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><HeadContent />
        {/* Here because the router keeps only one meta of each name */}
        <meta name="theme-color" content="#ffd21f" media="(prefers-color-scheme: light)" />
        <meta name="theme-color" content="#0c0b08" media="(prefers-color-scheme: dark)" />
      </head>
      <body>{children}<Scripts /></body>
    </html>
  );
}

// Everything depends on this browser (its notes, its language): the prerendered page is just the frame
function Root() { return useHydrated() ? <QueryClientProvider client={client}><App /></QueryClientProvider> : <Splash />; }
