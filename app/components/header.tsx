import { MobileNavigation } from "./navigation";
import { ThemeSwitcher } from "./theme-switcher";
import { roleLabels } from "../data/users";
import type { AppUser } from "../types/gym";
export function Header({ user }: { user: AppUser }) { return (
        <header className="flex h-24 items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-4 sm:px-8 xl:px-10">
          <div className="flex items-center gap-2 sm:gap-3"><MobileNavigation /><div><p className="text-xs font-semibold sm:text-sm">Gym Manager</p><p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block">Vaš svakodnevni partner u organizaciji</p></div></div>
          <div className="flex items-center gap-2 sm:gap-3"><ThemeSwitcher /><div className="hidden text-right sm:block"><p className="text-sm font-semibold">{user.name}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-300">{roleLabels[user.role]}</p></div><span className="flex size-10 items-center justify-center rounded-full bg-violet-100 dark:bg-violet-950 text-xs font-bold text-violet-700 dark:text-violet-300" aria-label={`${user.name}, ${roleLabels[user.role]}`}>{user.name.slice(0, 2).toUpperCase()}</span></div>
        </header>

); }
