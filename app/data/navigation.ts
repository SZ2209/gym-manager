import type { IconName } from "../components/ui-icon";
import type { Permission } from "../types/gym";
export interface NavigationItem { label: string; href: string; icon: IconName; managementPermissions?: Permission[] }
// Sve stranice vidljive su trenerima; managementPermissions opisuje buduće administratorske radnje.
export const navigationItems: NavigationItem[] = [
  { label: "Nadzorna ploča", href: "/", icon: "dashboard" },
  { label: "Kalendar", href: "/kalendar", icon: "calendar" },
  { label: "Klijenti", href: "/klijenti", icon: "users" },
  { label: "Članarine", href: "/clanarine", icon: "card", managementPermissions: ["managePrices", "recordCashPayments", "viewFinances"] },
  { label: "Nedolasci", href: "/nedolasci", icon: "absent" },
  { label: "Raspored trenera", href: "/raspored-trenera", icon: "clock", managementPermissions: ["manageShifts"] },
  { label: "Postavke", href: "/postavke", icon: "settings", managementPermissions: ["manageAccounts"] },
];
