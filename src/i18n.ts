import { Loader } from "iloader-native";
import { pref } from "./store";
import en from "./locales/en.json";

const languages = [
  ["hyw_am", "Արեւմտեահայերէն"],
  ["az", "Azərbaycan"],
  ["ca", "Català"],
  ["en", "English"],
  ["el", "Ελληνικά"],
  ["hye_am", "Արևելյահայերեն"],
  ["es", "Español"],
  ["it", "Italiano"],
  ["ge", "ქართული"],
  ["de", "Deutsch"],
  ["de_ch", "Schweizerdeutsch"],
  ["fr", "Français"],
  ["pl", "Polski"],
  ["nl", "Nederlands"],
  ["vi", "Tiếng Việt"],
  ["ru", "Русский"],
  ["uk", "Українська"],
  ["ro", "Română"],
  ["ar", "العربية"],
  ["tr", "Türkçe"],
  ["zh_tw", "繁體中文"],
  ["zh_cn", "简体中文"],
  ["ko", "한국어"],
  ["zh_hk", "粵語（香港）"],
  ["ja", "日本語"],
  ["cs_cz", "Čeština"],
  ["sv", "Svenska"],
  ["hu", "Magyar"],
  ["kh", "ភាសាខ្មែរ"],
  ["id", "Bahasa Indonesia"],
  ["pt_pt", "Português (Portugal)"],
  ["pt_br", "Português (Brasileiro)"],
  ["th", "ภาษาไทย"],
] as const;

// Mirror the README language switcher, then keep the remaining upstream
// codes in their existing order. Saved codes never depend on row positions.
const featured = ["en", "es", "de", "fr", "zh_cn", "ja"];
const rank = (code: string) => {
  const index = featured.indexOf(code);
  return index < 0 ? featured.length : index;
};
export const sortedLanguages = [...languages].sort((a, b) =>
  rank(a[0]) - rank(b[0]) || a[0].localeCompare(b[0]),
);

// Keep the English fallback and just the active translation in QuickJS.
// Locale assets are embedded in the binary, so switching needs no I/O.
let active: { language: string; values: unknown } | undefined;
function resources(language: string) {
  if (language === "en") return en;
  if (active?.language !== language) {
    active = { language, values: JSON.parse(Loader.translation(language)) };
  }
  return active.values;
}

function lookup(language: string, key: string) {
  let value: unknown = resources(language);
  for (const part of key.split(".")) {
    if (!value || typeof value !== "object") return;
    value = (value as Record<string, unknown>)[part];
  }
  return value;
}

export function translate(key: string, vars: Record<string, unknown> = {}) {
  const selected = lookup(pref("lang", "en"), key);
  const translated = typeof selected === "string" ? selected.trim().length > 0
    : Array.isArray(selected) && selected.length > 0;
  const value = translated ? selected : lookup("en", key);
  const format = (s: string) => s.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, name) => String(vars[name] ?? match));
  if (Array.isArray(value)) return value.filter(s => typeof s === "string").map(format);
  return typeof value === "string" ? format(value) : key;
}

export function t(key: string, vars?: Record<string, unknown>): string {
  const result = translate(key, vars);
  return typeof result === "string" ? result : result.join("\n");
}
