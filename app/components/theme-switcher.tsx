"use client";
import { useEffect, useRef } from "react";
import { Icon } from "./ui-icon";
import { isTheme, THEME_KEY, type ThemePreference } from "../lib/theme";

export function ThemeSwitcher() {
  const selectRef = useRef<HTMLSelectElement>(null);
  const preference = useRef<ThemePreference>("system");
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const dark = preference.current === "system" ? media.matches : preference.current === "dark";
      document.documentElement.dataset.theme = dark ? "dark" : "light";
      document.documentElement.style.colorScheme = dark ? "dark" : "light";
      if (selectRef.current) selectRef.current.value = preference.current;
    };
    const read = () => {
      let stored: unknown;
      try { stored = localStorage.getItem(THEME_KEY); } catch { /* Spremanje može biti onemogućeno u pregledniku. */ }
      preference.current = isTheme(stored) ? stored : "system";
      apply();
    };
    read();
    document.documentElement.dataset.themeReady = "true";
    media.addEventListener("change", apply);
    window.addEventListener("storage", read);
    return () => { media.removeEventListener("change", apply); window.removeEventListener("storage", read); };
  }, []);
  return <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-2"><Icon name="sun" className="theme-sun size-4" /><Icon name="moon" className="theme-moon size-4" /><label className="sr-only" htmlFor="theme">Tema sučelja</label><select ref={selectRef} id="theme" defaultValue="system" className="min-w-0 cursor-pointer bg-transparent text-xs" onChange={event => {
    const value = event.target.value;
    if (!isTheme(value)) return;
    preference.current = value;
    try { localStorage.setItem(THEME_KEY, value); } catch { /* Odabir i dalje vrijedi za otvorenu stranicu. */ }
    const dark = value === "system" ? matchMedia("(prefers-color-scheme: dark)").matches : value === "dark";
    document.documentElement.dataset.theme = dark ? "dark" : "light";
    document.documentElement.style.colorScheme = dark ? "dark" : "light";
  }}><option value="light">Svijetla</option><option value="dark">Tamna</option><option value="system">Sustav</option></select></div>;
}
