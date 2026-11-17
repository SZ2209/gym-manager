export type ThemePreference = "light" | "dark" | "system";
export const THEME_KEY = "gym-manager-theme";
export function isTheme(value: unknown): value is ThemePreference { return value === "light" || value === "dark" || value === "system"; }
// Izvršava se u <head> prije prikaza sadržaja, bez čekanja hidratacije.
export const themeInitScript = `(()=>{let t='system';try{const v=localStorage.getItem('${THEME_KEY}');if(['light','dark','system'].includes(v))t=v}catch{}const d=t==='system'?matchMedia('(prefers-color-scheme: dark)').matches:t==='dark';document.documentElement.dataset.theme=d?'dark':'light';document.documentElement.style.colorScheme=d?'dark':'light'})()`;
