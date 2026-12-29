import { readFileSync } from "node:fs";
import { expect, test, type Browser, type Page } from "@playwright/test";

const SPEECH = "e2e/speech.wav";
const words = (p: Page) => p.locator(".transcript");
const open = async (p: Page) => {
  await p.goto("/");
  await p.locator("input[type=file]").first().setInputFiles(SPEECH);
  await expect(p).toHaveURL(/\/n\//);
};
const transcribe = async (p: Page) => {
  await p.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await expect(words(p)).toContainText("your country", { timeout: 40_000 });
};
const linkFor = async (email: string, nth = 1) => {
  const all = () => readFileSync("test-results/server/log.txt", "utf8").split("\n").filter((l) => l.includes(` ${email}: `));
  await expect.poll(() => all().length).toBeGreaterThanOrEqual(nth);
  return all().at(-1)!.match(/http\S+/)![0];
};
const links = (email: string) => readFileSync("test-results/server/log.txt", "utf8").split(` ${email}: `).length - 1;
async function askAccess(p: Page, email: string) {
  await p.goto("/signin");
  await p.getByLabel("Email").fill(email);
  await p.getByRole("button", { name: "Send", exact: true }).click();
  await expect(p.getByText("a link is on its way")).toBeVisible();
}
/** For someone who already has access. */
async function signIn(p: Page, email: string) {
  const before = links(email);
  await askAccess(p, email);
  const link = await linkFor(email, before + 1);
  // As in the installed app: the link is pasted
  await p.getByLabel("Link from the email").fill(link);
  await p.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(p).toHaveURL("/");
}
async function asAdmin(browser: Browser) {
  const p = await (await browser.newContext({ extraHTTPHeaders: { "x-forwarded-for": address() } })).newPage();
  await signIn(p, "admin@example.com");
  return p;
}
async function giveAccess(browser: Browser, email: string) {
  const p = await asAdmin(browser);
  expect((await p.request.put("/api/admin", { data: { email, do: "invite" } })).status()).toBe(200);
  await p.context().close();
}
// Each test comes from another address: the real limits of the demo are on
const address = () => `203.0.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}`;
test.beforeEach(({ context }) => context.setExtraHTTPHeaders({ "x-forwarded-for": address() }));

const saved = (p: Page) => expect(p.locator(".sync")).toContainText("Everything is saved", { timeout: 15_000 });

test("opens a file, transcribes it, corrects it and exports it", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  await open(page);
  await expect(page.getByText(/First, a \d+ MB download/)).toBeVisible();
  await expect(page.getByRole("button", { name: "Download and transcribe" })).toBeEnabled();
  await transcribe(page);
  await expect(page.getByText("English")).toBeVisible();

  await test.step("a word plays from its place", async () => {
    await words(page).getByText("country", { exact: true }).first().click();
    await expect.poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => !a.paused && a.currentTime)).toBeGreaterThan(3);
    await page.getByRole("button", { name: "Pause", exact: true }).click();
  });
  await test.step("a paragraph is corrected with the keyboard", async () => {
    const p = words(page).locator("p").first();
    await p.focus();
    await page.keyboard.press("Enter");
    const box = page.getByRole("textbox", { name: "Edit the paragraph" });
    await box.fill((await box.inputValue()).replace("Americans", "Martians"));
    await box.press("Enter");
    await expect(words(page)).toContainText("Martians");
    await expect(p).toBeFocused();
  });
  await test.step("find and replace, and undo", async () => {
    await page.getByRole("button", { name: "Find and replace" }).click();
    await page.getByLabel("Find", { exact: true }).fill("country");
    await expect(page.getByText("2 matches")).toBeVisible();
    await page.getByLabel("Replace with").fill("planet");
    await page.getByRole("button", { name: "Replace all" }).click();
    await expect(words(page)).toContainText("your planet");
    await page.getByRole("status").getByRole("button", { name: "Undo" }).click();
    await expect(words(page)).not.toContainText("planet");
  });
  await test.step("subtitles", async () => {
    await page.locator("summary").click();
    const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .srt" }).click()]);
    expect(readFileSync(await d.path(), "utf8")).toMatch(/^1\n00:00:0\d,\d{3} --> .*\n.*Martians/);
  });
  await page.reload();
  await expect(words(page)).toContainText("Martians");
  expect(errors).toEqual([]);
});

