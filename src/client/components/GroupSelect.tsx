import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { none, queries } from "@client/queries";
import { hasSeveralGroups } from "@client/utils/access";
import { useFieldContext } from "@client/components/form";
import { SelectField } from "@client/components/ui";
import type { Group, PublicUser } from "@arthurzakharov/family-budget-be-client";

// Picks the group a record belongs to, among the groups of the user it is added under (`userId`,
// the form's "Added by"; for everyone but the admin, themselves). Use inside
// <form.AppField name="groupId">.
// It only shows when that user is in two groups or more: with one group the record goes there
// without asking, and until the admin has picked a user there is nothing to pick from. A group the
// user is not in is never kept, since the user would not see the record.
export function GroupSelect({ groups, userId }: { groups: Group[]; userId: string }) {
  const { t } = useI18n();
  const field = useFieldContext<string>();
  const own = useOwnerGroups(groups, userId);
  const value = field.state.value;
  const { handleChange } = field;

  // Keep the value among the user's groups: their only one, or none picked yet.
  const ids = own.map(g => g.id).join();
  useEffect(() => {
    if (own.some(g => g.id === value)) return;
    const next = own.length === 1 ? own[0]!.id : "";
    if (value !== next) handleChange(next);
    // `ids` stands in for `own`, which is rebuilt on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ids, value, handleChange]);

  if (own.length < 2) return null;

  return (
    <SelectField
      label={t("transactions.group")}
      name={field.name}
      isRequired
      placeholder={t("transactions.selectGroup")}
      value={value}
      onChange={handleChange}
      options={own.map(g => ({ id: g.id, label: g.name }))}
    />
  );
}

// The groups of the user a record is added under: the admin's pick (none until picked), or else
// the current user.
function useOwnerGroups(groups: Group[], userId: string): Group[] {
  const me = useCurrentUser();
  const isAdmin = me.role === "admin";
  // Only the admin picks another user, and only the admin may list users with their groups.
  const users = useQuery({ ...queries.users, enabled: isAdmin });
  const owner: PublicUser | undefined = isAdmin ? (users.data ?? none).find(u => u.id === userId) : me;
  return owner ? groups.filter(g => owner.groupIds.includes(g.id)) : [];
}

// The groupId a record form starts with: the edited record's group, or else the user's one
// group when they have no choice to make.
export const defaultGroup = (me: PublicUser, editedGroupId?: string) =>
  editedGroupId ?? (hasSeveralGroups(me) ? "" : (me.groupIds[0] ?? ""));
