// assistant-ui registry (MIT): https://github.com/assistant-ui/assistant-ui
'use client';

import type { ComponentProps } from 'react';
import { useRef, useState } from 'react';

import { cn } from '~/lib/utils';

import { useIsomorphicLayoutEffect } from '../utils/useIsomorphicLayoutEffect';

export const field = 'bg-foreground/[0.04] forced-colors:border dark:bg-foreground/[0.06]';

const labelSwap =
  'col-start-1 row-start-1 flex w-max items-center gap-1.5 leading-none transition-[opacity,filter] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none';

const labelSwapIn = 'opacity-100 blur-none';

const labelSwapOut = 'pointer-events-none select-none opacity-0 blur-[2px]';

export const collapsePanel =
  'overflow-hidden ease-[cubic-bezier(0.32,0.72,0,1)] data-open:animate-collapsible-down data-closed:animate-collapsible-up data-closed:fill-mode-forwards motion-reduce:data-open:animate-none motion-reduce:data-closed:animate-none';

export const mono = 'font-mono text-[11px] tracking-tight';

export function ShimmerLabel({
  active = true,
  className,
  ...props
}: ComponentProps<'span'> & { active?: boolean }) {
  return (
    <span className={cn(active && 'shimmer motion-reduce:animate-none', className)} {...props} />
  );
}

export function SwapLabel({
  active,
  children,
  className,
}: {
  active: 0 | 1;
  children: [React.ReactNode, React.ReactNode];
  className?: string;
}) {
  const layer0 = useRef<HTMLSpanElement>(null);
  const layer1 = useRef<HTMLSpanElement>(null);
  const [width, setWidth] = useState<number | null>(null);
  const activeLayer = active === 0 ? layer0 : layer1;

  useIsomorphicLayoutEffect(() => {
    const target = activeLayer.current;
    if (!target) return undefined;
    const measure = () => setWidth(Math.ceil(target.getBoundingClientRect().width));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(target);
    return () => observer.disconnect();
  }, [activeLayer]);

  return (
    <span
      style={width === null ? undefined : { width }}
      className={cn(
        'grid overflow-x-clip transition-[width] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] motion-reduce:transition-none',
        className,
      )}
    >
      <span
        ref={layer0}
        aria-hidden={active !== 0}
        className={cn(labelSwap, active === 0 ? labelSwapIn : labelSwapOut)}
      >
        {children[0]}
      </span>
      <span
        ref={layer1}
        aria-hidden={active !== 1}
        className={cn(labelSwap, active === 1 ? labelSwapIn : labelSwapOut)}
      >
        {children[1]}
      </span>
    </span>
  );
}
