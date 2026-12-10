import { useMemo, useState } from "react";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Chip } from "@heroui/react";
import { CircleCheckFill, TriangleExclamationFill } from "@gravity-ui/icons";
import { api, ApiError, errorCode, request } from "@client/api";
import { none, queries, TRANSACTION_DEPENDENTS } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { AccountWithIcon, useAccountOptions } from "@client/components/AccountIcon";
import { useAppForm } from "@client/components/form";
import { CheckboxField, Field, Message, PendingChip, SelectField } from "@client/components/ui";
import { addedBy, formatCents } from "@client/utils/format";
import type {
  AccountPurpose,
  Group,
  ImportDecision,
  ImportPreview,
  ImportResult,
  ImportRow,
} from "@arthurzakharov/family-budget-be-client";

// The other-side select's value for "the world outside": the row stays income or an expense.
const OUTSIDE = "outside";

type Decisions = Record<string, ImportDecision>;

type Props = {
  // Called after the server has added the statement's records
  onImported: (result: ImportResult) => void;
};

// Imports a bank statement (a CSV file) into one of the household's accounts, picked first. The
// backend says which bank's layout the file is and lists its new rows; each row is then decided on
// its own: who it goes under and its group (the user's only group without asking), and where the
// money came from or went to. A row naming another account of the household by IBAN is a transfer
// with it; a top-up (Revolut's, which names no account) needs its account picked; any other row is
// income or an expense at its place, or can be made a transfer with an account picked for it. An
// account with several purposes (Trade Republic: everyday money, the deposit and ETFs, say) asks
// which one, row by row. Rows imported before are left out; rows like a record already there are
// left out too unless ticked as separate payments. Shown inside a FormModal, which mounts it afresh
// each time it opens.
export function ImportForm({ onImported }: Props) {
  const { t } = useI18n();
  const me = useCurrentUser();
  const isAdmin = me.role === "admin";
  const qc = useQueryClient();
  const { groups, accounts } = useExpenses();
  const accountOptions = useAccountOptions();
  // Only the admin picks users, and only the admin may list users with their groups.
  const users = useQuery({ ...queries.users, enabled: isAdmin }).data ?? none;
  const [accountId, setAccountId] = useState("");
  // The picked file, numbered so a new pick (even of the same file) asks again.
  const [file, setFile] = useState<{ file: File; n: number } | null>(null);
  const [decisions, setDecisions] = useState<Decisions>({});

  // Statements are of an account's own money: one holding only crypto takes none.
  const importable = accounts.filter(a => a.purposes.some(p => p !== "crypto"));
  const account = accounts.find(a => a.id === accountId);

  // What changes how rows are imported (and so what they still need) goes to the preview; who
  // they go under and whether duplicates are kept does not.
  const routing = useMemo(() => {
    const picked = Object.entries(decisions).flatMap(([key, d]) => {
      const { otherAccountId, otherPurpose, ownPurpose } = d;
      const part = Object.fromEntries(
        Object.entries({ otherAccountId, otherPurpose, ownPurpose }).filter(([, v]) => v !== undefined),
      );
      return Object.keys(part).length > 0 ? [[key, part]] : [];
    });
    return JSON.stringify(Object.fromEntries(picked));
  }, [decisions]);

  const preview = useQuery({
    queryKey: ["imports", "preview", file?.n, accountId, routing],
    queryFn: () =>
      request(api.imports.preview.$post({ form: { file: file!.file, accountId, rows: routing } })),
    enabled: file !== null && accountId !== "",
    // The last answer stays on screen while a pick is being checked.
    placeholderData: keepPreviousData,
    staleTime: Infinity,
    gcTime: 0,
    retry: false,
  });

  const save = useMutation({
    mutationFn: (rows: Decisions) =>
      request(api.imports.$post({ form: { file: file!.file, accountId, rows: JSON.stringify(rows) } })),
    // New transactions move balances and savings, and may add places.
    onSuccess: () => {
      for (const queryKey of [queries.transactions.queryKey, ...TRANSACTION_DEPENDENTS]) {
        qc.invalidateQueries({ queryKey });
      }
    },
  });

  const info = file && accountId ? preview.data : undefined;
  const rows = info?.rows ?? none;

  // The groups of the user a row goes under: the admin's pick (none until picked), or else the
  // current user's.
  const groupsOf = (row: ImportRow): Group[] => {
    const owner = isAdmin ? users.find(u => u.id === decisions[row.key]?.userId) : me;
    return owner ? groups.filter(g => owner.groupIds.includes(g.id)) : [];
  };
  // The row's group: the one picked, while it is one of its user's, or else the user's only one.
  const groupOf = (row: ImportRow) => {
    const own = groupsOf(row);
    const picked = decisions[row.key]?.groupId;
    return own.find(g => g.id === picked)?.id ?? (own.length === 1 ? own[0]!.id : undefined);
  };
  // Like a record already there and not kept: left out, so nothing about it needs deciding.
  const leftOut = (row: ImportRow) => row.matches.length > 0 && !decisions[row.key]?.keep;
  const undecided = (row: ImportRow) =>
    !leftOut(row) && (row.needs.length > 0 || (isAdmin && !decisions[row.key]?.userId) || !groupOf(row));
  const open = rows.filter(undecided).length;

  const decide = (key: string, change: ImportDecision) =>
    setDecisions(d => ({ ...d, [key]: { ...d[key], ...change } }));
  // Sets one thing for every row at once, e.g. the user they all go under.
  const decideAll = (change: ImportDecision) =>
    setDecisions(d => ({ ...d, ...Object.fromEntries(rows.map(r => [r.key, { ...d[r.key], ...change }])) }));

  // The server's issues about rows, by row key: "form.rows.<key>.<field>".
  const issues = new Map<string, string[]>();
  if (save.error instanceof ApiError) {
    for (const issue of save.error.issues) {
      const key = /^form\.rows\.([^.]+)\./.exec(issue.path)?.[1];
      if (key) issues.set(key, [...(issues.get(key) ?? []), issue.message]);
    }
  }

  const form = useAppForm({
    defaultValues: {},
    onSubmit: async () => {
      // Each row's decisions, with its group worked out (the user's only one when not picked).
      const sent = Object.fromEntries(
        rows.map(r => {
          const groupId = groupOf(r);
          return [r.key, { ...decisions[r.key], ...(groupId && { groupId }) }];
        }),
      );
      let result;
      try {
        result = await save.mutateAsync(sent);
      } catch {
        return; // shown from save.error
      }
      onImported(result);
    },
  });

  const wrongCurrency = info && account && info.currencies.some(c => c !== account.currency);
  const ownPurposes = info?.ownPurposes ?? none;
  // Users a row can go under: never the admin, who only manages records.
  const userOptions = users.filter(u => u.role !== "admin").map(u => ({ id: u.id, label: u.name }));
  // What every row has in common, shown in "Set for every row"; "" while rows differ.
  const common = (values: (string | undefined)[]) =>
    values.length > 0 && values.every(v => v === values[0]) ? (values[0] ?? "") : "";
  // Groups only need picking for rows whose user is in several; the groups those users all share
  // can be set for every such row at once.
  const choosing = rows.filter(r => groupsOf(r).length > 1);
  const allGroups = groups.filter(g => choosing.length > 0 && choosing.every(r => groupsOf(r).some(o => o.id === g.id)));

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error ?? preview.error)}
        submitLabel={t("import.submit")}
        // A statement imported before can still be imported: nothing is added again, but its rows
        // fill in what their records lack (e.g. direct debit mandates kept since then).
        isDisabled={
          !info?.format || (rows.length === 0 && !info.duplicates) || Boolean(wrongCurrency) || open > 0 || preview.isFetching
        }
      >
        <SelectField
          label={t("import.account")}
          isRequired
          placeholder={t(importable.length > 0 ? "accounts.select" : "transfers.noAccounts")}
          value={accountId}
          onChange={id => {
            setAccountId(id);
            setDecisions({});
          }}
          options={accountOptions(importable)}
        />
        <Field
          label={t("import.file")}
          type="file"
          accept=".csv,text/csv"
          required
          disabled={accountId === ""}
          onChange={e => {
            const picked = e.target.files?.[0];
            setFile(picked ? { file: picked, n: (file?.n ?? 0) + 1 } : null);
            setDecisions({});
          }}
        />
        {preview.isPending && preview.fetchStatus === "fetching" && (
          <p className="text-sm text-muted">{t("import.reading")}</p>
        )}
        {info && <PreviewSummary preview={info} open={open} />}
        {wrongCurrency && <Message error="errors.importCurrency" />}

        {rows.length > 1 && (isAdmin || allGroups.length > 0 || ownPurposes.length > 1) && (
          <div className="col-span-full flex flex-col gap-2 rounded-lg bg-default p-3">
            <p className="text-sm font-medium">{t("import.forAll")}</p>
            <div className="grid gap-3 sm:grid-cols-3">
              {isAdmin && (
                <SelectField
                  label={t("common.addedBy")}
                  placeholder={t("common.selectUser")}
                  value={common(rows.map(r => decisions[r.key]?.userId))}
                  onChange={userId => userId && decideAll({ userId })}
                  options={userOptions}
                />
              )}
              {allGroups.length > 0 && (
                <SelectField
                  label={t("transactions.group")}
                  placeholder={t("transactions.selectGroup")}
                  value={common(choosing.map(groupOf))}
                  onChange={groupId => groupId && decideAll({ groupId })}
                  options={allGroups.map(g => ({ id: g.id, label: g.name }))}
                />
              )}
              {ownPurposes.length > 1 && (
                <SelectField
                  label={t("import.ownPurpose")}
                  placeholder={t("transfers.selectPurpose")}
                  value={common(rows.map(r => decisions[r.key]?.ownPurpose))}
                  onChange={p => p && decideAll({ ownPurpose: p as AccountPurpose })}
                  options={ownPurposes.map(p => ({ id: p, label: t(`purpose.${p}`) }))}
                />
              )}
            </div>
          </div>
        )}

        {info && rows.length > 0 && (
          <ul className="col-span-full flex flex-col gap-3">
            {rows.map(row => (
              <RowCard
                key={row.key}
                row={row}
                accountId={accountId}
                ownPurposes={ownPurposes}
                decision={decisions[row.key] ?? {}}
                userOptions={isAdmin ? userOptions : null}
                groups={groupsOf(row)}
                groupId={groupOf(row)}
                isLeftOut={leftOut(row)}
                isUndecided={undecided(row)}
                errors={issues.get(row.key) ?? []}
                onDecide={change => decide(row.key, change)}
              />
            ))}
          </ul>
        )}
      </form.ModalForm>
    </form.AppForm>
  );
}

