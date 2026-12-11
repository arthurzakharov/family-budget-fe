import { useExpenses } from "@client/context/expenses";
import { useDeposit } from "@client/context/deposit";
import { useEtf } from "@client/context/etf";
import { useCrypto } from "@client/context/crypto";
import { useMoney } from "@client/context/currency";
import { convertCents } from "@shared/currencies";
import { summarizeCrypto } from "@shared/crypto";
import { forGroups } from "@shared/interest";
import { signedAmount } from "@shared/transactions";
import type { WealthPart } from "@arthurzakharov/family-budget-be-client";

// Every part of the household's wealth, in the order totals list them.
export const WEALTH_PARTS: WealthPart[] = ["moneyFlow", "deposit", "etf", "crypto"];

// How many records a part has, and the day of the latest ("YYYY-MM-DD"; null for none).
export type PartRecords = { count: number; last: string | null };

// Each part of the wealth now, in cents of the default currency, for some groups together; null
// while a currency has no exchange rate. Money in the accounts belongs to the whole household, so
// every group counts all of it (once, however many groups).
export function useWealth() {
  const { convert } = useMoney();
  const expenses = useExpenses();
  const deposit = useDeposit();
  const etf = useEtf();
  const crypto = useCrypto();
  const everyday = expenses.accounts.filter(a => a.purposes.includes("current"));
  const sum = (amounts: (number | null)[]) =>
    amounts.some(a => a === null) ? null : amounts.reduce<number>((total, a) => total + (a ?? 0), 0);
  const records = (days: { date: string }[]): PartRecords => ({
    count: days.length,
    last: days.reduce<string | null>((latest, r) => (latest === null || r.date > latest ? r.date : latest), null),
  });
  return {
    isLoading: expenses.isLoading || deposit.isLoading || etf.isLoading || crypto.isLoading,
    partsOf: (groupIds: string[]): Record<WealthPart, number | null> => {
      const etfShown = etf.transactions.filter(tx => groupIds.includes(tx.groupId));
      const coins = crypto.transactions.filter(tx => groupIds.includes(tx.groupId));
      return {
        moneyFlow: sum(everyday.map(a => convertCents(convert, a.balanceCents, a.currency))),
        deposit: convertCents(convert, forGroups(deposit.interest, groupIds).balance, deposit.currency),
        etf: convertCents(
          convert,
          etfShown.reduce((total, tx) => total + signedAmount(tx), 0),
          etfShown[0]?.currency ?? deposit.currency,
        ),
        // Crypto's worth is in whole units of the default currency.
        crypto: Math.round(summarizeCrypto(coins, crypto.prices, convert, groupIds).value * 100),
      };
    },
    // Every record of each part the user sees.
    records: {
      moneyFlow: records(expenses.transactions),
      deposit: records(deposit.transactions),
      etf: records(etf.transactions),
      crypto: records(crypto.transactions),
    } satisfies Record<WealthPart, PartRecords>,
  };
}
