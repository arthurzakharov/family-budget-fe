import { useRef } from "react";
import { Avatar } from "@heroui/react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { api, errorCode, request } from "@client/api";
import { queries } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { notify } from "@client/utils/notify";
import type { AuthStatus, PublicUser } from "@arthurzakharov/family-budget-be-client";

type AvatarUser = { id: string; name: string; avatarVersion: string | null };

// Images the server takes as avatars (it checks the bytes as well), and how much they may weigh.
export const AVATAR_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp", "image/avif", "image/svg+xml"];
const MAX_AVATAR_BYTES = 256 * 1024;

// Where a user's avatar is served, through this site's /api; the version makes a new upload a new
// URL. null without one.
const avatarUrl = (user: AvatarUser) =>
  user.avatarVersion ? `/api/users/${user.id}/avatar?v=${user.avatarVersion}` : null;

// A user's avatar, or their initials until they have one.
export function UserAvatar({ user, size, className }: { user: AvatarUser; size?: "sm" | "md" | "lg"; className?: string }) {
  const url = avatarUrl(user);
  return (
    <Avatar size={size} className={className}>
      {url && <Avatar.Image key={url} src={url} alt="" className="object-cover" />}
      <Avatar.Fallback>{user.name.slice(0, 2).toUpperCase()}</Avatar.Fallback>
    </Avatar>
  );
}

// Uploading and removing a user's avatar (their own, or anyone's for the admin). The new avatar
// shows everywhere: in the header for the user themselves, and in the user and member lists.
export function useAvatar() {
  const { t } = useI18n();
  const qc = useQueryClient();
  const onSaved = (saved: PublicUser) => {
    qc.setQueryData<AuthStatus>(["auth"], status =>
      status?.stage === "user" && status.user.id === saved.id ? { ...status, user: saved } : status,
    );
    qc.invalidateQueries({ queryKey: queries.members.queryKey });
    qc.invalidateQueries({ queryKey: queries.users.queryKey });
  };
  const onError = (error: unknown) => notify.failed(t("users.avatarFailed"), t(errorCode(error) ?? "errors.unknown"));
  const upload = useMutation({
    mutationFn: ({ userId, file }: { userId: string; file: File }) =>
      request(api.users[":id"].avatar.$put({ param: { id: userId }, form: { file } })),
    onSuccess: onSaved,
    onError,
  });
  const remove = useMutation({
    mutationFn: (userId: string) => request(api.users[":id"].avatar.$delete({ param: { id: userId } })),
    onSuccess: onSaved,
    onError,
  });
  return {
    // Checks the file first: a wrong type or size is said at once, without a request.
    upload: (userId: string, file: File) => {
      if (!AVATAR_TYPES.includes(file.type) || file.size > MAX_AVATAR_BYTES) {
        notify.failed(t("users.avatarFailed"), t("errors.iconFile"));
        return;
      }
      upload.mutate({ userId, file });
    },
    remove: (userId: string) => remove.mutate(userId),
    isPending: upload.isPending || remove.isPending,
  };
}

// A hidden file input and a way to open it: `pick()` lets the user choose an image, then uploads it.
export function useAvatarPicker(userId: string) {
  const input = useRef<HTMLInputElement>(null);
  const avatar = useAvatar();
  const element = (
    <input
      ref={input}
      type="file"
      accept={AVATAR_TYPES.join(",")}
      className="hidden"
      onChange={e => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (file) avatar.upload(userId, file);
      }}
    />
  );
  return { pick: () => input.current?.click(), input: element, ...avatar };
}
