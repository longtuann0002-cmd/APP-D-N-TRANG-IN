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
      className={`text-center bg-transparent rounded-md border border-transparent hover:border-stone-200 focus:border-stone-400 focus:bg-white focus:outline-none py-0.5 transition ${className}`}
    />
  );
};
