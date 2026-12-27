// Shared helpers for the Deepgram premake scripts.
// The API key lives ONLY in .env.local (gitignored) — never in source or client code.
import { readFileSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

export const rootDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

export function loadApiKey() {
  if (process.env.DEEPGRAM_API_KEY) return process.env.DEEPGRAM_API_KEY;
  const envPath = path.join(rootDir, ".env.local");
  if (existsSync(envPath)) {
    const m = readFileSync(envPath, "utf8").match(/^DEEPGRAM_API_KEY=(.+)$/m);
    if (m) return m[1].trim();
  }
  throw new Error("DEEPGRAM_API_KEY not found — put it in .env.local (see .env.example)");
}

export async function dgFetch(urlPath, { method = "GET", body, raw } = {}) {
  const key = loadApiKey();
  const res = await fetch("https://api.deepgram.com" + urlPath, {
    method,
    headers: { Authorization: `Token ${key}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Deepgram ${method} ${urlPath} -> ${res.status}: ${text.slice(0, 300)}`);
  }
  return raw ? res : res.json();
}

export function sleep(ms) { return new Promise((r) => setTimeout(r, ms)); }