// The promise of the product. Do not weaken it
test("offline, after the first visit, it opens and transcribes without asking the network for anything", async ({ page, context }) => {
  await open(page);
  await transcribe(page);
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  const asked: string[] = [];
  context.on("request", (r) => { if (!r.serviceWorker() && !r.url().startsWith("blob:")) asked.push(r.url()); });
  await page.goto("/");
  await page.locator("input[type=file]").first().setInputFiles({ name: "offline.wav", mimeType: "audio/wav", buffer: readFileSync(SPEECH) });
  // With the model here, it starts by itself
  await expect(words(page)).toContainText("your country", { timeout: 40_000 });
  // The app asks for its own files (the service worker answers) and tries its API. Nothing carries the audio, nothing goes elsewhere
  const origin = new URL(page.url()).origin;
  expect(asked.filter((u) => !u.startsWith(origin))).toEqual([]);
  expect(asked.filter((u) => /\/api\/(?!config|auth\/get-session)/.test(u))).toEqual([]);
});

test("the model is downloaded from settings, and then it transcribes offline even without the engine for threads", async ({ page, context }) => {
  await page.goto("/settings");
  await page.locator("main").getByRole("button", { name: "Download the model" }).click();
  await expect(page.getByText("It is on this device")).toBeVisible({ timeout: 30_000 });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.evaluate(async () => {
    const c = await caches.open((await caches.keys()).find((k) => k.startsWith("asr-"))!);
    for (const r of await c.keys()) if (r.url.includes("-mt")) await c.delete(r);
  });
  await context.setOffline(true);
  await open(page);
  // One thread takes longer
  await expect(words(page)).toContainText("your country", { timeout: 40_000 });
});

test("where the browser does not let the model into its cache, it is kept in the database", async ({ browser }) => {
  const page = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
  // The Cache API of the worker refuses the files
  await page.route(/engine\.worker/, async (r) => {
    const res = await r.fetch();
    await r.fulfill({ response: res, body: `Cache.prototype.put = () => Promise.reject(new Error("no"));${await res.text()}` });
  });
  await page.goto("/settings");
  await page.locator("main").getByRole("button", { name: "Download the model" }).click();
  await expect(page.getByText("It is on this device")).toBeVisible({ timeout: 30_000 });
  await page.route("**/asr/**", (r) => r.abort());
  await open(page);
  await expect(words(page)).toContainText("your country", { timeout: 40_000 });
  await page.context().close();
});

test("the text comes while recording, unless it is turned off", async ({ page }) => {
  await page.goto("/settings");
  await page.locator("main").getByRole("button", { name: "Download the model" }).click();
  await expect(page.getByText("It is on this device")).toBeVisible({ timeout: 30_000 });
  const option = page.getByRole("checkbox", { name: "Show the text while recording" });
  await expect(option).toBeChecked();
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("region", { name: "Draft of the text" })).toContainText(/fellow|country/i, { timeout: 25_000 });
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(words(page)).toContainText("my fellow", { timeout: 40_000 });

  await page.goto("/settings");
  await option.uncheck();
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:02");
  await expect(page.getByRole("region", { name: "Draft of the text" })).toHaveCount(0);
});

