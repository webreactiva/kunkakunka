import type { UseHotkeyTarget } from "@tanstack/react-hotkeys";
export type { UseHotkeyTarget };
/** All with a modifier: a loose letter would clash with voice control and screen readers. */
export const KEYS = {
  record: "Alt+R",
  search: "Mod+K",
  play: "Alt+P",
  find: { default: "Mod+H", mac: "Control+H" },
  undo: "Mod+Z",
} as const;
