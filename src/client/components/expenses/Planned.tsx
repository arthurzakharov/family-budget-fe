import { ArrowLeft, ArrowRight, Clock } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import { useCategoryName, usePlaceName } from "@client/context/expenses";
import { SideName } from "@client/components/AccountIcon";
import type { AccountPurpose, TransactionKind } from "@arthurzakharov/family-budget-be-client";

type Sides = {
  fromAccountId: string | null;
  fromPurpose: AccountPurpose | null;
  toAccountId: string | null;
  toPurpose: AccountPurpose | null;
  placeId: string | null;
};

// Marks a transaction that fulfils a planned payment.
export function PlannedIcon() {
  const { t } = useI18n();
  return (
    <span title={t("expenses.planned")} aria-label={t("expenses.planned")} className="inline-flex text-accent">
      <Clock className="size-3.5" />
    </span>
  );
}

// What a planned payment is: its category (a transfer has none) and place, then its note.
export function PlannedTitle({
  record,
}: {
  record: { kind: TransactionKind; categoryId: string | null; placeId: string | null; note: string };
}) {
  const { t } = useI18n();
  const categoryName = useCategoryName();
  const placeName = usePlaceName()(record.placeId);
  const title = record.kind === "transfer" ? t("type.transfer") : categoryName(t, record.categoryId);
  return (
    <span>
      <span className="font-medium">{title}</span>
      {placeName && <span> · {placeName}</span>}
      {record.note && <span className="text-muted"> · {record.note}</span>}
    </span>
  );
}

// Where a planned payment's money comes from and goes to; the world outside is its place.
export function PlannedSides({ record }: { record: Sides }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <SideName accountId={record.fromAccountId} purpose={record.fromPurpose} placeId={record.placeId} short />
      <ArrowRight className="size-3.5 shrink-0 text-muted" />
      <SideName accountId={record.toAccountId} purpose={record.toPurpose} placeId={record.placeId} short />
    </span>
  );
}

// The same on two lines: where the money leaves, then where it arrives.
export function PlannedSidesStacked({ record }: { record: Sides }) {
  const { t } = useI18n();
  return (
    <span className="inline-flex flex-col gap-1 whitespace-nowrap">
      <span className="inline-flex items-center gap-1.5" title={t("transfers.from")}>
        <ArrowLeft className="size-3.5 shrink-0 text-muted" aria-label={t("transfers.from")} />
        <SideName accountId={record.fromAccountId} purpose={record.fromPurpose} placeId={record.placeId} short />
      </span>
      <span className="inline-flex items-center gap-1.5" title={t("transfers.to")}>
        <ArrowRight className="size-3.5 shrink-0 text-muted" aria-label={t("transfers.to")} />
        <SideName accountId={record.toAccountId} purpose={record.toPurpose} placeId={record.placeId} short />
      </span>
    </span>
  );
}
