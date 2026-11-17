import type { ReactNode } from "react";
import { Sidebar } from "./navigation";
import { Header } from "./header";
import { currentUser } from "../data/users";
export function AppShell({ children }: { children: ReactNode }) {
  return <div className="flex min-h-screen"><a href="#sadrzaj" className="skip-link">Preskoči na sadržaj</a><Sidebar /><div className="min-w-0 flex-1"><Header user={currentUser} />{children}</div></div>;
}
