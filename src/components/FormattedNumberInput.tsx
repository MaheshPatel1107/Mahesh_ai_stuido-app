import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';

interface FormattedNumberInputProps {
  value: number | '' | null | undefined;
  onValueChange: (val: number) => void;
  placeholder?: string;
  min?: number;
  max?: number;
  step?: string | number;
  required?: boolean;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  'aria-label'?: string;
}

function formatIndianIntDigits(digits: string): string {
  if (!digits) return '';
  if (digits.length <= 3) return digits;
  const last3 = digits.slice(-3);
  const rest = digits.slice(0, -3);
  return rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',') + ',' + last3;
}

export function formatIndianNumericText(rawInput: string): {
  formatted: string;
  rawNumeric: string;
  parsedNumber: number;
  isEmpty: boolean;
} {
  let cleaned = rawInput.replace(/,/g, '').replace(/[^\d.-]/g, '');

  // Keep optional leading '-' only at start
  const isNeg = cleaned.startsWith('-');
  cleaned = cleaned.replace(/-/g, '');

  // Keep at most one decimal point
  const firstDot = cleaned.indexOf('.');
  let intPart = firstDot >= 0 ? cleaned.slice(0, firstDot) : cleaned;
  const decPart =
    firstDot >= 0 ? cleaned.slice(firstDot + 1).replace(/\./g, '') : undefined;

  if (intPart.length > 1 && intPart.startsWith('0')) {
    intPart = intPart.replace(/^0+/, '') || '0';
  }

  const rawNumeric =
    (isNeg ? '-' : '') + intPart + (decPart !== undefined ? `.${decPart}` : '');

  if (rawNumeric === '' || rawNumeric === '-' || rawNumeric === '.' || rawNumeric === '-.') {
    return {
      formatted: rawNumeric,
      rawNumeric,
      parsedNumber: 0,
      isEmpty: rawNumeric === '',
    };
  }

  const formattedInt = formatIndianIntDigits(intPart || '0');
  const formatted =
    (isNeg ? '-' : '') +
    (intPart === '' && decPart !== undefined ? '0' : formattedInt) +
    (decPart !== undefined ? `.${decPart}` : '');

  const num = Number(rawNumeric);
  return {
    formatted,
    rawNumeric,
    parsedNumber: Number.isFinite(num) ? num : 0,
    isEmpty: false,
  };
}

function externalValueToDisplay(val: number | '' | null | undefined): string {
  if (val === '' || val === null || val === undefined) return '';
  if (typeof val === 'number' && !Number.isFinite(val)) return '';
  return formatIndianNumericText(String(val)).formatted;
}

export const FormattedNumberInput: React.FC<FormattedNumberInputProps> = ({
  value,
  onValueChange,
  placeholder,
  min,
  max,
  required,
  disabled,
  className = '',
  id,
  name,
  'aria-label': ariaLabel,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const nextCaretRawOffset = useRef<number | null>(null);

  const [display, setDisplay] = useState<string>(() => externalValueToDisplay(value));

  // Sync external state updates (e.g. Edit modal open, invoice auto-fill, reset)
  useEffect(() => {
    const extIsEmpty = value === '' || value === null || value === undefined;
    if (extIsEmpty) {
      setDisplay('');
      return;
    }
    const { parsedNumber, isEmpty } = formatIndianNumericText(display);
    const targetNum = Number(value);
    if (isEmpty || parsedNumber !== targetNum) {
      // Preserve in-progress decimal typing if numeric equivalence matches (e.g. "1,60,000." or "1,60,000.50")
      const focused = document.activeElement === inputRef.current;
      if (focused && !isEmpty && parsedNumber === targetNum) return;
      setDisplay(externalValueToDisplay(value));
    }
  }, [value]); // eslint-disable-line react-hooks/exhaustive-deps

  // Custom HTML5 constraint validity for min/max on formatted text input
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    const { parsedNumber, isEmpty, rawNumeric } = formatIndianNumericText(display);
    if (isEmpty || rawNumeric === '-' || rawNumeric === '.' || rawNumeric === '-.') {
      el.setCustomValidity('');
      return;
    }
    if (min !== undefined && parsedNumber < min) {
      el.setCustomValidity(`Value must be at least ${min.toLocaleString('en-IN')}.`);
    } else if (max !== undefined && parsedNumber > max) {
      el.setCustomValidity(`Value must be at most ${max.toLocaleString('en-IN')}.`);
    } else {
      el.setCustomValidity('');
    }
  }, [display, min, max]);

  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el || nextCaretRawOffset.current === null) return;
    const targetRawPos = nextCaretRawOffset.current;
    nextCaretRawOffset.current = null;
    let rawCount = 0;
    let newCaret = display.length;
    for (let i = 0; i < display.length; i++) {
      if (rawCount >= targetRawPos) {
        newCaret = i;
        break;
      }
      if (display[i] !== ',') {
        rawCount++;
      }
    }
    try {
      el.setSelectionRange(newCaret, newCaret);
    } catch {
      // ignore if unfocused
    }
  }, [display]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const rawStr = e.target.value;
    const selStart = e.target.selectionStart ?? rawStr.length;
    const rawCharsBeforeCaret = rawStr.slice(0, selStart).replace(/,/g, '').length;

    const { formatted, parsedNumber, isEmpty } = formatIndianNumericText(rawStr);
    nextCaretRawOffset.current = rawCharsBeforeCaret;
    setDisplay(formatted);
    onValueChange(isEmpty ? 0 : parsedNumber);
  };

  const handleBlur = () => {
    const { rawNumeric, parsedNumber, isEmpty } = formatIndianNumericText(display);
    if (isEmpty) {
      setDisplay(value === '' ? '' : externalValueToDisplay(value));
      return;
    }
    if (rawNumeric === '-' || rawNumeric === '.' || rawNumeric === '-.') {
      setDisplay(value === '' ? '' : '0');
      onValueChange(0);
      return;
    }
    setDisplay(externalValueToDisplay(parsedNumber));
  };

  return (
    <input
      ref={inputRef}
      id={id}
      name={name}
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={ariaLabel}
      required={required}
      disabled={disabled}
      placeholder={placeholder}
      value={display}
      onChange={handleChange}
      onBlur={handleBlur}
      className={className}
    />
  );
};
