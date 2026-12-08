import { useEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Chip } from "@heroui/react";
import { api, errorCode, request } from "@client/api";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { useAccountOptions } from "@client/components/AccountIcon";
import { useAppForm } from "@client/components/form";
import { CheckboxField, Field, Message, SelectField } from "@client/components/ui";
import { addedBy, formatCents } from "@client/utils/format";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { AccountField, firstAccount, SourceToggle } from "@client/components/expenses/EntryForm";
import type { ImportPreview, ImportResult, ImportSuspect, MoneySource } from "@arthurzakharov/family-budget-be-client";

type Props = {
  // Called after the server has added the statement's records
  onImported: (result: ImportResult) => void;
};

// Imports a bank statement (a CSV file) as records. Picking the file sends it to the backend,
// which says which bank's layout it is and what it holds; Import then adds its rows under the
// picked user, group and account. Rows imported before are left out. Rows that look like records
// already there (same day, kind, place and amount; added by hand, say) are listed: those ticked as
// separate payments are imported, the rest left out as duplicates. Rows to or from the IBAN of
// another of the household's accounts become transfers with it; top-ups (Revolut's, which name
// no IBAN) become transfers from the account picked for them.
// Shown inside a FormModal, which mounts it afresh each time it opens.
export function ImportForm({ onImported }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const qc = useQueryClient();
  const { groups, members, accounts } = useExpenses();
  const accountOptions = useAccountOptions();
  const [file, setFile] = useState<File | null>(null);
  // Where top-ups come from; "" until picked (only asked when the statement has some).
  const [transferAccountId, setTransferAccountId] = useState("");
  // Keys of suspect rows ticked as separate payments.
  const [keep, setKeep] = useState<string[]>([]);

  const preview = useMutation({
    mutationFn: ({ file, accountId, transferAccountId }: { file: File; accountId: string; transferAccountId: string }) =>
      request(
        api.expenses.imports.preview.$post({
          form: { file, ...(accountId && { accountId }), ...(transferAccountId && { transferAccountId }) },
        }),
      ),
  });
  const save = useMutation({
    mutationFn: (form: {
      file: File;
      accountId: string;
      transferAccountId?: string;
      groupId: string;
      userId?: string;
      keep: string[];
    }) =>
      request(api.expenses.imports.$post({ form })),
    onSuccess: () => {
      // New records and transfers, and maybe new places.
      for (const query of [queries.expenseEntries, queries.transfers, queries.places]) {
        qc.invalidateQueries({ queryKey: query.queryKey });
      }
    },
  });

  const form = useAppForm({
    defaultValues: {
      userId: "",
      groupId: defaultGroup(me),
      source: "bank" as MoneySource,
      accountId: firstAccount(accounts, "bank"),
    },
    onSubmit: async ({ value }) => {
      if (!file) return;
      let result;
      try {
        result = await save.mutateAsync({
          file,
          accountId: value.accountId,
          ...(hasTransfers && { transferAccountId: otherAccountId }),
          groupId: value.groupId,
          ...(value.userId && { userId: value.userId }),
          keep: (info?.suspects ?? []).map(s => s.key).filter(key => keep.includes(key)),
        });
      } catch {
        return; // shown from save.error
      }
      onImported(result);
    },
  });
  // Who the record goes under ("Added by"); its groups are the ones to pick from.
  const ownerId = useStore(form.store, state => state.values.userId);
  const source = useStore(form.store, state => state.values.source);
  const accountId = useStore(form.store, state => state.values.accountId);

  const account = accounts.find(a => a.id === accountId);
  // Top-ups come from another account in the same currency; the first one until another is picked.
  const others = accounts.filter(a => a.id !== accountId && a.currency === account?.currency);
  const otherAccountId = others.some(a => a.id === transferAccountId) ? transferAccountId : (others[0]?.id ?? "");

  // A new file or account: ask again what the statement holds and what is there already. The
  // backend only looks at the top-ups' account when the statement has top-ups.
  const { mutate: runPreview } = preview;
  useEffect(() => {
    if (file) runPreview({ file, accountId, transferAccountId: otherAccountId });
  }, [file, accountId, otherAccountId, runPreview]);

  const info = file ? preview.data : undefined;
  const wrongCurrency = info && account && info.currencies.some(c => c !== account.currency);
  // Only top-ups need their account picked; the backend finds the others by IBAN.
  const hasTransfers = info?.topUps ?? false;
  const toggleKeep = (key: string, kept: boolean) =>
    setKeep(keys => (kept ? [...keys, key] : keys.filter(k => k !== key)));

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error ?? preview.error)}
        submitLabel={t("import.submit")}
        isDisabled={!info?.format || info.rows === 0 || Boolean(wrongCurrency) || (hasTransfers && !otherAccountId)}
      >
        <Field
          label={t("import.file")}
          type="file"
          accept=".csv,text/csv"
          required
          onChange={e => setFile(e.target.files?.[0] ?? null)}
        />
        {preview.isPending && <p className="text-sm text-muted">{t("import.reading")}</p>}
        {info && !preview.isPending && <PreviewSummary preview={info} />}
        {wrongCurrency && <Message error="errors.importCurrency" />}
        {info && !preview.isPending && info.suspects.length > 0 && (
          <Suspects suspects={info.suspects} keep={keep} onToggle={toggleKeep} />
        )}

        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} userId={ownerId} />}</form.AppField>
        <form.AppField
          name="source"
          listeners={{ onChange: ({ value }) => form.setFieldValue("accountId", firstAccount(accounts, value)) }}
        >
          {field => <SourceToggle field={field} />}
        </form.AppField>
        <form.AppField name="accountId">{field => <AccountField field={field} kind={source} />}</form.AppField>
        {hasTransfers && (
          <SelectField
            label={t("import.transferAccount")}
            isRequired
            placeholder={t(others.length > 0 ? "accounts.select" : "import.noTransferAccount")}
            value={otherAccountId}
            onChange={setTransferAccountId}
            options={accountOptions(others)}
          />
        )}
      </form.ModalForm>
    </form.AppForm>
  );
}

