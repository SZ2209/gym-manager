"use client";

import { useEffect, useState } from "react";
import { loadClientMembershipType } from "@/app/clanarine/actions";
import { planLabels } from "@/app/clanarine/billing";

export function ClientMembershipLabel({ clientId }: { clientId: string }) {
  const [result, setResult] = useState<Awaited<ReturnType<typeof loadClientMembershipType>>>();
  useEffect(() => {
    let active = true;
    loadClientMembershipType(clientId).then((data) => {
      if (active) setResult(data);
    }).catch(() => {
      if (active) setResult({ error: "Članarina nije dostupna." });
    });
    return () => { active = false; };
  }, [clientId]);
  if (!result) return "Učitavanje…";
  if (result.error) return result.error;
  if (!result.membership) return "Bez članarine";
  const { plan, isFree } = result.membership;
  return isFree ? `${planLabels[plan]} · besplatno` : planLabels[plan];
}
