import React, { forwardRef } from 'react';
import { ChevronDown } from 'lucide-react';

// forwardRef is required: react-hook-form's register() hands back a `ref` that
// must reach the real <select>, otherwise it can't read/set the field's value.
const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(function Select(
  { className = '', children, ...rest },
  ref,
) {
  return (
    <div className="relative">
      <select ref={ref} className={`input appearance-none pr-9 ${className}`} {...rest}>
        {children}
      </select>
      <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-ink-400" />
    </div>
  );
});

export default Select;
