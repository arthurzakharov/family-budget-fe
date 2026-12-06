import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { Bell, Check, Xmark } from "@gravity-ui/icons";
import { api, errorCode, request, toCents } from "@client/api";
import { none, queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useCategoryName, useExpenses, useSourceName } from "@client/context/expenses";
import { hasSeveralGroups } from "@client/utils/access";
import { formatCents, nameOf } from "@client/utils/format";
import { notify } from "@client/utils/notify";
import { Field, Message, Money, Section } from "@client/components/ui";
import { kindOf } from "@shared/expenses";
import { canEdit } from "@shared/roles";
import type { ExpenseEntry } from "@arthurzakharov/family-budget-be-client";

// Planned payments that came due since this user last closed them, oldest first, above every
// page. Each stays until the user closes it; one whose amount was only an estimate asks to
// confirm or correct the amount first (viewers can only close it).
export function Notifications() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const notifications = useQuery(queries.notifications);
  const list = notifications.data ?? none;

  // Fetching notifications makes the entries of payments that came due, so the cached entry
  // list may be missing them.
  const count = list.length;
  useEffect(() => {
    if (count > 0) void qc.invalidateQueries({ queryKey: queries.expenseEntries.queryKey });
  }, [count, qc]);

  const dismiss = useMutation({
    mutationFn: (entryIds: string[]) => request(api.notifications.dismiss.$post({ json: { entryIds } })),
    onSuccess: (_, entryIds) =>
      qc.setQueryData<ExpenseEntry[]>(queries.notifications.queryKey, cached =>
        cached?.filter(n => !entryIds.includes(n.id)),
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

function NotificationRow({ entry, onClose, isClosing }: { entry: ExpenseEntry; onClose: () => void; isClosing: boolean }) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, categories } = useExpenses();
  const categoryName = useCategoryName();
  const sourceName = useSourceName();
  const [amount, setAmount] = useState(String(entry.amountCents / 100));
  const confirm = useSaveMutation(queries.expenseEntries, (amountCents: number) =>
    request(api.expenses.entries[":id"].confirm.$put({ param: { id: entry.id }, json: { amountCents } })),
  );
  const income = kindOf(categories, entry.categoryId) === "income";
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
          {entry.date} · {t(income ? "type.income" : "type.expense")} · {sourceName(t, entry)}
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
