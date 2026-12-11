import { useState } from "react";
import { Button } from "@heroui/react";
import { ChevronDown } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";

// How many rows a short list shows at least, filling up with items that are not pinned.
const MIN_SHOWN = 5;

type Snapshot<T> = { order: T[]; top: Set<T> };

// A long list of options (currencies, coins) cut short: the pinned ones (turned on, or in use)
// first, all of them, topped up with the next others to `MIN_SHOWN`; the rest come with "Show all".
// The order and the top are taken once the data is `ready` and kept while the page is open, so a
// switch flipped does not move its row; an item pinned since stays in the short list too.
export function useShortList<T>(items: readonly T[], pinned: (item: T) => boolean, ready: boolean) {
  const [expanded, setExpanded] = useState(false);
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  if (ready && snapshot === null) {
    const order = [...items.filter(pinned), ...items.filter(i => !pinned(i))];
    const count = Math.max(MIN_SHOWN, order.filter(pinned).length);
    setSnapshot({ order, top: new Set(order.slice(0, count)) });
  }
  const order = snapshot?.order ?? [...items];
  const short = snapshot ? order.filter(i => snapshot.top.has(i) || pinned(i)) : items.slice(0, MIN_SHOWN);
  const hidden = order.length - short.length;
  return {
    shown: expanded ? order : short,
    // The button under the list; nothing when the whole list fits.
    toggle: hidden > 0 && <ShowAllButton expanded={expanded} hidden={hidden} onPress={() => setExpanded(e => !e)} />,
  };
}

function ShowAllButton({ expanded, hidden, onPress }: { expanded: boolean; hidden: number; onPress: () => void }) {
  const { t } = useI18n();
  return (
    <div className="mt-3 flex justify-center">
      <Button size="sm" variant="ghost" onPress={onPress} aria-expanded={expanded}>
        <ChevronDown className={`size-4 transition-transform ${expanded ? "rotate-180" : ""}`} />
        {expanded ? t("common.showLess") : t("common.showAll", { count: hidden })}
      </Button>
    </div>
  );
}
