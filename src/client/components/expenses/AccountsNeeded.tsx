import type { ReactNode } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useI18n } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { useExpenses } from "@client/context/expenses";
import { SetupNeeded } from "@client/components/ui";

// Records, planned payments and transfers name a bank or cash account, so until the admin has
// added one these tabs explain why nothing can be added yet and lock their Add button.
export function useAccountsNeeded(): { missing: boolean; notice: ReactNode } {
  const { t } = useI18n();
  const navigate = useNavigate();
  const user = useCurrentUser();
  const { accounts, isLoading } = useExpenses();
  const missing = !isLoading && accounts.length === 0;
  return {
    missing,
    notice: missing && (
      <SetupNeeded
        isAdmin={user.role === "admin"}
        text={t("setup.needAccounts")}
        action={{ label: t("setup.toAccounts"), onPress: () => navigate({ to: "/settings", search: { section: "moneyFlow", tab: "accounts" } }) }}
      />
    ),
  };
}
