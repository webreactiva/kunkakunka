import { QueryClientProvider } from "@tanstack/react-query";
import { createRootRoute, HeadContent, retainSearchParams, Scripts, useHydrated } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { App } from "../ui/App.tsx";
import { client } from "../lib/query.ts";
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
function Root() { return useHydrated() ? <QueryClientProvider client={client}><App /></QueryClientProvider> : null; }
