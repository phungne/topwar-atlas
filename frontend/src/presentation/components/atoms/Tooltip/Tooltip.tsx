import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import type { ITooltipProps } from './Tooltip.types';

export const Tooltip = ({ accessibleLabel, content }: ITooltipProps) => {
  const tooltipId = useId();
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const tooltipRef = useRef<HTMLSpanElement>(null);
  const closeTimerRef = useRef<number | null>(null);
  const [position, setPosition] = useState({
    left: 0,
    top: 0,
    placement: 'above',
  });

  const clearCloseTimer = () => {
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  };

  const closeTooltip = () => {
    clearCloseTimer();
    setOpen(false);
  };

  const scheduleCloseTooltip = () => {
    clearCloseTimer();
    closeTimerRef.current = window.setTimeout(closeTooltip, 120);
  };

  const openTooltip = () => {
    clearCloseTimer();
    const rect = triggerRef.current?.getBoundingClientRect();

    if (rect) {
      setPosition({
        left: rect.left + rect.width / 2,
        top: rect.top,
        placement: 'above',
      });
    }

    setOpen(true);
  };

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
      }
    };

    document.addEventListener('keydown', handleEscape);

    return () => document.removeEventListener('keydown', handleEscape);
  }, [open]);

  useEffect(() => {
    if (!open) {
      return undefined;
    }

    const reposition = () => {
      const triggerRect = triggerRef.current?.getBoundingClientRect();
      const tooltipRect = tooltipRef.current?.getBoundingClientRect();

      if (!triggerRect || !tooltipRect) {
        return;
      }

      const viewportMargin = 12;
      const halfWidth = tooltipRect.width / 2;
      const left = Math.min(
        window.innerWidth - viewportMargin - halfWidth,
        Math.max(
          viewportMargin + halfWidth,
          triggerRect.left + triggerRect.width / 2,
        ),
      );
      const spaceAbove = triggerRect.top - tooltipRect.height - 12;
      const belowBottom = triggerRect.bottom + tooltipRect.height + 24;

      if (spaceAbove >= viewportMargin) {
        setPosition({
          left,
          top: triggerRect.top,
          placement: 'above',
        });
      } else if (belowBottom <= window.innerHeight - viewportMargin) {
        setPosition({
          left,
          top: triggerRect.bottom,
          placement: 'below',
        });
      } else {
        setPosition({
          left,
          top: Math.max(
            viewportMargin,
            window.innerHeight - viewportMargin - tooltipRect.height - 12,
          ),
          placement: 'below',
        });
      }
    };

    reposition();
    window.addEventListener('resize', reposition);
    window.addEventListener('scroll', reposition, true);

    return () => {
      window.removeEventListener('resize', reposition);
      window.removeEventListener('scroll', reposition, true);
    };
  }, [open]);

  return (
    <span
      className="tooltip"
      onBlur={closeTooltip}
      onKeyDown={(event) => {
        if (event.key === 'Escape') {
          closeTooltip();
        }
      }}
      onMouseEnter={openTooltip}
      onMouseLeave={scheduleCloseTooltip}
    >
      <button
        ref={triggerRef}
        aria-describedby={open ? tooltipId : undefined}
        aria-expanded={open}
        aria-label={accessibleLabel}
        className="tooltip-trigger"
        type="button"
        onClick={openTooltip}
        onFocus={openTooltip}
      >
        <Info aria-hidden="true" className="tooltip-icon" size={14} />
      </button>
      {open &&
        createPortal(
          <span
            ref={tooltipRef}
            className="tooltip-content"
            id={tooltipId}
            role="tooltip"
            style={{
              left: position.left,
              position: 'fixed',
              top: position.top,
              transform:
                position.placement === 'above'
                  ? 'translate(-50%, calc(-100% - 0.65rem))'
                  : 'translate(-50%, 0.65rem)',
            }}
            onMouseEnter={clearCloseTimer}
            onMouseLeave={closeTooltip}
          >
            {content}
          </span>,
          document.body,
        )}
    </span>
  );
};
