import { useState, type ReactNode } from "react";
import { Button, Switch, Tabs } from "@heroui/react";
import { ArrowRotateLeft, Eye, EyeSlash, Grip } from "@gravity-ui/icons";
import { Button as AriaButton, DropIndicator, GridList, GridListItem, useDragAndDrop } from "react-aria-components";
import { useI18n } from "@client/context/i18n";
import { PAGE_SECTIONS, PAGES, usePageLayouts, type PageId } from "@client/context/pageLayout";
import { PanelActions, Section } from "@client/components/ui";

const pageNames: Record<PageId, "nav.crypto" | "nav.deposit" | "nav.etf" | "nav.moneyFlow" | "nav.budget"> = {
  crypto: "nav.crypto",
  deposit: "nav.deposit",
  etf: "nav.etf",
  moneyFlow: "nav.moneyFlow",
  budget: "nav.budget",
};

// How the money pages lay out their foldable sections, a tab per page. The tabs are dragged
// sideways to reorder the pages (in the menu and on the home page); a hidden page's tab is faded.
export function PageSettings() {
  const { t } = useI18n();
  const { pages, updatePages } = usePageLayouts();
  const [dragging, setDragging] = useState<PageId | null>(null);
  const [target, setTarget] = useState<{ page: PageId; after: boolean } | null>(null);

  const endDrag = () => {
    setDragging(null);
    setTarget(null);
  };
  const drop = () => {
    if (dragging && target && dragging !== target.page) {
      const order = pages.order.filter(page => page !== dragging);
      order.splice(order.indexOf(target.page) + (target.after ? 1 : 0), 0, dragging);
      updatePages({ order });
    }
    endDrag();
  };

  return (
    <Tabs>
      <Tabs.ListContainer className="mb-6">
        <Tabs.List aria-label={t("pageSettings.page")}>
          {pages.order.map(page => {
            const isHidden = pages.hidden.includes(page);
            return (
              <Tabs.Tab
                key={page}
                id={page}
                className={`relative whitespace-nowrap ${dragging === page ? "opacity-40" : ""}`}
              >
                <span className={`flex items-center gap-1.5 ${isHidden ? "opacity-50" : ""}`}>
                  {/* Shows the tab can be dragged, as the sections' grips do. */}
                  <Grip className="size-4 text-muted" />
                  {isHidden && <EyeSlash className="size-4" />}
                  {t(pageNames[page])}
                </span>
                {/* Covers the tab, so it is dragged from anywhere on it. */}
                <span
                  draggable
                  className="absolute inset-0 z-10 cursor-grab"
                  onDragStart={e => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", t(pageNames[page]));
                    setDragging(page);
                  }}
                  onDragOver={e => {
                    if (!dragging) return;
                    e.preventDefault();
                    const box = e.currentTarget.getBoundingClientRect();
                    const after = e.clientX > box.left + box.width / 2;
                    if (target?.page !== page || target.after !== after) setTarget({ page, after });
                  }}
                  onDrop={e => {
                    e.preventDefault();
                    drop();
                  }}
                  onDragEnd={endDrag}
                />
                {dragging && dragging !== page && target?.page === page && (
                  <span
                    className={`absolute inset-y-1 z-20 w-0.5 rounded-full bg-accent ${target.after ? "right-0" : "left-0"}`}
                  />
                )}
                <Tabs.Indicator />
              </Tabs.Tab>
            );
          })}
        </Tabs.List>
      </Tabs.ListContainer>
      {PAGES.map(page => (
        <Tabs.Panel key={page} id={page}>
          <PageLayoutSettings page={page} />
        </Tabs.Panel>
      ))}
    </Tabs>
  );
}

