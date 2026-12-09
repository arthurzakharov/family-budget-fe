import { useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, type LinkProps } from "@tanstack/react-router";
import { Card, Skeleton, Tabs } from "@heroui/react";
import { ChartAreaStacked, ChartLine, ChevronRight, Receipt, Sack, Vault } from "@gravity-ui/icons";
import { none, queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { useDeposit } from "@client/context/deposit";
import { useEtf } from "@client/context/etf";
import { useCrypto } from "@client/context/crypto";
import { useMoney } from "@client/context/currency";
import { AccountWithIcon } from "@client/components/AccountIcon";
import { useFundTotals } from "@client/components/etf/Split";
import { MultiSelectField, PageHeader } from "@client/components/ui";
import { WEALTH_PARTS } from "@client/pages/WealthSettings";
import { visibleGroups } from "@client/utils/access";
import { formatCents } from "@client/utils/format";
import { convertCents } from "@shared/currencies";
import { summarizeCrypto } from "@shared/crypto";
import { forGroups } from "@shared/interest";
import { signedAmount } from "@shared/transactions";
import type { Group, WealthPart } from "@arthurzakharov/family-budget-be-client";

// The home screen: a summary with the household's total wealth on top, then one panel per part of
// it (money flow, the deposit, ETFs, crypto) with its current state. Each panel has a tab per group
// the user sees and opens its page when clicked.
export function Home() {
  const { t } = useI18n();
  const me = useCurrentUser();
  const groups = visibleGroups(me, useQuery(queries.groups).data ?? none);
  return (
    <>
      <PageHeader title={t("nav.home")} />
      <div className="flex flex-col gap-4">
        <Panel title={t("home.summary")} icon={Sack}>
          <GroupTabs groups={groups} label={t("home.summary")}>
            {groupId => <Summary groupId={groupId} />}
          </GroupTabs>
        </Panel>
        <div className="grid gap-4 lg:grid-cols-2">
          <Panel title={t("nav.moneyFlow")} icon={Receipt} to="/money-flow">
            <GroupTabs groups={groups} label={t("nav.moneyFlow")}>
              {() => <MoneyFlowState />}
            </GroupTabs>
          </Panel>
          <Panel title={t("nav.deposit")} icon={Vault} to="/deposit">
            <GroupTabs groups={groups} label={t("nav.deposit")}>
              {groupId => <DepositState groupId={groupId} />}
            </GroupTabs>
          </Panel>
          <Panel title={t("nav.etf")} icon={ChartAreaStacked} to="/etf">
            <GroupTabs groups={groups} label={t("nav.etf")}>
              {groupId => <EtfState groupId={groupId} />}
            </GroupTabs>
          </Panel>
          <Panel title={t("nav.crypto")} icon={ChartLine} to="/crypto">
            <GroupTabs groups={groups} label={t("nav.crypto")}>
              {groupId => <CryptoState groupId={groupId} />}
            </GroupTabs>
          </Panel>
        </div>
      </div>
    </>
  );
}

// A card with a title; with `to`, clicking it (anywhere but its tabs) opens that page.
function Panel({
  title,
  icon: Icon,
  to,
  children,
}: {
  title: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  to?: NonNullable<LinkProps["to"]>;
  children: ReactNode;
}) {
  const navigate = useNavigate();
  const heading = (
    <span className="flex items-center gap-3">
      <span className="flex size-10 shrink-0 items-center justify-center rounded-2xl bg-accent-soft text-accent">
        <Icon className="size-5" />
      </span>
      <span className="text-lg font-semibold">{title}</span>
      {to && <ChevronRight className="ml-auto size-5 text-muted" />}
    </span>
  );
  return (
    <Card
      className={to ? "cursor-pointer transition-colors hover:bg-default" : undefined}
      onClick={to ? () => void navigate({ to }) : undefined}
    >
      <Card.Content className="gap-4">
        {to ? (
          // The link keeps the panel reachable by keyboard; a click elsewhere on the card does the same.
          <Link to={to} className="rounded-xl focus-visible:outline-2 focus-visible:outline-accent">
            {heading}
          </Link>
        ) : (
          heading
        )}
        {children}
      </Card.Content>
    </Card>
  );
}

// A tab per group, each showing `children` for it; with one group, just its content.
function GroupTabs({
  groups,
  label,
  children,
}: {
  groups: Group[];
  label: string;
  children: (groupId: string) => ReactNode;
}) {
  if (groups.length === 0) return null;
  if (groups.length === 1) return <>{children(groups[0]!.id)}</>;
  return (
    // Picking a tab stays on the home screen.
    <div onClick={e => e.stopPropagation()}>
      <Tabs>
        <Tabs.ListContainer className="mb-4">
          <Tabs.List aria-label={label}>
            {groups.map(g => (
              <Tabs.Tab key={g.id} id={g.id} className="whitespace-nowrap">
                {g.name}
                <Tabs.Indicator />
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </Tabs.ListContainer>
        {groups.map(g => (
          <Tabs.Panel key={g.id} id={g.id}>
            {children(g.id)}
          </Tabs.Panel>
        ))}
      </Tabs>
    </div>
  );
}

// One figure: its label on the left, the amount on the right.
function Line({ label, value, tone, strong }: { label: ReactNode; value: ReactNode; tone?: "success" | "danger"; strong?: boolean }) {
  const color = tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : "";
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className={strong ? "font-medium" : "text-muted"}>{label}</span>
      <span className={`tabular-nums ${strong ? "text-lg font-semibold" : ""} ${color}`}>{value}</span>
    </div>
  );
}

const toneOf = (cents: number) => (cents < 0 ? "danger" : cents > 0 ? "success" : undefined);

function Lines({ isLoading, children }: { isLoading: boolean; children: ReactNode }) {
  if (isLoading) {
    return (
      <div className="flex flex-col gap-2">
        <Skeleton className="h-6 w-full rounded-lg" />
        <Skeleton className="h-6 w-2/3 rounded-lg" />
      </div>
    );
  }
  return <div className="flex flex-col divide-y divide-separator">{children}</div>;
}

// Each part of a group's wealth now, in cents of the default currency; null while a currency has
// no exchange rate. Money in the accounts belongs to the whole household, so every group counts
// all of it.
function useWealth() {
  const { convert } = useMoney();
  const expenses = useExpenses();
  const deposit = useDeposit();
  const etf = useEtf();
  const crypto = useCrypto();
  const everyday = expenses.accounts.filter(a => a.purposes.includes("current"));
  const sum = (amounts: (number | null)[]) =>
    amounts.some(a => a === null) ? null : amounts.reduce<number>((total, a) => total + (a ?? 0), 0);
  return {
    isLoading: expenses.isLoading || deposit.isLoading || etf.isLoading || crypto.isLoading,
    partsOf: (groupId: string): Record<WealthPart, number | null> => {
      const etfShown = etf.transactions.filter(tx => tx.groupId === groupId);
      const coins = crypto.transactions.filter(tx => tx.groupId === groupId);
      return {
        moneyFlow: sum(everyday.map(a => convertCents(convert, a.balanceCents, a.currency))),
        deposit: convertCents(convert, forGroups(deposit.interest, [groupId]).balance, deposit.currency),
        etf: convertCents(convert, etfShown.reduce((total, tx) => total + signedAmount(tx), 0), etfShown[0]?.currency ?? deposit.currency),
        // Crypto's worth is in whole units of the default currency.
        crypto: Math.round(summarizeCrypto(coins, crypto.prices, convert, [groupId]).value * 100),
      };
    },
  };
}

// A group's total wealth: the parts the admin picked, or those the user picks here (only for now).
function Summary({ groupId }: { groupId: string }) {
  const { t } = useI18n();
  const { formatBaseCents } = useMoney();
  const settings = useQuery(queries.wealth);
  const [picked, setPicked] = useState<WealthPart[] | null>(null);
  const included = picked ?? settings.data?.parts ?? WEALTH_PARTS;
  const { isLoading, partsOf } = useWealth();
  const parts = partsOf(groupId);
  const total = included.reduce<number | null>((sum, p) => (sum === null || parts[p] === null ? null : sum + parts[p]), 0);
  return (
    <div className="flex flex-col gap-4" onClick={e => e.stopPropagation()}>
      <div className="grid items-end gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <span className="text-sm text-muted">{t("home.totalWealth")}</span>
          {isLoading ? (
            <Skeleton className="h-9 w-40 rounded-lg" />
          ) : (
            <span className="text-3xl font-semibold tabular-nums text-accent">{total === null ? "—" : formatBaseCents(total)}</span>
          )}
        </div>
        <MultiSelectField
          label={t("wealth.parts")}
          placeholder={t("wealth.nothing")}
          value={included}
          onChange={keys => setPicked(WEALTH_PARTS.filter(p => keys.includes(p)))}
          options={WEALTH_PARTS.map(p => ({ id: p, label: t(`wealth.part.${p}`) }))}
        />
      </div>
      <Lines isLoading={isLoading}>
        {included.map(p => (
          <Line key={p} label={t(`wealth.part.${p}`)} value={parts[p] === null ? "—" : formatBaseCents(parts[p])} />
        ))}
      </Lines>
    </div>
  );
}

// What each account holds today as everyday money, and all of them together. The same for every
// group: an account's money belongs to the whole household.
function MoneyFlowState() {
  const { t } = useI18n();
  const { accounts, isLoading } = useExpenses();
  const { convert, formatBaseCents } = useMoney();
  const everyday = accounts.filter(a => a.purposes.includes("current"));
  const converted = everyday.map(a => convertCents(convert, a.balanceCents, a.currency));
  const total = converted.some(c => c === null) ? null : converted.reduce<number>((sum, c) => sum + (c ?? 0), 0);
  return (
    <Lines isLoading={isLoading}>
      {everyday.map(a => (
        <Line key={a.id} label={<AccountWithIcon account={a} />} value={formatCents(a.balanceCents, a.currency)} />
      ))}
      <Line label={t("home.accountsTotal")} value={total === null ? "—" : formatBaseCents(total)} strong />
    </Lines>
  );
}

// The group's deposit: what it put in (less what it took out), the interest it earned after tax,
// and what the deposit holds for it now.
function DepositState({ groupId }: { groupId: string }) {
  const { t } = useI18n();
  const { transactions, interest, formatDeposit, isLoading } = useDeposit();
  const view = forGroups(interest, [groupId]);
  const putIn = transactions.filter(tx => tx.groupId === groupId).reduce((sum, tx) => sum + signedAmount(tx), 0);
  return (
    <Lines isLoading={isLoading}>
      <Line label={t("home.putIn")} value={formatDeposit(putIn)} />
      <Line label={t("totals.interestAfterTax")} value={formatDeposit(view.net)} tone={toneOf(view.net)} />
      <Line label={t("totals.balance")} value={formatDeposit(view.balance)} strong />
    </Lines>
  );
}

// The group's ETF savings: how much went into each fund, and in total.
function EtfState({ groupId }: { groupId: string }) {
  const { t } = useI18n();
  const { transactions, formatEtf, isLoading } = useEtf();
  const shown = transactions.filter(tx => tx.groupId === groupId);
  const funds = useFundTotals(shown);
  const invested = shown.reduce((sum, tx) => sum + signedAmount(tx), 0);
  return (
    <Lines isLoading={isLoading}>
      {funds.map(f => (
        <Line key={f.id} label={f.name} value={formatEtf(f.cents)} />
      ))}
      <Line label={t("etf.invested")} value={formatEtf(invested)} strong />
    </Lines>
  );
}

// The group's crypto: money put in, what the coins are worth now, and the gain or loss.
function CryptoState({ groupId }: { groupId: string }) {
  const { t } = useI18n();
  const { transactions, prices, isLoading } = useCrypto();
  const { convert, formatBase } = useMoney();
  const summary = summarizeCrypto(
    transactions.filter(tx => tx.groupId === groupId),
    prices,
    convert,
    [groupId],
  );
  const gain = summary.value - summary.added;
  return (
    <Lines isLoading={isLoading}>
      <Line label={t("crypto.added")} value={formatBase(summary.added)} />
      <Line label={t("crypto.gain")} value={formatBase(gain)} tone={toneOf(gain)} />
      <Line label={t("crypto.value")} value={formatBase(summary.value)} strong />
    </Lines>
  );
}