// What the backend found in the statement: its bank, how many new rows and over which days, and
// what is left out.
function PreviewSummary({ preview, open }: { preview: ImportPreview; open: number }) {
  const { t } = useI18n();
  if (!preview.format) {
    return (
      <div className="col-span-full flex flex-col gap-1 text-sm">
        <Message error="errors.importFormat" />
        <p className="text-muted">{t("import.columns", { columns: preview.columns.join(", ") || "—" })}</p>
      </div>
    );
  }
  const transfers = preview.rows.filter(r => r.otherAccountId !== null).length;
  const pending = preview.rows.filter(r => r.pending).length;
  return (
    <div className="col-span-full flex flex-col gap-2 rounded-lg bg-default p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-muted">{t("import.format")}</span>
        <Chip size="sm" color="accent" variant="soft">
          {t(`import.format.${preview.format}`)}
        </Chip>
      </div>
      <p>{t("import.rows", { count: preview.rows.length, from: preview.from ?? "—", till: preview.till ?? "—" })}</p>
      {open > 0 && <p className="text-warning">{t("import.undecided", { count: open })}</p>}
      {transfers > 0 && <p className="text-muted">{t("import.transfers", { count: transfers })}</p>}
      {pending > 0 && <p className="text-muted">{t("import.pending", { count: pending })}</p>}
      {preview.duplicates > 0 && <p className="text-muted">{t("import.duplicates", { count: preview.duplicates })}</p>}
      {preview.skipped > 0 && <p className="text-muted">{t("import.skipped", { count: preview.skipped })}</p>}
    </div>
  );
}

