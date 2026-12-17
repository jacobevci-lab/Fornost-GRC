'use client';
import {
  Children,
  cloneElement,
  isValidElement,
  useState,
  useContext,
  type ReactNode,
  type TableHTMLAttributes,
} from 'react';
import { ModuleTrailContext } from './module-record-trail-view';
export function usePages<T>(
  items: T[],
  tr: boolean,
  options: { disabled?: boolean; label?: string; initialSize?: number } = {},
) {
  const [size, setSize] = useState(options.initialSize ?? 10),
    [index, setIndex] = useState(0);
  const count = Math.max(1, Math.ceil(items.length / size)),
    page = Math.min(index, count - 1);
  const visible = items.slice(page * size, (page + 1) * size);
  const pager = items.length > 0 && (
    <TablePagination
      label={options.label}
      disabled={options.disabled}
      tr={tr}
      total={items.length}
      size={size}
      page={page + 1}
      onSize={(n) => {
        setSize(n);
        setIndex(0);
      }}
      onPage={(n) => setIndex(n - 1)}
    />
  );
  return { visible, pager, offset: page * size, reset: () => setIndex(0) };
}
// Workflow ledgers keep their native action cells and grouped detail rows.
export function PaginatedTable({ children, tr, ...props }: TableHTMLAttributes<HTMLTableElement> & { tr?: boolean }) {
  const context = useContext(ModuleTrailContext);
  const parts = Children.toArray(children);
  const body = parts.find((c) => isValidElement(c) && c.type === 'tbody');
  const rows = isValidElement<{ children: ReactNode }>(body) ? Children.toArray(body.props.children) : [];
  const { visible, pager } = usePages(rows, tr ?? context?.lang !== 'en');
  return (
    <>
      <table {...props}>
        {parts.map((c) => (c === body && isValidElement(c) ? cloneElement(c, {}, visible) : c))}
      </table>
      {pager}
    </>
  );
}

type PaginationProps = {
  tr: boolean;
  page: number; // one-based, including for empty result sets
  size: number;
  onPage: (page: number) => void;
  onSize?: (size: number) => void;
  disabled?: boolean;
  className?: string;
  label?: string;
  sizes?: number[];
  boundaries?: boolean;
  children?: ReactNode;
} & ({ total: number; loaded?: never; more?: never } | { total?: never; loaded: number; more: boolean });

// Offset APIs supply a partial window. Never infer a final total from a non-final window.
export function TablePagination({
  tr,
  page,
  size,
  total,
  loaded = 0,
  more,
  disabled,
  onPage,
  onSize,
  className = '',
  label,
  sizes = [10, 25, 50],
  boundaries,
  children,
}: PaginationProps) {
  const offset = (page - 1) * size;
  const end = total === undefined ? offset + Math.min(size, loaded) : Math.min(total, offset + size);
  const start = end > offset ? offset + 1 : 0;
  const known = total ?? (more || loaded > size ? undefined : end);
  const count = known === undefined ? undefined : Math.max(1, Math.ceil(known / size));
  const previous = disabled || page <= 1;
  const next = disabled || (count !== undefined && page >= count);
  return (
    <div
      className={('record-pagination ' + className).trim()}
      role="group"
      aria-label={label || (tr ? 'Tablo sayfaları' : 'Table pagination')}
    >
      <div className="pagination-info">
        <span role="status" aria-atomic="true">
          {start}–{start ? end : 0}
          {known !== undefined ? (tr ? ' / ' : ' of ') + known : ''}
          {tr ? ' kayıt' : ''}
        </span>
        {onSize && (
          <label className="pagination-size">
            {tr ? 'Sayfa başına' : 'Rows per page'}
            <select value={size} disabled={disabled} onChange={(e) => onSize(Number(e.target.value))}>
              {sizes.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
        )}
        {children}
      </div>
      <div className="pagination-actions">
        {boundaries && (
          <button type="button" disabled={previous} onClick={() => onPage(1)}>
            {tr ? 'İlk' : 'First'}
          </button>
        )}
        <button type="button" disabled={previous} onClick={() => onPage(page - 1)}>
          {tr ? 'Önceki' : 'Previous'}
        </button>
        <span>
          {page} / {count ?? '—'}
        </span>
        <button type="button" disabled={next} onClick={() => onPage(page + 1)}>
          {tr ? 'Sonraki' : 'Next'}
        </button>
        {boundaries && count !== undefined && (
          <button type="button" disabled={next} onClick={() => onPage(count)}>
            {tr ? 'Son' : 'Last'}
          </button>
        )}
      </div>
    </div>
  );
}
