import type { CoinSymbol, CryptoTransaction } from "@arthurzakharov/family-budget-be-client";
import type { Convert } from "@shared/currencies";

// The coins the admin can choose from, by market capitalisation (the backend's list, with names).
export const COINS: { symbol: CoinSymbol; name: string }[] = [
  { symbol: "BTC", name: "Bitcoin" },
  { symbol: "ETH", name: "Ethereum" },
  { symbol: "USDT", name: "Tether" },
  { symbol: "XRP", name: "XRP" },
  { symbol: "BNB", name: "BNB" },
  { symbol: "SOL", name: "Solana" },
  { symbol: "USDC", name: "USD Coin" },
  { symbol: "DOGE", name: "Dogecoin" },
  { symbol: "TRX", name: "TRON" },
  { symbol: "ADA", name: "Cardano" },
  { symbol: "LINK", name: "Chainlink" },
  { symbol: "XLM", name: "Stellar" },
  { symbol: "SUI", name: "Sui" },
  { symbol: "BCH", name: "Bitcoin Cash" },
  { symbol: "AVAX", name: "Avalanche" },
  { symbol: "HBAR", name: "Hedera" },
  { symbol: "LTC", name: "Litecoin" },
  { symbol: "TON", name: "Toncoin" },
  { symbol: "SHIB", name: "Shiba Inu" },
  { symbol: "DOT", name: "Polkadot" },
  { symbol: "PYTH", name: "Pyth Network" },
];

export const coinName = (symbol: string) => COINS.find(c => c.symbol === symbol)?.name ?? symbol;

// Crypto money is in whole units of a currency, not cents: prices need fractions of a cent.
// Transactions are in their own currency; prices and totals in the default one.

export type CryptoType = CryptoTransaction["type"];

// Every transaction type, coins coming in first. Buys and sells trade coins for euros, receives
// and sends move them from or to another wallet, rewards (learn & earn, staking) come for free.
export const CRYPTO_TYPES: CryptoType[] = ["buy", "receive", "reward", "sell", "send"];

// Whether a transaction brings coins in (buy, receive, reward) or takes them out (sell, send).
export const isIncoming = (type: CryptoType) => type === "buy" || type === "receive" || type === "reward";

// Coins: incoming ones add, outgoing ones take away.
export const signedCoins = (t: CryptoTransaction) => (isIncoming(t.type) ? t.amount : -t.amount);

// Money put in, in the transaction's currency: buys cost money, sells bring it back. Coins received or sent count at what they
// were worth that day, as if brought in or taken out as money; rewards cost nothing. The fee always
// costs money: it adds to what came in and takes from what went out.
export const signedMoney = (t: CryptoTransaction) => (t.type === "reward" ? 0 : signedCoins(t) * t.price) + t.fee;

// The price each coin is worth now in the default currency, keyed by symbol.
export type Prices = Record<string, number>;

// Until live prices are fetched, a coin is worth what it was last traded at (in the default
// currency; a trade in a currency without an exchange rate gives no price).
export function latestPrices(transactions: CryptoTransaction[], convert: Convert): Prices {
  const prices: Prices = {};
  const dates: Record<string, string> = {};
  for (const t of transactions) {
    const price = convert(t.price, t.currency);
    if (price !== null && (!(t.coin in dates) || t.date >= dates[t.coin]!)) {
      dates[t.coin] = t.date;
      prices[t.coin] = price;
    }
  }
  return prices;
}

export type Holding = {
  // Coins bought and sold for euros, received (transfers in and rewards) and sent, and still held
  bought: number;
  sold: number;
  received: number;
  sent: number;
  held: number;
  // Money put in (buys minus sells, fees included), in the default currency
  added: number;
  // What the coins still held are worth now
  value: number;
};

export type CryptoSummary = {
  byCoin: Record<string, Holding>;
  byGroup: Record<string, Holding & { coins: Record<string, number> }>;
  added: number;
  value: number;
  // Transactions left out of `added` because their currency has no exchange rate yet
  unconverted: number;
};

const empty = (): Holding => ({ bought: 0, sold: 0, received: 0, sent: 0, held: 0, added: 0, value: 0 });

// Which count of a Holding each transaction type adds to.
const counted: Record<CryptoType, "bought" | "sold" | "received" | "sent"> = {
  buy: "bought",
  sell: "sold",
  receive: "received",
  reward: "received",
  send: "sent",
};

// Adds up what each coin and each group holds and is worth at `prices`, money put in turned into
// the default currency at `convert`'s rates. `groupIds` lists groups to report even when they
// have no transactions yet.
export function summarizeCrypto(
  transactions: CryptoTransaction[],
  prices: Prices,
  convert: Convert,
  groupIds: string[] = [],
): CryptoSummary {
  const byCoin: CryptoSummary["byCoin"] = {};
  const byGroup: CryptoSummary["byGroup"] = Object.fromEntries(groupIds.map(id => [id, { ...empty(), coins: {} }]));

  let unconverted = 0;
  const add = (h: Holding, t: CryptoTransaction, money: number) => {
    h[counted[t.type]] += t.amount;
    h.held += signedCoins(t);
    h.added += money;
  };

  for (const t of transactions) {
    const converted = convert(signedMoney(t), t.currency);
    if (converted === null) unconverted += 1;
    const money = converted ?? 0;
    add((byCoin[t.coin] ??= empty()), t, money);
    const group = (byGroup[t.groupId] ??= { ...empty(), coins: {} });
    add(group, t, money);
    group.coins[t.coin] = (group.coins[t.coin] ?? 0) + signedCoins(t);
  }

  for (const [coin, h] of Object.entries(byCoin)) h.value = h.held * (prices[coin] ?? 0);
  for (const g of Object.values(byGroup)) {
    g.value = Object.entries(g.coins).reduce((sum, [coin, held]) => sum + held * (prices[coin] ?? 0), 0);
  }

  const total = (key: "added" | "value") => Object.values(byCoin).reduce((sum, h) => sum + h[key], 0);
  return { byCoin, byGroup, added: total("added"), value: total("value"), unconverted };
}
