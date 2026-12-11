import { useState } from "react";
import { useStore } from "@tanstack/react-form";
import { api, errorCode, request } from "@client/api";
import { queries, useReplaceMutation } from "@client/queries";
import { useConfirmDelete } from "@client/components/ConfirmDelete";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { useCategoryName, useExpenses } from "@client/context/expenses";
import { categoryKinds } from "@shared/expenses";
import { Button, Chip, Spinner, Switch } from "@heroui/react";
import { CirclePlus, Pencil, Plus } from "@gravity-ui/icons";
import { FormModal, useAppForm } from "@client/components/form";
import { matchesName, Message, NameSearch, RowActions, Section } from "@client/components/ui";
import { ListTitle } from "@client/components/PeriodFilter";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { KindTabs, shownKindTab, type KindTab } from "@client/components/KindTabs";
import type { Category, CategoryKind, CategoryNames } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Category>();

// Each tab's list title.
const titles: Record<KindTab, TranslationKey> = {
  expense: "expenses.expenseCategories",
  income: "expenses.incomeCategories",
  both: "expenses.bothCategories",
};

// Admin only: show or hide categories, create new ones in either list, name custom ones in each
// language, and delete those no record uses. Each shows whether it is a default (built-in) or a
// custom one, and how many records have it. Hidden categories cannot be picked for new records;
// existing records keep theirs.
// Lists are in alphabetical order of the names in the current language. A third tab, "Both", lists
// the categories named the same (in the current language, in any case) in both lists, each pair
// together; it is there only while there are such.
export function Categories() {
  const { t } = useI18n();
  const { categories } = useExpenses();
  const categoryName = useCategoryName();
  // The list picked: expenses' categories, income's, or those named the same in both
  const [picked, setPicked] = useState<KindTab>("expense");
  // The category dialog: creating one in a list, or editing a custom category's names; null while closed
  const [dialog, setDialog] = useState<CategoryDialog | null>(null);
  // What is typed in the search box: only categories whose name (in the current language) holds
  // it are listed, in either tab. The tabs still count every category.
  const [search, setSearch] = useState("");

  // A name's form for comparing: the same name in another case matches.
  const key = (c: Category) => categoryName(t, c.id).trim().toLocaleLowerCase();
  const namesOf = (kind: CategoryKind) => new Set(categories.filter(c => c.kind === kind).map(key));
  const named = { expense: namesOf("expense"), income: namesOf("income") };
  const inBoth = (c: Category) => named[c.kind === "expense" ? "income" : "expense"].has(key(c));
  const ofTab = (k: KindTab) => categories.filter(c => (k === "both" ? inBoth(c) : c.kind === k));
  const counts: Record<KindTab, number> = {
    expense: ofTab("expense").length,
    income: ofTab("income").length,
    both: ofTab("both").length,
  };
  const tab = shownKindTab(picked, counts);

  // Showing or hiding a category; the server answers with the full, updated category list.
  const save = useReplaceMutation(queries.expenseCategories, ({ id, hidden }: { id: string; hidden: boolean }) =>
    request(api.expenses.categories[":id"].$put({ param: { id }, json: { hidden } })),
  );
  // Switches whose request is running, with the position they are moving to. Meanwhile they
  // show that position, are locked and have a spinner; if the server refuses, they flip back.
  const switching = usePendingIds<boolean>();

  // Deleting a category no transaction or planned payment has; places stop suggesting it.
  const remove = useReplaceMutation(
    queries.expenseCategories,
    (id: string) => request(api.expenses.categories[":id"].$delete({ param: { id } })),
    { invalidates: [queries.places.queryKey] },
  );
  const deleting = usePendingIds();
  const { confirmDelete, dialog: confirmDialog } = useConfirmDelete();
  const onDelete = async (c: Category) => {
    const name = categoryName(t, c.id);
    if (!(await confirmDelete(t("expenses.confirmDeleteCategory", { name: `«${name}»` })))) return;
    try {
      await deleting.track(c.id, () => remove.mutateAsync(c.id));
    } catch {
      return; // shown from remove.error
    }
    notify.deleted(t("expenses.categoryDeleted"), name);
  };

  const toggle = (c: Category, visible: boolean) =>
    switching.track(c.id, () => save.mutateAsync({ id: c.id, hidden: !visible }), visible).then(
      () => notify.updated(t(visible ? "expenses.categoryShown" : "expenses.categoryHidden"), categoryName(t, c.id)),
      () => {}, // shown from save.error
    );

  const columns = [
    column.accessor(c => categoryName(t, c.id), {
      id: "name",
      header: t("expenses.category"),
      enableSorting: true,
      sortFn: "text",
      meta: { isRowHeader: true },
      cell: ({ row: { original: c }, getValue }) => (
        <span className={c.hidden ? "text-muted line-through" : ""}>{getValue()}</span>
      ),
    }),
    // Which list it is in; only the "Both" tab, which has both, shows it.
    ...(tab === "both"
      ? [
          column.accessor(c => t(c.kind === "income" ? "type.income" : "type.expense"), {
            id: "kind",
            header: t("expenses.list"),
            enableSorting: true,
            sortFn: "text",
            meta: { headerClassName: "w-32 whitespace-nowrap" },
            cell: ({ row: { original: c }, getValue }) => (
              <Chip size="sm" color={c.kind === "income" ? "success" : "danger"} variant="soft" className="whitespace-nowrap">
                {getValue()}
              </Chip>
            ),
          }),
        ]
      : []),
    // Built-in (default) or the admin's own (custom)
    column.accessor(c => t(c.names === null ? "expenses.default" : "expenses.custom"), {
      id: "type",
      header: t("expenses.categoryType"),
      enableSorting: true,
      sortFn: "text",
      meta: { headerClassName: "w-32 whitespace-nowrap" },
      cell: ({ row: { original: c }, getValue }) => (
        <Chip size="sm" color={c.names === null ? "accent" : "warning"} variant="soft" className="whitespace-nowrap">
          {getValue()}
        </Chip>
      ),
    }),
    // How many records have it: transactions, and planned payments. Either keeps it from being deleted.
    ...(["count", "plannedCount"] as const).map(key =>
      column.accessor(c => c[key], {
        id: key,
        header: t(key === "count" ? "expenses.usedTransactions" : "expenses.usedPlanned"),
        enableSorting: true,
        sortFn: "basic",
        meta: { headerClassName: "w-32" },
        cell: ({ getValue }) => (
          <span className={`tabular-nums ${getValue() === 0 ? "text-muted" : ""}`}>{getValue()}</span>
        ),
      }),
    ),
    column.display({
      id: "visible",
      header: t("expenses.visible"),
      meta: { headerClassName: "w-24" },
      cell: ({ row: { original: c } }) => {
        const busy = switching.isPending(c.id);
        return (
          <div className="flex items-center gap-2">
            <Switch
              aria-label={categoryName(t, c.id)}
              isSelected={busy ? switching.pendingValue(c.id) : !c.hidden}
              isDisabled={busy}
              onChange={visible => toggle(c, visible)}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
            {busy && <Spinner size="sm" aria-label={t("common.loading")} />}
          </div>
        );
      },
    }),
    column.display({
      id: "actions",
      header: " ",
      meta: { ariaLabel: t("common.edit"), headerClassName: "w-20" },
      // Built-in categories are translated already; custom ones are named in each language here.
      // Either can be deleted once no record uses it.
      cell: ({ row: { original: c } }) => (
        <RowActions
          {...(c.names !== null && { onEdit: () => setDialog({ kind: c.kind, editing: c }) })}
          reserveEdit
          onDelete={() => onDelete(c)}
          isDeleting={deleting.isPending(c.id)}
          {...(c.count + c.plannedCount > 0 && { deleteBlocked: t("errors.categoryInUse") })}
        />
      ),
    }),
  ];

  return (
    <>
      <CategoryModal
        dialog={dialog}
        onClose={() => setDialog(null)}
        onSaved={(name, created) => {
          setDialog(null);
          save.reset();
          if (created) notify.created(t("expenses.categoryCreated"), name);
          else notify.updated(t("expenses.categoryUpdated"), name);
        }}
      />

      <Message error={errorCode(save.error ?? remove.error)} />

      {/* One list at a time, full width: expenses' categories, income's, or those in both. */}
      <KindTabs
        label={t("expenses.categories")}
        selected={tab}
        onChange={setPicked}
        counts={counts}
        // What the list shown is, searching it and adding to it; from "Both", the dialog asks which list.
        header={
          <ListTitle
            title={t(titles[tab])}
            actions={
              <>
                <NameSearch value={search} onChange={setSearch} />
                <Button onPress={() => setDialog({ kind: tab === "income" ? "income" : "expense", editing: null })}>
                  <Plus className="size-4" />
                  {t("common.add")}
                </Button>
              </>
            }
          />
        }
        panel={k => {
          const shown = ofTab(k).filter(c => matchesName(categoryName(t, c.id), search));
          // Each pair together, expenses' first.
          if (k === "both") shown.sort((a, b) => key(a).localeCompare(key(b)) || (a.kind === "expense" ? -1 : 1));
          return (
            <Section>
              <RecordTable
                label={t(titles[k])}
                {...(search.trim() && { emptyText: t("common.noMatches", { query: search.trim() }) })}
                data={shown}
                columns={columns}
                getRowId={c => c.id}
                paged={false}
              />
            </Section>
          );
        }}
      />

      {confirmDialog}
    </>
  );
}

