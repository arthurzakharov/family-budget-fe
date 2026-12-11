import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Tabs } from "@heroui/react";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { hasGroupTabs, visibleGroups } from "@client/utils/access";
import type { Group } from "@arthurzakharov/family-budget-be-client";

// The pages that share this tab layout, and where each of their tabs lives.
const paths = {
  deposit: { general: "/deposit", group: (id: string) => `/deposit/groups/${id}` },
  etf: { general: "/etf", group: (id: string) => `/etf/groups/${id}` },
  crypto: { general: "/crypto", group: (id: string) => `/crypto/groups/${id}` },
  moneyFlow: { general: "/money-flow", group: (id: string) => `/money-flow/groups/${id}` },
} as const;

type Props = {
  section: keyof typeof paths;
  groups: Group[];
};

// Tabs of a money page: General and one per group, for the admin only. Everyone else sees just
// their own groups' money, all of it on General, so they get no tabs. Records are added and
// changed right in the overview's tables; the admin's lists (coins, funds...) are in the settings.
// Each tab is a route; the selected tab follows the URL.
export function SectionTabs({ section, groups }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname.replace(/\/+$/, "") || "/" });
  const to = paths[section];
  const groupTabs = hasGroupTabs(me) ? visibleGroups(me, groups) : [];

  const tabs = [
    { id: to.general, label: t("tabs.general") },
    ...groupTabs.map(g => ({ id: to.group(g.id), label: g.name })),
  ];

  // With a single tab there is nothing to switch between.
  if (tabs.length === 1) return null;

  return (
    <Tabs
      className="mb-6"
      selectedKey={pathname}
      onSelectionChange={key => navigate({ to: String(key) as never })}
    >
      <Tabs.ListContainer>
        <Tabs.List aria-label={t(`nav.${section}`)}>
          {tabs.map(tab => (
            <Tabs.Tab key={tab.id} id={tab.id} className="whitespace-nowrap">
              {tab.label}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
    </Tabs>
  );
}