// One statement row and what is decided about it.
function RowCard({
  row,
  accountId,
  ownPurposes,
  decision,
  userOptions,
  groups,
  groupId,
  isLeftOut,
  isUndecided,
  errors,
  onDecide,
}: {
  row: ImportRow;
  // The statement's account
  accountId: string;
  ownPurposes: AccountPurpose[];
  decision: ImportDecision;
  // The users to pick from; null when the row goes under the current user
  userOptions: { id: string; label: string }[] | null;
  groups: Group[];
  groupId: string | undefined;
  isLeftOut: boolean;
  isUndecided: boolean;
  // The server's error keys about this row
  errors: string[];
  onDecide: (change: ImportDecision) => void;
}) {
  const { t } = useI18n();
  const { accounts, members } = useExpenses();
  const accountOptions = useAccountOptions();
  const income = row.kind === "income";
  const own = accounts.find(a => a.id === accountId);
  // Another account to move the money to or from: any but this one, in its currency.
  const others = accounts.filter(a => a.id !== accountId && a.currency === own?.currency);
  const otherValue =
    decision.otherAccountId === undefined
      ? row.topUp
        ? ""
        : OUTSIDE
      : (decision.otherAccountId ?? OUTSIDE);
  const told = row.toldAccountId ? accounts.find(a => a.id === row.toldAccountId) : undefined;

  return (
    <li
      className={`flex flex-col gap-3 rounded-xl border p-4 text-sm ${isUndecided ? "border-warning bg-warning-soft/40" : "border-border"}`}
    >
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="text-muted">{row.date}</span>
        <span className={income ? "text-success" : "text-danger"}>
          {income ? "+" : "−"}
          {formatCents(row.amountCents, row.currency)}
        </span>
        <span className="font-bold">{row.place || "—"}</span>
        {row.pending && <PendingChip />}
        {/* Whether everything the row needs is decided: a check, or a warning while something is missing. */}
        <span className="ml-auto">
          {isUndecided ? (
            <TriangleExclamationFill className="size-4 text-warning" aria-label={t("import.rowNeeds")} />
          ) : (
            <CircleCheckFill className="size-4 text-success" aria-label={t("import.rowReady")} />
          )}
        </span>
      </div>
      {row.details && row.details !== row.place && <p className="text-muted">{row.details}</p>}

      {row.matches.length > 0 && (
        <div className="flex flex-col gap-1 rounded-md border border-warning p-2">
          <p>
            {t("import.suspectMatches", {
              records: row.matches.map(m => [addedBy(members, m.userId, t), m.note].filter(Boolean).join(": ")).join("; "),
            })}
          </p>
          {row.matches.some(m => m.pending) && <p className="text-warning">{t("import.suspectPending")}</p>}
          <CheckboxField label={t("import.keep")} isSelected={decision.keep ?? false} onChange={keep => onDecide({ keep })} />
        </div>
      )}

      {!isLeftOut && (
        <div className="flex flex-col gap-3">
          {told ? (
            <div className="flex flex-col gap-1">
              <span className="text-muted">{t(income ? "transfers.from" : "transfers.to")}</span>
              <AccountWithIcon account={told} />
            </div>
          ) : (
            <SelectField
              label={t(income ? "transfers.from" : "transfers.to")}
              isRequired={row.topUp}
              placeholder={t("import.pickAccount")}
              value={otherValue}
              onChange={id => onDecide({ otherAccountId: id === OUTSIDE ? null : id, otherPurpose: undefined })}
              options={[
                { id: OUTSIDE, label: row.place ? t("import.outsideAt", { place: row.place }) : t("import.outside") },
                ...accountOptions(others),
              ]}
            />
          )}
          {row.otherPurposes.length > 1 && (
            <SelectField
              label={t(income ? "transfers.fromPurpose" : "transfers.toPurpose")}
              isRequired
              placeholder={t("transfers.selectPurpose")}
              value={decision.otherPurpose ?? ""}
              onChange={p => onDecide({ otherPurpose: p as AccountPurpose })}
              options={row.otherPurposes.map(p => ({ id: p, label: t(`purpose.${p}`) }))}
            />
          )}
          {ownPurposes.length > 1 && (
            <SelectField
              label={t("import.ownPurpose")}
              isRequired
              placeholder={t("transfers.selectPurpose")}
              value={decision.ownPurpose ?? ""}
              onChange={p => onDecide({ ownPurpose: p as AccountPurpose })}
              options={ownPurposes.map(p => ({ id: p, label: t(`purpose.${p}`) }))}
            />
          )}
          {userOptions && (
            <SelectField
              label={t("common.addedBy")}
              isRequired
              placeholder={t("common.selectUser")}
              value={decision.userId ?? ""}
              onChange={userId => onDecide({ userId })}
              options={userOptions}
            />
          )}
          {groups.length > 1 && (
            <SelectField
              label={t("transactions.group")}
              isRequired
              placeholder={t("transactions.selectGroup")}
              value={groupId ?? ""}
              onChange={id => onDecide({ groupId: id })}
              options={groups.map(g => ({ id: g.id, label: g.name }))}
            />
          )}
        </div>
      )}
      {errors.map(error => (
        <Message key={error} error={error} />
      ))}
    </li>
  );
}
