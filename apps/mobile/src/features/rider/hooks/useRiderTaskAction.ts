import { useCallback, useEffect, useRef, useState } from 'react';
import type { RiderAssignment } from '../types';

export interface UseRiderTaskActionArgs {
  assignment: RiderAssignment | null;
  setAssignment: (next: RiderAssignment | null) => void;
  actionError?: string | null;
  onClearActionError?: () => void;
  onAcceptOffer?: (taskId: string) => Promise<void> | void;
  onDeclineOffer?: (taskId: string) => Promise<void> | void;
  onConfirmPickup?: (taskId: string) => Promise<void> | void;
}

/**
 * Coordinates optimistic rider task state transitions with an in-flight lock
 * and automatic rollback when the backend rejects or sets an action error.
 */
export function useRiderTaskAction({
  assignment,
  setAssignment,
  actionError = null,
  onClearActionError,
  onAcceptOffer,
  onDeclineOffer,
  onConfirmPickup,
}: UseRiderTaskActionArgs) {
  const [actionBusy, setActionBusy] = useState(false);
  const rollbackRef = useRef<RiderAssignment | null>(null);

  useEffect(() => {
    if (actionError && rollbackRef.current) {
      setAssignment(rollbackRef.current);
      rollbackRef.current = null;
    } else if (!actionBusy) {
      rollbackRef.current = null;
    }
  }, [actionError, actionBusy, setAssignment]);

  const runAction = useCallback(
    async (next: RiderAssignment | null, fn?: (taskId: string) => Promise<void> | void) => {
      if (!assignment || actionBusy) return;
      const prev = assignment;
      onClearActionError?.();
      rollbackRef.current = prev;
      setAssignment(next);
      if (!fn) {
        rollbackRef.current = null;
        return;
      }
      setActionBusy(true);
      try {
        await fn(prev.taskId);
      } catch {
        setAssignment(prev);
        rollbackRef.current = null;
      } finally {
        setActionBusy(false);
      }
    },
    [assignment, actionBusy, onClearActionError, setAssignment],
  );

  const handleAccept = useCallback(() => {
    if (!assignment) return;
    void runAction({ ...assignment, phase: 'pickup_en_route' }, onAcceptOffer);
  }, [assignment, onAcceptOffer, runAction]);

  const handleDecline = useCallback(() => {
    void runAction(null, onDeclineOffer);
  }, [onDeclineOffer, runAction]);

  const handleConfirmPickup = useCallback(() => {
    if (!assignment) return;
    void runAction({ ...assignment, phase: 'picked_up' }, onConfirmPickup);
  }, [assignment, onConfirmPickup, runAction]);

  return { actionBusy, handleAccept, handleDecline, handleConfirmPickup };
}
