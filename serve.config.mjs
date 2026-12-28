/** On every response. COOP and COEP are what let WebAssembly use several threads. */
export const headers = {
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-embedder-policy": "require-corp",
  "cross-origin-resource-policy": "same-origin",
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "permissions-policy": "microphone=(self), camera=(), geolocation=()",
};

/** The page can only talk to its own server: that is what keeps the promise that the audio goes nowhere else. */
export const csp = (scriptHashes) => [
  "default-src 'none'", `script-src 'self' 'wasm-unsafe-eval' ${scriptHashes.join(" ")}`, "worker-src 'self'", "connect-src 'self'",
  "style-src 'self' 'unsafe-inline'", "font-src 'self'", "img-src 'self' data:", "media-src 'self' blob:", "manifest-src 'self'",
  "base-uri 'none'", "form-action 'self'", "frame-ancestors 'none'",
].join("; ");
