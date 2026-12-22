import { AsYouType, type CountryCode, getCountries, getCountryCallingCode, parsePhoneNumberFromString, validatePhoneNumberLength } from "libphonenumber-js/min";
import { COUNTRIES_AZ } from "@/lib/countriesAz";

export type { CountryCode };
export type Country = { code: CountryCode; name: string; dial: string; hay: string };

const SAVED = "tasker_phone_country";
const NAME_LANGS = ["tr", "en", "ru", "de", "fr"];
const ZONES: Record<string, CountryCode> = { "Asia/Baku": "AZ", "Europe/Istanbul": "TR", "Asia/Tbilisi": "GE", "Europe/Moscow": "RU", "Asia/Almaty": "KZ", "Asia/Tashkent": "UZ", "Europe/Kyiv": "UA", "Europe/Kiev": "UA", "Europe/Berlin": "DE", "Europe/Paris": "FR", "Europe/London": "GB" };
// the country meant by a code that several share, until the number itself tells
const MAIN: Record<string, CountryCode> = { "1": "US", "7": "RU", "39": "IT", "44": "GB", "47": "NO", "61": "AU", "212": "MA", "262": "RE", "290": "SH", "358": "FI", "590": "GP", "599": "CW" };
// what people call a country besides its official name
const ALSO: Partial<Record<CountryCode, string>> = { US: "ABŞ|ABD|USA|Amerika|America", GB: "İngiltərə|İngiltere|England|UK|Britaniya|Англия", AE: "BƏƏ|BAE|UAE|Dubay|Dubai|ОАЭ", NL: "Hollanda|Holland|Голландия", TR: "Turkey", CZ: "Çexiya|Çekya|Czech", KR: "Koreya|Kore|Korea", CY: "Kipr|Kıbrıs" };
export const TOP: CountryCode[] = ["AZ", "TR"];

const digitsOf = (s: string) => s.replace(/\D/g, "");
export const dialOf = (c: CountryCode) => getCountryCallingCode(c);

/** "Türkiyə", "turkiye" and "Türkiye" are the same word to someone searching. */
export const fold = (s: string) => s.toLocaleLowerCase("en").replace(/ə/g, "e").replace(/ı/g, "i").replace(/ß/g, "ss").normalize("NFD").replace(/\p{M}/gu, "").replace(/[^\p{L}\d+]+/gu, " ").trim();

const regionNames = (lang: string) => {
  try { return new Intl.DisplayNames([lang], { type: "region" }); } catch { return null; }
};

const lists = new Map<string, Country[]>();
/** Every country with a calling code, named and sorted in the app language; found by its name in any of our languages. */
export function countriesIn(lang: string): Country[] {
  const known = lists.get(lang);
  if (known) return known;
  const all = NAME_LANGS.map(regionNames), own = lang === "az" ? null : regionNames(lang);
  const list = getCountries().map((code) => {
    const name = (own ? own.of(code) : COUNTRIES_AZ[code]) || code, dial = dialOf(code);
    return { code, name, dial, hay: [name, COUNTRIES_AZ[code], ...all.map((n) => n?.of(code)), ...(ALSO[code]?.split("|") ?? []), code].map((x) => fold(x || "")).join("|") };
  }).sort((a, b) => a.name.localeCompare(b.name, lang));
  lists.set(lang, list);
  return list;
}

/** The exact name comes first, then names that begin with the words, then names that contain them; digits look for the calling code. */
export function searchCountries(list: Country[], query: string): Country[] {
  const q = fold(query);
  if (!q) return list;
  if (/^\+?\d+$/.test(q)) {
    const d = digitsOf(q);
    return list.filter((c) => c.dial.startsWith(d)).sort((a, b) => a.dial.length - b.dial.length);
  }
  const rank = (c: Country) => (c.hay.split("|").includes(q) ? -1 : c.hay.split("|").some((n) => n.startsWith(q)) ? 0 : c.hay.includes(` ${q}`) ? 1 : c.hay.includes(q) ? 2 : 3);
  return list.map((c) => ({ c, r: rank(c) - (TOP.includes(c.code) ? 0.5 : 0) })).filter((x) => x.r < 2.5).sort((a, b) => a.r - b.r).map((x) => x.c);
}

/** The country used last on this device, else the one of the clock, else Azerbaijan. */
export function guessCountry(): CountryCode {
  try {
    const saved = localStorage.getItem(SAVED) as CountryCode | null;
    if (saved && getCountries().includes(saved)) return saved;
    return ZONES[Intl.DateTimeFormat().resolvedOptions().timeZone] || "AZ";
  } catch {
    return "AZ";
  }
}
export function rememberCountry(code: CountryCode) {
  try { localStorage.setItem(SAVED, code); } catch { /* private window */ }
}

const mainOf = (dial?: string) => (dial ? MAIN[dial] ?? getCountries().find((c) => dialOf(c) === dial) : undefined);
/** "+9" and "+99" are not yet the code of a country; "+90" and "+994" are. */
export function codeUnfinished(raw: string): boolean {
  if (!raw.trim().startsWith("+")) return false;
  const typed = new AsYouType();
  typed.input(raw);
  return !typed.getCallingCode();
}

/** What was typed or pasted → country + number without the country code. "+90 532…", "0090 532…" and "994501234567" bring their country along. */
export function readPhone(raw: string, country: CountryCode): { country: CountryCode; digits: string } {
  let d = digitsOf(raw);
  const s = raw.trim();
  let full = s.startsWith("+") ? d : d.startsWith("00") ? d.slice(2) : "";
  if (!full && d.length > 10 && d.startsWith(dialOf(country)) && parsePhoneNumberFromString(`+${d}`)?.isValid()) full = d;
  if (full) {
    const typed = new AsYouType();
    typed.input(`+${full}`);
    const n = typed.getNumber();
    const sameCode = full.startsWith(dialOf(country));   // +1 and +7 belong to several countries: keep the chosen one until the number says otherwise
    const found = n?.country || (sameCode ? country : (typed.getCountry() ?? mainOf(typed.getCallingCode())));
    if (!found) return { country, digits: full };
    country = found;
    d = full.slice(dialOf(found).length);
  }
  if (!d) return { country, digits: "" };
  const local = new AsYouType(country);
  local.input(d);
  return { country, digits: (d.length > 1 && local.getNumber()?.nationalNumber) || d };   // the trunk 0 of "050…" falls away
}

/** "501234567" → "50 123 45 67" */
export function formatLocal(digits: string, country: CountryCode): string {
  if (!digits) return "";
  const prefix = `+${dialOf(country)}`, out = new AsYouType().input(prefix + digits);
  return digitsOf(out) === digitsOf(prefix) + digits && out.startsWith(prefix) ? out.slice(prefix.length).trim() : digits;
}

export const toE164 = (digits: string, country: CountryCode) => (digits ? `+${dialOf(country)}${digits}` : "");
export const tooLong = (digits: string, country: CountryCode) => validatePhoneNumberLength(toE164(digits, country)) === "TOO_LONG";
/** Long enough to be a number of its country; whether it exists is for WhatsApp to say. */
export const phoneReady = (e164: string) => Boolean(parsePhoneNumberFromString(e164)?.isPossible());
export const prettyPhone = (e164: string) => parsePhoneNumberFromString(e164)?.formatInternational() || e164;
