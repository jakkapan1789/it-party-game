import { useRef, useState, type ChangeEvent } from 'react';
import { th } from '../i18n/th';
import { shakeElement, useShakeOnInvalid } from './useLobbyMotion';
import { pinPanelUrl } from './assets';

export const PIN_LENGTH = 6;

// Where the six boxes sit inside the panel artwork, as % of the trimmed image (1667×741), measured on the
// outer edge of each box's gold border.
const SLOT_X = [13.98, 26.33, 38.39, 50.63, 62.75, 74.86];
const SLOT_W = 11;
const SLOT_Y = 46.3;
const SLOT_H = 26.8;

interface Props {
  value: string;
  onChange: (pin: string) => void;
  /** Called once all six digits are in (typed or pasted). */
  onComplete?: (pin: string) => void;
  invalid?: boolean;
  /** Changes on every refusal (wrong or incomplete PIN), so the panel shakes again, like the player's join form. */
  shakeKey?: number;
}

/**
 * The host's PIN: six boxes painted into the "PIN ผู้ดูแล" frame (title included in the art), backed by one real
 * password input stretched over it, so typing, deleting, pasting and password managers behave natively.
 * Digits always show as dots.
 */
export function PinInput({ value, onChange, onComplete, invalid, shakeKey }: Props) {
  const ref = useRef<HTMLInputElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  useShakeOnInvalid(panelRef, !!invalid, shakeKey);
  const [focused, setFocused] = useState(false);

  const handle = (e: ChangeEvent<HTMLInputElement>) => {
    // digits only: anything else (a letter, or letters pasted / autofilled) is dropped and the boxes shake
    if (/\D/.test(e.target.value)) shakeElement(panelRef.current);
    const pin = e.target.value.replace(/\D/g, '').slice(0, PIN_LENGTH);
    onChange(pin);
    if (pin.length === PIN_LENGTH && value.length < PIN_LENGTH) onComplete?.(pin);
  };
  const done = value.length === PIN_LENGTH;

  return (
    <div ref={panelRef} className={`pin-panel ${invalid ? 'is-invalid' : ''}`} style={{ backgroundImage: `url(${pinPanelUrl})` }} onClick={() => ref.current?.focus()}>
      <label htmlFor="pin" className="sr-only">{th.admin.pin}</label>
      {Array.from({ length: PIN_LENGTH }, (_, i) => {
        const active = focused && (i === value.length || (done && i === PIN_LENGTH - 1));
        return (
          <span
            key={i}
            className={`pin-slot ${active ? 'is-active' : ''}`}
            style={{ left: `${SLOT_X[i]}%`, top: `${SLOT_Y}%`, width: `${SLOT_W}%`, height: `${SLOT_H}%` }}
          >
            {value[i] ? <span className="pin-mask" /> : active ? <span className="code-caret" /> : null}
          </span>
        );
      })}
      <input
        ref={ref}
        id="pin"
        className="pin-input"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="current-password"
        onBeforeInput={(e) => {
          // stop a typed letter before it lands, so it never flashes in as a dot
          const data = (e.nativeEvent as InputEvent).data;
          if (data && /\D/.test(data)) {
            e.preventDefault();
            shakeElement(panelRef.current);
          }
        }}
        maxLength={PIN_LENGTH}
        autoFocus
        value={value}
        onChange={handle}
        onFocus={(e) => {
          setFocused(true);
          const n = e.target.value.length;
          e.target.setSelectionRange(n, n);
        }}
        onBlur={() => setFocused(false)}
      />
    </div>
  );
}
