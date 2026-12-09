// A list of records (transactions, expense entries...) driven by TanStack Table and drawn with
// HeroUI's Table: click a column header to sort, and long lists are split into pages. Rows with
// details (see `renderDetails`) open and close like an accordion.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  createColumnHelper,
  createPaginatedRowModel,
  createSortedRowModel,
  metaHelper,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type PaginationState,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import { Button, Pagination, Table, type SortDescriptor } from "@heroui/react";
import { ChevronDown } from "@gravity-ui/icons";
import { useI18n } from "@client/context/i18n";
import { DataTable, Money } from "@client/components/ui";

// Extra settings a column can have, read when drawing it.
type RecordColumnMeta = {
  // The column that names a row for screen readers
  isRowHeader?: boolean;
  // Classes for the column's cells
  className?: string;
  // Classes for the column's header, e.g. a fixed width
  headerClassName?: string;
  // For columns without a visible header, e.g. the Edit/Delete buttons
  ariaLabel?: string;
};

// What every record table can do: sort by a column and split into pages.
// Columns pick a comparator by name: "text" for names (locale-aware), "basic" for numbers and dates.
const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: { basic: sortFn_basic, text: sortFn_text },
  rowPaginationFeature,
  paginatedRowModel: createPaginatedRowModel(),
  columnMeta: metaHelper<RecordColumnMeta>(),
});

// Builds typed columns for records of type T.
export const recordColumns = <T extends RowData>() => createColumnHelper<typeof features, T>();

// Settings for a sortable column of money, e.g. `column.accessor("added", moneyColumn(t("crypto.added"), formatMoney))`.
// Signed amounts are coloured by sign.
export const moneyColumn = (header: string, format: (cents: number) => string, signed = false) => ({
  header,
  enableSorting: true,
  sortFn: "basic" as const,
  cell: ({ getValue }: { getValue: () => number }) => <Money cents={getValue()} format={format} signed={signed} />,
});

const PAGE_SIZE = 20;

// Whether the data of the tables inside has not arrived yet. Pages set it once around their
// content (see TablesLoading) instead of passing it to every table.
const TablesLoadingContext = createContext(false);

// Every RecordTable inside shows a spinner instead of its rows (or "nothing yet") while
// `isLoading`, e.g. while the backend is waking up.
export function TablesLoading({ isLoading, children }: { isLoading: boolean; children: ReactNode }) {
  return <TablesLoadingContext value={isLoading}>{children}</TablesLoadingContext>;
}

// A column's header or cell template, filled in. Unlike TanStack's FlexRender, a function is
// called rather than mounted as a component: columns are rebuilt whenever their callbacks
// change, and a new component type on every render would remount every cell (losing focus and
// anything typed into a form inside a row). So cell and header functions must not use hooks.
function render<TContext>(template: unknown, context: TContext): ReactNode {
  return typeof template === "function" ? (template as (context: TContext) => ReactNode)(context) : (template as ReactNode);
}

type Props<T extends RowData> = {
  label: string;
  // Shown when there are no records; "—" when not given
  emptyText?: string;
  data: T[];
  // Columns sort only when they say `enableSorting: true`. Keep the array stable (useMemo).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- columns hold values of different types
  columns: ColumnDef<typeof features, T, any>[];
  getRowId: (record: T) => string;
  rowClassName?: (record: T) => string | undefined;
  // Rows under the records, e.g. totals. Shown on every page, and only when there are records.
  footer?: ReactNode;
  // The order before any header is clicked. By default the newest first when there is a sortable
  // "date" column (see sortsByDate), else the order of `data`.
  initialSorting?: SortingState;
  // Short summaries show every row; lists that grow are split into pages.
  paged?: boolean;
  // More about a record, shown under its row once it is opened (by its chevron or by clicking
  // the row). Like cell templates, it is called, not mounted, so it must not use hooks.
  renderDetails?: (record: T) => ReactNode;
};

// Whether the columns have a sortable "date" column: records, which then show the newest first.
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- columns hold values of different types
const sortsByDate = (columns: ColumnDef<typeof features, any, any>[]) =>
  columns.some(
    c => c.enableSorting === true && (("id" in c && c.id === "date") || ("accessorKey" in c && c.accessorKey === "date")),
  );