// What the category dialog does: create one in the `kind` list, or edit `editing`'s names.
type CategoryDialog = { kind: CategoryKind; editing: Category | null };

// The category dialog: a name in each language (at least one) and, when creating, the list
// (income or expenses) it goes in. Closes once saved; a failure is shown inside it, so nothing
// typed is lost.
function CategoryModal({
  dialog,
  onClose,
  onSaved,
}: {
  dialog: CategoryDialog | null;
  onClose: () => void;
  // Called with the category's name in the current language, and whether it was created
  onSaved: (name: string, created: boolean) => void;
}) {
  const { t } = useI18n();
  // Kept while the dialog closes, so its form does not jump to another list meanwhile.
  const [shown, setShown] = useState<CategoryDialog>({ kind: "expense", editing: null });
  if (dialog !== null && dialog !== shown) setShown(dialog);
  return (
    <FormModal
      isOpen={dialog !== null}
      onOpenChange={open => !open && onClose()}
      title={t(shown.editing ? "expenses.editCategory" : "expenses.createCategory")}
      icon={shown.editing ? <Pencil className="size-5" /> : <CirclePlus className="size-5" />}
      size="sm"
    >
      <CategoryForm key={shown.editing?.id ?? shown.kind} dialog={shown} onSaved={onSaved} />
    </FormModal>
  );
}

