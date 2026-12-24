// GET /api/scene/<id> serves an image stored by POST /api/scene.
import { sceneStores } from "@/features/invite-studio/lib/stores.mjs";

export const dynamic = "force-dynamic";

export async function GET(_request, { params }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id ?? "")) return new Response("Not found", { status: 404 });
  const { art } = await sceneStores();
  const found = await art.getWithMetadata(id);
  if (!found) return new Response("Not found", { status: 404 });
  return new Response(found.data, {
    headers: {
      "content-type": String(found.metadata?.contentType ?? "image/jpeg"),
      "cache-control": "public, max-age=31536000, immutable",
      "access-control-allow-origin": "*",
    },
  });
}
