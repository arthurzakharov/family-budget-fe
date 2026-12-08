import { Overview } from "@client/components/etf/Overview";
import { useCurrentUser } from "@client/context/auth";
import { useEtf } from "@client/context/etf";

// The admin sees every group here; everyone else only the groups they belong to.
export function EtfGeneral() {
  const me = useCurrentUser();
  const { groups, transactions } = useEtf();
  // Groups only known from transactions count too, so the admin sees all money.
  const ids = new Set([...groups.map(g => g.id), ...transactions.map(tx => tx.groupId)]);
  const groupIds = [...ids].filter(id => me.role === "admin" || me.groupIds.includes(id));
  return <Overview groupIds={groupIds} />;
}