export function RecordTable<T extends RowData>({
  label,
  emptyText,
  data,
  columns,
  getRowId,
  rowClassName,
  footer,
  initialSorting,
  paged = true,
  renderDetails,
}: Props<T>) {
  const { t } = useI18n();
  // The one row that is open, if any: opening a row closes the one open before it. The row that
  // was open stays drawn while its details slide shut.
  const [expanded, setExpanded] = useState<string | null>(null);
  const [closing, setClosing] = useState<string | null>(null);
  const toggle = (id: string) => {
    if (expanded !== null) setClosing(expanded);
    setExpanded(expanded === id ? null : id);
  };
  const onClosed = (id: string) => setClosing(c => (c === id ? null : c));
  const byDate = sortsByDate(columns);
  const [sorting, setSorting] = useState<SortingState>(
    () => initialSorting ?? (byDate ? [{ id: "date", desc: true }] : []),
  );
  // Records come oldest first (by day, then as they were added). Reversed, the newest of a day
  // also comes first, as sorting keeps the order of equal days.
  const rowsData = useMemo(() => (byDate ? data.toReversed() : data), [byDate, data]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: paged ? PAGE_SIZE : Number.MAX_SAFE_INTEGER,
  });

  const table = useTable({
    features,
    data: rowsData,
    columns,
    getRowId,
    defaultColumn: { enableSorting: false },
    state: { sorting, pagination },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    // Adding, editing or deleting a record keeps the page that is open.
    autoResetPageIndex: false,
  });

  // After deleting the last record of the last page, go back to the page before it.
  const pageCount = table.getPageCount();
  if (pagination.pageIndex > 0 && pagination.pageIndex >= pageCount) {
    setPagination(p => ({ ...p, pageIndex: Math.max(0, pageCount - 1) }));
  }

  // HeroUI's table works out the direction (first click ascending, second descending);
  // TanStack Table does the sorting. A new order starts again on the first page.
  const sort = sorting[0];
  const sortDescriptor: SortDescriptor | undefined = sort
    ? { column: sort.id, direction: sort.desc ? "descending" : "ascending" }
    : undefined;
  const onSortChange = (descriptor: SortDescriptor) => {
    setSorting([{ id: String(descriptor.column), desc: descriptor.direction === "descending" }]);
    setPagination(p => ({ ...p, pageIndex: 0 }));
  };

  const headers = table.getHeaderGroups()[0]?.headers ?? [];
  // Until the data has arrived, no rows (and no totals): the table shows a spinner instead.
  const isLoading = useContext(TablesLoadingContext);
  const rows = isLoading ? [] : table.getRowModel().rows;

  return (
    <>
      <DataTable
        label={label}
        emptyText={emptyText}
        isLoading={isLoading}
        sortDescriptor={sortDescriptor}
        onSortChange={onSortChange}
        columns={[
          ...(renderDetails
            ? [<Table.Column key="expand" id="expand" aria-label={t("table.details")} className="w-10" />]
            : []),
          ...headers.map(header => {
          const { meta } = header.column.columnDef;
          const title = render(header.column.columnDef.header, header.getContext());
          return header.column.getCanSort() ? (
            <Table.Column
              key={header.id}
              id={header.id}
              allowsSorting
              isRowHeader={meta?.isRowHeader}
              className={meta?.headerClassName}
            >
              {({ sortDirection }) => (
                <Table.SortableColumnHeader sortDirection={sortDirection}>{title}</Table.SortableColumnHeader>
              )}
            </Table.Column>
          ) : (
            <Table.Column
              key={header.id}
              id={header.id}
              isRowHeader={meta?.isRowHeader}
              aria-label={meta?.ariaLabel}
              className={meta?.headerClassName}
            >
              {title}
            </Table.Column>
          );
          }),
        ]}
      >
        {rows.flatMap(row => {
          const isOpen = renderDetails !== undefined && expanded === row.id;
          const cells = row.getAllCells().map(cell => (
            <Table.Cell key={cell.id} className={cell.column.columnDef.meta?.className}>
              {render(cell.column.columnDef.cell, cell.getContext())}
            </Table.Cell>
          ));
          if (!renderDetails) {
            return [
              <Table.Row key={row.id} id={row.id} className={rowClassName?.(row.original)}>
                {cells}
              </Table.Row>,
            ];
          }
          return [
            <Table.Row
              key={row.id}
              id={row.id}
              className={`cursor-pointer ${rowClassName?.(row.original) ?? ""}`}
              onAction={() => toggle(row.id)}
            >
              <Table.Cell key="expand">
                <Button
                  isIconOnly
                  size="sm"
                  variant="ghost"
                  aria-label={t(isOpen ? "table.collapse" : "table.expand")}
                  aria-expanded={isOpen}
                  onPress={() => toggle(row.id)}
                >
                  <ChevronDown className={`size-4 transition-transform ${isOpen ? "rotate-180" : ""}`} />
                </Button>
              </Table.Cell>
              {cells}
            </Table.Row>,
            ...(isOpen || closing === row.id
              ? [
                  <Table.Row key={`${row.id}:details`} id={`${row.id}:details`} className={rowClassName?.(row.original)}>
                    {/* The padding and the line under it are inside, so they slide shut too. */}
                    <Table.Cell key="details" colSpan={headers.length + 1} className="border-b-0 bg-default/40 p-0">
                      <Collapse isOpen={isOpen} onClosed={() => onClosed(row.id)}>
                        <div className="border-b border-separator-tertiary px-4 py-3">{renderDetails(row.original)}</div>
                      </Collapse>
                    </Table.Cell>
                  </Table.Row>,
                ]
              : []),
          ];
        })}
        {!isLoading && data.length > 0 && footer}
      </DataTable>
      {!isLoading && pageCount > 1 && (
        <Pages
          page={pagination.pageIndex + 1}
          pageCount={pageCount}
          total={data.length}
          onChange={page => table.setPageIndex(page - 1)}
        />
      )}
    </>
  );
}

