// Where the invitation studio keeps its data: Netlify Blobs on Netlify, plain folders on a local machine.
// Same store names as krushna-53-invitations' Netlify Functions used:
// - "guest-invitations": shared card/video invitations (/api/invitation, /i/<id>), one JSON text per id
// - "scene-art" + "scene-usage": uploaded artwork and couple photos (/api/scene) and the daily upload count
// - "ai-video-jobs-<context>": AI reel jobs (/api/ai-video)
import { mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";

const onNetlify = () => Boolean(process.env.NETLIFY || process.env.NETLIFY_BLOBS_CONTEXT || globalThis.Netlify);
const missing = (error) => { if (error.code === "ENOENT") return null; throw error; };
const folder = (name) => path.resolve(".local-invite-studio", name);
const blobs = async (name) => (await import("@netlify/blobs")).getStore({ name, consistency: "strong" });

/** { get(id) → string | null, set(id, string) } */
export async function invitationStore() {
  if (onNetlify()) return blobs("guest-invitations");
  const dir = folder("invitations");
  return {
    get: (id) => readFile(path.join(dir, `${id}.json`), "utf8").catch(missing),
    set: async (id, text) => { await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, `${id}.json`), text); },
  };
}

/** art: { set(id, bytes, { metadata }), getWithMetadata(id) → { data, metadata } | null }, usage: { get(key), set(key, text) } */
export async function sceneStores() {
  if (onNetlify()) {
    const [art, usage] = await Promise.all([blobs("scene-art"), blobs("scene-usage")]);
    return {
      art: { set: (id, bytes, options) => art.set(id, bytes, options), getWithMetadata: (id) => art.getWithMetadata(id, { type: "arrayBuffer" }) },
      usage: { get: (key) => usage.get(key), set: (key, text) => usage.set(key, text) },
    };
  }
  const dir = folder("scene");
  const usageFile = (key) => path.join(dir, "usage", `${key.replace(/[^\w.-]/g, "_")}.txt`);
  return {
    art: {
      set: async (id, bytes, { metadata } = {}) => {
        await mkdir(dir, { recursive: true });
        await writeFile(path.join(dir, `${id}.bin`), Buffer.from(bytes));
        await writeFile(path.join(dir, `${id}.json`), JSON.stringify(metadata ?? {}));
      },
      getWithMetadata: async (id) => {
        const data = await readFile(path.join(dir, `${id}.bin`)).catch(missing);
        if (!data) return null;
        const metadata = JSON.parse((await readFile(path.join(dir, `${id}.json`), "utf8").catch(missing)) ?? "{}");
        return { data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength), metadata };
      },
    },
    usage: {
      get: (key) => readFile(usageFile(key), "utf8").catch(missing),
      set: async (key, text) => { await mkdir(path.dirname(usageFile(key)), { recursive: true }); await writeFile(usageFile(key), text); },
    },
  };
}

/** The job store serveAiVideo() expects: { list, get, set, claim } (claim writes only if the key is new). */
export async function aiVideoStore() {
  if (onNetlify()) {
    const jobs = await blobs(`ai-video-jobs-${process.env.CONTEXT || "production"}`);
    return {
      list: async () => { const { blobs: entries } = await jobs.list({ prefix: "job-" }); return Promise.all(entries.map(async (entry) => ({ key: entry.key, job: await jobs.get(entry.key, { type: "json" }) }))); },
      get: (key) => jobs.get(key, { type: "json" }),
      set: (key, job) => jobs.setJSON(key, job),
      claim: async (key, job) => (await jobs.setJSON(key, job, { onlyIfNew: true })).modified,
    };
  }
  const dir = folder("ai-video");
  const file = (key) => path.join(dir, `${key}.json`);
  return {
    list: async () => {
      const names = await readdir(dir).catch(missing);
      if (!names) return [];
      const found = await Promise.all(names.filter((n) => /^job-[a-f0-9-]{36}\.json$/.test(n)).map(async (name) => {
        try { return { key: name.slice(0, -5), job: JSON.parse(await readFile(path.join(dir, name), "utf8")) }; } catch { return null; }
      }));
      return found.filter(Boolean);
    },
    get: async (key) => { const text = await readFile(file(key), "utf8").catch(missing); return text ? JSON.parse(text) : null; },
    set: async (key, job) => { await mkdir(dir, { recursive: true }); await writeFile(file(key), JSON.stringify(job)); },
    claim: async (key, job) => {
      await mkdir(dir, { recursive: true });
      try { await writeFile(file(key), JSON.stringify(job), { flag: "wx" }); return true; } catch (error) { if (error.code === "EEXIST") return false; throw error; }
    },
  };
}

/** Card and reel purchases (/api/studio-orders): { get(id) → object | null, set(id, object) } */
export async function studioOrderStore() {
  if (onNetlify()) {
    const orders = await blobs("studio-orders");
    return { get: (id) => orders.get(id, { type: "json" }), set: (id, order) => orders.setJSON(id, order) };
  }
  const dir = folder("orders");
  return {
    get: async (id) => { const text = await readFile(path.join(dir, `${id}.json`), "utf8").catch(missing); return text ? JSON.parse(text) : null; },
    set: async (id, order) => { await mkdir(dir, { recursive: true }); await writeFile(path.join(dir, `${id}.json`), JSON.stringify(order)); },
  };
}
