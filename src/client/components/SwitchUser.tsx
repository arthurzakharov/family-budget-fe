import { useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { Button, Input, Popover, Spinner } from "@heroui/react";
import { ArrowRightArrowLeft, Check } from "@gravity-ui/icons";
import { useNavigate } from "@tanstack/react-router";
import { api, errorCode } from "@client/api";
import { none, queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { useAuth, useAuthMutation, useCurrentUser } from "@client/context/auth";
import { notify } from "@client/utils/notify";
import { UserAvatar } from "@client/components/UserAvatar";
import type { Member } from "@arthurzakharov/family-budget-be-client";

type SwitchJson = { userId: string; password?: string };

// "Switch user": a dropdown of the workspace's users, each with their groups below their name.
// Picking one switches to them at once on a device the admin's password was entered on (the
// server remembers it until logging out); anywhere else, a password field opens under the user
// picked, and switching needs their password. Switching to the admin with theirs marks the device.
export function SwitchUser() {
  const { t } = useI18n();
  const { status } = useAuth();
  const me = useCurrentUser();
  const free = status.stage === "user" && status.adminVerified;
  const navigate = useNavigate();
  const [isOpen, setOpen] = useState(false);
  // The user whose password is being asked for; null while none is.
  const [picked, setPicked] = useState<string | null>(null);
  const [password, setPassword] = useState("");
  const members = useQuery(queries.members);
  const groups = useQuery(queries.groups);
  const switchTo = useAuthMutation((json: SwitchJson) => api.auth.switch.$post({ json }));

  const groupsOf = (m: Member) => {
    const names = (groups.data ?? none).filter(g => m.groupIds.includes(g.id)).map(g => g.name);
    // The admin stands apart and never belongs to a group: their role says who they are.
    return names.length > 0 ? names.join(" · ") : t(`role.${m.role}`);
  };

  const onOpenChange = (open: boolean) => {
    setOpen(open);
    if (!open) {
      setPicked(null);
      setPassword("");
      switchTo.reset();
    }
  };

  const go = async (m: Member, json: SwitchJson) => {
    try {
      await switchTo.mutateAsync(json);
    } catch {
      return; // shown under the password field
    }
    onOpenChange(false);
    notify.updated(t("settings.switchedTo"), m.name);
    // The new user's data loads afresh, from the home page.
    void navigate({ to: "/" });
  };

  const pick = (m: Member) => {
    if (free) return void go(m, { userId: m.id });
    switchTo.reset();
    setPassword("");
    setPicked(p => (p === m.id ? null : m.id));
  };

  const submit = (m: Member) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void go(m, { userId: m.id, password });
  };

  // A wrong password reads as such here, not as the login screen's "wrong email or password".
  const error = errorCode(switchTo.error);
  const errorText = error === "errors.invalidCredentials" ? t("settings.wrongPassword") : error && t(error);

  return (
    <Popover isOpen={isOpen} onOpenChange={onOpenChange}>
      <Button variant="secondary">
        <ArrowRightArrowLeft className="size-4" />
        {t("settings.switchUser")}
      </Button>
      <Popover.Content placement="bottom end" className="w-80">
        <Popover.Dialog aria-label={t("settings.switchUser")} className="p-1.5">
          {members.isPending ? (
            <div className="flex justify-center py-4">
              <Spinner size="sm" aria-label={t("common.loading")} />
            </div>
          ) : (
            <ul className="flex max-h-96 flex-col gap-0.5 overflow-y-auto">
              {(members.data ?? none).map(m => {
                const isMe = m.id === me.id;
                const isPicked = picked === m.id;
                const busy = switchTo.isPending && switchTo.variables?.userId === m.id;
                return (
                  <li key={m.id} className={`rounded-xl ${isPicked ? "bg-default" : ""}`}>
                    <button
                      type="button"
                      disabled={isMe || switchTo.isPending}
                      aria-expanded={free ? undefined : isPicked}
                      onClick={() => pick(m)}
                      className="flex w-full items-center gap-3 rounded-xl px-2.5 py-2 text-left transition-colors enabled:cursor-pointer enabled:hover:bg-default disabled:cursor-default"
                    >
                      <UserAvatar user={m} size="sm" className="shrink-0" />
                      <span className="flex min-w-0 flex-1 flex-col">
                        <span className="truncate font-medium text-foreground">{m.name}</span>
                        <span className="truncate text-xs text-muted">{groupsOf(m)}</span>
                      </span>
                      {isMe && <Check aria-label={t("settings.currentUser")} className="size-4 shrink-0 text-accent" />}
                      {busy && <Spinner size="sm" aria-label={t("common.loading")} />}
                    </button>
                    {isPicked && (
                      <form onSubmit={submit(m)} className="flex flex-col gap-2 px-2.5 pt-1 pb-2.5">
                        <div className="flex gap-2">
                          <Input
                            type="password"
                            variant="secondary"
                            aria-label={t("settings.passwordOf", { name: m.name })}
                            placeholder={t("auth.password")}
                            autoComplete="current-password"
                            autoFocus
                            required
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            className="min-w-0 flex-1"
                          />
                          <Button type="submit" isPending={busy} isDisabled={password === ""}>
                            {t("settings.switch")}
                          </Button>
                        </div>
                        {errorText && (
                          <p role="alert" className="text-sm text-danger">
                            {errorText}
                          </p>
                        )}
                      </form>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
          {/* A failure on a device that switches without passwords has no field to show under. */}
          {free && errorText && (
            <p role="alert" className="px-2.5 pb-2 text-sm text-danger">
              {errorText}
            </p>
          )}
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
