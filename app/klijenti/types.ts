export const genderLabels = { male: "Muško", female: "Žensko" } as const;
export type ClientGender = keyof typeof genderLabels;

export interface ClientRecord {
  id: string;
  first_name: string;
  last_name: string;
  phone: string | null;
  notes: string | null;
  is_active: boolean;
  gender: ClientGender | null;
  is_regular?: boolean;
  enrolled_on?: string | null;
}

export type ClientFormResult =
  | { ok: true; message: string; clientId?: string }
  | { ok: false; message: string };
