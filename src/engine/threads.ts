// What this browser gives to go faster.
export const canThread = () => self.crossOriginIsolated && typeof SharedArrayBuffer === "function";
export const threads = () => (canThread() ? Math.min(4, navigator.hardwareConcurrency || 1) : 1);

// Smallest module with a relaxed SIMD instruction (i32x4.relaxed_trunc_f32x4_s)
const RELAXED = new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 15, 1, 13, 0, 65, 1, 253, 15, 65, 2, 253, 15, 253, 128, 2, 11]);
export const hasRelaxedSimd = () => WebAssembly.validate(RELAXED);
