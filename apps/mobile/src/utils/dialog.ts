/**
 * Cross-platform confirm/notice dialogs (P0 fix).
 *
 * `Alert.alert` is a NO-OP on react-native-web, so every confirm written with
 * it silently did nothing in the browser/PWA build (cancel order, remove
 * passkey, approve catalogue product, duty-save failure...). This module keeps
 * the familiar Alert signature but renders through `DialogHost`
 * (`components/ui/DialogHost.tsx`), which is a real Modal on every platform.
 *
 * A dialog opened before the host mounts is queued and shown on subscribe, so
 * an early auth/network failure still reaches the user.
 */

export type DialogButton = {
  text: string;
  style?: 'default' | 'cancel' | 'destructive';
  onPress?: () => void;
};

export type DialogRequest = {
  id: number;
  title: string;
  message?: string;
  buttons: DialogButton[];
};

type Listener = (request: DialogRequest | null) => void;

let listener: Listener | null = null;
let pending: DialogRequest | null = null;
let sequence = 0;

/**
 * Shows a dialog. Signature mirrors `Alert.alert(title, message?, buttons?)`.
 */
export function showDialog(
  title: string,
  message?: string,
  buttons?: DialogButton[],
): void {
  const request: DialogRequest = {
    id: (sequence += 1),
    title,
    message,
    buttons:
      buttons !== undefined && buttons.length > 0
        ? buttons
        : [{ text: 'OK', style: 'default' }],
  };
  if (listener) listener(request);
  else pending = request;
}

/** Single-button informational dialog (`Alert.alert(title, message)`). */
export function showNotice(title: string, message?: string): void {
  showDialog(title, message);
}

export function subscribeToDialogs(next: Listener): () => void {
  listener = next;
  if (pending !== null) {
    const queued = pending;
    pending = null;
    next(queued);
  }
  return () => {
    if (listener === next) listener = null;
  };
}

/** Test-only reset so queued dialogs never leak between specs. */
export function resetDialogsForTests(): void {
  listener = null;
  pending = null;
  sequence = 0;
}
