import { signOut } from "../login/actions";
import { MobileNavigation } from "./navigation";
import { StudioLogo } from "./studio-logo";
import { ThemeSwitcher } from "./theme-switcher";
import { roleLabels } from "../data/users";
import type { AppUser } from "../types/gym";
export function Header({ user }: { user: AppUser }) { return (
        <header className="relative flex h-24 items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 px-4 sm:px-8 xl:px-10">
          <div className="flex items-center gap-2 sm:gap-3"><MobileNavigation /><div className="hidden lg:block"><p className="text-xs font-semibold sm:text-sm">Gym Manager</p><p className="mt-1 hidden text-xs text-slate-500 dark:text-slate-400 sm:block">Vaš svakodnevni partner u organizaciji</p></div></div>
          <StudioLogo className="absolute left-1/2 w-12 -translate-x-1/2 lg:hidden" />
          <div className="flex items-center gap-2 sm:gap-3"><ThemeSwitcher /><div className="hidden text-right sm:block"><p className="text-sm font-semibold">{user.name}</p><p className="mt-1 text-xs text-slate-500 dark:text-slate-300">{roleLabels[user.role]}</p></div><span className="flex size-10 items-center justify-center rounded-full bg-blue-100 dark:bg-blue-900 text-xs font-bold text-blue-700 dark:text-blue-300" aria-label={`${user.name}, ${roleLabels[user.role]}`}>{user.name.slice(0, 2).toUpperCase()}</span><form action={signOut}><button type="submit" className="rounded-lg border border-slate-200 px-2 py-2 text-xs font-semibold hover:bg-slate-50 dark:border-slate-700 dark:hover:bg-slate-800 sm:px-3">Odjava</button></form></div>
        </header>

); }