test("the wave moves where sound can only start within the tap, as in Safari", async ({ page }) => {
  await page.addInitScript(() => {
    let tapped = true;
    const ask = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (c) => { const s = await ask(c); tapped = false; return s; };
    const kinds: string[] = [];
    Object.defineProperty(navigator, "audioSession", { value: { get type() { return kinds.join(" "); }, set type(v) { kinds.push(v); } } });
    window.AudioContext = class extends AudioContext {
      constructor() { super(); if (!tapped) { void this.suspend(); this.resume = () => Promise.reject(new Error("no tap")); } }
    };
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:03", { timeout: 10_000 });
  // Flat, every column would be two cells high
  await expect.poll(() => page.locator(".dock .wave path").last().getAttribute("d").then((d) => new Set(d!.match(/v\d+/g)).size)).toBeGreaterThan(2);
  // And the sound goes back from the earpiece to the speaker
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(".player")).toBeVisible();
  expect(await page.evaluate(() => (navigator as unknown as { audioSession: { type: string } }).audioSession.type)).toBe("play-and-record playback");
});

// The audios given to the player, to look at them: the page itself cannot ask for a blob
type Spied = { given: Blob[] };
const spy = (page: Page, broken = false) => page.addInitScript((broken) => {
  const given: Blob[] = ((window as unknown as Spied).given = []), make = URL.createObjectURL.bind(URL);
  URL.createObjectURL = (b) => {
    if (b instanceof Blob && /audio/.test(b.type)) given.push(b);
    return make(broken && b instanceof Blob && b.type.includes("webm") ? new Blob(["not for this browser"], { type: b.type }) : b);
  };
}, broken);
const given = (p: Page) => p.evaluate(() => (window as unknown as Spied).given.map((b) => b.type));
/** Of the last one: a mute file also moves its clock. */
const loudness = (p: Page) => p.evaluate(async () => {
  const pcm = (await new OfflineAudioContext(1, 1, 16000).decodeAudioData(await (window as unknown as Spied).given.at(-1)!.arrayBuffer())).getChannelData(0);
  return Math.sqrt(pcm.reduce((s, v) => s + v * v, 0) / pcm.length);
});
const plays = async (p: Page) => {
  await p.getByRole("button", { name: "Play", exact: true }).click();
  await expect.poll(() => p.locator("audio").evaluate((a: HTMLAudioElement) => a.currentTime)).toBeGreaterThan(0.5);
  expect(await loudness(p)).toBeGreaterThan(0.01);
};
test("where the player fails with WebM, it gets the audio in another format", async ({ page }) => {
  await spy(page, true);
  await open(page);
  await expect.poll(async () => { const all = await given(page); return all.includes("audio/webm") && all.at(-1) !== "audio/webm"; }, { timeout: 15_000 }).toBe(true);
  expect((await given(page)).at(-1)).toMatch(/wav|mp4/);
  await plays(page);
});
// Safari can play it mute without saying anything, so nothing can be waited for
test("Safari never gets WebM, not even for the notes that already have it", async ({ page }) => {
  await spy(page);
  await open(page);
  await expect.poll(async () => (await given(page)).at(-1), { timeout: 15_000 }).toBe("audio/webm");
  await page.addInitScript(() => Object.defineProperty(navigator, "vendor", { value: "Apple Computer, Inc." }));
  for (const time of ["first", "second"]) {
    await page.reload();
    await expect.poll(() => given(page), { timeout: 15_000 }).toHaveLength(1);
    expect((await given(page))[0], time).toMatch(/wav|mp4/);
    await expect(page.getByText("Preparing the audio")).toHaveCount(0);
    await plays(page);
  }
});

test("the sound test makes every format, and what is heard goes in the report", async ({ page, context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
  await page.goto("/diagnostics");
  await page.getByRole("button", { name: "Prepare the sounds" }).click();
  const wav = page.locator(".sounds li", { hasText: "WAV" });
  await wav.getByRole("button", { name: "WAV" }).click();
  await wav.getByRole("button", { name: "I hear it" }).click();
  await expect(page.locator(".sounds")).toContainText("WebM, Opus");
  await expect(page.locator(".sounds")).toContainText("MP4, Opus");
  await page.getByRole("button", { name: "Copy" }).click();
  await expect.poll(() => page.evaluate(() => navigator.clipboard.readText())).toContain("Sound, WAV: heard");
});
test("the licences of everything inside can be read", async ({ request }) => {
  const r = await request.get("/licenses.txt");
  expect(r.headers()["content-type"]).toContain("text/plain");
  expect(await r.text()).toMatch(/mediabunny[\s\S]*Mozilla Public License/);
});

const storedType = (p: Page) => p.evaluate(() => new Promise<string>((ok) => {
  indexedDB.open("kunkakunka").onsuccess = (e) => {
    const r = (e.target as IDBOpenDBRequest).result.transaction("audio").objectStore("audio").getAll();
    r.onsuccess = () => ok(r.result.map((b: Blob) => b.type).join());
  };
}));
test("a mute compressed copy never replaces the recording", async ({ browser }) => {
  for (const [mute, type] of [[true, "audio/wav"], [false, "audio/webm"]] as const) {
    const page = await (await browser.newContext({ serviceWorkers: "block" })).newPage();
    if (mute) await page.route(/engine\.worker/, async (r) => {
      const res = await r.fetch();
      const quiet = `const enc = AudioEncoder.prototype.encode; AudioEncoder.prototype.encode = function (d) {
        enc.call(this, new AudioData({ format: "f32", sampleRate: d.sampleRate, numberOfFrames: d.numberOfFrames, numberOfChannels: 1, timestamp: d.timestamp, data: new Float32Array(d.numberOfFrames) })); };`;
      await r.fulfill({ response: res, body: quiet + (await res.text()) });
    });
    await open(page);
    await expect(page.locator(".note .meta")).toContainText("0:11", { timeout: 15_000 });
    expect(await storedType(page)).toBe(type);
    await page.context().close();
  }
});

test("what another app shares becomes a note", async ({ page }) => {
  await page.goto("/");
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  const wav = [...readFileSync(SPEECH)];
  // As the system does it: a form sent to the address in the manifest
  await page.evaluate((b) => {
    const f = Object.assign(document.createElement("form"), { method: "POST", action: "/share", enctype: "multipart/form-data" });
    const i = Object.assign(document.createElement("input"), { type: "file", name: "files" }), d = new DataTransfer();
    d.items.add(new File([new Uint8Array(b)], "Nota de María.wav", { type: "audio/wav" }));
    i.files = d.files; f.append(i); document.body.append(f); f.submit();
  }, wav);
  await expect(page).toHaveURL(/\/n\//);
  await expect(page.getByLabel("Title")).toHaveValue("Nota de María");
  await page.reload();
  await expect(page.locator(".list li")).toHaveCount(1);
  expect(await page.evaluate(() => caches.has("shared"))).toBe(false);
});

test("a file opened from the computer becomes a note", async ({ page }) => {
  // What the browser gives an installed app after a double click on a file
  await page.addInitScript(() => {
    const files = [{ getFile: async () => new File([await (await fetch("/sample.webm")).blob()], "Interview.webm", { type: "video/webm" }) }];
    Object.defineProperty(window, "launchQueue", { value: { setConsumer: (f: (p: unknown) => void) => { if (location.pathname === "/") f({ files }); } } });
  });
  await page.goto("/");
  await expect(page).toHaveURL(/\/n\//);
  await expect(page.getByLabel("Title")).toHaveValue("Interview");
});

test("the app can be installed from inside", async ({ page, browser }) => {
  await page.goto("/settings");
  await expect(page.getByRole("heading", { name: "Install the app" })).toHaveCount(0);
  await page.evaluate(() => dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt: async () => { document.title = "asked"; } })));
  await page.getByRole("button", { name: "Install", exact: true }).click();
  await expect(page).toHaveTitle("asked");
  const phone = await (await browser.newContext({ userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1" })).newPage();
  await phone.goto("/settings");
  await phone.getByRole("button", { name: "Install", exact: true }).click();
  await expect(phone.getByText("Add to Home Screen")).toBeVisible();
  await phone.context().close();
});

test("the page cannot talk to other servers", async ({ page }) => {
  await page.goto("/");
  expect(await page.evaluate(() => fetch("https://example.com", { mode: "no-cors" }).then(() => "open", () => "blocked"))).toBe("blocked");
  expect(await page.evaluate(() => crossOriginIsolated)).toBe(true);
});

test("records, and cancels a transcription", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:05", { timeout: 10_000 });
  await page.getByRole("button", { name: "Pause" }).click();
  await expect(page.getByText("Paused")).toBeVisible();
  await page.getByRole("button", { name: "Resume" }).click();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.locator(".player")).toBeVisible();
  // Compressed and with its real length, which MediaRecorder does not write
  await expect(page.locator(".note .meta")).toContainText("0:05");
  await page.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: /^(Download and transcribe|Transcribe)$/ }).click();
  await expect(words(page)).toContainText("my fellow", { timeout: 40_000 });
});

