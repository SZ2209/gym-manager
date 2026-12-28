"use client";
import Link from "next/link";
import { Icon } from "./ui-icon";
import { StudioLogo } from "./studio-logo";

import { usePathname } from "next/navigation";
import { navigationItems } from "../data/navigation";
function NavigationItems({ close }: { close?: () => void }) {
  const pathname = usePathname();
  return <nav aria-label="Glavna navigacija" className="space-y-2">{navigationItems.map(({ label, icon, href }) => {
    const active = href === "/" ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
    return <Link key={href} href={href} onClick={close} aria-current={active ? "page" : undefined} className={`flex items-center gap-3 rounded-xl px-4 py-3 text-sm ${active ? "bg-blue-50 dark:bg-blue-900 font-semibold text-blue-700 dark:text-blue-300" : "text-slate-500 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"}`}><Icon name={icon} />{label}</Link>;
  })}</nav>;
}
export function Sidebar() {
  return <aside className="hidden w-64 shrink-0 flex-col border-r border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 lg:flex"><Link href="/" className="flex h-32 items-center justify-center px-7"><StudioLogo className="w-24" /><span className="sr-only"> – početna</span></Link><div className="px-4 pt-6"><p className="mb-4 px-4 text-xs font-semibold tracking-[0.18em] text-slate-500 dark:text-slate-400">RADNI PROSTOR</p><NavigationItems /></div><div className="mx-5 mt-auto mb-6 rounded-xl border border-blue-100 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-900/60 p-4"><span className="text-xs font-semibold text-blue-700 dark:text-blue-300">Sve na jednom mjestu.</span><p className="mt-2 text-xs leading-5 text-slate-500 dark:text-slate-300">Više vremena za klijente.<br />Manje vremena za administraciju.</p></div><p className="px-8 pb-6 text-xs text-slate-500 dark:text-slate-400">Gym Manager · Pregled sučelja</p></aside>;
}
export function MobileNavigation() {
  return <details className="mobile-navigation relative lg:hidden"><summary aria-label="Otvori navigaciju" className="cursor-pointer list-none rounded-lg border border-slate-200 dark:border-slate-700 p-2"><Icon name="menu" /></summary><div className="absolute top-12 left-0 z-20 w-64 rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-3 shadow-xl"><NavigationItems close={() => { document.querySelector<HTMLDetailsElement>(".mobile-navigation")?.removeAttribute("open"); }} /><p className="px-4 pt-3 text-xs text-slate-500 dark:text-slate-400">Ostale sekcije su u pripremi.</p></div></details>;
}
