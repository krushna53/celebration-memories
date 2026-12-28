/**
 * Keeps people's names, email addresses and phone numbers out of what the
 * Mailer sends to OpenAI. They're swapped for placeholders such as [[P1]]
 * before the request and swapped back in the answer, so the text the admin
 * sees has the real names and OpenAI never does.
 *
 * It knows the company's contacts and the people being celebrated. A name
 * typed into a prompt that isn't in Contacts can't be recognised.
 */

export interface KnownPerson {
  firstName: string;
  lastName: string;
}

export interface NameMask {
  /** Placeholders for the `celebrated` names, in order. */
  celebrated: string[];
  mask(text: string): string;
  /** Puts the real values back. `encode` escapes them first (HTML answers). */
  unmask(text: string, encode?: (value: string) => string): string;
}

/** Added to the AI's instructions. */
export const PLACEHOLDER_RULES = `People appear as placeholders: [[P1]] is a full name, [[P1_FIRST]] the same person's first name; [[EMAIL1]] and [[PHONE1]] are contact details.
Copy placeholders exactly as written where the name belongs, never put one inside a hashtag, never make up new ones, and never guess who the person is, their gender or their real name (use neutral wording unless the request says otherwise).`;

interface Form {
  text: string;
  token: string | null;
  /** Everyday words can also be names (Grace, Will), so a lone contact name must match its capitals. */
  exactCase: boolean;
}

const WORD = /[\p{L}\p{M}\p{N}]+/gu;
const LETTER = /[\p{L}\p{M}\p{N}]/u;
const firstWord = (s: string) => s.match(WORD)?.[0]?.toLowerCase() ?? "";
const tidy = (s: string) => s.replace(/\s+/g, " ").trim();

export function createNameMask(celebrated: readonly string[], people: readonly KnownPerson[]): NameMask {
  const values = new Map<string, string>(); // token → real value
  const tokens = new Map<string, string>(); // real value → token
  const forms = new Map<string, Form[]>(); // first word → names starting with it
  let next = 0;

  const add = (text: string, token: string | null, exactCase: boolean) => {
    const key = firstWord(text);
    if (key) forms.set(key, [...(forms.get(key) ?? []), { text, token, exactCase }]);
  };
  const tokenFor = (value: string, prefix: "P" | "EMAIL" | "PHONE") => {
    const known = tokens.get(value);
    if (known) return known;
    const token = `${prefix}${prefix === "P" ? (next += 1) : [...values.keys()].filter((k) => k.startsWith(prefix)).length + 1}`;
    values.set(token, value);
    tokens.set(value, token);
    return token;
  };

  const celebratedTokens = celebrated.map((raw) => {
    const name = tidy(raw);
    const token = `P${(next += 1)}`;
    values.set(token, name);
    add(name, token, false);
    const first = name.split(" ")[0]!;
    values.set(`${token}_FIRST`, first);
    if (first !== name) {
      add(first, `${token}_FIRST`, false);
      const last = name.slice(first.length + 1);
      if (last.length >= 3) add(last, null, true);
    }
    return `[[${token}]]`;
  });
  for (const p of people) {
    const [first, last] = [tidy(p.firstName), tidy(p.lastName)];
    if (first && last) add(`${first} ${last}`, null, false);
    for (const part of [first, last]) if (part.length >= 3) add(part, null, true);
  }
  for (const list of forms.values()) list.sort((a, b) => b.text.length - a.text.length);

  function maskNames(text: string): string {
    let out = "";
    let done = 0;
    for (const m of text.matchAll(WORD)) {
      const at = m.index;
      if (at < done) continue;
      for (const form of forms.get(m[0].toLowerCase()) ?? []) {
        const found = text.slice(at, at + form.text.length);
        const same = form.exactCase ? found === form.text : found.toLowerCase() === form.text.toLowerCase();
        if (!same || LETTER.test(text.charAt(at + form.text.length))) continue;
        out += `${text.slice(done, at)}[[${form.token ?? tokenFor(found, "P")}]]`;
        done = at + form.text.length;
        break;
      }
    }
    return out + text.slice(done);
  }

  return {
    celebrated: celebratedTokens,
    mask(text) {
      const contacts = text
        .replace(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, (v) => `[[${tokenFor(v, "EMAIL")}]]`)
        // Ten digits or more: phone numbers, but not dates, prices or sizes.
        .replace(/(?<![\w#./-])\+?\d[\d ()-]{8,}\d(?!\w)/g, (v) => (v.replace(/\D/g, "").length >= 10 ? `[[${tokenFor(v, "PHONE")}]]` : v));
      return maskNames(contacts);
    },
    unmask(text, encode = (v) => v) {
      // Placeholders the AI made up have no value and are dropped.
      return text.replace(/\[\[\s*((?:P|EMAIL|PHONE)\d+(?:_FIRST)?)\s*\]\]/gi, (_, token: string) => encode(values.get(token.toUpperCase()) ?? ""));
    },
  };
}

/** The contact names a browser sent along, made safe to use. */
export function cleanPeople(input: unknown): KnownPerson[] {
  if (!Array.isArray(input)) return [];
  return input.slice(0, 5000).map((p) => {
    const v = (p ?? {}) as Record<string, unknown>;
    const s = (x: unknown) => (typeof x === "string" ? x.slice(0, 80) : "");
    return { firstName: s(v.firstName), lastName: s(v.lastName) };
  });
}

export const namesOf = (contacts: readonly KnownPerson[]): KnownPerson[] => contacts.map(({ firstName, lastName }) => ({ firstName, lastName }));