function CategoryForm({
  dialog: { kind, editing },
  onSaved,
}: {
  dialog: CategoryDialog;
  onSaved: (name: string, created: boolean) => void;
}) {
  const { t, language } = useI18n();
  // The server answers with the full, updated category list.
  const save = useReplaceMutation(
    queries.expenseCategories,
    (json: { names: CategoryNames; kind: CategoryKind }) =>
      request(
        editing
          ? api.expenses.categories[":id"].$put({ param: { id: editing.id }, json: { names: json.names } })
          : api.expenses.categories.$post({ json }),
      ),
  );
  const form = useAppForm({
    defaultValues: { en: editing?.names?.en ?? "", ru: editing?.names?.ru ?? "", kind },
    onSubmit: async ({ value }) => {
      const names = { en: value.en.trim() || null, ru: value.ru.trim() || null };
      try {
        await save.mutateAsync({ names, kind: value.kind });
      } catch {
        return; // shown from save.error
      }
      onSaved(names[language] ?? names.en ?? names.ru ?? "", editing === null);
    },
  });
  // One language's name is enough; the other one shows it until it has its own.
  const hasName = useStore(form.store, state => state.values.en.trim() !== "" || state.values.ru.trim() !== "");

  return (
    <form.AppForm>
      <form.ModalForm
        error={errorCode(save.error)}
        submitLabel={t(editing ? "common.saveChanges" : "common.create")}
        requireChange={editing !== null}
        isDisabled={!hasName}
      >
        <form.AppField name="en">
          {field => <field.TextField label={t("expenses.categoryNameEn")} type="text" maxLength={100} autoFocus />}
        </form.AppField>
        <form.AppField name="ru">
          {field => <field.TextField label={t("expenses.categoryNameRu")} type="text" maxLength={100} />}
        </form.AppField>
        <p className="text-sm text-muted">{t("expenses.categoryNamesHint")}</p>
        {!editing && (
          <form.AppField name="kind">
            {field => (
              <field.SelectField
                label={t("expenses.list")}
                isRequired
                options={categoryKinds.map(k => ({ id: k, label: t(k === "income" ? "type.income" : "type.expense") }))}
              />
            )}
          </form.AppField>
        )}
      </form.ModalForm>
    </form.AppForm>
  );
}