test("a recording survives a closed tab", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByRole("timer")).toHaveText("0:05", { timeout: 10_000 });
  page.on("dialog", (d) => d.accept());
  await page.reload();
  await expect(page.getByText("has been saved as a note")).toBeVisible();
  await expect(page.locator(".list li")).toHaveCount(1);
});

test("notes and audio reach the other device, and conflicts lose nothing", async ({ page, browser }, info) => {
  const ana = `ana${info.repeatEachIndex}-${info.retry}@example.com`;
  await open(page);
  await transcribe(page);
  await giveAccess(browser, ana);
  await signIn(page, ana);
  await saved(page);

  const other = await (await browser.newContext()).newPage();
  await signIn(other, ana);
  await other.locator(".list li a").first().click();
  await expect(words(other)).toContainText("your country");
  await words(other).getByText("country", { exact: true }).first().click();
  await expect.poll(() => other.locator("audio").evaluate((a: HTMLAudioElement) => a.src.includes("/api/audio/") && a.currentTime)).toBeGreaterThan(3);

  await test.step("both change the title without having seen each other", async () => {
    await other.context().setOffline(true);
    await other.getByLabel("Title").fill("From the laptop");
    await other.getByLabel("Title").press("Enter");
    await page.locator(".list li a").first().click();
    await page.getByLabel("Title").fill("From the phone");
    await page.getByLabel("Title").press("Enter");
    await saved(page);
    await other.context().setOffline(false);
    await expect(other.locator(".list .title")).toHaveText(["From the phone", "From the laptop (copy from this device)"], { timeout: 15_000 });
    await saved(other);
  });
  await test.step("deleting reaches the other one", async () => {
    other.on("dialog", (d) => d.accept());
    await other.getByRole("link", { name: /From the phone/ }).click();
    await other.locator("summary").click();
    await other.getByRole("button", { name: "Delete note" }).click();
    await saved(other);
    await expect(async () => {
      await page.getByRole("button", { name: "Sync now" }).click();
      await expect(page.locator(".list .title")).toHaveText(["From the laptop (copy from this device)"], { timeout: 1000 });
    }).toPass({ timeout: 15_000 });
  });
  await test.step("signing out leaves the browser empty", async () => {
    await page.goto("/settings");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page.locator(".list li")).toHaveCount(0);
  });
  await other.context().close();
});