// Slides its content open (from no height to its own) and shut again. It mounts shut and opens on
// the next frame, so opening is animated too; `onClosed` runs once it has slid shut.
const SLIDE_MS = 200;
function Collapse({ isOpen, onClosed, children }: { isOpen: boolean; onClosed: () => void; children: ReactNode }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const frame = requestAnimationFrame(() => setShown(isOpen));
    // A timer rather than transitionend: it also fires when the user turned animations off.
    const timer = isOpen ? undefined : setTimeout(onClosed, SLIDE_MS);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
    // onClosed is a new function every render; only a change of isOpen matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);
  return (
    <div
      className={`grid transition-[grid-template-rows] ease-out motion-reduce:transition-none ${shown ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}
      style={{ transitionDuration: `${SLIDE_MS}ms` }}
    >
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}

// Page numbers to show: always the first and last, and the ones next to the open page.
function pageNumbers(page: number, pageCount: number): (number | "ellipsis")[] {
  if (pageCount <= 7) return Array.from({ length: pageCount }, (_, i) => i + 1);
  const pages: (number | "ellipsis")[] = [1];
  if (page > 3) pages.push("ellipsis");
  for (let p = Math.max(2, page - 1); p <= Math.min(pageCount - 1, page + 1); p++) pages.push(p);
  if (page < pageCount - 2) pages.push("ellipsis");
  pages.push(pageCount);
  return pages;
}

function Pages({
  page,
  pageCount,
  total,
  onChange,
}: {
  page: number;
  pageCount: number;
  total: number;
  onChange: (page: number) => void;
}) {
  const { t } = useI18n();
  const from = (page - 1) * PAGE_SIZE + 1;
  const to = Math.min(page * PAGE_SIZE, total);
  return (
    <Pagination size="sm" className="mt-4 flex-wrap gap-2">
      <Pagination.Summary>{t("table.range", { from, to, total })}</Pagination.Summary>
      <Pagination.Content>
        <Pagination.Item>
          <Pagination.Previous isDisabled={page === 1} onPress={() => onChange(page - 1)} aria-label={t("table.previous")}>
            <Pagination.PreviousIcon />
          </Pagination.Previous>
        </Pagination.Item>
        {pageNumbers(page, pageCount).map((p, i) =>
          p === "ellipsis" ? (
            <Pagination.Item key={`ellipsis-${i}`}>
              <Pagination.Ellipsis />
            </Pagination.Item>
          ) : (
            <Pagination.Item key={p}>
              <Pagination.Link isActive={p === page} onPress={() => onChange(p)}>
                {p}
              </Pagination.Link>
            </Pagination.Item>
          ),
        )}
        <Pagination.Item>
          <Pagination.Next isDisabled={page === pageCount} onPress={() => onChange(page + 1)} aria-label={t("table.next")}>
            <Pagination.NextIcon />
          </Pagination.Next>
        </Pagination.Item>
      </Pagination.Content>
    </Pagination>
  );
}
