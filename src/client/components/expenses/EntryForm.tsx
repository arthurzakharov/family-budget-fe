import { useStore } from "@tanstack/react-form";
import { api, errorCode, request, toCents } from "@client/api";
import { queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import {
  findPlace,
  suggestedCategory,
  useCategoryName,
  useExpenses,
  usePlaceName,
} from "@client/context/expenses";
import { nowTimeText, todayText, useAppForm, type ToggleOption } from "@client/components/form";
import { useEffect, useRef, type ReactNode } from "react";
import { useAccountOptions } from "@client/components/AccountIcon";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { MAX_NOTE_LENGTH, MAX_PLACE_LENGTH, moneySources } from "@shared/expenses";
import type {
  Account,
  CategoryKind,
  CurrencyCode,
  ExpenseEntry,
  MoneySource,
} from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.expenses.entries.$post>[0]["json"];

type Props = {
  editing: ExpenseEntry | null;
  // Called after the server has saved the record
  onSaved: (saved: ExpenseEntry) => void;
};

// Adds an income or expense record, or edits `editing` when given. Shown inside a FormModal,
// which mounts it afresh each time it opens. A new record like one already there (same day, kind,
// place and amount) is refused first; pressing "Add anyway" then adds it as a separate payment.
export function EntryForm({ editing, onSaved }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, members, categories, accounts, places } = useExpenses();
  const categoryName = useCategoryName();
  const placeName = usePlaceName();
  const save = useSaveMutation(
    queries.expenseEntries,
    (json: Json) =>
      request(
        editing
          ? api.expenses.entries[":id"].$put({ param: { id: editing.id }, json })
          : api.expenses.entries.$post({ json }),
      ),
    // Saving confirms an estimated amount, which its notification shows. It may also add a place
    // or teach one its category.
    { invalidates: [queries.notifications.queryKey, queries.places.queryKey] },
  );

  // The backend has just said a record like this one is there already; changing anything asks again.
  const isDuplicate = !editing && errorCode(save.error) === "errors.duplicateEntry";
  const allowDuplicate = useRef(false);
  allowDuplicate.current = isDuplicate;

  const form = useAppForm({
    defaultValues: {
      userId: editing?.userId ?? "",
      groupId: defaultGroup(me, editing?.groupId),
      // Picking expense or income first narrows the category list to that list. Not sent.
      kind: (editing?.kind ?? "income") as CategoryKind,
      // Where the money was spent or came from, as typed; a new name adds a new place.
      place: editing ? placeName(editing.placeId) : "",
      categoryId: editing?.categoryId ?? "",
      // New records are dated today.
      date: editing?.date ?? todayText(),
      // Whether the record has an exact time, and that time ("HH:MM"). An edited record shows when
      // it was completed; ticking the box for a new one starts at the time now. Not sent unless ticked.
      exactTime: editing?.hasTime ?? false,
      time: editing?.hasTime ? editing.completedAt.slice(11, 16) : nowTimeText(),
      amount: editing ? String(editing.amountCents / 100) : "",
      source: (editing?.source ?? "bank") as MoneySource,
      // The money is in its account's currency.
      accountId: editing?.accountId ?? firstAccount(accounts, "bank"),
      note: editing?.note ?? "",
    },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          categoryId: value.categoryId,
          date: value.date,
          // Without an exact time the backend dates the record at noon of its day.
          time: value.exactTime && value.time ? value.time : null,
          amountCents: toCents(value.amount),
          source: value.source,
          accountId: value.accountId,
          note: value.note,
          place: value.place.trim(),
          userId: value.userId || undefined,
          ...(allowDuplicate.current && { allowDuplicate: true }),
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });
  // Who the record goes under ("Added by"); its groups are the ones to pick from.
  const ownerId = useStore(form.store, state => state.values.userId);
  const kind = useStore(form.store, state => state.values.kind);
  const source = useStore(form.store, state => state.values.source);
  const place = useStore(form.store, state => state.values.place);
  const exactTime = useStore(form.store, state => state.values.exactTime);
  const values = useStore(form.store, state => state.values);
  const { reset } = save;
  useEffect(() => {
    if (allowDuplicate.current) reset();
  }, [values, reset]);
  const isNewPlace = place.trim() !== "" && !findPlace(places, place);
  // A known place picks the category it suggests for this kind; it can still be changed by hand.
  const suggest = (name: string, kindNow: CategoryKind) => suggestedCategory(findPlace(places, name), kindNow, categories);
  // A record keeps its category even after the admin hides it.
  const options = categories.filter(c => c.kind === kind && (!c.hidden || c.id === editing?.categoryId));

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={t(editing ? "common.saveChanges" : isDuplicate ? "expenses.addAnyway" : "common.add")}
      >
        {/* The category picked from the other list no longer fits: the place's suggestion for the
            new kind takes its place, or nothing. */}
        <form.AppField
          name="kind"
          listeners={{
            onChange: ({ value }) => form.setFieldValue("categoryId", suggest(form.getFieldValue("place"), value) ?? ""),
          }}
        >
          {field => (
            <field.ToggleField
              label={t("transactions.type")}
              options={[
                { id: "income", label: t("type.income"), tone: "success" },
                { id: "expense", label: t("type.expense"), tone: "danger" },
              ]}
            />
          )}
        </form.AppField>
        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} userId={ownerId} />}</form.AppField>
        <form.AppField
          name="place"
          listeners={{
            onChange: ({ value }) => {
              const suggested = suggest(value, form.getFieldValue("kind"));
              if (suggested) form.setFieldValue("categoryId", suggested);
            },
          }}
        >
          {field => (
            <field.ComboField
              label={t("places.label")}
              placeholder={t("places.placeholder")}
              maxLength={MAX_PLACE_LENGTH}
              suggestions={places.map(p => p.name)}
              description={isNewPlace ? t("places.willBeAdded") : undefined}
            />
          )}
        </form.AppField>
        <form.AppField name="categoryId">
          {field => (
            <field.SelectField
              label={t("expenses.category")}
              isRequired
              placeholder={t("expenses.selectCategory")}
              options={options.map(c => ({ id: c.id, label: categoryName(t, c.id) }))}
            />
          )}
        </form.AppField>
        <form.AppField name="date">
          {field => <field.DatePickerField label={t("common.date")} isRequired quickPicks />}
        </form.AppField>
        {/* One date and time, for both when the payment started and when it was completed. */}
        <div className="flex flex-col gap-2">
          <form.AppField name="exactTime">{field => <field.CheckboxField label={t("expenses.exactTime")} />}</form.AppField>
          {exactTime && (
            <form.AppField name="time">{field => <field.TimeInputField label={t("expenses.time")} isRequired />}</form.AppField>
          )}
        </div>
        <form.AppField name="amount">
          {field => <field.TextField label={t("transactions.amount")} type="number" required min="0.01" step="0.01" />}
        </form.AppField>
        {/* The account picked for the other kind no longer fits; the first of this kind takes its place. */}
        <form.AppField
          name="source"
          listeners={{ onChange: ({ value }) => form.setFieldValue("accountId", firstAccount(accounts, value)) }}
        >
          {field => <SourceToggle field={field} />}
        </form.AppField>
        <form.AppField name="accountId">{field => <AccountField field={field} kind={source} />}</form.AppField>
        <form.AppField name="note">
          {field => (
            <field.TextField
              label={t("expenses.note")}
              type="text"
              maxLength={MAX_NOTE_LENGTH}
              className="sm:col-span-2 lg:col-span-3"
            />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}

type SelectFieldApi = {
  SelectField: (props: {
    label: string;
    isRequired?: boolean;
    placeholder?: string;
    options: { id: string; label: ReactNode; text?: string }[];
  }) => ReactNode;
};

// The first account of a kind, or "" when there is none yet.
// Accounts with everyday money: the ones entries and planned payments go through.
export const everyday = (accounts: Account[]) => accounts.filter(a => a.purposes.includes("current"));

export const firstAccount = (accounts: Account[], kind: MoneySource) =>
  everyday(accounts).find(a => a.kind === kind)?.id ?? "";

// Which bank or cash account the money went through; the admin keeps the lists on the Accounts tab.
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

// The currency of money that is in no account (crypto, the deposit); only shown once the admin has turned on
// more than the euro. A record keeps its currency even after the admin turns it off (`keep`).
export function CurrencyField({ field, keep }: { field: SelectFieldApi; keep?: CurrencyCode | undefined }) {
  const { t } = useI18n();
  const { currencies } = useExpenses();
  const options = keep && !currencies.includes(keep) ? [...currencies, keep] : currencies;
  if (options.length < 2) return null;
  return <field.SelectField label={t("currency.label")} isRequired options={options.map(c => ({ id: c, label: c }))} />;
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
