import clsx, { type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export const mergeClass = (...values: ClassValue[]): string =>
  twMerge(clsx(values));
