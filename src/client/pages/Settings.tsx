import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Accordion, Button, Chip, Tabs, Skeleton, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  ArrowRightArrowLeft,
  ArrowRightFromSquare,
  At,
  Key,
  Moon,
  Pencil,
  Picture,
  Sun,
  TrashBin,
} from "@gravity-ui/icons";
import { languages, useI18n, type Language, type TranslationKey } from "@client/context/i18n";
import { useAuthMutation, useCurrentUser } from "@client/context/auth";
import { MIN_PASSWORD_LENGTH } from "@shared/validation";
import { notify } from "@client/utils/notify";
import { api, errorCode, request } from "@client/api";
import { queries } from "@client/queries";
import { FormModal, useAppForm } from "@client/components/form";
import { IconAction, Message, PageHeader, PanelActions, Section } from "@client/components/ui";
import { getRouteApi } from "@tanstack/react-router";
import { Users } from "@client/pages/Users";
import { Groups } from "@client/pages/Groups";
import { Currencies } from "@client/pages/Currencies";
import { Accounts } from "@client/pages/money-flow/Accounts";
import { Categories } from "@client/pages/money-flow/Categories";
import { Places } from "@client/pages/money-flow/Places";
import { Planned } from "@client/pages/money-flow/Planned";
import { Funds } from "@client/pages/etf/Funds";
import { Coins } from "@client/pages/crypto/Coins";
import { DeleteRecords } from "@client/pages/DeleteRecords";
import { WealthSettings } from "@client/pages/WealthSettings";
import { useTheme, type Theme } from "@client/context/theme";
import { UserAvatar, useAvatarPicker } from "@client/components/UserAvatar";

// Language names are shown in their own language, so they are not translated.
const languageNames: Record<Language, string> = {
  en: "English",
  ru: "Русский",
};

// Stands in for a password, which is never shown or even known to the app.
const HIDDEN_PASSWORD = "••••••••";

// The sections of the page, one open at a time. `/settings?section=users` opens a given one.
export const SETTINGS_SECTIONS = [
  "account",
  "workspace",
  "preferences",
  "users",
  "groups",
  "moneyFlow",
  "etfFunds",
  "cryptoCoins",
  "wealth",
  "deleteRecords",
] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number];

// The money flow lists the admin keeps (accounts, categories, places, currencies, planned payments), as tabs of one section; `&tab=places` picks one.
export const MONEY_FLOW_SETUP_TABS = ["accounts", "categories", "places", "currencies", "planned"] as const;
export type MoneyFlowSetupTab = (typeof MONEY_FLOW_SETUP_TABS)[number];

const route = getRouteApi("/protected/settings");

type Editing = "password" | "workspaceEmail" | "workspacePassword" | null;

