// What Safari does with sound, on iPhone, iPad and Mac. In an iPhone every browser is Safari inside.
export const isApple = () => /apple/i.test(navigator.vendor);
/** Formats that it plays without surprises. The others are changed before giving them to the player (playable.ts). */
export const playsWell = (mime: string) => !isApple() || /mp4|m4a|mpeg|mp3|aac|wav/i.test(mime);

// In an iPhone, using the microphone sends the sound to the earpiece of the calls, where it is hardly heard, and it may stay
// there. Saying what comes next puts it back on the speaker, and makes it sound with the silent switch on.
type Kind = "auto" | "playback" | "play-and-record";
declare global { interface Navigator { audioSession?: { type: string } } }
export function soundFor(kind: Kind) { try { if (navigator.audioSession) navigator.audioSession.type = kind; } catch { /* it stays as it was */ } }
