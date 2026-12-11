import { useNavigate, useRouterState } from "@tanstack/react-router";
import { Tabs } from "@heroui/react";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { hasGroupTabs, visibleGroups } from "@client/utils/access";
import { canEdit } from "@shared/roles";
import type { Group, PublicUser } from "@arthurzakharov/family-budget-be-client";

// The pages that share this tab layout, and where each of their tabs lives. Deposit, ETF and crypto
// have no Manage records tab: editors change records right in the overview's tables.
type Section = "deposit" | "etf" | "crypto" | "moneyFlow";

const paths: Record<Section, { general: string; group: (id: string) => string; manage?: string }> = {
  deposit: { general: "/deposit", group: (id: string) => `/deposit/groups/${id}` },
  etf: { general: "/etf", group: (id: string) => `/etf/groups/${id}` },
  crypto: { general: "/crypto", group: (id: string) => `/crypto/groups/${id}` },
  moneyFlow: { general: "/money-flow", group: (id: string) => `/money-flow/groups/${id}`, manage: "/money-flow/manage" },
};

// Whether the user gets a tab per group on a page. On the savings pages only the admin does; the
// others only see their own groups' money, all of it on General.
export const hasSectionGroupTabs = (section: Section, user: PublicUser) =>
  section === "moneyFlow" ? hasGroupTabs(user) : user.role === "admin";

type Props = {
  section: Section;
  groups: Group[];
  // Tabs after Manage records for everyone who may change records (not viewers)
  editorTabs?: { to: "/money-flow/transfers"; label: string }[];
};

// Tabs of a money page: General, one per group the user may see (on the savings pages: the admin
// only), Manage records on Money flow and any further tabs (not for viewers). The admin's lists (coins, funds...) are in the settings. Each tab is a route; the selected tab
// follows the URL.
export function SectionTabs({ section, groups, editorTabs = [] }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: s => s.location.pathname.replace(/\/+$/, "") || "/" });
  const to = paths[section];
  const groupTabs = hasSectionGroupTabs(section, me) ? visibleGroups(me, groups) : [];
  const extra = canEdit(me) ? editorTabs : [];

  const tabs = [
    { id: to.general, label: t("tabs.general") },
    ...groupTabs.map(g => ({ id: to.group(g.id), label: g.name })),
    ...(canEdit(me) && to.manage ? [{ id: to.manage, label: t("tabs.manage") }] : []),
    ...extra.map(tab => ({ id: tab.to, label: t(tab.label) })),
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
