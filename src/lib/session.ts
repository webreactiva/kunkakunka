// In an iPhone, using the microphone sends the sound to the earpiece of the calls, where it is hardly heard, and it may stay
// there. Saying what comes next puts it back on the speaker. Only Safari has this.
type Kind = "auto" | "playback" | "play-and-record";
declare global { interface Navigator { audioSession?: { type: string } } }
export function soundFor(kind: Kind) { try { if (navigator.audioSession) navigator.audioSession.type = kind; } catch { /* it stays as it was */ } }
