import { useEffect, useRef, useState } from 'react';
import { Calendar } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { brDateToIso, isoToBrDate, maskBrDateInput } from '../lib/brDateInput';

type BrDateInputProps = {
  value: string;
  onChange: (isoValue: string) => void;
  min?: string;
  className?: string;
  disabled?: boolean;
  placeholder?: string;
  'aria-label'?: string;
};

export function BrDateInput({
  value,
  onChange,
  min,
  className = 'input-modern w-full',
  disabled,
  placeholder = 'dd/mm/aaaa',
  'aria-label': ariaLabel,
}: BrDateInputProps) {
  const { t } = useTranslation();
  const nativeInputRef = useRef<HTMLInputElement>(null);
  const [display, setDisplay] = useState(() => isoToBrDate(value));

  useEffect(() => {
    setDisplay(isoToBrDate(value));
  }, [value]);

  const commitIso = (iso: string) => {
    if (!iso) {
      onChange('');
      setDisplay('');
      return;
    }

    const normalized = iso.slice(0, 10);
    if (min && normalized < min.slice(0, 10)) {
      setDisplay(isoToBrDate(value));
      return;
    }

    onChange(normalized);
    setDisplay(isoToBrDate(normalized));
  };

  const commitDisplay = (nextDisplay: string) => {
    if (!nextDisplay) {
      onChange('');
      return;
    }

    if (nextDisplay.length < 10) return;

    const iso = brDateToIso(nextDisplay);
    if (!iso) {
      setDisplay(isoToBrDate(value));
      return;
    }

    commitIso(iso);
  };

  const openPicker = () => {
    if (disabled) return;
    const input = nativeInputRef.current;
    if (!input) return;
    if (typeof input.showPicker === 'function') {
      input.showPicker();
      return;
    }
    input.click();
  };

  return (
    <div className="relative">
      <input
        type="text"
        inputMode="numeric"
        autoComplete="off"
        spellCheck={false}
        value={display}
        disabled={disabled}
        placeholder={placeholder}
        aria-label={ariaLabel}
        maxLength={10}
        className={`${className} pr-11`}
        onChange={(e) => {
          const masked = maskBrDateInput(e.target.value);
          setDisplay(masked);
          if (masked.length === 10) {
            commitDisplay(masked);
          } else if (!masked) {
            onChange('');
          }
        }}
        onBlur={() => {
          if (!display) {
            onChange('');
            return;
          }
          commitDisplay(display);
        }}
      />

      <button
        type="button"
        onClick={openPicker}
        disabled={disabled}
        className="absolute right-1.5 top-1/2 flex h-9 w-9 -translate-y-1/2 items-center justify-center rounded-lg text-dark-500 transition-colors hover:bg-dark-50 hover:text-dark-800 disabled:cursor-not-allowed disabled:opacity-40"
        aria-label={t('common.openDatePicker')}
      >
        <Calendar className="h-4 w-4" strokeWidth={2} />
      </button>

      <input
        ref={nativeInputRef}
        type="date"
        lang="pt-BR"
        value={value ? value.slice(0, 10) : ''}
        min={min ? min.slice(0, 10) : undefined}
        disabled={disabled}
        tabIndex={-1}
        aria-hidden
        onChange={(e) => commitIso(e.target.value)}
        className="pointer-events-none absolute bottom-0 right-0 h-px w-px opacity-0"
      />
    </div>
  );
}