// One page's layout: several sections open at once or one, the first one open or not, and the
// sections' order and which of them are hidden.
function PageLayoutSettings({ page }: { page: PageId }) {
  const { t } = useI18n();
  const { layoutOf, update, reset, isDefault, pages, updatePages } = usePageLayouts();
  const layout = layoutOf(page);
  const isHiddenPage = pages.hidden.includes(page);
  const labelOf = (id: string) => {
    const section = PAGE_SECTIONS[page].find(s => s.id === id);
    return section ? t(section.label) : id;
  };

  // Sections are dragged up and down (or moved with the keyboard from their grip).
  const { dragAndDropHooks } = useDragAndDrop({
    getItems: keys => [...keys].map(key => ({ "text/plain": labelOf(String(key)) })),
    onReorder: ({ keys, target }) => {
      const moving = [...keys].map(String);
      const order = layout.order.filter(id => !moving.includes(id));
      const at = order.indexOf(String(target.key)) + (target.dropPosition === "after" ? 1 : 0);
      order.splice(at, 0, ...moving);
      update(page, { order });
    },
    renderDropIndicator: target => (
      <DropIndicator
        target={target}
        className={({ isDropTarget }) => `h-0.5 rounded-full ${isDropTarget ? "bg-accent" : "bg-transparent"}`}
      />
    ),
  });

  // The shown sections, in their order; the hidden ones in the order they were hidden.
  const shown = layout.order.filter(id => !layout.hidden.includes(id));
  const hide = (id: string) => update(page, { hidden: [...layout.hidden, id] });
  // A section shown again goes last.
  const show = (id: string) =>
    update(page, { hidden: layout.hidden.filter(h => h !== id), order: [...layout.order.filter(o => o !== id), id] });

  return (
    <>
      <PanelActions>
        {/* A hidden page is left out of the menu and the home page. */}
        <Button
          variant="secondary"
          onPress={() =>
            updatePages({
              hidden: isHiddenPage ? pages.hidden.filter(p => p !== page) : [...pages.hidden, page],
            })
          }
        >
          {isHiddenPage ? <Eye className="size-4" /> : <EyeSlash className="size-4" />}
          {t(isHiddenPage ? "pageSettings.showPage" : "pageSettings.hidePage")}
        </Button>
        <Button variant="secondary" isDisabled={isDefault(page)} onPress={() => reset(page)}>
          <ArrowRotateLeft className="size-4" />
          {t("pageSettings.reset")}
        </Button>
      </PanelActions>
      <Section>
        <div className="flex flex-col divide-y divide-separator">
          <SwitchRow
            label={t("pageSettings.multiple")}
            isSelected={layout.multiple}
            onChange={multiple => update(page, { multiple })}
          />
          <SwitchRow
            label={t("pageSettings.firstOpen")}
            isSelected={layout.firstOpen}
            onChange={firstOpen => update(page, { firstOpen })}
          />
          <div className="flex flex-col gap-2 pt-3">
            <span className="font-medium">{t("pageSettings.order")}</span>
            <GridList
              aria-label={t("pageSettings.order")}
              items={shown.map(id => ({ id }))}
              dragAndDropHooks={dragAndDropHooks}
              className="mt-1 flex flex-col gap-1 outline-none"
            >
              {({ id }) => (
                <GridListItem
                  id={id}
                  textValue={labelOf(id)}
                  className={({ isDragging, isFocusVisible }) =>
                    `flex cursor-grab items-center gap-3 rounded-xl bg-default/40 py-1 pr-1 pl-1 outline-none ${
                      isDragging ? "opacity-40" : ""
                    } ${isFocusVisible ? "ring-2 ring-focus" : ""}`
                  }
                >
                  <AriaButton
                    slot="drag"
                    className="flex size-8 items-center justify-center rounded-lg text-muted outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-focus"
                  >
                    <Grip className="size-4" />
                  </AriaButton>
                  <span className="flex-1">{labelOf(id)}</span>
                  <IconButton label={t("pageSettings.hide", { name: labelOf(id) })} onPress={() => hide(id)}>
                    <Eye className="size-4" />
                  </IconButton>
                </GridListItem>
              )}
            </GridList>
          </div>
          {layout.hidden.length > 0 && (
            <div className="mt-3 flex flex-col gap-2 pt-3">
              <span className="font-medium">{t("pageSettings.hidden")}</span>
              <ul aria-label={t("pageSettings.hidden")} className="mt-1 flex flex-col gap-1">
                {layout.hidden.map(id => (
                  <li key={id} className="flex items-center gap-3 rounded-xl bg-default/20 py-1 pr-1 pl-3">
                    <span className="flex-1 opacity-50">{labelOf(id)}</span>
                    <IconButton label={t("pageSettings.show", { name: labelOf(id) })} onPress={() => show(id)}>
                      <EyeSlash className="size-4 opacity-50" />
                    </IconButton>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Section>
    </>
  );
}

function IconButton({
  label,
  isDisabled,
  onPress,
  children,
}: {
  label: string;
  isDisabled?: boolean;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Button isIconOnly size="sm" variant="ghost" aria-label={label} isDisabled={isDisabled} onPress={onPress}>
      {children}
    </Button>
  );
}

// A setting that is on or off: its name on the left, the switch on the right.
function SwitchRow({
  label,
  isSelected,
  onChange,
}: {
  label: string;
  isSelected: boolean;
  onChange: (isSelected: boolean) => void;
}) {
  return (
    <div className="flex min-h-14 items-center justify-between gap-4 py-3 first:pt-0">
      <span className="font-medium">{label}</span>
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
