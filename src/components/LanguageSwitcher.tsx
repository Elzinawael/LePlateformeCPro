"use client";

import { useEffect, useState } from "react";
import { Globe2 } from "lucide-react";

type Locale = "fr" | "en" | "es" | "ar";
const labels: Record<Locale,string> = { fr:"FR", en:"EN", es:"ES", ar:"عربي" };
const rtlLocales: Locale[] = ["ar"];

export default function LanguageSwitcher() {
  const [locale,setLocale] = useState<Locale>("fr");
  useEffect(() => {
    const saved = window.localStorage.getItem("conduipro-locale") as Locale | null;
    if (saved && saved in labels) setLocale(saved);
  },[]);
  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = rtlLocales.includes(locale) ? "rtl" : "ltr";
    document.documentElement.dataset.locale = locale;
    window.localStorage.setItem("conduipro-locale",locale);
  },[locale]);
  return <label className="cp-language-switch" aria-label="Choisir la langue">
    <Globe2 size={15}/>
    <select value={locale} onChange={event=>setLocale(event.target.value as Locale)}>
      {(Object.keys(labels) as Locale[]).map(key=><option key={key} value={key}>{labels[key]}</option>)}
    </select>
  </label>;
}
