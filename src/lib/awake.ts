// Keeps the screen on while something is recording or being transcribed.
let users = 0, lock: WakeLockSentinel | null = null;
const take = async () => {
  if (users && !lock && document.visibilityState === "visible") {
    lock = await navigator.wakeLock?.request("screen").catch(() => null) ?? null;
    lock?.addEventListener("release", () => { lock = null; });
  }
};
export function keepAwake(): () => void {
  if (!users++) document.addEventListener("visibilitychange", take);
  void take();
  let on = true;
  return () => {
    if (!on) return;
    on = false;
    if (!--users) { document.removeEventListener("visibilitychange", take); void lock?.release(); }
  };
}
