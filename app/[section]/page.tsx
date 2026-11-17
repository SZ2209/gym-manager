import { notFound } from "next/navigation";
import { navigationItems } from "../data/navigation";
import { Icon } from "../components/ui-icon";
export function generateStaticParams() {
  return navigationItems.filter(item => item.href !== "/").map(item => ({ section: item.href.slice(1) }));
}
export default async function SectionPage({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  const item = navigationItems.find(item => item.href === `/${section}`);
  if (!item) notFound();
  return <main id="sadrzaj" className="mx-auto max-w-[1500px] px-5 py-8 sm:px-8 lg:py-10 xl:px-10"><h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{item.label}</h1><section className="mt-8 rounded-2xl border border-slate-200/80 dark:border-slate-700/80 bg-white dark:bg-slate-900 p-8"><span className="mb-5 flex size-10 items-center justify-center rounded-xl bg-violet-50 dark:bg-violet-950 text-violet-600 dark:text-violet-300"><Icon name={item.icon} /></span><h2 className="font-semibold">Stranica je u pripremi</h2><p className="mt-2 text-sm text-slate-500 dark:text-slate-300">Ovdje će biti dostupan pregled i upravljanje ovom sekcijom. Poslovne funkcionalnosti dolaze u sljedećoj fazi.</p></section></main>;
}
