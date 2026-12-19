import { exchangeAuthCode, refreshTokens } from "@/services/oauth-server";

export const dynamic = "force-dynamic";

const noStore = { "cache-control": "no-store", pragma: "no-cache" };

/** Token endpoint: login code → tokens, and silent renewals with the refresh token. */
export async function POST(request: Request) {
  let params: URLSearchParams;
  try {
    const type = request.headers.get("content-type") ?? "";
    params = type.includes("application/json")
      ? new URLSearchParams(Object.entries((await request.json()) as Record<string, string>))
      : new URLSearchParams(await request.text());
  } catch {
    return Response.json({ error: "invalid_request" }, { status: 400, headers: noStore });
  }

  const grantType = params.get("grant_type");
  try {
    const result =
      grantType === "authorization_code"
        ? await exchangeAuthCode({
            code: params.get("code") ?? "",
            clientId: params.get("client_id") ?? "",
            redirectUri: params.get("redirect_uri") ?? "",
            codeVerifier: params.get("code_verifier") ?? "",
          })
        : grantType === "refresh_token"
          ? await refreshTokens({ refreshToken: params.get("refresh_token") ?? "", clientId: params.get("client_id") ?? "" })
          : ({ ok: false, error: "unsupported_grant_type", description: "Use authorization_code or refresh_token." } as const);
    if (!result.ok) return Response.json({ error: result.error, error_description: result.description }, { status: 400, headers: noStore });
    return Response.json(result.tokens, { headers: noStore });
  } catch (err) {
    console.error("oauth token failed:", err instanceof Error ? err.message : err);
    return Response.json({ error: "server_error" }, { status: 500, headers: noStore });
  }
}
