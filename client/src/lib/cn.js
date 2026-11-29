/** Joins class names, skipping falsy values: cn('a', ok && 'b') */
export const cn = (...classes) => classes.filter(Boolean).join(' ');
