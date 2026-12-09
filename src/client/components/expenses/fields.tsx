import type { ReactNode } from "react";
import { useI18n } from "@client/context/i18n";
import { useExpenses } from "@client/context/expenses";
import { useAccountOptions } from "@client/components/AccountIcon";
import type { ToggleOption } from "@client/components/form";
import { moneySources } from "@shared/expenses";
import type { Account, MoneySource } from "@arthurzakharov/family-budget-be-client";

type SelectFieldApi = {
  SelectField: (props: {
    label: string;
    isRequired?: boolean;
    placeholder?: string;
    options: { id: string; label: ReactNode; text?: string }[];
  }) => ReactNode;
};

// Accounts with everyday money: the ones planned payments go through.
export const everyday = (accounts: Account[]) => accounts.filter(a => a.purposes.includes("current"));

// The first everyday account of a kind, or "" when there is none yet.
export const firstAccount = (accounts: Account[], kind: MoneySource) =>
  everyday(accounts).find(a => a.kind === kind)?.id ?? "";

// Options for picking any of the household's accounts: banks first, then cash.
export function useAllAccountOptions() {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const accountOptions = useAccountOptions();
  return [
    ...accountOptions(accounts.filter(a => a.kind === "bank")),
    ...accountOptions(
      accounts.filter(a => a.kind === "cash"),
      `${t("source.cash")}: `,
    ),
  ];
}

// The purposes to pick from for an account with several (e.g. everyday money and the deposit);
// null for an account with one, which is then that one.
export function usePurposeOptions() {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  return (accountId: string) => {
    const purposes = accounts.find(a => a.id === accountId)?.purposes ?? [];
    return purposes.length > 1 ? purposes.map(p => ({ id: p, label: t(`purpose.${p}`) })) : null;
  };
}

// Which everyday bank or cash account a planned payment's money goes through; the admin keeps the
// lists on the Accounts tab.
export function AccountField({ field, kind }: { field: SelectFieldApi; kind: MoneySource }) {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const accountOptions = useAccountOptions();
  const options = everyday(accounts).filter(a => a.kind === kind);
  return (
    <field.SelectField
      label={t(`accounts.label.${kind}`)}
      isRequired
      placeholder={t(options.length > 0 ? "accounts.select" : `accounts.noneYet.${kind}`)}
      options={accountOptions(options)}
    />
  );
}

// Bank account or cash, as joined buttons.
export function SourceToggle({ field }: { field: { ToggleField: (props: { label: string; options: ToggleOption[] }) => ReactNode } }) {
  const { t } = useI18n();
  return (
    <field.ToggleField
      label={t("source.label")}
      options={moneySources.map(source => ({ id: source, label: t(`source.${source}`), tone: "accent" }))}
    />
  );
}
