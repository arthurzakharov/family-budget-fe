import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { Bell, Check, Xmark } from "@gravity-ui/icons";
import { api, errorCode, request, toCents } from "@client/api";
import { none, queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useCategoryName, useExpenses } from "@client/context/expenses";
import { hasSeveralGroups } from "@client/utils/access";
import { formatCents, nameOf } from "@client/utils/format";
import { notify } from "@client/utils/notify";
import { Field, Message, Money, Section } from "@client/components/ui";
import { canEdit } from "@shared/roles";
import { SideName } from "@client/components/AccountIcon";
import type { Transaction } from "@arthurzakharov/family-budget-be-client";

// Planned payments that came due since this user last closed them, oldest first, above every
// page. Each stays until the user closes it; one whose amount was only an estimate asks to
// confirm or correct the amount first (viewers can only close it).
export function Notifications() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const notifications = useQuery(queries.notifications);
  const list = notifications.data ?? none;

  // Fetching notifications makes the transactions of payments that came due, so the cached
  // list may be missing them.
  const count = list.length;
  useEffect(() => {
    if (count > 0) void qc.invalidateQueries({ queryKey: queries.transactions.queryKey });
  }, [count, qc]);

  const dismiss = useMutation({
    mutationFn: (transactionIds: string[]) =>
      request(api.notifications.dismiss.$post({ json: { transactionIds } })),
    onSuccess: (_, transactionIds) =>
      qc.setQueryData<Transaction[]>(queries.notifications.queryKey, cached =>
        cached?.filter(n => !transactionIds.includes(n.id)),
      ),
  });

  if (list.length === 0) return null;
  const closable = list.filter(n => !n.needsConfirmation).map(n => n.id);

  return (
    <Section
      title={
        <span className="flex items-center gap-2">
          <Bell className="size-5" />
          {t("notifications.title")}
          <Chip size="sm" variant="soft" color="accent">
            {list.length}
          </Chip>
        </span>
      }
      description={t("notifications.description")}
      actions={
        closable.length > 1 && (
          <Button variant="secondary" isPending={dismiss.isPending} onPress={() => dismiss.mutate(closable)}>
            {t("notifications.closeAll")}
          </Button>
        )
      }
    >
      <Message error={errorCode(dismiss.error)} />
      <ul className="flex flex-col divide-y divide-separator">
        {list.map(n => (
          <NotificationRow key={n.id} entry={n} onClose={() => dismiss.mutate([n.id])} isClosing={dismiss.isPending} />
        ))}
      </ul>
    </Section>
  );
}

function NotificationRow({ entry, onClose, isClosing }: { entry: Transaction; onClose: () => void; isClosing: boolean }) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, categories } = useExpenses();
  const categoryName = useCategoryName();
  const [amount, setAmount] = useState(String(entry.amountCents / 100));
  const confirm = useSaveMutation(
    queries.transactions,
    (amountCents: number) =>
      request(api.transactions[":id"].confirm.$put({ param: { id: entry.id }, json: { amountCents } })),
    { invalidates: [["expenses", "accounts"]] },
  );
  const income = entry.kind === "income";
  const asksAmount = entry.needsConfirmation && canEdit(me);

  const onConfirm = async () => {
    try {
      await confirm.mutateAsync(toCents(amount));
    } catch {
      return; // shown from confirm.error
    }
    notify.updated(t("notifications.confirmed"), `${categoryName(t, entry.categoryId)} · ${formatCents(toCents(amount), entry.currency)}`);
    onClose();
  };

  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 flex-1 basis-56">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium">{categoryName(t, entry.categoryId)}</span>
          {entry.note && <span className="text-muted">{entry.note}</span>}
          {entry.needsConfirmation && (
            <Chip size="sm" variant="soft" color="warning">
              {t("notifications.checkAmount")}
            </Chip>
          )}
        </div>
        <div className="text-sm text-muted">
          {entry.date} · {t(income ? "type.income" : "type.expense")} · {income ? (
            <SideName accountId={entry.toAccountId} purpose={entry.toPurpose} />
          ) : (
            <SideName accountId={entry.fromAccountId} purpose={entry.fromPurpose} />
          )}
          {hasSeveralGroups(me) && ` · ${nameOf(groups, entry.groupId)}`}
        </div>
        <Message error={errorCode(confirm.error)} />
      </div>
      {asksAmount ? (
        <div className="flex items-end gap-2">
          <Field
            label={t("transactions.amount")}
            type="number"
            min="0.01"
            step="0.01"
            value={amount}
            onChange={e => setAmount(e.target.value)}
            className="w-32"
          />
          <Button onPress={onConfirm} isPending={confirm.isPending || isClosing} isDisabled={!(Number(amount) > 0)}>
            <Check className="size-4" />
            {t("notifications.confirm")}
          </Button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <Money cents={income ? entry.amountCents : -entry.amountCents} format={c => formatCents(c, entry.currency)} signed />
          <Button variant="ghost" onPress={onClose} isPending={isClosing}>
            <Xmark className="size-4" />
            {t("notifications.close")}
          </Button>
        </div>
      )}
    </li>
  );
}
