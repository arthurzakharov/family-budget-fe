import { Avatar } from "@heroui/react";
import { useAccountLabel, useExpenses, useSideName } from "@client/context/expenses";
import { useI18n } from "@client/context/i18n";
import type { Account, AccountPurpose } from "@arthurzakharov/family-budget-be-client";

type IconAccount = Pick<Account, "id" | "name" | "kind" | "iconVersion">;

// Where an account's icon is served, through this site's /api (so the session cookie goes along);
// the version makes a new upload a new URL. null when it has none.
export const accountIconUrl = (account: Pick<Account, "id" | "iconVersion">) =>
  account.iconVersion ? `/api/expenses/accounts/${account.id}/icon?v=${account.iconVersion}` : null;

// An account's icon (its logo, once the admin has uploaded one), or else the first letter of its
// name: blue for bank accounts, green for cash. Sized to sit before the name in a line of text;
// `large` for the account form's preview, where `src` shows a picked file (null: none).
export function AccountIcon({
  account,
  large = false,
  src,
}: {
  account: IconAccount;
  large?: boolean;
  src?: string | null;
}) {
  const url = src === undefined ? accountIconUrl(account) : src;
  return (
    <Avatar
      size={large ? "md" : "sm"}
      color={account.kind === "cash" ? "success" : "accent"}
      variant="soft"
      className={large ? "shrink-0" : "size-5 shrink-0 text-[0.625rem]"}
    >
      {url && <Avatar.Image key={url} src={url} alt="" className="object-contain" />}
      <Avatar.Fallback>{account.name.trim().charAt(0).toUpperCase() || "?"}</Avatar.Fallback>
    </Avatar>
  );
}

// An account's icon, then its name (`label`, e.g. with its currency, when given).
export function AccountWithIcon({ account, label }: { account: IconAccount; label?: string }) {
  return (
    <span className="inline-flex min-w-0 items-center gap-1.5 align-middle">
      <AccountIcon account={account} />
      <span className="truncate">{label ?? account.name}</span>
    </span>
  );
}

// The account with this id, icon first; "?" when it is not (or no longer) there.
export function AccountName({ accountId }: { accountId: string }) {
  const { accounts } = useExpenses();
  const account = accounts.find(a => a.id === accountId);
  return account ? <AccountWithIcon account={account} /> : <>?</>;
}

// One side of a transaction: its account (icon, then name and purpose), or the world outside
// (its place, when given). `short` writes the purpose as a letter or two (e.g. "D" for the
// deposit), with the full name on hover.
export function SideName({
  accountId,
  purpose,
  placeId = null,
  short = false,
}: {
  accountId: string | null;
  purpose: AccountPurpose | null;
  placeId?: string | null;
  short?: boolean;
}) {
  const { t } = useI18n();
  const { accounts } = useExpenses();
  const sideName = useSideName();
  const account = accounts.find(a => a.id === accountId);
  const name = sideName(t, accountId, purpose, placeId, short);
  if (!account) return <>{name}</>;
  const label = <AccountWithIcon account={account} label={name} />;
  return short ? <span title={sideName(t, accountId, purpose, placeId)}>{label}</span> : label;
}

// Options for an account select: the icon, then the account's label; `text` stays plain for
// typing to search and for screen readers.
export function useAccountOptions() {
  const label = useAccountLabel();
  return (accounts: Account[], prefix = "") =>
    accounts.map(a => ({
      id: a.id,
      label: <AccountWithIcon account={a} label={`${prefix}${label(a)}`} />,
      text: `${prefix}${label(a)}`,
    }));
}