// Everything a user can change about themselves and the workspace, one row per thing, and how the
// app looks (language, theme).
export function Settings() {
  const { language, setLanguage, t } = useI18n();
  const user = useCurrentUser();
  const isAdmin = user.role === "admin";
  const workspace = useQuery(queries.workspace);
  const switchUser = useAuthMutation(() => api.auth["switch-user"].$post());
  const logout = useAuthMutation(() => api.auth.logout.$post());
  const { theme, setTheme } = useTheme();
  const avatar = useAvatarPicker(user.id);
  const [editing, setEditing] = useState<Editing>(null);
  const { section = "account" } = route.useSearch();
  const [expanded, setExpanded] = useState<Set<string | number>>(() => new Set([section]));
  // A link to another section (e.g. from a setup hint) opens it.
  useEffect(() => setExpanded(new Set([section])), [section]);
  const close = () => setEditing(null);
  // Opening a section: the open one folds, the page scrolls the new one's title under the header,
  // and only then it opens. A later click cancels what is left of an earlier one.
  const opening = useRef(0);
  const openSection = async (key: string | number) => {
    const run = ++opening.current;
    const trigger = () => document.querySelector(`.settings-section-${key}`);
    if (expanded.size > 0) {
      setExpanded(new Set());
      await wait(FOLD_MS);
    }
    if (run !== opening.current) return;
    await scrollToSection(trigger());
    if (run !== opening.current) return;
    setExpanded(new Set([key]));
    // A page too short to bring the title up before has room once the section is open.
    await wait(FOLD_MS);
    if (run === opening.current) await scrollToSection(trigger());
  };

  return (
    <>
      <PageHeader title={t("nav.settings")} />

      <div onClickCapture={onTabClick}>
      <Accordion
        className="flex flex-col gap-2"
        hideSeparator
        expandedKeys={expanded}
        onExpandedChange={keys => {
          const opened = [...keys].find(k => !expanded.has(k));
          if (opened === undefined) setExpanded(new Set(keys));
          else void openSection(opened);
        }}
      >
        <SettingsSection id="account" title={t("settings.account")}>
          <PanelActions>
            <Button variant="secondary" isDisabled={switchUser.isPending} onPress={() => switchUser.mutate()}>
              <ArrowRightArrowLeft className="size-4" />
              {t("settings.switchUser")}
            </Button>
            <Button variant="danger-soft" isDisabled={logout.isPending} onPress={() => logout.mutate()}>
              <ArrowRightFromSquare className="size-4" />
              {t("auth.logout")}
            </Button>
          </PanelActions>
          <Section>
            <SettingList>
              <SettingRow label={t("auth.user")}>
                <span className="flex items-center gap-3">
                  <UserAvatar user={user} size="sm" />
                  <span className="truncate">{user.name}</span>
                  <Chip size="sm" variant="soft" color={isAdmin ? "accent" : "default"}>
                    {t(`role.${user.role}`)}
                  </Chip>
                </span>
              </SettingRow>
              <SettingRow
                label={t("users.avatar")}
                action={
                  <span className="flex gap-1">
                    {user.avatarVersion && (
                      <IconAction
                        label={t("users.removeAvatar")}
                        icon={<TrashBin className="size-4" />}
                        onPress={() => avatar.remove(user.id)}
                        isDisabled={avatar.isPending}
                      />
                    )}
                    <IconAction
                      label={t("users.changeAvatar")}
                      icon={<Picture className="size-4" />}
                      onPress={avatar.pick}
                      isPending={avatar.isPending}
                    />
                  </span>
                }
              >
                <span className="flex items-center gap-3">
                  <UserAvatar user={user} size="md" />
                  <span className="text-sm text-muted">{t("accounts.iconHint")}</span>
                  {avatar.input}
                </span>
              </SettingRow>
              <SettingRow
                label={t("auth.password")}
                action={
                  <IconAction
                    label={t("settings.changePassword")}
                    icon={<Pencil className="size-4" />}
                    onPress={() => setEditing("password")}
                  />
                }
              >
                {HIDDEN_PASSWORD}
              </SettingRow>
            </SettingList>
          </Section>
        </SettingsSection>

        <SettingsSection id="workspace" title={t("settings.workspace")}>
          <Section>
            <Message error={errorCode(workspace.error)} />
            <SettingList>
              <SettingRow
                label={t("auth.email")}
                action={
                  isAdmin && (
                    <IconAction
                      label={t("settings.changeEmail")}
                      icon={<Pencil className="size-4" />}
                      onPress={() => setEditing("workspaceEmail")}
                      isDisabled={!workspace.data}
                    />
                  )
                }
              >
                {workspace.data ? workspace.data.email : <Skeleton className="h-5 w-48 rounded-md" />}
              </SettingRow>
              <SettingRow
                label={t("auth.workspacePassword")}
                action={
                  isAdmin && (
                    <IconAction
                      label={t("settings.changeWorkspacePassword")}
                      icon={<Pencil className="size-4" />}
                      onPress={() => setEditing("workspacePassword")}
                    />
                  )
                }
              >
                {HIDDEN_PASSWORD}
              </SettingRow>
            </SettingList>
          </Section>
        </SettingsSection>

        <SettingsSection id="preferences" title={t("settings.preferences")}>
          <Section>
            <SettingList>
              <SettingRow label={t("settings.language")}>
                <ToggleButtonGroup
                  aria-label={t("settings.language")}
                  selectionMode="single"
                  disallowEmptySelection
                  size="sm"
                  selectedKeys={[language]}
                  onSelectionChange={keys => {
                    const [l] = keys;
                    if (l !== undefined) setLanguage(String(l) as Language);
                  }}
                >
                  {(Object.keys(languages) as Language[]).map((l, i) => (
                    <ToggleButton key={l} id={l}>
                      {i > 0 && <ToggleButtonGroup.Separator />}
                      {languageNames[l]}
                    </ToggleButton>
                  ))}
                </ToggleButtonGroup>
              </SettingRow>
              <SettingRow label={t("settings.theme")}>
                <ToggleButtonGroup
                  aria-label={t("settings.theme")}
                  selectionMode="single"
                  disallowEmptySelection
                  size="sm"
                  selectedKeys={[theme]}
                  onSelectionChange={keys => {
                    const [picked] = keys;
                    if (picked !== undefined) setTheme(String(picked) as Theme);
                  }}
                >
                  <ToggleButton id="light">
                    <Sun className="size-4" />
                    {t("theme.light")}
                  </ToggleButton>
                  <ToggleButton id="dark">
                    <ToggleButtonGroup.Separator />
                    <Moon className="size-4" />
                    {t("theme.dark")}
                  </ToggleButton>
                </ToggleButtonGroup>
              </SettingRow>
            </SettingList>
          </Section>
        </SettingsSection>

        {isAdmin && (
          <>
            <SettingsSection id="users" title={t("nav.users")}>
              <Users />
            </SettingsSection>
            <SettingsSection id="groups" title={t("nav.groups")}>
              <Groups />
            </SettingsSection>
            <SettingsSection id="moneyFlow" title={t("settings.moneyFlowSetup")}>
              <MoneyFlowSetup />
            </SettingsSection>
            <SettingsSection id="etfFunds" title={t("settings.etfFunds")}>
              <Funds />
            </SettingsSection>
            <SettingsSection id="cryptoCoins" title={t("settings.cryptoCoins")}>
              <Coins />
            </SettingsSection>
            <SettingsSection id="wealth" title={t("settings.wealth")}>
              <WealthSettings />
            </SettingsSection>
            <SettingsSection id="deleteRecords" title={t("settings.deleteRecords")}>
              <DeleteRecords />
            </SettingsSection>
          </>
        )}
      </Accordion>
      </div>

      <FormModal
        isOpen={editing === "password"}
        onOpenChange={open => !open && close()}
        title={t("settings.changePassword")}
        icon={<Key className="size-5" />}
        size="sm"
      >
        <PasswordForm
          currentLabel={t("settings.currentPassword")}
          send={json => request(api.auth.password.$post({ json }))}
          onSaved={close}
        />
      </FormModal>

      <FormModal
        isOpen={editing === "workspaceEmail"}
        onOpenChange={open => !open && close()}
        title={t("settings.changeEmail")}
        icon={<At className="size-5" />}
        size="sm"
      >
        <WorkspaceEmailForm email={workspace.data?.email ?? ""} onSaved={close} />
      </FormModal>

      <FormModal
        isOpen={editing === "workspacePassword"}
        onOpenChange={open => !open && close()}
        title={t("settings.changeWorkspacePassword")}
        icon={<Key className="size-5" />}
        size="sm"
      >
        <PasswordForm
          currentLabel={t("settings.currentWorkspacePassword")}
          send={json => request(api.auth.workspace.password.$post({ json }))}
          onSaved={close}
        />
      </FormModal>
    </>
  );
}

