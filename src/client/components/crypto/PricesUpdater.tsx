import { Button, Card } from "@heroui/react";
import { ArrowsRotateRight } from "@gravity-ui/icons";
import { errorCode } from "@client/api";
import { useI18n } from "@client/context/i18n";
import { Message } from "@client/components/ui";
import { notify } from "@client/utils/notify";

// Date and time formats per app language, as in the date pickers
const locales = { en: "en-GB", ru: "ru-RU" } as const;

// The page's "Update prices" request (see useUpdatePrices and useUpdateEtfPrices), shared by the button and its error
type PricesUpdate = {
  mutate: (vars: undefined, options?: { onSuccess?: () => void }) => void;
  isPending: boolean;
  error: Error | null;
};

// The "Update prices" button for the holdings' header, with the time the prices were last
// fetched underneath, both aligned to the right. Prices are never fetched on their own, so the
// price API's limits are not used up. Used for coins and for ETF funds.
export function PricesUpdater({ update, pricesFetchedAt }: { update: PricesUpdate; pricesFetchedAt: string | null }) {
  const { t } = useI18n();
  const { onPress, fetchedAt } = usePricesUpdate(update, pricesFetchedAt);

  return (
    <div className="flex shrink-0 flex-col items-end gap-1 text-right">
      <Button size="sm" variant="secondary" onPress={onPress} isPending={update.isPending}>
        <ArrowsRotateRight className={`size-4 ${update.isPending ? "animate-spin" : ""}`} />
        {t("crypto.updatePrices")}
      </Button>
      <span className="text-xs text-muted">
        {pricesFetchedAt && fetchedAt ? (
          <time dateTime={pricesFetchedAt}>{t("crypto.pricesFrom", { time: fetchedAt })}</time>
        ) : (
          t("crypto.pricesNever")
        )}
      </span>
    </div>
  );
}

// The same as a stat card, beside the page's totals: the "Update prices" button, with the time the
// prices were last fetched underneath.
export function PricesCard({ update, pricesFetchedAt }: { update: PricesUpdate; pricesFetchedAt: string | null }) {
  const { t } = useI18n();
  const { onPress, fetchedAt } = usePricesUpdate(update, pricesFetchedAt);
  return (
    <Card>
      <Card.Content className="gap-1">
        <Button size="sm" variant="secondary" className="self-start" onPress={onPress} isPending={update.isPending}>
          <ArrowsRotateRight className={`size-4 ${update.isPending ? "animate-spin" : ""}`} />
          {t("crypto.updatePrices")}
        </Button>
        <span className="text-xs text-muted">
          {pricesFetchedAt && fetchedAt ? (
            <time dateTime={pricesFetchedAt}>{t("crypto.pricesFrom", { time: fetchedAt })}</time>
          ) : (
            t("crypto.pricesNever")
          )}
        </span>
      </Card.Content>
    </Card>
  );
}

// Fetches the prices, with a toast once they are in, and when they were last fetched, as text.
function usePricesUpdate(update: PricesUpdate, pricesFetchedAt: string | null) {
  const { t, language } = useI18n();
  const onPress = () =>
    update.mutate(undefined, {
      onSuccess: () => notify.updated(t("crypto.pricesUpdated")),
    });
  const fetchedAt = pricesFetchedAt
    ? new Date(pricesFetchedAt).toLocaleString(locales[language], { dateStyle: "medium", timeStyle: "short" })
    : null;
  return { onPress, fetchedAt };
}

// Why the last "Update prices" failed, for the holdings' body. The backend answers 502/504
// without a code when the price API fails, so that case is said plainly.
export function PricesError({ update }: { update: PricesUpdate }) {
  if (!update.error) return null;
  const code = errorCode(update.error);
  return <Message error={code === "errors.unknown" ? "crypto.pricesFailed" : code} />;
}