test("a link works only once", async ({ page, browser }) => {
  await giveAccess(browser, "eva@example.com");
  await signIn(page, "eva@example.com");
  const link = await linkFor("eva@example.com");
  await page.goto(link);
  await expect(page.getByRole("alert")).toContainText("expired");
});

test("without a session the API gives nothing", async ({ request }) => {
  for (const [m, u] of [["get", "/api/sync"], ["put", "/api/notes/note-0000-1"], ["get", "/api/audio/audio-0001"], ["post", "/api/correct"], ["get", "/api/admin"], ["put", "/api/admin"]] as const)
    expect((await request[m](u)).status()).toBe(401);
});

test("the demo transcribes three times a day, and exports", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator(".sync")).toContainText("3 of 3");
  await open(page);
  for (const left of [2, 1, 0]) {
    if (left < 2) {
      page.once("dialog", (d) => d.accept());
      await page.locator("summary").click();
      await page.getByRole("button", { name: "Transcribe again" }).click();
    }
    await transcribe(page);
    await expect(page.locator(".sync")).toContainText(`${left} of 3`);
    if (left === 1) await page.getByRole("dialog").getByRole("button", { name: "Close" }).click();
  }
  await page.locator("summary").click();
  // It would delete the text without being able to make it again
  await expect(page.getByRole("button", { name: "Transcribe again" })).toHaveCount(0);
  const [d] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download .txt" }).click()]);
  expect(readFileSync(await d.path(), "utf8")).toContain("your country");
  // Clearing the browser does not give more: the server counts too
  await page.evaluate(() => localStorage.clear());
  await open(page);
  await expect(page.getByText("You have used today's 3 transcriptions.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Transcribe", exact: true })).toHaveCount(0);
  await page.getByRole("main").getByRole("link", { name: "Ask for access" }).click();
  await expect(page.getByRole("heading", { name: "Access to the full service" })).toBeVisible();
  // Nobody can choose the address they are counted with
  const from = address(), take = (fake: number) => request.post("/api/demo", { headers: { "x-forwarded-for": `198.51.100.${fake}, ${from}` } });
  expect([(await take(1)).status(), (await take(2)).status(), (await take(3)).status(), (await take(4)).status()]).toEqual([200, 200, 200, 429]);
});

test("the demo keeps an audio of more than 15 minutes, but does not transcribe it", async ({ page }) => {
  const seconds = 16 * 60, rate = 8000, wav = Buffer.alloc(44 + seconds * rate);
  wav.write("RIFF", 0); wav.writeUInt32LE(36 + seconds * rate, 4); wav.write("WAVEfmt ", 8); wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate, 28); wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write("data", 36); wav.writeUInt32LE(seconds * rate, 40); wav.fill(128, 44);
  await open(page);
  await transcribe(page);
  // With the model here it would start by itself
  await page.locator("input[type=file]").first().setInputFiles({ name: "long.wav", mimeType: "audio/wav", buffer: wav });
  await expect(page.getByText("The demo transcribes up to 15 minutes.")).toBeVisible({ timeout: 40_000 });
  await expect(page.locator(".note .meta")).toContainText("16:00");
  await expect(page.locator(".sync")).toContainText("2 of 3");
});

