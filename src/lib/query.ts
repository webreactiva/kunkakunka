import { QueryClient } from "@tanstack/react-query";

/** What comes from the server or takes time to find out. The notes are not here: they live in the collection of store.ts. */
export const client = new QueryClient({ defaultOptions: { queries: { retry: 1, refetchOnWindowFocus: false } } });
