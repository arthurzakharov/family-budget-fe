import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Accordion, Button, Chip, Tabs, Skeleton, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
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
import { IconAction, Message, PageHeader, PanelActions, Section, SelectField } from "@client/components/ui";
import { getRouteApi } from "@tanstack/react-router";
import { Users } from "@client/pages/Users";
import { UsersAndGroups } from "@client/pages/Groups";
import { Currencies } from "@client/pages/Currencies";
import { Accounts } from "@client/pages/money-flow/Accounts";
import { Categories } from "@client/pages/money-flow/Categories";
import { Places } from "@client/pages/money-flow/Places";
import { Planned } from "@client/pages/money-flow/Planned";
import { Funds } from "@client/pages/etf/Funds";
import { Coins } from "@client/pages/crypto/Coins";
import { DeleteRecords } from "@client/pages/DeleteRecords";
import { WealthSettings } from "@client/pages/WealthSettings";
import { PageSettings } from "@client/pages/PageSettings";
import { canEdit } from "@shared/roles";
import { useTheme, type Theme } from "@client/context/theme";
import { UserAvatar, useAvatarPicker } from "@client/components/UserAvatar";
import { SwitchUser } from "@client/components/SwitchUser";

// Language names are shown in their own language, so they are not translated.
const languageNames: Record<Language, string> = {
  en: "English",
  ru: "Русский",
};

// Stands in for a password, which is never shown or even known to the app.
const HIDDEN_PASSWORD = "••••••••";

// The sections of the page, one open at a time. `/settings?section=lists` opens a given one.
export const SETTINGS_SECTIONS = [
  "general",
  "pages",
  "usersAndGroups",
  "lists",
  "deleteRecords",
] as const;
export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number];

// The lists the admin keeps (accounts, categories, places, currencies, crypto coins, ETF funds, planned payments), as tabs of one section; `&tab=places` picks one.
export const LIST_TABS = ["accounts", "categories", "places", "currencies", "coins", "etfFunds", "planned"] as const;
export type ListTab = (typeof LIST_TABS)[number];

// The user's own account, the workspace, how the app looks, and (for the admin) the total wealth,
// as tabs of one section; `&tab=preferences` picks one.
export const GENERAL_TABS = ["account", "workspace", "preferences", "wealth"] as const;
export type GeneralTab = (typeof GENERAL_TABS)[number];
// The tabs anyone but the admin has, with the workspace's email on the account tab.
const USER_TABS: GeneralTab[] = ["account", "preferences"];

// The users and the groups, in one section's row of tabs; `&tab=groups` opens the first group.
export const PEOPLE_TABS = ["users", "groups"] as const;
export type PeopleTab = (typeof PEOPLE_TABS)[number];

// Any section's tab, as `&tab=` names it.
export const SETTINGS_TABS = [...GENERAL_TABS, ...LIST_TABS, ...PEOPLE_TABS] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

const route = getRouteApi("/protected/settings");

type Editing = "password" | "workspaceEmail" | "workspacePassword" | null;

