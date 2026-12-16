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
export function usePages<T>(items: T[], tr: boolean) {
  const [size, setSize] = useState(10),
    [index, setIndex] = useState(0);
  const count = Math.max(1, Math.ceil(items.length / size)),
    page = Math.min(index, count - 1);
  const visible = items.slice(page * size, (page + 1) * size);
  const pager = items.length > 0 && (
    <div className="record-pagination" role="group" aria-label={tr ? 'Tablo sayfaları' : 'Table pagination'}>
      <label>
        {tr ? 'Sayfa başına satır' : 'Rows per page'}{' '}
        <select
          value={size}
          onChange={(e) => {
            setSize(Number(e.target.value));
            setIndex(0);
          }}
        >
          {[10, 25, 50].map((n) => (
            <option key={n}>{n}</option>
          ))}
        </select>
      </label>
      <span>
        {page + 1} / {count} · {items.length}
      </span>
      <button type="button" disabled={!page} onClick={() => setIndex(page - 1)}>
        {tr ? 'Önceki' : 'Previous'}
      </button>
      <button type="button" disabled={page + 1 >= count} onClick={() => setIndex(page + 1)}>
        {tr ? 'Sonraki' : 'Next'}
      </button>
    </div>
  );
  return { visible, pager };
}
// Workflow ledgers keep their native action cells and grouped detail rows.
export function PaginatedTable({ children, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  const context = useContext(ModuleTrailContext);
  const parts = Children.toArray(children);
  const body = parts.find((c) => isValidElement(c) && c.type === 'tbody');
  const rows = isValidElement<{ children: ReactNode }>(body) ? Children.toArray(body.props.children) : [];
  const { visible, pager } = usePages(rows, context?.lang !== 'en');
  return (
    <>
      <table {...props}>
        {parts.map((c) => (c === body && isValidElement(c) ? cloneElement(c, {}, visible) : c))}
      </table>
      {pager}
    </>
  );
}

export function PageSize({
  tr,
  size,
  onChange,
  disabled = false,
}: {
  tr: boolean;
  size: number;
  onChange: (n: number) => void;
  disabled?: boolean;
}) {
  return (
    <label>
      {tr ? 'Sayfa başına satır' : 'Rows per page'}{' '}
      <select disabled={disabled} value={size} onChange={(e) => onChange(Number(e.target.value))}>
        {[10, 25, 50].map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
}
