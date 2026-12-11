// The overview pages' parts (statistics, tables) as foldable sections, titled like the lists
// elsewhere. One is open at a time; arriving on a page opens its default one (statistics).
import { useState, type ReactNode } from "react";
import { Accordion, type Key } from "@heroui/react";
import { Section } from "@client/components/ui";

// Sections of which one is open at a time: opening one folds the other. `defaultOpen` is the one
// open whenever the page is opened.
export function OverviewSections({ defaultOpen, children }: { defaultOpen: string; children: ReactNode }) {
  const [open, setOpen] = useState<Set<Key>>(() => new Set([defaultOpen]));
  return (
    <Accordion className="mb-6 flex flex-col gap-2" hideSeparator expandedKeys={open} onExpandedChange={keys => setOpen(new Set(keys))}>
      {children}
    </Accordion>
  );
}

// One foldable section. Its content sits on a card unless `bare` (e.g. stat cards, which are cards
// themselves, or charts on their own cards).
export function OverviewSection({ id, title, bare = false, children }: { id: string; title: string; bare?: boolean; children: ReactNode }) {
  return (
    <Accordion.Item id={id}>
      <Accordion.Heading>
        <Accordion.Trigger className="text-xl font-semibold tracking-tight">
          {title}
          <Accordion.Indicator />
        </Accordion.Trigger>
      </Accordion.Heading>
      <Accordion.Panel>
        <Accordion.Body>{bare ? children : <Section className="!mb-0">{children}</Section>}</Accordion.Body>
      </Accordion.Panel>
    </Accordion.Item>
  );
}