test("the demo stops a recording at the limit, and keeps it", async ({ page }) => {
  await page.route("/api/config", (r) => r.fulfill({ json: { mode: "demo", open: false, ai: false, admin: false, demo: { minutes: 0.05, perDay: 3, left: 3 } } }));
  await page.goto("/");
  await expect(page.getByText("up to 0.05 minutes")).toBeVisible();
  await page.getByRole("button", { name: "Record" }).click();
  await expect(page.getByText("What you recorded is saved")).toBeVisible({ timeout: 10_000 });
  await expect(page.locator(".note .meta")).toContainText(/0:0[23]/);
  await expect(page.locator(".list li")).toHaveCount(1);
});

test("closed beta: someone asks, the administrator lets them in and can close it", async ({ page, browser }) => {
  const bea = "bea@example.com";
  await askAccess(page, bea);
  const boss = await asAdmin(browser);
  await boss.goto("/settings");
  await boss.getByRole("link", { name: "Manage access" }).click();
  const row = boss.getByRole("listitem").filter({ hasText: bea });
  await expect(boss.getByRole("region", { name: "Requests" })).toContainText(bea);
  expect(links(bea)).toBe(0);
  await row.getByRole("button", { name: "Give access" }).click();
  await expect(boss.getByRole("region", { name: "With access" })).toContainText(bea);
  await page.goto(await linkFor(bea));
  await expect(page).toHaveURL("/");
  await saved(page);
  // Without being an administrator there is nothing to manage
  await page.goto("/settings");
  await expect(page.getByRole("button", { name: "Sign out" })).toBeVisible();
  await expect(page.getByRole("link", { name: "Manage access" })).toHaveCount(0);
  expect((await page.request.get("/api/admin")).status()).toBe(403);
  // A link that was sent before closing does not open either
  await row.getByRole("button", { name: "Send another link" }).click();
  const late = await linkFor(bea, 2);
  boss.on("dialog", (d) => d.accept());
  await row.getByRole("button", { name: "Close access" }).click();
  await expect(boss.getByRole("region", { name: "Access closed" })).toContainText(bea);
  expect((await page.request.get("/api/sync")).status()).toBe(401);
  await page.goto(late);
  await expect(page.getByRole("alert")).toContainText("expired");
  // And the door of Better Auth is shut
  expect((await page.request.post("/api/auth/sign-in/magic-link", { data: { email: "admin@example.com" } })).status()).toBe(404);
  await boss.context().close();
});

test.describe("languages", () => {
  test.use({ locale: "es-ES" });
  test("starts in English, whatever the browser speaks, and remembers Spanish once chosen", async ({ page }) => {
    await page.goto("/settings");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
    await page.getByLabel("Language of the app").first().selectOption("es");
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "es");
    await page.reload();
    await expect(page.getByRole("heading", { name: "Ajustes" })).toBeVisible();
    await page.getByRole("main").getByLabel("Idioma de la aplicación").selectOption("it");
    await expect(page.getByRole("heading", { name: "Impostazioni" })).toBeVisible();
    await page.getByRole("main").getByLabel("Lingua dell'app").selectOption("pt");
    await expect(page.getByRole("heading", { name: "Configurações" })).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", "pt");
    await page.getByRole("main").getByLabel("Idioma do aplicativo").selectOption("en");
    await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  });
});

test("keyboard: search stays in the address, and the shortcuts work", async ({ page }) => {
  await open(page);
  await transcribe(page);
  await page.keyboard.press("ControlOrMeta+k");
  await page.keyboard.type("fellow");
  await expect(page).toHaveURL(/\/n\/.+\?q=fellow/);
  await expect(page.locator(".list li")).toHaveCount(1);
  await page.keyboard.type("zz");
  await expect(page.getByText("No note says that.")).toBeVisible();
  await page.reload();
  await expect(page.getByLabel("Search notes")).toHaveValue("fellowzz");
  await expect(words(page)).toContainText("your country");
  await page.keyboard.press("Control+h");
  await page.getByLabel("Find", { exact: true }).fill("country");
  await page.getByLabel("Replace with").fill("planet");
  await page.keyboard.press("Enter");
  await expect(words(page)).toContainText("your planet");
  await page.keyboard.press("Escape");
  await page.locator("main").focus();
  await page.keyboard.press("ControlOrMeta+z");
  await expect(words(page)).not.toContainText("planet");
  await page.keyboard.press("Alt+p");
  await expect.poll(() => page.locator("audio").evaluate((a: HTMLAudioElement) => !a.paused)).toBe(true);
});
