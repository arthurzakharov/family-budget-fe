import { useStore } from "@tanstack/react-form";
import { api, errorCode, request, toCents } from "@client/api";
import { queries, TRANSACTION_DEPENDENTS, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { findPlace, suggestedCategory, useCategoryName, useExpenses } from "@client/context/expenses";
import { todayText, useAppForm } from "@client/components/form";
import { everyday, useAllAccountOptions, usePurposeOptions } from "@client/components/expenses/fields";
import { intervals, MAX_NOTE_LENGTH, MAX_PLACE_LENGTH } from "@shared/expenses";
import { canSpread } from "@shared/planned";
import type {
  Account,
  AccountPurpose,
  IntervalMonths,
  PlannedPayment,
  TransactionKind,
} from "@arthurzakharov/family-budget-be-client";

type Json = Parameters<typeof api.expenses.planned.$post>[0]["json"];

type Props = {
  // The kind it starts as (the Planned tab it was added from)
  kind: TransactionKind;
  // Called after the server has saved the planned payment
  onSaved: (saved: PlannedPayment) => void;
};

// The purpose a side gets: the picked one when its account has it, else everyday money when it
// has that, else its first.
function purposeOf(accounts: Account[], accountId: string, picked: string): AccountPurpose {
  const purposes = accounts.find(a => a.id === accountId)?.purposes ?? [];
  return purposes.find(p => p === picked) ?? (purposes.includes("current") ? "current" : purposes[0]) ?? "current";
}

// Adds a planned payment by hand, before any transaction of it: a new contract charged later, a
// payment that stopped for a while... Where its money moves, its amount, when it is first due and
// how often it repeats; it is expected from its first payment's period on. Transactions like it
// link to it once they come. Shown inside a FormModal, which mounts it afresh each time it opens.
export function NewPlannedForm({ kind: startKind, onSaved }: Props) {
  const { t } = useI18n();
  const { groups, categories, accounts, places } = useExpenses();
  const categoryName = useCategoryName();
  const accountOptions = useAllAccountOptions();
  const purposeOptions = usePurposeOptions();
  const save = useSaveMutation(queries.plannedPayments, (json: Json) => request(api.expenses.planned.$post({ json })), {
    // What is still to come changes, and transactions like it may now link to it.
    invalidates: [["expenses", "upcoming"], ...TRANSACTION_DEPENDENTS],
  });

  const firstEveryday = everyday(accounts)[0]?.id ?? accounts[0]?.id ?? "";
  const form = useAppForm({
    defaultValues: {
      kind: startKind,
      groupId: groups.length === 1 ? groups[0]!.id : "",
      // The household's account (where income arrives, where an expense or transfer leaves from)
      account: firstEveryday,
      accountPurpose: "",
      // A transfer's other account
      other: "",
      otherPurpose: "",
      place: "",
      categoryId: "",
      amount: "",
      anchorDate: todayText(),
      intervalMonths: "1",
      spreadMonthly: true,
      endDate: "",
      note: "",
    },
    onSubmit: async ({ value }) => {
      const own = { accountId: value.account, purpose: purposeOf(accounts, value.account, value.accountPurpose) };
      const outside = { accountId: null, purpose: null };
      const sides =
        value.kind === "income"
          ? { from: outside, to: own }
          : value.kind === "expense"
            ? { from: own, to: outside }
            : { from: own, to: { accountId: value.other, purpose: purposeOf(accounts, value.other, value.otherPurpose) } };
      const entry = value.kind !== "transfer";
      let saved;
      try {
        saved = await save.mutateAsync({
          groupId: value.groupId,
          fromAccountId: sides.from.accountId,
          fromPurpose: sides.from.purpose,
          toAccountId: sides.to.accountId,
          toPurpose: sides.to.purpose,
          categoryId: entry ? value.categoryId || null : null,
          place: entry ? value.place.trim() : "",
          amountCents: toCents(value.amount),
          note: value.note,
          anchorDate: value.anchorDate,
          // The select only offers allowed intervals.
          intervalMonths: Number(value.intervalMonths) as IntervalMonths,
          spreadMonthly: value.spreadMonthly,
          endDate: value.endDate || null,
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(saved);
    },
  });
  const kind = useStore(form.store, state => state.values.kind);
  const interval = useStore(form.store, state => state.values.intervalMonths);
  const spreadMonthly = useStore(form.store, state => state.values.spreadMonthly);
  const account = useStore(form.store, state => state.values.account);
  const other = useStore(form.store, state => state.values.other);
  const place = useStore(form.store, state => state.values.place);
  const income = kind === "income";
  const isNewPlace = place.trim() !== "" && !findPlace(places, place);
  const options = categories.filter(c => c.kind === kind && !c.hidden);
  // A known place picks the category it suggests for this kind; it can still be changed by hand.
  const suggest = (name: string, kindNow: TransactionKind) =>
    kindNow === "transfer" ? undefined : suggestedCategory(findPlace(places, name), kindNow, categories);
  const accountPurposes = purposeOptions(account);
  const otherPurposes = purposeOptions(other);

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
      <form.ModalForm error={errorCode(save.error)} submitLabel={t("common.add")}>
        <p className="text-sm text-muted sm:col-span-2 lg:col-span-3">{t("planned.addHint")}</p>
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
        {groups.length > 1 && (
          <form.AppField name="groupId">
            {field => (
              <field.SelectField
                label={t("transactions.group")}
                isRequired
                placeholder={t("transactions.selectGroup")}
                options={groups.map(g => ({ id: g.id, label: g.name }))}
              />
            )}
          </form.AppField>
        )}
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
        <form.AppField name="amount">
          {field => <field.TextField label={t("transactions.amount")} type="number" required min="0.01" step="0.01" />}
        </form.AppField>
        <form.AppField name="anchorDate">
          {field => <field.DatePickerField label={t("planned.firstDate")} isRequired />}
        </form.AppField>
        <form.AppField name="intervalMonths">
          {field => (
            <field.SelectField
              label={t("planned.repeats")}
              isRequired
              options={intervals.map(months => ({ id: String(months), label: t(`planned.interval.${months}`) }))}
            />
          )}
        </form.AppField>
        {canSpread({ kind: kind, intervalMonths: Number(interval) as IntervalMonths }) && (
          <form.AppField name="spreadMonthly">
            {field => (
              <field.SwitchField
                label={t("planned.spreadMonthly")}
                description={t(spreadMonthly ? "planned.spreadMonthlyOn" : "planned.spreadMonthlyOff", {
                  months: interval,
                })}
              />
            )}
          </form.AppField>
        )}
        <form.AppField name="endDate">{field => <field.DatePickerField label={t("planned.endDate")} />}</form.AppField>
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
