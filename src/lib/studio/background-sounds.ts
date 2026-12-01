/**
 * Sounds an agent can play quietly under a call, so it sounds like it's ringing from a real place
 * (docs/09 Phase 10.2). Each is a free-licence (CC0) recording, cut to a seamless 57-second mono
 * loop at an even loudness (the quiet room kept faint on purpose), and uploaded once to the
 * platform's Cartesia account as an agent background sound; the file id it got goes here. The same
 * loop is in public/ambient as an MP3 for the Voice tab. A sound with no file isn't offered, and an
 * agent set to one plays nothing.
 */

export const BACKGROUND_SOUND_KEYS = ["office", "call_center", "cafe", "quiet_room", "retail"] as const;

export type BackgroundSoundKey = (typeof BACKGROUND_SOUND_KEYS)[number];

export type BackgroundSound = {
  key: BackgroundSoundKey;
  label: string;
  hint: string;
  // Cartesia's id for the uploaded file, or null until it's uploaded.
  fileId: string | null;
  // Where the recording came from, kept as the record of its licence.
  source: string;
};

// Uploaded 2026-10-25; copied into the Scale (grant) account 2026-11-13, whose files these are.
export const BACKGROUND_SOUNDS: BackgroundSound[] = [
  { key: "office", label: "Office", hint: "Low chatter, papers and air conditioning", fileId: "file_ChE6gxj2MoYLAaLhSp69Yf", source: "https://freesound.org/people/Chelly01/sounds/541117/" },
  { key: "call_center", label: "Call centre", hint: "A busy floor, other agents on calls", fileId: "file_BdLtE7dnVsZsSfZBqwNX1y", source: "https://freesound.org/people/leonelmail/sounds/579568/" },
  { key: "cafe", label: "Restaurant or café", hint: "Chatter and plates at a busy table service", fileId: "file_pQvLv5AsDk1sxEiLjVvBmY", source: "https://bigsoundbank.com/restaurant-3-s3377.html" },
  { key: "quiet_room", label: "Quiet room", hint: "The faint hum of a room, no chatter", fileId: "file_zGPfDc1bKkTNG2nFevNsy4", source: "https://freesound.org/people/mht23SD/sounds/707882/" },
  { key: "retail", label: "Shop", hint: "A shop floor, distant voices and fridges", fileId: "file_JXQ8WaNnArxgd75MZJpUNB", source: "https://freesound.org/people/HECKFRICKER/sounds/754347/" },
];

/** The sounds an owner can pick: those uploaded to Cartesia. */
export function availableBackgroundSounds(): BackgroundSound[] {
  return BACKGROUND_SOUNDS.filter((s) => s.fileId);
}

export function backgroundFileId(key: BackgroundSoundKey | "none"): string | null {
  return BACKGROUND_SOUNDS.find((s) => s.key === key)?.fileId ?? null;
}

/** The sound's loop for the Voice tab, served from public/ambient. */
export function backgroundPreviewUrl(key: BackgroundSoundKey): string {
  return `/ambient/${key}.mp3`;
}
