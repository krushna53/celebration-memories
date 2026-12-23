export interface CoupleThumbDetails { bride?: string; groom?: string; date?: string; city?: string }

/** What the editor opens with (the demo wedding). A draft that still has both names is not a couple's own yet. */
const demo = { bride: "Simran Kaur", groom: "Arjun Singh", venueAddress: "Patiala, Punjab, India" };

const regions = new Set(("andhra pradesh,arunachal pradesh,assam,bihar,chhattisgarh,goa,gujarat,haryana,himachal pradesh,jharkhand,karnataka,kerala,"
  + "madhya pradesh,maharashtra,manipur,meghalaya,mizoram,nagaland,odisha,punjab,rajasthan,sikkim,tamil nadu,telangana,tripura,uttar pradesh,"
  + "uttarakhand,west bengal,jammu and kashmir,ladakh,india").split(","));

/** "Taj Lawns, Civil Lines, Raipur, Chhattisgarh 492001, India" → "Raipur". "" when it can't be told, rather than a wrong place. */
function cityOf(address: string): string {
  const parts = address.split(",").map((part) => part.replace(/\b\d{3}\s?\d{3}\b/g, "").replace(/[-\s]+$/, "").trim()).filter(Boolean);
  while (parts.length > 1 && regions.has(parts[parts.length - 1]!.toLowerCase())) parts.pop();
  const city = parts[parts.length - 1] ?? "";
  return city.length <= 16 && !/\d/.test(city) ? city : "";
}

/** Names, date and city for a design card (components/DesignThumb), from a design's sample couple or the editor's draft; {} while that draft is still the demo. */
export function coupleThumbDetails(fields: Record<string, string> | undefined): CoupleThumbDetails {
  const bride = fields?.bride?.trim(), groom = fields?.groom?.trim();
  if (!fields || !bride || !groom || (bride === demo.bride && groom === demo.groom)) return {};
  const first = (name: string) => name.split(/\s+/)[0];
  const [, year, month, day] = /^(\d{4})-(\d{2})-(\d{2})/.exec(fields.startAt ?? "") ?? [];
  const address = fields.venueAddress?.trim();
  return {
    bride: first(bride), groom: first(groom),
    ...(day ? { date: `${day} · ${month} · ${year}` } : {}),
    // the demo's own address: they haven't chosen a venue yet, so the card keeps the design's sample city
    ...(address && address !== demo.venueAddress ? { city: cityOf(address) } : {}),
  };
}
