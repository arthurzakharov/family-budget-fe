import { useEffect, useRef } from "react";
import { useStore } from "@tanstack/react-form";
import { Button } from "@heroui/react";
import { ArrowRotateRight, Pencil, Plus } from "@gravity-ui/icons";
import { useQuery } from "@tanstack/react-query";
import { api, errorCode, request, toCents } from "@client/api";
import { none, queries, TRANSACTION_DEPENDENTS, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { findPlace, suggestedCategory, useCategoryName, useExpenses, usePlaceName } from "@client/context/expenses";
import { nowTimeText, todayText, useAppForm } from "@client/components/form";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { everyday, useAllAccountOptions, usePurposeOptions } from "@client/components/expenses/fields";
import { intervals, MAX_NOTE_LENGTH, MAX_PLACE_LENGTH } from "@shared/expenses";
import { amountOn, covers, periodOf, sameSides } from "@shared/planned";
import { formatCents } from "@client/utils/format";
import type {
  Account,
  AccountPurpose,
  IntervalMonths,
  PlannedPayment,
  Transaction,
  TransactionKind,
} from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.transactions.$post>[0]["json"];

// What a side is: an account and one of its purposes, or the world outside (both null).
export type SideValue = { accountId: string | null; purpose: AccountPurpose | null };

// The purpose a side gets: the picked one when its account has it, else everyday money when it
// has that, else its first (its only one, when the form offered no choice).
// Whether the planned payment's last period is `date`'s.
const endsOn = (plan: PlannedPayment | undefined, date: string) =>
  plan?.endDate != null && periodOf(plan, plan.endDate) === periodOf(plan, date);

function purposeOf(accounts: Account[], accountId: string, picked: string): AccountPurpose {
  const purposes = accounts.find(a => a.id === accountId)?.purposes ?? [];
  return purposes.find(p => p === picked) ?? (purposes.includes("current") ? "current" : purposes[0]) ?? "current";
}

// A transaction's sides as the form keeps them: the household's account (where income arrives,
// where an expense or a transfer leaves from) and, for transfers, the other account.
function formSides(kind: TransactionKind, from: SideValue, to: SideValue) {
  const own = kind === "income" ? to : from;
  return {
    account: own.accountId ?? "",
    accountPurpose: own.purpose ?? "",
    other: kind === "transfer" ? (to.accountId ?? "") : "",
    otherPurpose: kind === "transfer" ? (to.purpose ?? "") : "",
  };
}

const kindOfSides = (from: SideValue, to: SideValue): TransactionKind =>
  from.accountId === null ? "income" : to.accountId === null ? "expense" : "transfer";

// A transaction dialog's state, as its host keeps it (see `RecordDialog`).
type DialogState = { record: { id: string } | null; repeat?: Transaction | null };

// Remounts the form when the dialog turns from editing a transaction into repeating it.
export const formKey = (dialog: DialogState) =>
  dialog.record ? dialog.record.id : dialog.repeat ? `repeat:${dialog.repeat.id}` : "new";

// The dialog's icon: editing, repeating or adding.
export const dialogIcon = (dialog: DialogState) =>
  dialog.record ? (
    <Pencil className="size-5" />
  ) : dialog.repeat ? (
    <ArrowRotateRight className="size-5" />
  ) : (
    <Plus className="size-5" />
  );

type Props = {
  editing: Transaction | null;
  // Adds a new transaction like this one (a planned payment's earlier occurrence), dated today with
  // the date focused; left out or null for a blank new one. Ignored when editing.
  repeating?: Transaction | null;
  // Offered while editing a planned payment's occurrence: the "Repeat" button calls it, and the
  // dialog then adds a new one like it (see `repeating`).
  onRepeat?: (record: Transaction) => void;
  // Where a new transaction starts (e.g. into the deposit, on the deposit page); left out, an
  // expense from the first everyday account.
  initial?: { from: SideValue; to: SideValue };
  // Called after the server has saved the transaction
  onSaved: (saved: Transaction) => void;
};

// Money moving from somewhere to somewhere: an expense (an account → a place), income (a place →
// an account) or a transfer between the household's accounts and their purposes (e.g. a
// withdrawal, money put into the deposit or ETFs); or edits `editing`. Shown inside a FormModal,
// which mounts it afresh each time it opens. New income or an expense like one already there
// (same day, kind, place and amount) is refused first; pressing "Add anyway" then adds it.
export function TransactionForm({ editing, repeating = null, onRepeat, initial, onSaved }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const { groups, members, categories, accounts, places } = useExpenses();
  const categoryName = useCategoryName();
  const placeName = usePlaceName();
  const accountOptions = useAllAccountOptions();
  const purposeOptions = usePurposeOptions();
  const save = useSaveMutation(
    queries.transactions,
    (json: Json) =>
      request(
        editing
          ? api.transactions[":id"].$put({ param: { id: editing.id }, json })
          : api.transactions.$post({ json }),
      ),
    { invalidates: TRANSACTION_DEPENDENTS },
  );

  // The backend has just said a record like this one is there already; changing anything asks again.
  const isDuplicate = !editing && errorCode(save.error) === "errors.duplicateEntry";
  const allowDuplicate = useRef(false);
  allowDuplicate.current = isDuplicate;

  // Where the form's values come from: the edited transaction, or the one being repeated.
  const source = editing ?? repeating;
  const firstEveryday = everyday(accounts)[0]?.id ?? accounts[0]?.id ?? null;
  const from: SideValue = source
    ? { accountId: source.fromAccountId, purpose: source.fromPurpose }
    : (initial?.from ?? { accountId: firstEveryday, purpose: null });
  const to: SideValue = source
    ? { accountId: source.toAccountId, purpose: source.toPurpose }
    : (initial?.to ?? { accountId: null, purpose: null });
  const startKind = source?.kind ?? kindOfSides(from, to);
  // The planned payment the edited (or repeated) transaction fulfils, if any.
  const plans = useQuery(queries.plannedPayments);
  const plan = (plans.data ?? none).find(p => p.id === source?.plannedPaymentId);
  // New records, repeats too, are dated today.
  const startDate = editing?.date ?? todayText();

  type Values = {
    kind: TransactionKind;
    account: string;
    accountPurpose: string;
    other: string;
    otherPurpose: string;
    place: string;
    date: string;
  };
  // Where the money moves, as the form says.
  const sidesOf = (value: Values) => {
    const own = { accountId: value.account, purpose: purposeOf(accounts, value.account, value.accountPurpose) };
    const outside = { accountId: null, purpose: null };
    return value.kind === "income"
      ? { from: outside, to: own }
      : value.kind === "expense"
        ? { from: own, to: outside }
        : {
            from: own,
            to: { accountId: value.other, purpose: purposeOf(accounts, value.other, value.otherPurpose) },
          };
  };
  // The planned payment marking it would concern: its own, or the one moving its money in its period.
  const planFor = (value: Values) => {
    if (plan) return plan;
    if (editing?.plannedPaymentId) return undefined;
    const sides = sidesOf(value);
    const record = {
      fromAccountId: sides.from.accountId,
      fromPurpose: sides.from.purpose,
      toAccountId: sides.to.accountId,
      toPurpose: sides.to.purpose,
      placeId: value.kind === "transfer" ? null : (findPlace(places, value.place)?.id ?? null),
    };
    return (plans.data ?? none).find(p => sameSides(p, record) && covers(p, value.date));
  };

  const form = useAppForm({
    defaultValues: {
      userId: editing?.userId ?? "",
      groupId: defaultGroup(me, editing?.groupId),
      kind: startKind,
      ...formSides(startKind, from, to),
      // Where the money was spent or came from, as typed; a new name adds a new place.
      place: source ? placeName(source.placeId) : "",
      categoryId: source?.categoryId ?? "",
      date: startDate,
      // Whether the record has an exact time, and that time ("HH:MM"). An edited record shows when
      // it was completed; ticking the box for a new one starts at the time now. Not sent unless ticked.
      exactTime: editing?.hasTime ?? false,
      time: editing?.hasTime ? editing.completedAt.slice(11, 16) : nowTimeText(),
      amount: source ? String(source.amountCents / 100) : "",
      note: source?.note ?? "",
      // Whether it repeats, and how often: marking it planned makes a planned payment of it (or
      // links it to the one like it), unticking unlinks it. Sent only when it changes. A repeat
      // starts ticked: it is its planned payment's next occurrence.
      planned: source ? source.plannedPaymentId !== null : false,
      plannedInterval: String(plan?.intervalMonths ?? 1),
      // Its amount is the planned payment's from its day on (the price changed). Sent only when ticked.
      plannedFromHere: false,
      // Its period is the planned payment's last. Sent only when it changes.
      plannedLast: endsOn(plan, startDate),
    },
    onSubmit: async ({ value }) => {
      const sides = sidesOf(value);
      const entry = value.kind !== "transfer";
      const target = planFor(value);
      const fromHere =
        value.planned && value.plannedFromHere && target !== undefined && amountOn(target, value.date) !== toCents(value.amount);
      const lastChanged = value.planned && value.plannedLast !== endsOn(target, value.date);
      const interval = Number(value.plannedInterval) as IntervalMonths;
      const linked = editing?.plannedPaymentId != null;
      // A repeat at its planned payment's amount links to it by itself (the backend links a new
      // transaction to the planned payment it matches); sending the interval would make a new
      // planned payment of one at another amount, unless its amount is the new one from here.
      const repeatsPlan = repeating !== null && plan !== undefined && !fromHere;
      const plannedInterval = value.planned
        ? (linked || repeatsPlan) && (plan === undefined || plan.intervalMonths === interval)
          ? undefined
          : interval
        : linked
          ? null
          : undefined;
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          date: value.date,
          // Without an exact time the backend dates the record at noon of its day.
          time: value.exactTime && value.time ? value.time : null,
          fromAccountId: sides.from.accountId,
          fromPurpose: sides.from.purpose,
          toAccountId: sides.to.accountId,
          toPurpose: sides.to.purpose,
          amountCents: toCents(value.amount),
          note: value.note,
          categoryId: entry ? value.categoryId || null : null,
          place: entry ? value.place.trim() : "",
          userId: value.userId || undefined,
          ...(plannedInterval !== undefined && { plannedInterval }),
          ...(fromHere && { plannedFromHere: true }),
          ...(lastChanged && { plannedLast: value.plannedLast }),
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
  const account = useStore(form.store, state => state.values.account);
  const other = useStore(form.store, state => state.values.other);
  const place = useStore(form.store, state => state.values.place);
  const exactTime = useStore(form.store, state => state.values.exactTime);
  const planned = useStore(form.store, state => state.values.planned);
  // The planned payments may arrive after the form opened: it then shows their interval and end.
  const planInterval = plan?.intervalMonths;
  const planLast = endsOn(plan, startDate);
  useEffect(() => {
    if (planInterval && !form.getFieldMeta("plannedInterval")?.isDirty) {
      form.setFieldValue("plannedInterval", String(planInterval));
    }
    if (planInterval && !form.getFieldMeta("plannedLast")?.isDirty) form.setFieldValue("plannedLast", planLast);
  }, [planInterval, planLast, form]);
  const values = useStore(form.store, state => state.values);
  const target = planFor(values);
  const amountCents = toCents(values.amount || "0");
  const priceChanged = target !== undefined && amountCents > 0 && amountOn(target, values.date) !== amountCents;
  const { reset } = save;
  useEffect(() => {
    if (allowDuplicate.current) reset();
  }, [values, reset]);
  const isNewPlace = place.trim() !== "" && !findPlace(places, place);
  // A known place picks the category it suggests for this kind; it can still be changed by hand.
  const suggest = (name: string, kindNow: TransactionKind) =>
    kindNow === "transfer" ? undefined : suggestedCategory(findPlace(places, name), kindNow, categories);
  // A record keeps its category even after the admin hides it.
  const options = categories.filter(c => c.kind === kind && (!c.hidden || c.id === source?.categoryId));
  const accountPurposes = purposeOptions(account);
  const otherPurposes = purposeOptions(other);
  const income = kind === "income";

  const accountField = (
    <>
      <form.AppField name="account">
        {field => (
          <field.SelectField
            label={t(income ? "transfers.to" : "transfers.from")}
            isRequired
            placeholder={t(accounts.length > 0 ? "accounts.select" : "transfers.noAccounts")}
            options={accountOptions}
          />
        )}
      </form.AppField>
      {accountPurposes && (
        <form.AppField name="accountPurpose">
          {field => (
            <field.SelectField
              label={t(income ? "transfers.toPurpose" : "transfers.fromPurpose")}
              isRequired
              placeholder={t("transfers.selectPurpose")}
              options={accountPurposes}
            />
          )}
        </form.AppField>
      )}
    </>
  );
  const placeField = (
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
          label={t(income ? "places.from" : "places.to")}
          placeholder={t("places.placeholder")}
          maxLength={MAX_PLACE_LENGTH}
          suggestions={places.map(p => p.name)}
          description={isNewPlace ? t("places.willBeAdded") : undefined}
        />
      )}
    </form.AppField>
  );

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={t(editing ? "common.saveChanges" : isDuplicate ? "expenses.addAnyway" : "common.add")}
        extraAction={
          editing?.plannedPaymentId != null && onRepeat ? (
            <Button variant="secondary" onPress={() => onRepeat(editing)}>
              <ArrowRotateRight className="size-4" />
              {t("transactions.repeat")}
            </Button>
          ) : undefined
        }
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
                { id: "expense", label: t("type.expense"), tone: "danger" },
                { id: "income", label: t("type.income"), tone: "success" },
                { id: "transfer", label: t("type.transfer"), tone: "accent" },
              ]}
            />
          )}
        </form.AppField>
        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} userId={ownerId} />}</form.AppField>
        {/* From where to where: income comes from a place into an account, an expense leaves an
            account for a place, a transfer moves between two accounts (or two purposes of one). */}
        {income ? placeField : accountField}
        {kind === "expense" && placeField}
        {income && accountField}
        {kind === "transfer" && (
          <>
            <form.AppField name="other">
              {field => (
                <field.SelectField
                  label={t("transfers.to")}
                  isRequired
                  placeholder={t("transfers.select")}
                  options={accountOptions}
                />
              )}
            </form.AppField>
            {otherPurposes && (
              <form.AppField name="otherPurpose">
                {field => (
                  <field.SelectField
                    label={t("transfers.toPurpose")}
                    isRequired
                    placeholder={t("transfers.selectPurpose")}
                    options={otherPurposes}
                  />
                )}
              </form.AppField>
            )}
          </>
        )}
        {kind !== "transfer" && (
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
        )}
        <form.AppField name="date">
          {field => (
            <field.DatePickerField label={t("common.date")} isRequired quickPicks autoFocus={repeating !== null} />
          )}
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
        <div className="flex flex-col gap-2">
          <form.AppField name="planned">{field => <field.CheckboxField label={t("expenses.plannedCheck")} />}</form.AppField>
          {planned && (
            <form.AppField name="plannedInterval">
              {field => (
                <field.SelectField
                  label={t("planned.repeats")}
                  isRequired
                  options={intervals.map(months => ({ id: String(months), label: t(`planned.interval.${months}`) }))}
                />
              )}
            </form.AppField>
          )}
          {planned && target && (
            <p className="text-sm text-muted">
              {t("planned.summary", {
                from: target.startDate ?? t("planned.fromStart"),
                till: target.endDate ?? t("planned.noEnd"),
                amount: formatCents(amountOn(target, values.date), target.currency),
              })}
            </p>
          )}
          {planned && priceChanged && (
            <form.AppField name="plannedFromHere">
              {field => (
                <field.CheckboxField
                  label={t("planned.fromHere", { amount: formatCents(amountOn(target, values.date), target.currency) })}
                />
              )}
            </form.AppField>
          )}
          {planned && (
            <form.AppField name="plannedLast">{field => <field.CheckboxField label={t("planned.lastOne")} />}</form.AppField>
          )}
        </div>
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

