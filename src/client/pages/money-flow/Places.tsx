import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Chip } from "@heroui/react";
import { Pencil, Plus } from "@gravity-ui/icons";
import { api, errorCode, request } from "@client/api";
import { none, queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useCategoryName, useExpenses } from "@client/context/expenses";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { closedDialog, FormModal, useAppForm, type RecordDialog } from "@client/components/form";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { ListTitle } from "@client/components/PeriodFilter";
import { KindTabs, shownKindTab, type KindTab } from "@client/components/KindTabs";
import { editingRow, matchesName, Message, NameSearch, RowActions, Section } from "@client/components/ui";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { MAX_PLACE_LENGTH } from "@shared/expenses";
import type { CategoryKind, Place } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Place>();

// The select's value for "no category"; the backend gets null.
const NO_CATEGORY = "none";

// Renaming or deleting a place changes records' places, so the record list is fetched again.
const changesEntries = { invalidates: [queries.transactions.queryKey] };

// Admin only: the places records name (where money is spent or comes from) and the category each
// suggests for its expenses and for its income. Records add places themselves; here the admin
// adds them ahead, sets their categories, renames (or merges) and deletes them.
// Tabs split them as on Categories: a place is of expenses when it has expenses or an expense
// category, of income likewise, and "Both" lists those that are both (there only while there are
// such). A place with neither (only transfers, or nothing yet) is listed under expenses.
export function Places() {
  const { t } = useI18n();
  // How many records name each place changes with every record, so the list is fetched afresh here.
  const places = useQuery({ ...queries.places, refetchOnMount: "always" });
  const categoryName = useCategoryName();
  const [dialog, setDialog] = useState<RecordDialog<Place>>(closedDialog);
  // What is typed in the search box: only places whose name holds it are listed.
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState<KindTab>("expense");
  const all = places.data ?? none;
  const isIncome = (p: Place) => p.incomeCount > 0 || p.incomeCategoryId !== null;
  const isExpense = (p: Place) => p.expenseCount > 0 || p.expenseCategoryId !== null || !isIncome(p);
  const ofTab = (k: KindTab) =>
    all.filter(p => (k === "both" ? isExpense(p) && isIncome(p) : k === "income" ? isIncome(p) : isExpense(p)));
  const counts: Record<KindTab, number> = {
    expense: ofTab("expense").length,
    income: ofTab("income").length,
    both: ofTab("both").length,
  };
  const tab = shownKindTab(picked, counts);
  // The server answers with the full, updated list.
  const remove = useReplaceMutation(
    queries.places,
    (id: string) => request(api.expenses.places[":id"].$delete({ param: { id } })),
    changesEntries,
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();

  const open = (record: Place | null) => setDialog({ open: true, record });

  const onSaved = (name: string) => {
    if (dialog.record) notify.updated(t("places.updated"), name);
    else notify.created(t("places.added"), name);
    setDialog(d => ({ ...d, open: false }));
  };

  const onDelete = async (place: Place) => {
    if (!(await confirmDelete(t("places.confirmDelete", { name: `«${place.name}»` })))) return;
    try {
      await deleting.track(place.id, () => remove.mutateAsync(place.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("places.deleted"), place.name);
  };

  const categoryCell = (id: string | null) =>
    id === null ? <span className="text-muted">—</span> : categoryName(t, id);

  const columns = [
    column.accessor("name", {
      header: t("places.name"),
      enableSorting: true,
      sortFn: "text",
      meta: { isRowHeader: true },
      cell: ({ row, getValue }) => (
        <>
          {getValue()}
          <Chip size="sm" variant="soft" className="ml-2 whitespace-nowrap">
            {t("places.records", { count: row.original.entryCount })}
          </Chip>
          {/* Records waiting for this place to get a category. */}
          {row.original.uncategorizedCount > 0 && (
            <Chip size="sm" color="warning" variant="soft" className="ml-2 whitespace-nowrap">
              {t("places.uncategorized", { count: row.original.uncategorizedCount })}
            </Chip>
          )}
        </>
      ),
    }),
    column.accessor(p => (p.expenseCategoryId === null ? "" : categoryName(t, p.expenseCategoryId)), {
      id: "expenseCategory",
      header: t("places.expenseCategory"),
      enableSorting: true,
      sortFn: "text",
      cell: ({ row }) => categoryCell(row.original.expenseCategoryId),
    }),
    column.accessor(p => (p.incomeCategoryId === null ? "" : categoryName(t, p.incomeCategoryId)), {
      id: "incomeCategory",
      header: t("places.incomeCategory"),
      enableSorting: true,
      sortFn: "text",
      cell: ({ row }) => categoryCell(row.original.incomeCategoryId),
    }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("common.edit") },
      cell: ({ row: { original: place } }) => (
        <RowActions
          onEdit={() => open(place)}
          onDelete={() => onDelete(place)}
          isDeleting={deleting.isPending(place.id)}
        />
      ),
    }),
  ];

  return (
    <>
      <Message error={errorCode(remove.error ?? places.error)} />
      <KindTabs
        label={t("places.title")}
        selected={tab}
        onChange={setPicked}
        counts={counts}
        // What the list is, searching it and adding to it, as on Categories
        header={
          <ListTitle
            title={t("places.title")}
            actions={
              <>
                <NameSearch value={search} onChange={setSearch} />
                <Button onPress={() => open(null)}>
                  <Plus className="size-4" />
                  {t("common.add")}
                </Button>
              </>
            }
          />
        }
        panel={k => (
          <Section>
            <RecordTable
              label={t("places.title")}
              emptyText={search.trim() ? t("common.noMatches", { query: search.trim() }) : t("places.empty")}
              data={ofTab(k).filter(p => matchesName(p.name, search))}
              columns={columns}
              getRowId={p => p.id}
              rowClassName={p => editingRow(dialog.open && p.id === dialog.record?.id)}
            />
          </Section>
        )}
      />

      <FormModal
        isOpen={dialog.open}
        onOpenChange={isOpen => setDialog(d => ({ ...d, open: isOpen }))}
        title={dialog.record ? t("common.edit") : t("places.add")}
        icon={dialog.record ? <Pencil className="size-5" /> : <Plus className="size-5" />}
        size="sm"
      >
        <PlaceForm editing={dialog.record} onSaved={onSaved} />
      </FormModal>

      {confirmDialog}
    </>
  );
}

type PlaceJson = { name: string; expenseCategoryId: string | null; incomeCategoryId: string | null };

// Adds a place, or changes `editing` when given: its name and the categories it suggests.
function PlaceForm({ editing, onSaved }: { editing: Place | null; onSaved: (name: string) => void }) {
  const { t } = useI18n();
  const { categories } = useExpenses();
  const categoryName = useCategoryName();
  const save = useReplaceMutation(
    queries.places,
    (json: PlaceJson) =>
      request(
        editing
          ? api.expenses.places[":id"].$put({ param: { id: editing.id }, json })
          : api.expenses.places.$post({ json }),
      ),
    changesEntries,
  );
  const form = useAppForm({
    defaultValues: {
      name: editing?.name ?? "",
      expenseCategoryId: editing?.expenseCategoryId ?? NO_CATEGORY,
      incomeCategoryId: editing?.incomeCategoryId ?? NO_CATEGORY,
    },
    onSubmit: async ({ value }) => {
      const picked = (id: string) => (id === NO_CATEGORY || id === "" ? null : id);
      try {
        await save.mutateAsync({
          name: value.name,
          expenseCategoryId: picked(value.expenseCategoryId),
          incomeCategoryId: picked(value.incomeCategoryId),
        });
      } catch {
        return; // shown from save.error
      }
      onSaved(value.name.trim());
    },
  });

  // Visible categories of a kind; the place's own one stays even after the admin hides it.
  const options = (kind: CategoryKind, current: string | null | undefined) => [
    { id: NO_CATEGORY, label: t("places.noCategory") },
    ...categories
      .filter(c => c.kind === kind && (!c.hidden || c.id === current))
      .map(c => ({ id: c.id, label: categoryName(t, c.id) })),
  ];

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={editing ? t("common.saveChanges") : t("common.add")}>
        <form.AppField name="name">
          {field => (
            <field.TextField label={t("places.name")} type="text" required autoFocus maxLength={MAX_PLACE_LENGTH} />
          )}
        </form.AppField>
        <form.AppField name="expenseCategoryId">
          {field => (
            <field.SelectField
              label={t("places.expenseCategory")}
              options={options("expense", editing?.expenseCategoryId)}
            />
          )}
        </form.AppField>
        <form.AppField name="incomeCategoryId">
          {field => (
            <field.SelectField label={t("places.incomeCategory")} options={options("income", editing?.incomeCategoryId)} />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}
