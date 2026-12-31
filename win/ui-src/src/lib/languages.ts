// 100 supported translation languages. Free tier sees the first 20.
export type LangCode = string;

export interface Language {
  code: LangCode;
  name: string; // English name
  native: string; // Native name
}

export const LANGUAGES: Language[] = [
  { code: "zh", name: "Simplified Chinese", native: "简体中文" },
  { code: "zh-Hant", name: "Traditional Chinese", native: "繁體中文" },
  { code: "en", name: "English", native: "English" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "fr", name: "French", native: "Français" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "th", name: "Thai", native: "ไทย" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "id", name: "Indonesian", native: "Bahasa Indonesia" },
  { code: "ms", name: "Malay", native: "Bahasa Melayu" },
  { code: "tr", name: "Turkish", native: "Türkçe" },
  { code: "nl", name: "Dutch", native: "Nederlands" },
  { code: "pl", name: "Polish", native: "Polski" },
  // — VIP tier below —
  { code: "sv", name: "Swedish", native: "Svenska" },
  { code: "no", name: "Norwegian", native: "Norsk" },
  { code: "da", name: "Danish", native: "Dansk" },
  { code: "fi", name: "Finnish", native: "Suomi" },
  { code: "cs", name: "Czech", native: "Čeština" },
  { code: "el", name: "Greek", native: "Ελληνικά" },
  { code: "he", name: "Hebrew", native: "עברית" },
  { code: "hu", name: "Hungarian", native: "Magyar" },
  { code: "ro", name: "Romanian", native: "Română" },
  { code: "sk", name: "Slovak", native: "Slovenčina" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
  { code: "bg", name: "Bulgarian", native: "Български" },
  { code: "hr", name: "Croatian", native: "Hrvatski" },
  { code: "sr", name: "Serbian", native: "Српски" },
  { code: "sl", name: "Slovenian", native: "Slovenščina" },
  { code: "lt", name: "Lithuanian", native: "Lietuvių" },
  { code: "lv", name: "Latvian", native: "Latviešu" },
  { code: "et", name: "Estonian", native: "Eesti" },
  { code: "is", name: "Icelandic", native: "Íslenska" },
  { code: "ga", name: "Irish", native: "Gaeilge" },
  { code: "cy", name: "Welsh", native: "Cymraeg" },
  { code: "eu", name: "Basque", native: "Euskara" },
  { code: "ca", name: "Catalan", native: "Català" },
  { code: "gl", name: "Galician", native: "Galego" },
  { code: "af", name: "Afrikaans", native: "Afrikaans" },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "yo", name: "Yoruba", native: "Yorùbá" },
  { code: "zu", name: "Zulu", native: "isiZulu" },
  { code: "ig", name: "Igbo", native: "Igbo" },
  { code: "ha", name: "Hausa", native: "Hausa" },
  { code: "so", name: "Somali", native: "Soomaali" },
  { code: "mg", name: "Malagasy", native: "Malagasy" },
  { code: "fa", name: "Persian", native: "فارسی" },
  { code: "ur", name: "Urdu", native: "اردو" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "ta", name: "Tamil", native: "தமிழ்" },
  { code: "te", name: "Telugu", native: "తెలుగు" },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ" },
  { code: "ml", name: "Malayalam", native: "മലയാളം" },
  { code: "mr", name: "Marathi", native: "मराठी" },
  { code: "ne", name: "Nepali", native: "नेपाली" },
  { code: "si", name: "Sinhala", native: "සිංහල" },
  { code: "my", name: "Burmese", native: "မြန်မာ" },
  { code: "km", name: "Khmer", native: "ខ្មែរ" },
  { code: "lo", name: "Lao", native: "ລາວ" },
  { code: "tl", name: "Tagalog", native: "Tagalog" },
  { code: "ceb", name: "Cebuano", native: "Cebuano" },
  { code: "haw", name: "Hawaiian", native: "ʻŌlelo Hawaiʻi" },
  { code: "mn", name: "Mongolian", native: "Монгол" },
  { code: "kk", name: "Kazakh", native: "Қазақ тілі" },
  { code: "uz", name: "Uzbek", native: "Oʻzbek" },
  { code: "az", name: "Azerbaijani", native: "Azərbaycanca" },
  { code: "ka", name: "Georgian", native: "ქართული" },
  { code: "hy", name: "Armenian", native: "Հայերեն" },
  { code: "sq", name: "Albanian", native: "Shqip" },
  { code: "mk", name: "Macedonian", native: "Македонски" },
  { code: "bs", name: "Bosnian", native: "Bosanski" },
  { code: "mt", name: "Maltese", native: "Malti" },
  { code: "lb", name: "Luxembourgish", native: "Lëtzebuergesch" },
  { code: "fo", name: "Faroese", native: "Føroyskt" },
  { code: "gd", name: "Scottish Gaelic", native: "Gàidhlig" },
  { code: "co", name: "Corsican", native: "Corsu" },
  { code: "fy", name: "Frisian", native: "Frysk" },
  { code: "sn", name: "Shona", native: "Shona" },
  { code: "ny", name: "Chichewa", native: "Chichewa" },
  { code: "st", name: "Sesotho", native: "Sesotho" },
  { code: "xh", name: "Xhosa", native: "isiXhosa" },
  { code: "eo", name: "Esperanto", native: "Esperanto" },
  { code: "la", name: "Latin", native: "Latina" },
  { code: "yi", name: "Yiddish", native: "ייִדיש" },
  { code: "jw", name: "Javanese", native: "Basa Jawa" },
  { code: "su", name: "Sundanese", native: "Basa Sunda" },
  { code: "ps", name: "Pashto", native: "پښتو" },
  { code: "sd", name: "Sindhi", native: "سنڌي" },
  { code: "tg", name: "Tajik", native: "Тоҷикӣ" },
  { code: "ky", name: "Kyrgyz", native: "Кыргызча" },
  { code: "tk", name: "Turkmen", native: "Türkmen" },
  { code: "ug", name: "Uyghur", native: "ئۇيغۇرچە" },
  { code: "bo", name: "Tibetan", native: "བོད་ཡིག" },
];

export const AUTO_DETECT: Language = { code: "auto", name: "Auto detect", native: "自动检测" };

export function getLang(code: string): Language | undefined {
  return LANGUAGES.find((l) => l.code === code);
}

export type Tier = "free" | "starter" | "pro" | "elite";

export function visibleLanguages(tier: Tier): Language[] {
  return tier === "free" ? LANGUAGES.slice(0, 20) : LANGUAGES;
}

export function languageLabel(code: string): string {
  const match = LANGUAGES.find((l) => l.code === code.toLowerCase() || l.code === code);
  if (!match) return code.toUpperCase();
  if (match.code === "zh" || match.code === "zh-Hant" || match.code === "en") return match.native;
  return `${match.native} · ${match.name}`;
}
