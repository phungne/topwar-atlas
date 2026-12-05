import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';
import type { IVirtualTableProps } from './VirtualTable.types';
import { VIRTUALIZATION_THRESHOLD } from './VirtualTable.constants';

export const VirtualTable = <T,>({
  rows,
  headers,
  renderRow,
  getRowKey,
  label,
  maxHeight = 560,
}: IVirtualTableProps<T>) => {
  const parent = useRef<HTMLDivElement>(null);
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parent.current,
    initialRect: { width: 1200, height: 560 },
    estimateSize: () => 52,
    overscan: 50,
  });
  if (rows.length <= VIRTUALIZATION_THRESHOLD) {
    return (
      <div
        ref={parent}
        aria-label={label}
        role="region"
        tabIndex={0}
        className="overflow-auto rounded-lg border border-slate-200"
        style={{ maxHeight }}
      >
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50">
            <tr>
              {headers.map((header) => (
                <th
                  key={header}
                  scope="col"
                  className="border-b border-slate-200 p-3 font-semibold"
                >
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={getRowKey(row)}
                className="flex w-full border-b border-slate-100"
              >
                {renderRow(row)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div
      ref={parent}
      aria-label={label}
      role="region"
      tabIndex={0}
      className="overflow-auto rounded-lg border border-slate-200"
      style={{ maxHeight }}
    >
      <table className="w-full border-collapse text-left text-sm">
        <thead className="sticky top-0 z-10 bg-slate-50">
          <tr>
            {headers.map((header) => (
              <th
                key={header}
                scope="col"
                className="border-b border-slate-200 p-3 font-semibold"
              >
                {header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody
          style={{
            display: 'block',
            height: virtualizer.getTotalSize(),
            position: 'relative',
          }}
        >
          {virtualizer.getVirtualItems().map((item) => {
            const row = rows[item.index];
            if (row === undefined) return null;
            return (
              <tr
                key={getRowKey(row)}
                style={{
                  position: 'absolute',
                  insetInline: 0,
                  top: 0,
                  transform: `translateY(${item.start}px)`,
                }}
                className="flex w-full border-b border-slate-100"
              >
                {renderRow(row)}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
};
