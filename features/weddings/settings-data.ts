import { isWeddingTheme, weddingTextFields } from "@/features/client-access/wedding-fields";
import { parseSchedule, safeWeddingUrl } from "@/lib/wedding-content";

export function readWeddingSettings(form: FormData) {
  const settings: Record<string, string> = {};
  const theme = form.get("weddingTheme");
  if (theme !== null) {
    if (theme !== "" && !isWeddingTheme(theme)) return { error: "Choose a valid wedding design." };
    settings.weddingTheme = theme;
  }
  for (const { key, label } of weddingTextFields) {
    const submitted = form.get(key);
    if (submitted === null) continue;
    const value = String(submitted).trim();
    if (value.length > 3000) return { error: `Shorten the ${label.toLowerCase()} field.` };
    if (key === "heroImage" && value && !safeWeddingUrl(value)) return { error: "Use an HTTPS hero image URL." };
    settings[key] = value;
  }
  if (form.has("ceremonySchedule")) {
    const ceremonies = parseSchedule(form.get("ceremonySchedule"));
    if (!ceremonies) return { error: "Shorten the ceremony schedule or remove duplicate ceremonies." };
    for (const item of ceremonies) {
      if (item.imageUrl && !safeWeddingUrl(item.imageUrl)) return { error: "Use HTTPS ceremony image URLs." };
      if (item.mapsUrl && !safeWeddingUrl(item.mapsUrl, true)) return { error: "Use a Google Maps link for each ceremony." };
    }
    settings.ceremonySchedule = JSON.stringify(ceremonies.filter((item) => Object.entries(item).some(([key, value]) => key !== "key" && value)));
  }
  return { settings };
}
