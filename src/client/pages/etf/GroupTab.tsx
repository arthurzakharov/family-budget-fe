import { getRouteApi } from "@tanstack/react-router";
import { Overview } from "@client/components/etf/Overview";

const route = getRouteApi("/protected/etf/groups/$groupId");

// The router has already checked that the group exists and the user may see it.
export function EtfGroupTab() {
  const { groupId } = route.useParams();
  return <Overview groupIds={[groupId]} />;
}
