export const clock = (s: number) => {
  const v = Math.floor(s), h = Math.floor(v / 3600), z = (n: number) => String(n).padStart(2, "0");
  return h ? `${h}:${z(Math.floor(v / 60) % 60)}:${z(v % 60)}` : `${Math.floor(v / 60)}:${z(v % 60)}`;
};
export const day = (ms: number, locale: string) => {
  const d = new Date(ms), now = new Date();
  return d.toDateString() === now.toDateString()
    ? d.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" })
    : d.toLocaleDateString(locale, { day: "numeric", month: "short", ...(d.getFullYear() !== now.getFullYear() && { year: "numeric" }) });
};
export function download(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}
export const fileName = (title: string) => title.replace(/[\\/:*?"<>|\s]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "kunkakunka";
