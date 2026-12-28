import { createRouter } from "@tanstack/react-router";
import { NotFound } from "./ui/NotFound.tsx";
import { routeTree } from "./routeTree.gen";

export function getRouter() {
  return createRouter({ routeTree, defaultPreload: false, defaultNotFoundComponent: NotFound });
}
declare module "@tanstack/react-router" { interface Register { router: ReturnType<typeof getRouter> } }
