export type UserRole = "administrator" | "trainer";
export interface AppUser { id: string; name: string; role: UserRole }
export type Permission = "viewClients" | "viewSessions" | "addParticipants" | "editReservations" | "recordAbsences" | "editClientBasics" | "manageShifts" | "managePrices" | "recordCashPayments" | "viewFinances" | "manageAccounts";
export type Attendance = "pending" | "assumed" | "absent" | "cancelled";
export interface Participant { clientId: string; attendance: Attendance }
interface SessionBase { id: string; time: string; end: string; coachId: string; participants: Participant[]; state: "completed" | "upcoming" | "cancelled" }
export type TrainingSession = SessionBase & (
  | { kind: "male-group" | "female-group"; capacity: number; schedule: { weekdays: number[]; time: string }; clientName?: never }
  | { kind: "individual"; clientName: string; capacity?: never; schedule?: never }
);
