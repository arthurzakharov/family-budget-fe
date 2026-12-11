// Charts for the overview pages, drawn with TanStack Charts. They take their colours from the
// app's theme (CSS variables), so they follow light and dark mode without being rebuilt.
import { Children, isValidElement, useMemo, useState, type ReactElement, type ReactNode } from "react";
import { Button, Card } from "@heroui/react";
import { ChevronLeft, ChevronRight } from "@gravity-ui/icons";
import { areaY, barX, barY, colorLegend, defineChart, group, lineY, ruleY, type ChartPoint } from "@tanstack/charts";
import { Chart } from "@tanstack/charts/react";
import { crosshair } from "@tanstack/charts/crosshair";
import { scaleBand } from "@tanstack/charts/scales/band";
import { scaleLinear } from "@tanstack/charts/scales/linear";
import { scalePoint } from "@tanstack/charts/scales/point";
import { tooltip } from "@tanstack/charts/tooltip";
import { useI18n } from "@client/context/i18n";
import type { ChartRow } from "@shared/charts";

// A series of a chart: its name (shown in the legend and the tooltip) and colour.
export type Series = { label: string; color: string };

// Theme colours for the series. Text keeps the text colours; only the marks are painted.
export const CHART_COLORS = {
  accent: "var(--accent)",
  success: "var(--success)",
  // Expenses, as their totals are coloured elsewhere in the app
  danger: "var(--danger)",
  muted: "var(--muted)",
} as const;

const HEIGHT = 320;

// One chart of a ChartCarousel; the carousel shows its title.
type SlideProps = { title: string; children: ReactNode };
export function ChartSlide({ children }: SlideProps) {
  return <>{children}</>;
}

// Charts one at a time on a full-width card, the shown one's title on the left. With more than one,
// arrows on the right go to the previous and next chart (round from the last to the first) and
// the charts slide sideways. Children are ChartSlides; ones left out (false, null) are skipped.
export function ChartCarousel({ children }: { children: ReactNode }) {
  const { t } = useI18n();
  const slides = Children.toArray(children).filter((c): c is ReactElement<SlideProps> => isValidElement(c));
  const [picked, setPicked] = useState(0);
  // A slide may go away (e.g. the funds chart once no transfer is split): stay within the rest.
  const index = Math.min(picked, slides.length - 1);
  const go = (step: number) => setPicked((index + step + slides.length) % slides.length);
  const current = slides[index];
  if (!current) return null;
  return (
    <Card className="min-w-0 overflow-hidden" aria-roledescription="carousel">
      <Card.Header className="flex-row items-center justify-between gap-4">
        <Card.Title className="min-w-0 truncate text-base" aria-live="polite">
          {current.props.title}
        </Card.Title>
        {slides.length > 1 && (
          <div className="flex shrink-0 items-center gap-1">
            <span className="mr-1 text-sm tabular-nums text-muted">
              {index + 1} / {slides.length}
            </span>
            <Button isIconOnly size="sm" variant="ghost" aria-label={t("stats.previous")} onPress={() => go(-1)}>
              <ChevronLeft className="size-4" />
            </Button>
            <Button isIconOnly size="sm" variant="ghost" aria-label={t("stats.next")} onPress={() => go(1)}>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        )}
      </Card.Header>
      <Card.Content className="app-chart overflow-hidden">
        <div className="flex transition-transform duration-300 ease-out motion-reduce:transition-none" style={{ transform: `translateX(-${index * 100}%)` }}>
          {slides.map((slide, i) => (
            // Every chart stays drawn, so sliding shows it at once; the hidden ones are out of reach.
            <div
              key={slide.key ?? i}
              className="w-full min-w-0 shrink-0"
              role="group"
              aria-roledescription="slide"
              aria-label={slide.props.title}
              aria-hidden={i !== index}
              inert={i !== index}
            >
              {slide}
            </div>
          ))}
        </div>
      </Card.Content>
    </Card>
  );
}

// Short numbers for the value axis, e.g. "12K"; the tooltip shows the exact amount.
function useCompact() {
  const { language } = useI18n();
  return useMemo(() => {
    const compact = new Intl.NumberFormat(language, { notation: "compact", maximumFractionDigits: 1 });
    return (n: number) => compact.format(n);
  }, [language]);
}

// "YYYY-MM" in words, e.g. "Mar 2026".
export function useMonthLabel() {
  const { language } = useI18n();
  return useMemo(() => {
    const format = new Intl.DateTimeFormat(language, { month: "short", year: "numeric" });
    return (month: string) => {
      const [y, m] = month.split("-").map(Number) as [number, number];
      return format.format(new Date(y, m - 1, 1));
    };
  }, [language]);
}