// Accounts, categories, places and currencies, one tab each. A link can pick the tab.
function MoneyFlowSetup() {
  const { t } = useI18n();
  const { tab = "accounts" } = route.useSearch();
  const [selected, setSelected] = useState<MoneyFlowSetupTab>(tab);
  useEffect(() => setSelected(tab), [tab]);
  const labels: Record<MoneyFlowSetupTab, TranslationKey> = {
    accounts: "accounts.tab",
    categories: "expenses.categories",
    places: "places.tab",
    currencies: "currency.tab",
    planned: "planned.tab",
  };
  const panels: Record<MoneyFlowSetupTab, ReactNode> = {
    accounts: <Accounts />,
    categories: <Categories />,
    places: <Places />,
    currencies: <Currencies />,
    planned: <Planned />,
  };
  return (
    <Tabs selectedKey={selected} onSelectionChange={key => setSelected(key as MoneyFlowSetupTab)}>
      <Tabs.ListContainer className="mb-6">
        <Tabs.List aria-label={t("settings.moneyFlowSetup")}>
          {MONEY_FLOW_SETUP_TABS.map(id => (
            <Tabs.Tab key={id} id={id} className="whitespace-nowrap">
              {t(labels[id])}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
      {MONEY_FLOW_SETUP_TABS.map(id => (
        <Tabs.Panel key={id} id={id}>
          {panels[id]}
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

// How long a section takes to fold or unfold (HeroUI's accordion animates for 200ms).
const FOLD_MS = 220;
const wait = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

// Scrolls a section's title up to just under the page's sticky header; done when the scrolling ends.
function scrollToSection(trigger: Element | null): Promise<void> {
  if (!trigger) return Promise.resolve();
  const header = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
  const max = document.documentElement.scrollHeight - window.innerHeight;
  const top = Math.max(0, Math.min(max, trigger.getBoundingClientRect().top + window.scrollY - header - 8));
  if (Math.abs(top - window.scrollY) < 2) return Promise.resolve();
  return new Promise(resolve => {
    const done = () => {
      clearTimeout(timer);
      window.removeEventListener("scrollend", done);
      resolve();
    };
    // Browsers without "scrollend" end it by time.
    const timer = setTimeout(done, 800);
    window.addEventListener("scrollend", done);
    window.scrollTo({ top, behavior: "smooth" });
  });
}

// A tab picked inside an open section can change how tall the page is: its section's title goes back under the
// header. Tabs stop their clicks from bubbling, so this listens while the click goes down.
function onTabClick(event: MouseEvent) {
  const tab = (event.target as Element).closest('[role="tab"]');
  const item = tab?.closest(".settings-item");
  // After the new tab's content is drawn.
  if (item) setTimeout(() => void scrollToSection(item.querySelector(".settings-trigger")), 50);
}

// One collapsible section of the page, titled like the lists elsewhere.
function SettingsSection({ id, title, children }: { id: SettingsSectionId; title: string; children: ReactNode }) {
  return (
    <Accordion.Item id={id} className="settings-item">
      <Accordion.Heading>
        <Accordion.Trigger className={`settings-trigger settings-section-${id} text-xl font-semibold tracking-tight`}>
          {title}
          <Accordion.Indicator />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body>{children}</Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
}

// Rows separated by thin lines
function SettingList({ children }: { children: ReactNode }) {
  return <div className="flex flex-col divide-y divide-separator">{children}</div>;
}

// One thing that can be seen or changed: its name above its value, and an action on the right.
function SettingRow({ label, action, children }: { label: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-16 items-center gap-4 py-3 first:pt-0 last:pb-0">
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <span className="text-sm text-muted">{label}</span>
        <div className="min-w-0 truncate font-medium">{children}</div>
      </div>
      {action}
    </div>
  );
}

// Changes a password (the user's own or the workspace's): the current one, then the new one.
function PasswordForm({
  currentLabel,
  send,
  onSaved,
}: {
  currentLabel: string;
  send: (json: { current: string; next: string }) => Promise<unknown>;
  onSaved: () => void;
}) {
  const { t } = useI18n();
  const save = useMutation({ mutationFn: send });
  const form = useAppForm({
    defaultValues: { current: "", next: "" },
    onSubmit: async ({ value }) => {
      try {
        await save.mutateAsync(value);
      } catch {
        return; // shown from save.error
      }
      notify.updated(t("users.passwordChanged"));
      onSaved();
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={t("common.saveChanges")}>
        <form.AppField name="current">
          {field => <field.TextField label={currentLabel} type="password" required autoComplete="current-password" />}
        </form.AppField>
        <form.AppField name="next">
          {field => (
            <field.TextField
              label={t("users.newPassword")}
              type="password"
              required
              minLength={MIN_PASSWORD_LENGTH}
              autoComplete="new-password"
            />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}

// Changes the email the family logs in with; the workspace password confirms it.
function WorkspaceEmailForm({ email, onSaved }: { email: string; onSaved: () => void }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const save = useMutation({
    mutationFn: (json: { email: string; password: string }) => request(api.auth.workspace.email.$put({ json })),
    onSuccess: saved => qc.setQueryData(queries.workspace.queryKey, saved),
  });
  const form = useAppForm({
    defaultValues: { email, password: "" },
    onSubmit: async ({ value }) => {
      let saved;
      try {
        saved = await save.mutateAsync(value);
      } catch {
        return; // shown from save.error
      }
      notify.updated(t("settings.emailChanged"), saved.email);
      onSaved();
    },
  });

  return (
    <form.AppForm>
      <form.ModalForm error={errorCode(save.error)} submitLabel={t("common.saveChanges")} requireChange>
        <form.AppField name="email">
          {field => <field.TextField label={t("settings.newEmail")} type="email" required autoComplete="email" />}
        </form.AppField>
        <form.AppField name="password">
          {field => (
            <field.TextField
              label={t("settings.currentWorkspacePassword")}
              type="password"
              required
              autoComplete="current-password"
            />
          )}
        </form.AppField>
      </form.ModalForm>
    </form.AppForm>
  );
}
