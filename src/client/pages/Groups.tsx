import { useEffect, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { api, errorCode, request } from "@client/api";
import { none, queries, useSaveMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { Button, Tabs } from "@heroui/react";
import { FolderPlus, PersonPlus, PersonXmark, Plus } from "@gravity-ui/icons";
import { FormModal, submitWith, useAppForm } from "@client/components/form";
import { IconAction, Message, PanelActions, Section } from "@client/components/ui";
import { RecordTable, recordColumns, TablesLoading } from "@client/components/RecordTable";
import type { Group, PublicUser } from "@arthurzakharov/family-budget-be-client";

const column = recordColumns<PublicUser>();

// The tab that stands for the groups while there are none: it holds only the Add button.
const NO_GROUPS = "groups";
const USERS = "users";

// The users and the groups in one row of tabs: "Users" (`users`, its own panel) first, then a tab per
// group with its members. Each tab's Add button adds what it lists: a user, or a group, whose tab
// then opens. While there is no group, a "Groups" tab holds just the Add button. `linked` is the tab
// a link asked for: the users, or the (first) group.
export function UsersAndGroups({ users: usersPanel, linked }: { users: ReactNode; linked: "users" | "groups" | undefined }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const groupsQuery = useQuery(queries.groups);
  const usersQuery = useQuery(queries.users);
  const groups = groupsQuery.data ?? none;
  const users = usersQuery.data ?? none;
  const [error, setError] = useState<string | null>(null);
  // Whether the "Create group" dialog is open
  const [creating, setCreating] = useState(false);
  // The tab picked; null until one is, then the one the link asked for is open.
  const [picked, setPicked] = useState<string | null>(null);
  useEffect(() => setPicked(null), [linked]);
  const firstGroup = groups[0]?.id ?? NO_GROUPS;
  const selected =
    picked === null
      ? linked === "groups"
        ? firstGroup
        : USERS
      : picked === USERS || groups.some(g => g.id === picked)
        ? picked
        : // The "Groups" tab is gone once a group is made (and a group's tab once it is not there).
          picked === NO_GROUPS
          ? firstGroup
          : USERS;

  // Membership lives on the user, so update the user's groupIds in the cache after the server agrees.
  type Membership = { group: Group; userId: string; member: boolean };
  const membership = useMutation({
    mutationFn: ({ group, userId, member }: Membership) =>
      request(
        member
          ? api.groups[":id"].members.$post({ param: { id: group.id }, json: { userId } })
          : api.groups[":id"].members[":userId"].$delete({ param: { id: group.id, userId } }),
      ),
    onSuccess: (_, { group, userId, member }) => {
      qc.setQueryData<PublicUser[]>(queries.users.queryKey, cached =>
        cached?.map(u =>
          u.id !== userId
            ? u
            : { ...u, groupIds: member ? [...u.groupIds, group.id] : u.groupIds.filter(id => id !== group.id) },
        ),
      );
      qc.invalidateQueries({ queryKey: queries.members.queryKey });
    },
  });

  // Runs a change and shows its error, if any; true when it worked.
  const run = async (change: Promise<unknown>) => {
    try {
      await change;
    } catch (err) {
      setError(errorCode(err));
      return false;
    }
    setError(null);
    return true;
  };

  // Adds or removes a member; a toast names who and which group. True when it worked.
  const setMember = async (group: Group, userId: string, member: boolean) => {
    // Read before the change, while the user is still in the list either way
    const name = users.find(u => u.id === userId)?.name ?? "?";
    const ok = await run(membership.mutateAsync({ group, userId, member }));
    if (ok) {
      const description = `${name} · ${group.name}`;
      if (member) notify.created(t("groups.memberAdded"), description);
      else notify.deleted(t("groups.memberRemoved"), description);
    }
    return ok;
  };

  // Members whose removal is running (keyed by group and user); their button shows a spinner.
  const removing = usePendingIds();
  const removeKey = (group: Group, userId: string) => `${group.id}:${userId}`;
  const removeMember = (group: Group, userId: string) =>
    removing.track(removeKey(group, userId), () => setMember(group, userId, false));

  // The members of a group, each with a button to take them out of it.
  const memberColumns = (group: Group) => [
    column.accessor("name", { header: t("users.name"), enableSorting: true, sortFn: "text", meta: { isRowHeader: true } }),
    column.display({
      id: "remove",
      header: " ",
      meta: { ariaLabel: t("groups.remove") },
      cell: ({ row }) => (
        <div className="flex justify-end">
          <IconAction
            label={t("groups.remove")}
            icon={<PersonXmark className="size-4" />}
            onPress={() => removeMember(group, row.original.id)}
            isPending={removing.isPending(removeKey(group, row.original.id))}
            danger
          />
        </div>
      ),
    }),
  ];

  const addButton = (
    <PanelActions>
      <Button onPress={() => setCreating(true)}>
        <Plus className="size-4" />
        {t("common.add")}
      </Button>
    </PanelActions>
  );

  return (
    <>
      <CreateGroupModal
        isOpen={creating}
        onOpenChange={setCreating}
        onCreated={group => {
          setCreating(false);
          setError(null);
          setPicked(group.id);
          notify.created(t("groups.created"), group.name);
        }}
      />

      <Tabs selectedKey={selected} onSelectionChange={key => setPicked(String(key))}>
        <Tabs.ListContainer className="mb-6">
          <Tabs.List aria-label={t("settings.usersAndGroups")}>
            <Tabs.Tab id={USERS} className="whitespace-nowrap">
              {t("nav.users")}
              <Tabs.Indicator />
            </Tabs.Tab>
            {/* The groups' tabs wait for the groups. */}
            {!groupsQuery.isPending &&
              (groups.length === 0 ? (
                <Tabs.Tab id={NO_GROUPS} className="whitespace-nowrap">
                  {t("nav.groups")}
                  <Tabs.Indicator />
                </Tabs.Tab>
              ) : (
                groups.map(g => (
                  <Tabs.Tab key={g.id} id={g.id} className="whitespace-nowrap">
                    {g.name}
                    <Tabs.Indicator />
                  </Tabs.Tab>
                ))
              ))}
          </Tabs.List>
        </Tabs.ListContainer>
        <Tabs.Panel id={USERS}>{usersPanel}</Tabs.Panel>
        {groups.length === 0 ? (
          <Tabs.Panel id={NO_GROUPS}>
            {addButton}
            <Message error={error} />
            <p className="text-sm text-muted">{t("groups.empty")}</p>
          </Tabs.Panel>
        ) : (
          groups.map(g => {
            const members = users.filter(u => u.groupIds.includes(g.id));
            // The admin stands apart and is never offered.
            const others = users.filter(u => u.role !== "admin" && !u.groupIds.includes(g.id));
            return (
              <Tabs.Panel key={g.id} id={g.id}>
                {addButton}
                <Message error={error} />
                {/* The member list waits for the users. */}
                <TablesLoading isLoading={usersQuery.isPending}>
                  <Section>
                    <RecordTable
                      label={g.name}
                      emptyText={t("groups.noMembers")}
                      data={members}
                      columns={memberColumns(g)}
                      getRowId={u => u.id}
                      paged={false}
                    />
                    {others.length > 0 && (
                      <AddMemberForm users={others} onAdd={userId => setMember(g, userId, true)} />
                    )}
                  </Section>
                </TablesLoading>
              </Tabs.Panel>
            );
          })
        )}
      </Tabs>
    </>
  );
}

// Picks a user who is not in the group yet and adds them.
function AddMemberForm({ users, onAdd }: { users: PublicUser[]; onAdd: (userId: string) => Promise<boolean> }) {
  const { t } = useI18n();
  const form = useAppForm({
    defaultValues: { userId: "" },
    onSubmit: async ({ value, formApi }) => {
      if (await onAdd(value.userId)) formApi.reset();
    },
  });

  return (
    <form.AppForm>
      <form.BusyArea className="mt-4">
        <form onSubmit={submitWith(form)} className="flex items-end gap-2">
          <form.AppField name="userId">
            {field => (
              <field.SelectField
                label={t("auth.selectUser")}
                isRequired
                placeholder={t("auth.selectUser")}
                options={users.map(u => ({ id: u.id, label: u.name }))}
              />
            )}
          </form.AppField>
          <form.SubmitButton icon={<PersonPlus className="size-4" />}>{t("groups.add")}</form.SubmitButton>
        </form>
      </form.BusyArea>
    </form.AppForm>
  );
}

// The "Create group" dialog. Closes once the group is created; a failure is shown inside it,
// so the typed name is not lost.
function CreateGroupModal({
  isOpen,
  onOpenChange,
  onCreated,
}: {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  onCreated: (group: Group) => void;
}) {
  const { t } = useI18n();
  return (
    <FormModal
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={t("groups.create")}
      icon={<FolderPlus className="size-5" />}
      size="sm"
    >
      <CreateGroupForm onCreated={onCreated} />
    </FormModal>
  );
}

function CreateGroupForm({ onCreated }: { onCreated: (group: Group) => void }) {
  const { t } = useI18n();
  const create = useSaveMutation(queries.groups, (name: string) => request(api.groups.$post({ json: { name } })));
  const form = useAppForm({
    defaultValues: { name: "" },
    onSubmit: async ({ value }) => {
      let group;
      try {
        group = await create.mutateAsync(value.name);
      } catch {
        return; // shown from create.error
      }
      onCreated(group);
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(create.error)} submitLabel={t("common.create")}>
        <form.AppField name="name">
          {field => <field.TextField label={t("groups.name")} type="text" required autoFocus />}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}
