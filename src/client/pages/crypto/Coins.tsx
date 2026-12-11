import { useQuery } from "@tanstack/react-query";
import { Alert, Chip, Spinner, Switch } from "@heroui/react";
import { api, errorCode, request } from "@client/api";
import { queries, useReplaceMutation } from "@client/queries";
import { useI18n } from "@client/context/i18n";
import { usePendingIds } from "@client/utils/pending";
import { notify } from "@client/utils/notify";
import { Message, Section } from "@client/components/ui";
import { RecordTable, recordColumns } from "@client/components/RecordTable";
import { useShortList } from "@client/components/ShortList";
import { CODE_WIDTH, ON_WIDTH, STATUS_WIDTH } from "@client/pages/Currencies";
import { COINS } from "@shared/crypto";
import type { CoinSymbol } from "@arthurzakharov/family-budget-be-client";

type Coin = (typeof COINS)[number];

const column = recordColumns<Coin>();

// Admin only, a tab of the settings' lists: which coins can be picked for new records, each
// turned on and off in place, like currencies. A coin some record is of is marked in use; it can
// still be turned off, and its records keep their coin. Those on or in use come first; the others,
// past the first few, are behind "Show all".
export function Coins() {
  const { t } = useI18n();
  const coins = useQuery(queries.cryptoCoins);
  const on = coins.data ?? [];
  // Whether a coin is in use changes with every record, so it is fetched afresh here.
  const used = useQuery({ ...queries.cryptoCoinsInUse, refetchOnMount: "always" });
  const inUse = used.data ?? [];
  const list = useShortList(
    COINS,
    c => on.includes(c.symbol) || inUse.includes(c.symbol),
    coins.isSuccess && used.isSuccess,
  );
  // The server answers with the new list of coins.
  const save = useReplaceMutation(queries.cryptoCoins, (enabled: CoinSymbol[]) =>
    request(api.crypto.coins.$put({ json: { enabled } })),
  );
  const switching = usePendingIds<boolean>();

  const toggle = (symbol: CoinSymbol, turnOn: boolean) => {
    // Kept in the order of the full list, like everywhere coins are offered.
    const enabled = COINS.map(c => c.symbol).filter(s => (s === symbol ? turnOn : on.includes(s)));
    return switching.track(symbol, () => save.mutateAsync(enabled), turnOn).then(
      () => notify.updated(t(turnOn ? "crypto.turnedOn" : "crypto.turnedOff"), symbol),
      () => {}, // shown from save.error
    );
  };

  const columns = [
    column.accessor("symbol", {
      header: t("crypto.coin"),
      meta: { isRowHeader: true, className: "font-medium", headerClassName: CODE_WIDTH },
    }),
    column.accessor("name", { header: t("crypto.name") }),
    column.display({
      id: "status",
      header: t("currency.status"),
      meta: { headerClassName: STATUS_WIDTH },
      cell: ({
        row: {
          original: { symbol },
        },
      }) =>
        (on.includes(symbol) || inUse.includes(symbol)) && (
          <Chip size="sm" color={inUse.includes(symbol) ? "success" : "default"} variant="soft">
            {t(inUse.includes(symbol) ? "common.inUse" : "common.notInUse")}
          </Chip>
        ),
    }),
    column.display({
      id: "on",
      header: t("currency.on"),
      meta: { headerClassName: ON_WIDTH },
      cell: ({
        row: {
          original: { symbol },
        },
      }) => {
        const busy = switching.isPending(symbol);
        return (
          <div className="flex items-center gap-2">
            <Switch
              aria-label={symbol}
              isSelected={busy ? switching.pendingValue(symbol) : on.includes(symbol)}
              isDisabled={busy || coins.isPending}
              onChange={turnOn => toggle(symbol, turnOn)}
            >
              <Switch.Content>
                <Switch.Control>
                  <Switch.Thumb />
                </Switch.Control>
              </Switch.Content>
            </Switch>
            {busy && <Spinner size="sm" aria-label={t("common.loading")} />}
          </div>
        );
      },
    }),
  ];

  return (
    <Section>
      {coins.data && on.length === 0 && (
        <Alert status="warning" className="mb-4">
          <Alert.Indicator />
          <Alert.Content>
            <Alert.Description>{t("crypto.noneOn")}</Alert.Description>
          </Alert.Content>
        </Alert>
      )}
      <Message error={errorCode(save.error ?? coins.error)} />
      <RecordTable label={t("crypto.coins")} data={list.shown} columns={columns} getRowId={c => c.symbol} paged={false} />
      {list.toggle}
    </Section>
  );
}
