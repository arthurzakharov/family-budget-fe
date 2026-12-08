import { useState } from "react";
import { api, errorCode, request } from "@client/api";
import { queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { useCategoryName, useExpenses } from "@client/context/expenses";
import { categoryKinds } from "@shared/expenses";
import { Button, Chip, Spinner, Switch } from "@heroui/react";
import { CirclePlus, Plus } from "@gravity-ui/icons";
import { FormModal, useAppForm } from "@client/components/form";
import { Message, Section } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { ListTitle } from "@client/components/PeriodFilter";
import type { Category, CategoryKind } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<Category>();

// Admin only: show or hide categories, and create new ones in either list.
// Hidden categories cannot be picked for new records; existing records keep theirs.
export function Categories() {
  const { t } = useI18n();
  const { categories } = useExpenses();
  const categoryName = useCategoryName();
  // The list the "Create category" dialog adds to; null while it is closed
  const [creating, setCreating] = useState<CategoryKind | null>(null);

  // Showing or hiding a category; the server answers with the full, updated category list.
  const save = useReplaceMutation(queries.expenseCategories, ({ id, hidden }: { id: string; hidden: boolean }) =>
    request(api.expenses.categories[":id"].$put({ param: { id }, json: { hidden } })),
  );
  // Switches whose request is running, with the position they are moving to. Meanwhile they
  // show that position, are locked and have a spinner; if the server refuses, they flip back.
  const switching = usePendingIds<boolean>();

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
        <>
          <span className={c.hidden ? "text-muted line-through" : ""}>{getValue()}</span>
          {c.name !== null && (
            <Chip size="sm" variant="soft" className="ml-2">
              {t("expenses.custom")}
            </Chip>
          )}
        </>
      ),
    }),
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
  ];

  const list = (kind: CategoryKind) => {
    const title = t(kind === "income" ? "expenses.incomeCategories" : "expenses.expenseCategories");
    return (
      <div>
        <ListTitle
          title={title}
          actions={
            <Button onPress={() => setCreating(kind)}>
              <Plus className="size-4" />
              {t("common.add")}
            </Button>
          }
        />
        <Section>
          <RecordTable
          label={title}
          data={categories.filter(c => c.kind === kind)}
          columns={columns}
          getRowId={c => c.id}
            paged={false}
          />
        </Section>
      </div>
    );
  };

  return (
    <>
      <CreateCategoryModal
        kind={creating}
        onClose={() => setCreating(null)}
        onCreated={name => {
          setCreating(null);
          save.reset();
          notify.created(t("expenses.categoryCreated"), name);
        }}
      />

      <Message error={errorCode(save.error)} />

      <div className="grid items-start gap-x-6 lg:grid-cols-2 [&>*]:min-w-0">
        {list("expense")}
        {list("income")}
      </div>
    </>
  );
}

// The "Create category" dialog: a name and the list (income or expenses) it goes in. Closes once
// the category is created; a failure is shown inside it, so nothing typed is lost.
function CreateCategoryModal({
  kind,
  onClose,
  onCreated,
}: {
  // The list it starts in; null while closed
  kind: CategoryKind | null;
  onClose: () => void;
  // Called with the new category's name
  onCreated: (name: string) => void;
}) {
  const { t } = useI18n();
  // Kept while the dialog closes, so its form does not jump to another list meanwhile.
  const [shown, setShown] = useState<CategoryKind>("expense");
  if (kind !== null && kind !== shown) setShown(kind);
  return (
    <FormModal
      isOpen={kind !== null}
      onOpenChange={open => !open && onClose()}
      title={t("expenses.createCategory")}
      icon={<CirclePlus className="size-5" />}
      size="sm"
    >
      <CreateCategoryForm kind={shown} onCreated={onCreated} />
    </FormModal>
  );
}

function CreateCategoryForm({ kind, onCreated }: { kind: CategoryKind; onCreated: (name: string) => void }) {
  const { t } = useI18n();
  // The server answers with the full, updated category list.
  const create = useReplaceMutation(queries.expenseCategories, (json: { name: string; kind: CategoryKind }) =>
    request(api.expenses.categories.$post({ json })),
  );
  const form = useAppForm({
    defaultValues: { name: "", kind },
    onSubmit: async ({ value }) => {
      try {
        await create.mutateAsync(value);
      } catch {
        return; // shown from create.error
      }
      onCreated(value.name);
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(create.error)} submitLabel={t("common.create")}>
        <form.AppField name="name">
          {field => <field.TextField label={t("expenses.categoryName")} type="text" required autoFocus />}
        </form.AppField>
        <form.AppField name="kind">
          {field => (
            <field.SelectField
              label={t("expenses.list")}
              isRequired
              options={categoryKinds.map(k => ({ id: k, label: t(k === "income" ? "type.income" : "type.expense") }))}
            />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}