// What the backend found in the statement: its bank, how many records it makes and over which days.
function PreviewSummary({ preview }: { preview: ImportPreview }) {
  const { t } = useI18n();
  if (!preview.format) {
    return (
      <div className="flex flex-col gap-1 text-sm">
        <Message error="errors.importFormat" />
        <p className="text-muted">{t("import.columns", { columns: preview.columns.join(", ") || "—" })}</p>
      </div>
    );
  }
  const fresh = preview.rows - preview.duplicates;
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-default p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">{t("import.format")}</span>
        <Chip size="sm" color="accent" variant="soft">
          {t(`import.format.${preview.format}`)}
        </Chip>
      </div>
      <p>{t("import.rows", { count: fresh, from: preview.from ?? "—", till: preview.till ?? "—" })}</p>
      {preview.suspects.length > 0 && (
        <p className="text-warning">{t("import.suspectCount", { count: preview.suspects.length })}</p>
      )}
      {preview.transfers > 0 && <p className="text-muted">{t("import.transfers", { count: preview.transfers })}</p>}
      {preview.duplicates > 0 && <p className="text-muted">{t("import.duplicates", { count: preview.duplicates })}</p>}
      {preview.skipped > 0 && <p className="text-muted">{t("import.skipped", { count: preview.skipped })}</p>}
    </div>
  );
}

// Rows that look like records already there. Each is left out as a duplicate unless ticked as a
// separate payment.
function Suspects({
  suspects,
  keep,
  onToggle,
}: {
  suspects: ImportSuspect[];
  keep: string[];
  onToggle: (key: string, kept: boolean) => void;
}) {
  const { t } = useI18n();
  const { members } = useExpenses();
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-warning p-3 text-sm">
      <p className="font-medium">{t("import.suspects")}</p>
      <ul className="flex flex-col gap-3">
        {suspects.map(s => (
          <li key={s.key} className="flex flex-col gap-1">
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="text-muted">{s.date}</span>
              <span className={s.kind === "income" ? "text-success" : "text-danger"}>
                {s.kind === "income" ? "+" : "−"}
                {formatCents(s.amountCents, s.currency)}
              </span>
              <span>{s.transfer ? t("import.suspectTransfer") : s.place || "—"}</span>
            </div>
            <p className="text-muted">
              {t("import.suspectMatches", {
                records: s.matches
                  .map(m => [addedBy(members, m.userId, t), m.note].filter(Boolean).join(": "))
                  .join("; "),
              })}
            </p>
            <CheckboxField
              label={t("import.keep")}
              isSelected={keep.includes(s.key)}
              onChange={kept => onToggle(s.key, kept)}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}
