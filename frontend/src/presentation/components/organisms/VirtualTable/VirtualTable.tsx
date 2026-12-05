import { useVirtualizer } from '@tanstack/react-virtual';
import { useRef } from 'react';

import { VIRTUALIZATION_THRESHOLD } from './VirtualTable.constants';
import type { IVirtualTableProps } from './VirtualTable.types';

export const VirtualTable = <T,>({
  rows,
  headers,
  renderRow,
  getRowKey,
  getRowClassName,
  label,
  maxHeight = 560,
}: IVirtualTableProps<T>) => {
  const parent = useRef<HTMLDivElement>(null);
  const rowHeight = 60;
  const columns = {
    gridTemplateColumns: `repeat(${headers.length}, minmax(8.5rem, 1fr))`,
  };
  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parent.current,
    initialRect: { width: 1200, height: 560 },
    estimateSize: () => rowHeight,
    overscan: 50,
  });

  if (rows.length <= VIRTUALIZATION_THRESHOLD) {
    return (
      <div
        ref={parent}
        aria-label={label}
        className="dashboard-table-scroll"
        role="region"
        style={{ maxHeight }}
        tabIndex={0}
      >
        <table
          className="dashboard-table dashboard-grid-table"
          style={{ minWidth: `${headers.length * 8.5}rem` }}
        >
          <thead className="sticky top-0 z-10">
            <tr style={columns}>
              {headers.map((header) => (
                <th key={header} scope="col">
                  {header}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={getRowKey(row)}
                className={getRowClassName?.(row)}
                style={columns}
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
      className="dashboard-table-scroll"
      role="region"
      style={{ maxHeight }}
      tabIndex={0}
    >
      <table
        className="dashboard-table dashboard-grid-table"
        style={{ minWidth: `${headers.length * 8.5}rem` }}
      >
        <thead className="sticky top-0 z-10">
          <tr style={columns}>
            {headers.map((header) => (
              <th key={header} scope="col">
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
                className={getRowClassName?.(row)}
                style={{
                  ...columns,
                  height: rowHeight,
                  position: 'absolute',
                  insetInline: 0,
                  top: 0,
                  transform: `translateY(${item.start}px)`,
                }}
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
