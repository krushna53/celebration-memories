import { registerClient } from "@/services/oauth-server";

export const dynamic = "force-dynamic";

/** Dynamic client registration (RFC 7591): Claude registers itself before the first login. Public clients only (PKCE, no secret). */
export async function POST(request: Request) {
  let body: { redirect_uris?: unknown; client_name?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "invalid_client_metadata", error_description: "Body must be JSON." }, { status: 400 });
  }
  try {
    const client = await registerClient({ redirectUris: body.redirect_uris, clientName: body.client_name });
    if ("error" in client) return Response.json({ error: "invalid_redirect_uri", error_description: client.error }, { status: 400 });
    return Response.json(
      {
        client_id: client.clientId,
        client_id_issued_at: Math.floor(new Date(client.createdAt).getTime() / 1000),
        client_name: client.clientName,
        redirect_uris: client.redirectUris,
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      { status: 201 },
    );
  } catch (err) {
    console.error("oauth register failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "server_error", error_description: "Couldn't register. Please try again." }, { status: 500 });
  }
}
