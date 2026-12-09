// How a transfer is split among ETF funds: each part is typed either as an amount or as a share
// (percent) of the transfer.

export type SplitMode = "amount" | "percent";

export type SplitInput = { mode: SplitMode; value: string };

// A number as typed, with a comma or a dot ("12,5" or "12.5"); null when empty or not a positive
// number.
export function parsePositive(text: string): number | null {
  const trimmed = text.trim();
  const value = Number(trimmed.replace(",", "."));
  return trimmed !== "" && Number.isFinite(value) && value > 0 ? value : null;
}

// Each part in cents of the transfer's `totalCents`. Amounts count as typed. Shares are of the
// total, rounded so that together they make exactly their summed share: 50 % and 50 % of 1.01
// are 0.50 and 0.51, never 0.51 twice. A part left empty is 0.
export function splitCents(parts: SplitInput[], totalCents: number): number[] {
  let percentSoFar = 0;
  return parts.map(({ mode, value }) => {
    const typed = parsePositive(value) ?? 0;
    if (mode === "amount") return Math.round(typed * 100);
    const before = Math.round((totalCents * percentSoFar) / 100);
    percentSoFar += typed;
    return Math.round((totalCents * percentSoFar) / 100) - before;
  });
}

// `cents` as a share of `totalCents`, in percent; 0 for an empty total.
export const percentOf = (cents: number, totalCents: number) => (totalCents === 0 ? 0 : (cents / totalCents) * 100);
