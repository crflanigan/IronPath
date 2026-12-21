import { useState, type ComponentProps } from 'react';
import { Input } from '@/components/ui/input';
import { isWeightText, parseWeight } from '@/lib/number-entry';

interface WeightInputProps
  extends Omit<ComponentProps<typeof Input>, 'value' | 'onChange' | 'type' | 'inputMode'> {
  value: number | undefined;
  onValueChange: (value: number | undefined) => void;
}

/**
 * A weight, which may have a decimal: 22.5 lb dumbbells, 2.5 lb plates.
 *
 * The field used to drop the "." and keep the digits, so typing 22.5 logged
 * 225, and that then stood as a personal best.
 *
 * A number cannot hold "22." while the 5 is still to come, so the text is kept
 * while it is being typed, for as long as it still means the stored value.
 */
export function WeightInput({ value, onValueChange, onBlur, ...props }: WeightInputProps) {
  const [typing, setTyping] = useState<string | null>(null);
  const shown = typing !== null && parseWeight(typing) === value ? typing : String(value ?? '');

  return (
    <Input
      {...props}
      type="text"
      inputMode="decimal"
      value={shown}
      onChange={event => {
        const text = event.target.value;
        if (!isWeightText(text)) return;
        setTyping(text);
        onValueChange(parseWeight(text));
      }}
      onBlur={event => {
        setTyping(null);
        onBlur?.(event);
      }}
    />
  );
}
