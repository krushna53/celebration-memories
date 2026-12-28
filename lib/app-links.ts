/**
 * The files Apple and Google fetch to confirm this site and the EveryMoment
 * app belong together, so a tapped /invite/... link can open the app
 * (served from app/.well-known/). The values only exist once the store
 * accounts and signing keys do, so each file stays a 404 until its env var
 * is set, and invite links simply keep opening in the browser.
 */
export const APP_ID = "me.everymoment.app";

/** Only personal invitations open the app; every other page stays on the web. */
const APP_LINK_PATH = "/invite/*";

/** ANDROID_APP_SHA256: comma-separated signing certificate fingerprints (Play Console → App integrity). */
export function androidAssetLinks(fingerprints: string | undefined) {
  const valid = (fingerprints ?? "")
    .split(",")
    .map((f) => f.trim().toUpperCase())
    .filter((f) => /^([0-9A-F]{2}:){31}[0-9A-F]{2}$/.test(f));
  if (valid.length === 0) return null;
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: { namespace: "android_app", package_name: APP_ID, sha256_cert_fingerprints: valid },
    },
  ];
}

/** APPLE_TEAM_ID: the 10-character team id from the Apple Developer account. */
export function appleAppSiteAssociation(teamId: string | undefined) {
  const id = teamId?.trim() ?? "";
  if (!/^[A-Z0-9]{10}$/.test(id)) return null;
  return { applinks: { details: [{ appIDs: [`${id}.${APP_ID}`], components: [{ "/": APP_LINK_PATH }] }] } };
}
