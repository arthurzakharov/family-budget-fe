import { useState, type ReactNode } from "react";
import { Button, Switch, ToggleButton, ToggleButtonGroup } from "@heroui/react";
import {
  ArrowRotateLeft,
  ChevronDown,
  ChevronUp,
  Eye,
  EyeSlash,
} from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import {
  PAGE_SECTIONS,
  PAGES,
  usePageLayouts,
  type PageId,
} from "@client/context/pageLayout";
import { Section } from "@client/components/ui";

const pageNames: Record<
  PageId,
  "nav.moneyFlow" | "nav.deposit" | "nav.etf" | "nav.crypto"
> = {
  moneyFlow: "nav.moneyFlow",
  deposit: "nav.deposit",
  etf: "nav.etf",
  crypto: "nav.crypto",
};

// How the money pages lay out their foldable sections, one page at a time: the sections' order,
// which ones are hidden, whether several can be open at once, and whether the first starts open.
// Saved to the user's account. Not for viewers, who always get the default layout.
export function PageSettings() {
  const { t } = useI18n();
  const { layoutOf, update, reset, isDefault } = usePageLayouts();
  const [page, setPage] = useState<PageId>("moneyFlow");
  const layout = layoutOf(page);
  const labelOf = (id: string) => {
    const section = PAGE_SECTIONS[page].find((s) => s.id === id);
    return section ? t(section.label) : id;
  };

  // Moves a section one place up (-1) or down (+1).
  const move = (index: number, step: -1 | 1) => {
    const order = [...layout.order];
    const [moved] = order.splice(index, 1);
    order.splice(index + step, 0, moved!);
    update(page, { order });
  };

  const toggleHidden = (id: string) =>
    update(page, {
      hidden: layout.hidden.includes(id)
        ? layout.hidden.filter((h) => h !== id)
        : [...layout.hidden, id],
    });

  return (
    <Section
      title={t("pageSettings.title")}
      description={t("pageSettings.description")}
      actions={
        <Button
          variant="secondary"
          size="sm"
          isDisabled={isDefault(page)}
          onPress={() => reset(page)}
        >
          <ArrowRotateLeft className="size-4" />
          {t("pageSettings.reset")}
        </Button>
      }
    >
      <ToggleButtonGroup
        aria-label={t("pageSettings.page")}
        selectionMode="single"
        disallowEmptySelection
        size="sm"
        className="mb-4 flex-wrap"
        selectedKeys={[page]}
        onSelectionChange={(keys) => {
          const [picked] = keys;
          if (picked !== undefined) setPage(String(picked) as PageId);
        }}
      >
        {PAGES.map((id, i) => (
          <ToggleButton key={id} id={id}>
            {i > 0 && <ToggleButtonGroup.Separator />}
            {t(pageNames[id])}
          </ToggleButton>
        ))}
      </ToggleButtonGroup>

      <div className="flex flex-col divide-y divide-separator">
        <SwitchRow
          label={t("pageSettings.multiple")}
          hint={t("pageSettings.multipleHint")}
          isSelected={layout.multiple}
          onChange={(multiple) => update(page, { multiple })}
        />
        <SwitchRow
          label={t("pageSettings.firstOpen")}
          hint={t("pageSettings.firstOpenHint")}
          isSelected={layout.firstOpen}
          onChange={(firstOpen) => update(page, { firstOpen })}
        />
        <div className="flex flex-col gap-2 pt-3">
          <span className="font-medium">{t("pageSettings.order")}</span>
          <span className="text-sm text-muted">
            {t("pageSettings.orderHint")}
          </span>
          <ol
            aria-label={t("pageSettings.order")}
            className="mt-1 flex flex-col gap-1"
          >
            {layout.order.map((id, index) => {
              const isHidden = layout.hidden.includes(id);
              return (
                <li
                  key={id}
                  className="flex items-center gap-3 rounded-xl bg-default/40 py-1 pr-1 pl-3"
                >
                  <span className="w-5 text-sm text-muted tabular-nums">
                    {index + 1}
                  </span>
                  <span
                    className={
                      isHidden ? "flex-1 text-muted line-through" : "flex-1"
                    }
                  >
                    {labelOf(id)}
                  </span>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t(
                      isHidden ? "pageSettings.show" : "pageSettings.hide",
                      { name: labelOf(id) },
                    )}
                    onPress={() => toggleHidden(id)}
                  >
                    {isHidden ? (
                      <EyeSlash className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t("pageSettings.moveUp", { name: labelOf(id) })}
                    isDisabled={index === 0}
                    onPress={() => move(index, -1)}
                  >
                    <ChevronUp className="size-4" />
                  </Button>
                  <Button
                    isIconOnly
                    size="sm"
                    variant="ghost"
                    aria-label={t("pageSettings.moveDown", {
                      name: labelOf(id),
                    })}
                    isDisabled={index === layout.order.length - 1}
                    onPress={() => move(index, 1)}
                  >
                    <ChevronDown className="size-4" />
                  </Button>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
    </Section>
  );
}

// A setting that is on or off: its name and what it does on the left, the switch on the right.
function SwitchRow({
  label,
  hint,
  isSelected,
  onChange,
}: {
  label: string;
  hint: ReactNode;
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 py-3 first:pt-0">
      <div className="flex min-w-0 flex-col gap-0.5">
        <span className="font-medium">{label}</span>
        <span className="text-sm text-muted">{hint}</span>
      </div>
      <Switch aria-label={label} isSelected={isSelected} onChange={onChange}>
        <Switch.Content>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
        </Switch.Content>
      </Switch>
    </div>
  );
}