// Everything a user can change about themselves and the workspace, one row per thing, and how the
// app looks (language, theme).
export function Settings() {
  const { language, setLanguage, t } = useI18n();
  const user = useCurrentUser();
  const isAdmin = user.role === "admin";
  const workspace = useQuery(queries.workspace);
  const logout = useAuthMutation(() => api.auth.logout.$post());
  const { theme, setTheme } = useTheme();
  const avatar = useAvatarPicker(user.id);
  const [editing, setEditing] = useState<Editing>(null);
  const { section = "general" } = route.useSearch();
  const [expanded, setExpanded] = useState<Set<string | number>>(() => new Set([section]));
  // A link to another section (e.g. from a setup hint) opens it.
  useEffect(() => setExpanded(new Set([section])), [section]);
  const close = () => setEditing(null);
  // Opening a section folds the open one and scrolls the new one's title under the header, all at once:
  // the scroll aims where the title ends up once the sections above it have folded.
  const opening = useRef(0);
  const openSection = async (key: string | number) => {
    const run = ++opening.current;
    const trigger = document.querySelector(`.settings-section-${key}`);
    const folding = [...expanded]
      .map(k => document.querySelector(`.settings-section-${k}`)?.closest(".settings-item"))
      .filter(item => item && trigger && item.compareDocumentPosition(trigger) & Node.DOCUMENT_POSITION_FOLLOWING)
      .reduce((sum, item) => sum + (item?.querySelector<HTMLElement>('[data-slot="accordion-panel"]')?.offsetHeight ?? 0), 0);
    setExpanded(new Set([key]));
    await scrollToSection(trigger, folding);
    // Set right once everything has settled, if the guess was off.
    await wait(FOLD_MS);
    if (run === opening.current) await scrollToSection(trigger);
  };

  // Who they are, the workspace, how the app looks and the total wealth, as tabs.
  const general = (
    <SectionTabs
      label="settings.general"
      // The workspace and the total wealth are the admin's to set up.
      ids={isAdmin ? GENERAL_TABS : USER_TABS}
      labels={{
        account: "settings.account",
        workspace: "settings.workspace",
        preferences: "settings.preferences",
        wealth: "settings.wealth",
      }}
      panels={{
        account: (
          <>
            <PanelActions>
              <SwitchUser />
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
                {/* The admin has the workspace's own tab; anyone else just sees which one this is. */}
                {!isAdmin && (
                  <SettingRow label={t("settings.workspace")}>
                    {workspace.data ? workspace.data.email : <Skeleton className="h-5 w-48 rounded-md" />}
                  </SettingRow>
                )}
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
          </>
        ),
        workspace: (
          <>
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
          </>
        ),
        preferences: (
          <Section>
            <SettingList>
              <PreferenceRow label={t("settings.language")}>
                <div className={PREFERENCE_WIDTH}>
                  <SelectField
                    label={t("settings.language")}
                    hideLabel
                    value={language}
                    onChange={l => l && setLanguage(l as Language)}
                    options={(Object.keys(languages) as Language[]).map(l => ({ id: l, label: languageNames[l] }))}
                  />
                </div>
              </PreferenceRow>
              <PreferenceRow label={t("settings.theme")}>
                <ToggleButtonGroup
                  aria-label={t("settings.theme")}
                  selectionMode="single"
                  disallowEmptySelection
                  size="sm"
                  className={PREFERENCE_WIDTH}
                  selectedKeys={[theme]}
                  onSelectionChange={keys => {
                    const [picked] = keys;
                    if (picked !== undefined) setTheme(String(picked) as Theme);
                  }}
                >
                  <ToggleButton id="light" className="flex-1">
                    <Sun className="size-4" />
                    {t("theme.light")}
                  </ToggleButton>
                  <ToggleButton id="dark" className="flex-1">
                    <ToggleButtonGroup.Separator />
                    <Moon className="size-4" />
                    {t("theme.dark")}
                  </ToggleButton>
                </ToggleButtonGroup>
              </PreferenceRow>
            </SettingList>
          </Section>
        ),
        wealth: <WealthSettings />,
      }}
    />
  );

  // Changing one's password, and the admin the workspace's email and password.
  const dialogs = (
    <>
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

  // Viewers have only that: its tabs, without the sections around them.
  if (!canEdit(user)) {
    return (
      <>
        <PageHeader title={t("nav.settings")} />
        {general}
        {dialogs}
      </>
    );
  }

  return (
    <>
      <PageHeader title={t("nav.settings")} />

      <div className="settings-sections" onPointerDownCapture={onTabPress} onKeyDownCapture={onTabKey}>
      <Accordion
        className="flex flex-col gap-2"
        hideSeparator
        expandedKeys={expanded}
        onExpandedChange={keys => {
          const opened = [...keys].find(k => !expanded.has(k));
          if (opened === undefined) {
            ++opening.current;
            setExpanded(new Set(keys));
            // Folded, the section needs no room below it: only what keeps the view where it is.
            setTimeout(() => makeRoom(window.scrollY), FOLD_MS);
          }
          else void openSection(opened);
        }}
      >
        <SettingsSection id="general" title={t("settings.general")}>
          {general}
        </SettingsSection>
        <SettingsSection id="pages" title={t("pageSettings.title")}>
          <PageSettings />
        </SettingsSection>

        {/* The people, the lists and deleting records are the admin's. */}
        {isAdmin && (
          <>
            <SettingsSection id="usersAndGroups" title={t("settings.usersAndGroups")}>
              <People />
            </SettingsSection>
            <SettingsSection id="lists" title={t("settings.lists")}>
              <Lists />
            </SettingsSection>
            <SettingsSection id="deleteRecords" title={t("settings.deleteRecords")}>
              <DeleteRecords />
            </SettingsSection>
          </>
        )}
      </Accordion>
      </div>

      {dialogs}
    </>
  );
}

// Accounts, categories, places, currencies, crypto coins, ETF funds and planned payments, one tab each. A link can pick the tab.
function Lists() {
  return (
    <SectionTabs
      label="settings.lists"
      ids={LIST_TABS}
      labels={{
        accounts: "accounts.tab",
        categories: "expenses.categories",
        places: "places.tab",
        currencies: "currency.tab",
        coins: "settings.cryptoCoins",
        etfFunds: "settings.etfFunds",
        planned: "planned.tab",
      }}
      panels={{
        accounts: <Accounts />,
        categories: <Categories />,
        places: <Places />,
        currencies: <Currencies />,
        coins: <Coins />,
        etfFunds: <Funds />,
        planned: <Planned />,
      }}
    />
  );
}

// Users, then a tab per group; `&tab=groups` in the link opens the first group.
function People() {
  const { tab } = route.useSearch();
  return <UsersAndGroups users={<Users />} linked={PEOPLE_TABS.find(id => id === tab)} />;
}

// A section's tabs, the first one open at first; `&tab=` in the link opens another of them.
function SectionTabs<T extends SettingsTab>({
  label,
  ids,
  labels,
  panels,
}: {
  label: TranslationKey;
  ids: readonly T[];
  labels: Record<T, TranslationKey>;
  panels: Record<T, ReactNode>;
}) {
  const { t } = useI18n();
  const { tab } = route.useSearch();
  const linked = ids.find(id => id === tab) ?? ids[0]!;
  const [picked, setSelected] = useState<T>(linked);
  useEffect(() => setSelected(linked), [linked]);
  // A tab that is gone (e.g. the admin's, after switching to another user) gives way to the first.
  const selected = ids.includes(picked) ? picked : ids[0]!;
  return (
    <Tabs selectedKey={selected} onSelectionChange={key => setSelected(key as T)}>
      <Tabs.ListContainer className="mb-6">
        <Tabs.List aria-label={t(label)}>
          {ids.map(id => (
            <Tabs.Tab key={id} id={id} className="whitespace-nowrap">
              {t(labels[id])}
              <Tabs.Indicator />
            </Tabs.Tab>
          ))}
        </Tabs.List>
      </Tabs.ListContainer>
      {ids.map(id => (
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
// `rising`: how far the title is about to move up as sections above it fold.
async function scrollToSection(trigger: Element | null, rising = 0): Promise<void> {
  if (!trigger) return;
  const header = document.querySelector("header")?.getBoundingClientRect().height ?? 0;
  const top = Math.max(0, trigger.getBoundingClientRect().top + window.scrollY - header - 8 - rising);
  // Room for the way there, then only for where it stops.
  makeRoom(Math.max(top, window.scrollY));
  if (Math.abs(top - window.scrollY) >= 2) {
    await new Promise<void>(resolve => {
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
  makeRoom(top);
}

// A short section (or tab) can leave too little page below it to bring its title up, and a page that
// gets shorter pulls the view up with it: the sections keep the height that lets the page be scrolled
// to `top`, with empty space below them if they need it.
function makeRoom(top: number) {
  const sections = document.querySelector<HTMLElement>(".settings-sections");
  if (!sections) return;
  const start = sections.getBoundingClientRect().top + window.scrollY;
  sections.style.minHeight = `${Math.max(0, top + window.innerHeight - start)}px`;
}

// A tab picked inside an open section changes what is below its title: the title goes back under the header.
// Tabs switch as the pointer goes down, so the page may have moved before a click.
function onTabPicked(target: EventTarget) {
  const tab = (target as Element).closest('[role="tab"]');
  const item = tab?.closest(".settings-item");
  if (!item) return;
  // Until it is scrolled, the page keeps its height: the new tab's content may be shorter while it loads.
  const sections = item.closest<HTMLElement>(".settings-sections");
  if (sections) sections.style.minHeight = `${sections.offsetHeight}px`;
  // After the new tab's content is drawn, and again once data it loads has filled it in.
  for (const ms of [50, 400]) setTimeout(() => void scrollToSection(item.querySelector(".settings-trigger")), ms);
}

const onTabPress = (event: PointerEvent) => onTabPicked(event.target);
// Tabs picked with the keyboard.
const TAB_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", "Home", "End", "Enter", " "];
const onTabKey = (event: KeyboardEvent) => TAB_KEYS.includes(event.key) && onTabPicked(event.target);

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

// How wide what sets a preference is, the same for all, so they line up in a column.
const PREFERENCE_WIDTH = "w-56";

// A preference: its name on the left, what sets it on the right.
function PreferenceRow({ label, children }: { label: ReactNode; children: ReactNode }) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 py-3 first:pt-0 last:pb-0">
      <span className="font-medium">{label}</span>
      {children}
    </div>
  );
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
