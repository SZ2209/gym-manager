import type { ReactNode } from "react";
import { Sidebar } from "./navigation";
import { Header } from "./header";
import type { AppUser } from "../types/gym";
export function AppShell({ children, user }: { children: ReactNode; user: AppUser }) {
  return <div className="flex min-h-screen"><a href="#sadrzaj" className="skip-link">Preskoči na sadržaj</a><Sidebar /><div className="min-w-0 flex-1"><Header user={user} />{children}</div></div>;
}
