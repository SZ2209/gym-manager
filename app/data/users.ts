import type { AppUser, Permission, UserRole } from "../types/gym";
export const users: AppUser[] = [
  { id: "domagoj", name: "Domagoj", role: "administrator" },
  { id: "filip", name: "Filip", role: "trainer" },
  { id: "luka", name: "Luka", role: "trainer" },
];
// Privremeni izvor profila; kasnije zamijeniti Supabase korisničkim profilom.
export const currentUser: AppUser = users[0];
export const roleLabels: Record<UserRole, string> = { administrator: "Glavni administrator", trainer: "Trener" };
const trainerPermissions: Permission[] = ["viewClients", "viewSessions", "addParticipants", "editReservations", "recordAbsences", "editClientBasics"];
// Opis budućih ovlasti, bez provedbe autorizacije u ovoj fazi.
export const rolePermissions: Record<UserRole, readonly Permission[]> = {
  trainer: trainerPermissions,
  administrator: [...trainerPermissions, "manageShifts", "managePrices", "recordCashPayments", "viewFinances", "manageAccounts"],
};