// The tooltip of a month (or other x): its name, then each series' value and, with several, their sum.
function tooltipContent(points: readonly ChartPoint<ChartRow>[], xLabel: (x: string) => string, format: (n: number) => string) {
  const first = points[0];
  const rows = points.map(p => ({ label: p.datum.series, value: format(p.datum.value), color: p.color }));
  if (points.length > 1) rows.push({ label: "Σ", value: format(points.reduce((sum, p) => sum + p.datum.value, 0)), color: "" });
  return { title: first ? xLabel(first.datum.x) : "", rows };
}

type ChartProps = {
  // One row per x and series; the series' labels pick their colours.
  rows: ChartRow[];
  series: Series[];
  // Formats values (in whole units of a currency) for the tooltip.
  format: (n: number) => string;
  // Formats the x values (e.g. months) for the axis and the tooltip.
  xLabel?: (x: string) => string;
  ariaLabel: string;
};

const colorScale = (series: Series[]) => ({
  domain: series.map(s => s.label),
  range: series.map(s => s.color),
  // One series needs no legend: the card's title names it.
  legend: series.length > 1 ? colorLegend() : undefined,
});

// Values over time, the series stacked on each other, so the top edge is their total.
export function AreaChart({ rows, series, format, xLabel = x => x, ariaLabel }: ChartProps) {
  const compact = useCompact();
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          areaY(rows, { x: "x", y: "value", color: "series", fillOpacity: 0.3 }),
          // The single series gets a line on top of its area; stacked ones would need theirs stacked too.
          ...(series.length === 1 ? [lineY(rows, { x: "x", y: "value", stroke: series[0]!.color, strokeWidth: 2 })] : []),
          ruleY([0], { strokeOpacity: 0.3 }),
          crosshair({ x: true, y: false }),
        ],
        scales: {
          x: { scale: () => scalePoint<string>().padding(0.02), axis: { ticks: { format: xLabel } } },
          y: { scale: scaleLinear, nice: true, grid: true, axis: { ticks: { count: 4, format: compact } } },
        },
        color: colorScale(series),
        focus: "group-x",
        maxFocusDistance: Number.POSITIVE_INFINITY,
        tooltip: { use: tooltip, content: points => tooltipContent(points, xLabel, format) },
      }),
    [rows, series, format, xLabel, compact],
  );
  return <Chart definition={definition} height={HEIGHT} ariaLabel={ariaLabel} />;
}

// Values per category (e.g. coin or month): stacked when `stacked`, else side by side.
export function BarChart({ rows, series, format, xLabel = x => x, ariaLabel, stacked = false }: ChartProps & { stacked?: boolean }) {
  const compact = useCompact();
  const definition = useMemo(
    () =>
      defineChart({
        marks: [
          barY(rows, {
            x: "x",
            y: "value",
            color: "series",
            radius: { end: 4 },
            maxThickness: 40,
            ...(stacked ? {} : { layout: group({ padding: 0.1 }) }),
          }),
          ruleY([0], { strokeOpacity: 0.3 }),
        ],
        scales: {
          x: { scale: () => scaleBand<string>().padding(0.25), axis: { ticks: { format: xLabel } } },
          y: { scale: scaleLinear, nice: true, grid: true, axis: { ticks: { count: 4, format: compact } } },
        },
        color: colorScale(series),
        focus: "group-x",
        tooltip: { use: tooltip, content: points => tooltipContent(points, xLabel, format) },
      }),
    [rows, series, format, xLabel, stacked, compact],
  );
  return <Chart definition={definition} height={HEIGHT} ariaLabel={ariaLabel} />;
}

// Amounts ranked from largest to smallest, one horizontal bar each, e.g. per category or fund.
// Names sit on the left, where long ones still fit; the chart grows with the number of bars.
export function RankChart({
  rows,
  color,
  format,
  ariaLabel,
}: {
  rows: { name: string; value: number }[];
  color: string;
  format: (n: number) => string;
  ariaLabel: string;
}) {
  const compact = useCompact();
  const definition = useMemo(
    () =>
      defineChart({
        marks: [barX(rows, { x: "value", y: "name", fill: color, radius: { end: 4 }, maxThickness: 24 })],
        scales: {
          x: { scale: scaleLinear, nice: true, grid: true, axis: { ticks: { count: 4, format: compact } } },
          y: { scale: () => scaleBand<string>().padding(0.25) },
        },
        tooltip: {
          use: tooltip,
          content: points => ({ title: points[0]?.datum.name ?? "", rows: points.map(p => ({ label: "", value: format(p.datum.value) })) }),
        },
      }),
    [rows, color, format, compact],
  );
  return <Chart definition={definition} height={Math.max(HEIGHT, rows.length * 30 + 40)} ariaLabel={ariaLabel} />;
}
