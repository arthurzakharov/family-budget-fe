// The overview pages' parts (statistics, tables) as foldable sections, titled like the lists
// elsewhere. How they are laid out follows the user's page settings (see `pageLayout`).
import {
  Children,
  isValidElement,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { Accordion, type Key } from "@heroui/react";
import { Section } from "@client/components/ui";
import {
  usePageLayout,
  type PageId,
  type PageLayout,
} from "@client/context/pageLayout";

// The page's sections in the user's order. Either one is open at a time (opening one folds the
// other) or several, and the first one is open when the page opens unless the user turned it off.
export function OverviewSections({
  page,
  children,
}: {
  page: PageId;
  children: ReactNode;
}) {
  const { layout, isReady } = usePageLayout(page);
  // Until the user's own layout has arrived the defaults apply; then the sections start over
  // with theirs (usually it is already there: the app fetches it on start).
  return (
    <Sections key={String(isReady)} layout={layout}>
      {children}
    </Sections>
  );
}

function Sections({
  layout: { order, multiple, firstOpen, hidden },
  children,
}: {
  layout: PageLayout;
  children: ReactNode;
}) {
  // The sections the page shows (it leaves out those that don't apply, and the user's hidden
  // ones), in the user's order
  const sections = Children.toArray(children)
    .filter((child): child is ReactElement<{ id: string }> =>
      isValidElement(child),
    )
    .filter((child) => !hidden.includes(child.props.id))
    .toSorted((a, b) => order.indexOf(a.props.id) - order.indexOf(b.props.id));
  const [open, setOpen] = useState<Set<Key>>(
    () => new Set(firstOpen && sections[0] ? [sections[0].props.id] : []),
  );
  return (
    <Accordion
      className="mb-6 flex flex-col gap-2"
      hideSeparator
      allowsMultipleExpanded={multiple}
      expandedKeys={open}
      onExpandedChange={(keys) => setOpen(new Set(keys))}
    >
      {sections}
    </Accordion>
  );
}

// One foldable section. Its content sits on a card unless `bare` (e.g. stat cards, which are cards
// themselves, or charts on their own cards).
export function OverviewSection({
  id,
  title,
  bare = false,
  children,
}: {
  id: string;
  title: string;
  bare?: boolean;
  children: ReactNode;
}) {
  return (
    <Accordion.Item id={id}>
      <Accordion.Heading>
        <Accordion.Trigger className="text-xl font-semibold tracking-tight">
          {title}
          <Accordion.Indicator />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body>
          {bare ? children : <Section className="!mb-0">{children}</Section>}
        </Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
}
