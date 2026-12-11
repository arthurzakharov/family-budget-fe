import type { ComponentType, SVGProps } from "react";
import { Card, EmptyState } from "@heroui/react";
import { useI18n, type TranslationKey } from "@client/context/i18n";
import { useCurrentUser } from "@client/context/auth";
import { canEdit } from "@shared/roles";

type Props = {
  // The section's icon, as in the navigation
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  // e.g. "No crypto transactions yet"
  title: TranslationKey;
};

// Shown on a money page's overview tabs instead of empty tables and zero totals while there are
// no records yet. People who may add records are pointed to the tables below, where they add
// them; viewers are told that records will show up here.
export function NoRecords({ icon: Icon, title }: Props) {
  const { t } = useI18n();
  const editor = canEdit(useCurrentUser());

  return (
    <Card>
      <Card.Content>
        <EmptyState className="flex flex-col items-center gap-3 px-4 py-12 text-center">
          <span className="mb-1 flex size-16 items-center justify-center rounded-3xl bg-accent-soft text-accent" aria-hidden>
            <Icon className="size-8" />
          </span>
          <h2 className="text-lg font-semibold text-foreground">{t(title)}</h2>
          <p className="max-w-sm">{t(editor ? "empty.editorHint" : "empty.viewerHint")}</p>
        </EmptyState>
      </Card.Content>
    </Card>
  );
}
