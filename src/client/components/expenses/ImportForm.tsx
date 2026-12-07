import { useEffect, useState } from "react";
import { useStore } from "@tanstack/react-form";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Chip } from "@heroui/react";
import { api, errorCode, request } from "@client/api";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useAccountLabel, useExpenses } from "@client/context/expenses";
import { useAppForm } from "@client/components/form";
import { Field, Message, SelectField } from "@client/components/ui";
import { UserSelect } from "@client/components/UserSelect";
import { defaultGroup, GroupSelect } from "@client/components/GroupSelect";
import { AccountField, firstAccount, SourceToggle } from "@client/components/expenses/EntryForm";
import type { ImportPreview, ImportResult, MoneySource } from "@arthurzakharov/family-budget-be-client";

type Props = {
  // Called after the server has added the statement's records
  onImported: (result: ImportResult) => void;
};

// Imports a bank statement (a CSV file) as records. Picking the file sends it to the backend,
// which says which bank's layout it is and what it holds; Import then adds its rows under the
// picked user, group and account. Rows imported before are left out. Top-ups (money from the
// household's other accounts) become transfers from the account picked for them.
// Shown inside a FormModal, which mounts it afresh each time it opens.
export function ImportForm({ onImported }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const qc = useQueryClient();
  const { groups, members, accounts } = useExpenses();
  const accountLabel = useAccountLabel();
  const [file, setFile] = useState<File | null>(null);
  // Where top-ups come from; "" until picked (only asked when the statement has some).
  const [transferAccountId, setTransferAccountId] = useState("");

  const preview = useMutation({
    mutationFn: ({ file, accountId }: { file: File; accountId: string }) =>
      request(api.expenses.imports.preview.$post({ form: accountId ? { file, accountId } : { file } })),
  });
  const save = useMutation({
    mutationFn: (form: { file: File; accountId: string; transferAccountId?: string; groupId: string; userId?: string }) =>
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
        });
      } catch {
        return; // shown from save.error
      }
      onImported(result);
    },
  });
  const source = useStore(form.store, state => state.values.source);
  const accountId = useStore(form.store, state => state.values.accountId);

  // A new file or account: ask again what the statement holds (and what that account already has).
  const { mutate: runPreview } = preview;
  useEffect(() => {
    if (file) runPreview({ file, accountId });
  }, [file, accountId, runPreview]);

  const account = accounts.find(a => a.id === accountId);
  const info = file ? preview.data : undefined;
  const wrongCurrency = info && account && info.currencies.some(c => c !== account.currency);
  const hasTransfers = (info?.transfers ?? 0) > 0;
  // Top-ups come from another account in the same currency; the first one until another is picked.
  const others = accounts.filter(a => a.id !== accountId && a.currency === account?.currency);
  const otherAccountId = others.some(a => a.id === transferAccountId) ? transferAccountId : (others[0]?.id ?? "");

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

        {me.role === "admin" && <form.AppField name="userId">{() => <UserSelect members={members} />}</form.AppField>}
        <form.AppField name="groupId">{() => <GroupSelect groups={groups} />}</form.AppField>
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
            options={others.map(a => ({ id: a.id, label: accountLabel(a) }))}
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
      {preview.transfers > 0 && <p className="text-muted">{t("import.transfers", { count: preview.transfers })}</p>}
      {preview.duplicates > 0 && <p className="text-muted">{t("import.duplicates", { count: preview.duplicates })}</p>}
      {preview.skipped > 0 && <p className="text-muted">{t("import.skipped", { count: preview.skipped })}</p>}
    </div>
  );
}
