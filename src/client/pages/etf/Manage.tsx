import { useEtf } from "@client/context/etf";
import { SavingsRecords } from "@client/components/savings/SavingsRecords";

// Adding, editing and deleting money put into and taken out of ETFs: transfers to and from
// accounts' ETF purpose, so they show on the Transfers tab too. Only for admins and contributors.
export function EtfManage() {
  const { transactions, formatEtf } = useEtf();
  return <SavingsRecords purpose="etf" transactions={transactions} format={formatEtf} emptyText="etf.empty" />;
}
