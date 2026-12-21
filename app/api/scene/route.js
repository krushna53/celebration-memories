// POST /api/scene stores an uploaded image (artwork or couple photo) so guest links stay short.
// Moved from krushna-53-invitations' netlify/functions/scene.mts.
import { sceneStores } from "@/features/invite-studio/lib/stores.mjs";

export const dynamic = "force-dynamic";

const json = (status, data) => Response.json(data, { status, headers: { "cache-control": "no-store" } });

export async function POST(request) {
  const type = request.headers.get("content-type") ?? "";
  if (!/^image\/(jpeg|png|webp)$/.test(type)) return json(415, { error: "Send a JPEG, PNG or WebP image" });
  const buf = await request.arrayBuffer();
  if (buf.byteLength > 3_500_000) return json(413, { error: "Image is too large (max 3.5 MB)" });
  const { art, usage } = await sceneStores();
  const ip = request.headers.get("x-nf-client-connection-ip") ?? request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const key = `${new Date().toISOString().slice(0, 10)}/upload/${ip}`;
  const count = Number((await usage.get(key)) ?? 0);
  if (count >= 40) return json(429, { error: "Upload limit reached for today" });
  await usage.set(key, String(count + 1));
  const id = crypto.randomUUID();
  await art.set(id, buf, { metadata: { contentType: type, uploaded: Date.now() } });
  return json(200, { id, url: `/api/scene/${id}` });
}
