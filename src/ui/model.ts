import { useQuery } from "@tanstack/react-query";
import { downloadSize, isDownloaded } from "../engine/assets.ts";
import { threads } from "../engine/jobs.ts";

export const MODEL_MB = Math.round(downloadSize / 1e6);
/** Is the speech model on this device? Undefined until it is known. */
export const useModel = () => useQuery({ queryKey: ["model"], queryFn: () => isDownloaded(threads()), networkMode: "always", staleTime: 0 }).data;
