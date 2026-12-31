import { EMAIL_OTP_LENGTH, SMS_OTP_LENGTH } from './emailOtpErrors.ts';

export type OtpChannel = 'phone' | 'email';

export interface OtpDigitKeyEvent {
  ch: string;
  t: number;
}

export interface OtpBoxLayout {
  gap: number;
  boxHeight: number;
  fontSize: number;
}

export function otpLengthForChannel(channel: OtpChannel): number {
  return channel === 'email' ? EMAIL_OTP_LENGTH : SMS_OTP_LENGTH;
}

export function createOtpSlots(length: number): string[] {
  return Array<string>(length).fill('');
}

export function joinedOtpCode(slots: readonly string[]): string {
  return slots.every(Boolean) ? slots.join('') : '';
}

export function computeOtpBoxLayout(windowWidth: number, otpLen: number): OtpBoxLayout {
  const rowWidth = Math.min(windowWidth, 470) - 48;
  const gap = otpLen > SMS_OTP_LENGTH ? 5 : 7;
  const totalGap = gap * Math.max(0, otpLen - 1);
  const boxWidth = Math.max(24, (rowWidth - totalGap) / Math.max(1, otpLen));
  const boxHeight = Math.max(46, Math.min(62, Math.round(boxWidth / 0.82)));
  const maxFont = otpLen > SMS_OTP_LENGTH ? 18 : 22;
  const fontSize = Math.min(maxFont, Math.round(boxHeight * 0.42));
  return { gap, boxHeight, fontSize };
}

export function applyOtpBoxInput(args: {
  slots: readonly string[];
  index: number;
  raw: string;
  lastKey: OtpDigitKeyEvent | null;
  nowMs: number;
}): {
  nextSlots: string[];
  focusIndex: number | null;
  blurIndex: number | null;
  allowAutoSubmit: boolean;
} {
  const { slots, index, raw, lastKey, nowMs } = args;
  const otpLen = slots.length;
  const digits = raw.replace(/\D/g, '');
  const next = [...slots];

  if (digits.length === 0) {
    next[index] = '';
    return { nextSlots: next, focusIndex: null, blurIndex: null, allowAutoSubmit: false };
  }

  if (digits.length === 1) {
    next[index] = digits;
    return {
      nextSlots: next,
      focusIndex: index < otpLen - 1 ? index + 1 : null,
      blurIndex: null,
      allowAutoSubmit: true,
    };
  }

  if (
    digits.length === 2 &&
    lastKey !== null &&
    lastKey.ch === digits[1] &&
    nowMs - lastKey.t < 120
  ) {
    next[index] = digits[1];
    return {
      nextSlots: next,
      focusIndex: null,
      blurIndex: null,
      allowAutoSubmit: true,
    };
  }

  const chars = digits.slice(0, otpLen - index).split('');
  for (let k = 0; k < chars.length; k++) next[index + k] = chars[k];
  const overwritesFilled = digits.length > 1 && slots.slice(index + 1).some(Boolean);
  const lastFilled = Math.min(index + chars.length - 1, otpLen - 1);
  return {
    nextSlots: next,
    focusIndex: null,
    blurIndex: lastFilled,
    allowAutoSubmit: !overwritesFilled,
  };
}

export function applyOtpBackspace(
  slots: readonly string[],
  index: number,
): { nextSlots: string[]; focusIndex: number | null } | null {
  const next = [...slots];
  if (next[index]) {
    next[index] = '';
    return { nextSlots: next, focusIndex: null };
  }
  if (index > 0) {
    next[index - 1] = '';
    return { nextSlots: next, focusIndex: index - 1 };
  }
  return null;
}
