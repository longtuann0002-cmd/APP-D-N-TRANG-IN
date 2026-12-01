import React, { useState, useEffect } from 'react';

interface QuantityInputProps {
  value: number;
  onChange: (next: number) => void;
  min?: number;
  max?: number;
  className?: string;
}

/** Inline numeric input for - / [number] / + quantity steppers */
export const QuantityInput: React.FC<QuantityInputProps> = ({
  value,
  onChange,
  min = 1,
  max = 999,
  className = 'w-10 text-sm font-bold text-stone-900'
}) => {
  const [draft, setDraft] = useState<string>(String(value));

  useEffect(() => {
    setDraft(String(value));
  }, [value]);

  const commit = (raw: string) => {
    const parsed = parseInt(raw, 10);
    const clamped = Number.isNaN(parsed) ? value : Math.max(min, Math.min(max, parsed));
    setDraft(String(clamped));
    if (clamped !== value) {
      onChange(clamped);
    }
  };

  return (
    <input
      type="text"
      inputMode="numeric"
      pattern="[0-9]*"
      value={draft}
      onFocus={(e) => e.target.select()}
      onChange={(e) => {
        const digitsOnly = e.target.value.replace(/\D/g, '');
        setDraft(digitsOnly);
        const parsed = parseInt(digitsOnly, 10);
        if (!Number.isNaN(parsed) && parsed >= min) {
          onChange(Math.min(max, parsed));
        }
      }}
      onBlur={() => commit(draft)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          commit(draft);
          (e.target as HTMLInputElement).blur();
        }
      }}
      aria-label="Số lượng"
      className={`text-center bg-stone-50 rounded-lg border border-stone-200/90 hover:border-stone-300 focus:border-orange-500 focus:ring-2 focus:ring-orange-500/15 focus:bg-white focus:outline-none py-1 px-1 cursor-text transition ${className}`}
    />
  );
};
