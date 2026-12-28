import { canThread } from "./assets.ts";
export const threads = () => (canThread() ? Math.min(4, navigator.hardwareConcurrency || 1) : 1);
