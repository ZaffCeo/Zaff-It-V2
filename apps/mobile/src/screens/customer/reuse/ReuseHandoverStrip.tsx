/**
 * The handover controls on an agreed ReUse deal, shown above the conversation composer.
 *
 * ## How a handover works
 *
 * ReUse takes no money in the app: the buyer pays at handover. What the app can still do
 * is make the handover *confirmed on both sides*, so a deal does not sit at "agreed"
 * for ever and neither person is guessing whether the other is done:
 *
 *   1. **Buyer** taps "Show handover PIN". `reuse_handshake_issue` creates (or rotates)
 *      a 4-digit PIN and returns it once. It is shown big so it can be read aloud.
 *   2. **Seller** taps "Enter handover PIN" and types the four digits they were told.
 *      `reuse_verify_handshake` records the seller's side.
 *   3. **Buyer** taps "I have the item" — the same PIN is sent from their side. When both
 *      sides are recorded the RPC moves the deal to `released`, and the strip re-reads
 *      and shows "Handover done".
 *
 * ## Why the screen does not decide anything
 *
 * Seller-only issue, five-try lockout, both-sides check and the status write all live in
 * migration 250. This component only sends the RPC and renders `{ ok, reason }` in the
 * customer's language — a client rule here would be a suggestion, not a lock.
 */
import React, { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { formatPaise, useAppStore } from '@/store/useAppStore';
import { getTranslation, type AppLanguage } from '@/i18n';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  handshakeProblem,
  pinLooksValid,
  type DealRole,
  type HandshakeProblem,
} from '@/core/reuse/deal';
import { prettyDate } from '@/core/reuse/final/reuseFinal';
import { sellerStyles as S } from './reuseSellerStyles';

type IssueResult = { ok?: boolean; pin?: string; reason?: string } | null;
type VerifyResult = { ok?: boolean; both_confirmed?: boolean; reason?: string } | null;

/** The failure, in the reader's language. Top-level so an effect can call it. */
const problemText = (language: AppLanguage, p: HandshakeProblem): string => {
  const t = getTranslation(language);
  return p === 'wrong'
    ? t.reusePinWrong
    : p === 'locked'
      ? t.reusePinLocked
      : p === 'no_pin'
        ? t.reusePinNoPin
        : t.reuseHandoverFailed;
};

/**
 * Speak a change the layout made silently.
 *
 * The PIN, the failure and the "waiting for the other side" line all appear where
 * nothing was before, so a screen reader has no reason to read them: the buyer taps
 * "Show handover PIN" and hears nothing at all. `accessibilityLiveRegion` covers
 * Android; iOS needs the announcement spelled out.
 */
const announce = (text: string): void => {
  if (!text) return;
  try {
    AccessibilityInfo.announceForAccessibility(text);
  } catch {
    /* no screen reader attached: nothing to say it to */
  }
};

export const ReuseHandoverStrip: React.FC<{
  dealId: string;
  amountPaise: number;
  role: DealRole;
  settled: boolean;
  dealKind?: string;
  depositPaise?: number;
  startsOn?: string | null;
  rentalDays?: number | null;
  onRefresh: () => Promise<void> | void;
}> = ({
  dealId,
  amountPaise,
  role,
  settled,
  dealKind = 'sale',
  depositPaise = 0,
  startsOn = null,
  rentalDays = null,
  onRefresh,
}) => {
  const language = useAppStore((s) => s.language);
  const t = getTranslation(language);
  const [pin, setPin] = useState<string | null>(null);
  const [entered, setEntered] = useState('');
  const [entryOpen, setEntryOpen] = useState(false);
  const [busy, setBusy] = useState<'issue' | 'verify' | null>(null);
  const [problem, setProblem] = useState<HandshakeProblem | null>(null);
  const [waiting, setWaiting] = useState(false);
  /* Keep the latest onRefresh without re-running the polling effect: the parent
   * recreates the callback every render, which would otherwise reset the 5s
   * timer on every state update and stall auto-refresh. */
  const onRefreshRef = useRef(onRefresh);
  useEffect(() => {
    onRefreshRef.current = onRefresh;
  });

  const amount = formatPaise(amountPaise, { trimZeros: true });
  /* A rental says which days it covers and what deposit rides on it, so the deal
   * strip never shows a bare amount for a thing that has to come back. */
  const rentLine =
    dealKind === 'rent' && startsOn && rentalDays
      ? [
          t.reuseRentDealLine
            .replace('{days}', String(rentalDays))
            .replace('{date}', prettyDate(startsOn, language)),
          depositPaise > 0
            ? t.reuseDeposit.replace('{price}', formatPaise(depositPaise, { trimZeros: true }))
            : null,
        ]
          .filter(Boolean)
          .join(' · ')
      : null;

  useEffect(() => {
    if (problem) announce(problemText(language, problem));
  }, [problem, language]);

  useEffect(() => {
    /* "one two three four", not "one thousand two hundred thirty-four". */
    if (pin) announce(pin.split('').join(', '));
  }, [pin]);

  /* The side that did not just confirm never gets a callback: poll the deal so it
   * notices the release on its own, instead of staring at "waiting for the other
   * side" after the handover already finished. */
  useEffect(() => {
    if (settled) return;
    const id = setInterval(() => {
      void onRefreshRef.current();
    }, 5000);
    return () => clearInterval(id);
  }, [settled]);

  const issuePin = async () => {
    if (busy || !isSupabaseConfigured()) return;
    setBusy('issue');
    setProblem(null);
    const { data, error } = await supabase.rpc('reuse_handshake_issue', { p_deal_id: dealId });
    const res = (error ? null : data) as IssueResult;
    setBusy(null);
    if (!res?.ok || !res.pin) {
      setProblem(res ? handshakeProblem(res.reason) : 'generic');
      return;
    }
    setPin(res.pin);
    setWaiting(false);
  };

  const verifyPin = async (value: string) => {
    if (busy || !isSupabaseConfigured() || !pinLooksValid(value)) return;
    setBusy('verify');
    setProblem(null);
    const { data, error } = await supabase.rpc('reuse_verify_handshake', {
      p_deal_id: dealId,
      p_pin: value,
    });
    const res = (error ? null : data) as VerifyResult;
    setBusy(null);
    if (!res?.ok) {
      setProblem(res ? handshakeProblem(res.reason) : 'generic');
      return;
    }
    if (res.both_confirmed) {
      setPin(null);
      setEntered('');
      setEntryOpen(false);
      setWaiting(false);
      await onRefresh();
      return;
    }
    setWaiting(true);
  };

  if (settled) {
    return (
      <View style={S.handoverStrip}>
        <Ionicons name="checkmark-circle" size={18} color={WARM.cta} />
        <View style={S.handoverBody}>
          <Text style={S.handoverAmount} allowFontScaling={false}>
            {t.reuseDealDone} · {amount}
          </Text>
          <Text style={S.handoverNote}>{t.reuseDealDoneNote}</Text>
          {rentLine ? <Text style={S.handoverNote}>{rentLine}</Text> : null}
        </View>
      </View>
    );
  }

  return (
    <View style={S.handoverCol}>
      <View style={S.handoverBody}>
        <Text style={S.handoverAmount} allowFontScaling={false}>
          {t.reuseDealLive} · {amount}
        </Text>
        <Text style={S.handoverNote}>{t.reuseDealNote}</Text>
        {rentLine ? <Text style={S.handoverNote}>{rentLine}</Text> : null}
      </View>

      {role === 'buyer' ? (
        pin ? (
          <>
            <Text
              style={S.handoverPin}
              allowFontScaling={false}
              accessibilityLiveRegion="polite"
              accessibilityLabel={pin.split('').join(' ')}
            >
              {pin}
            </Text>
            <Text style={S.handoverNote}>{t.reuseHandoverPinNote}</Text>
            {waiting ? (
              <Text style={S.handoverNote} accessibilityLiveRegion="polite">
                {t.reuseHandoverWaitingSeller}
              </Text>
            ) : null}
            {problem ? (
              <Text
                style={S.handoverError}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                {problemText(language, problem)}
              </Text>
            ) : null}
            <Pressable
              onPress={() => void verifyPin(pin)}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy !== null, busy: busy !== null }}
              accessibilityLabel={t.reuseHandoverReceived}
              style={[S.primaryBtn, busy !== null ? S.primaryBtnBusy : null]}
            >
              <Text style={S.primaryBtnText}>
                {busy === 'verify' ? t.reuseHandoverWorking : t.reuseHandoverReceived}
              </Text>
            </Pressable>
          </>
        ) : (
          <>
            {problem ? (
              <Text
                style={S.handoverError}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                {problemText(language, problem)}
              </Text>
            ) : null}
            <Pressable
              onPress={() => void issuePin()}
              disabled={busy !== null}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy !== null, busy: busy !== null }}
              accessibilityLabel={t.reuseHandoverShowPin}
              style={[S.primaryBtn, busy !== null ? S.primaryBtnBusy : null]}
            >
              <Text style={S.primaryBtnText}>
                {busy === 'issue' ? t.reuseHandoverWorking : t.reuseHandoverShowPin}
              </Text>
            </Pressable>
          </>
        )
      ) : role === 'seller' ? (
        waiting ? (
          <Text style={S.handoverNote} accessibilityLiveRegion="polite">
            {t.reuseHandoverWaitingBuyer}
          </Text>
        ) : entryOpen ? (
          <>
            <TextInput
              value={entered}
              onChangeText={(v) => setEntered(v.replace(/\D/g, '').slice(0, 4))}
              keyboardType="number-pad"
              maxLength={4}
              placeholder={t.reuseHandoverPinPlaceholder}
              placeholderTextColor={WARM.faint}
              style={S.handoverInput}
              accessibilityLabel={t.reuseHandoverPinPlaceholder}
              accessibilityHint={t.reuseHandoverPinNote}
            />
            {problem ? (
              <Text
                style={S.handoverError}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                {problemText(language, problem)}
              </Text>
            ) : null}
            <View style={S.btnRow}>
              <Pressable
                onPress={() => void verifyPin(entered)}
                disabled={!pinLooksValid(entered) || busy !== null}
                accessibilityRole="button"
                accessibilityState={{
                  disabled: !pinLooksValid(entered) || busy !== null,
                  busy: busy !== null,
                }}
                accessibilityLabel={t.reuseHandoverConfirm}
                style={[
                  S.primaryBtn,
                  !pinLooksValid(entered) || busy !== null ? S.primaryBtnBusy : null,
                ]}
              >
                <Text style={S.primaryBtnText}>
                  {busy === 'verify' ? t.reuseHandoverWorking : t.reuseHandoverConfirm}
                </Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setEntryOpen(false);
                  setEntered('');
                  setProblem(null);
                }}
                disabled={busy !== null}
                accessibilityRole="button"
                accessibilityState={{ disabled: busy !== null }}
                accessibilityLabel={t.reuseHandoverCancel}
                style={S.ghostBtn}
              >
                <Text style={S.ghostBtnText}>{t.reuseHandoverCancel}</Text>
              </Pressable>
            </View>
          </>
        ) : (
          <>
            {problem ? (
              <Text
                style={S.handoverError}
                accessibilityRole="alert"
                accessibilityLiveRegion="assertive"
              >
                {problemText(language, problem)}
              </Text>
            ) : null}
            <Pressable
              onPress={() => {
                setEntryOpen(true);
                setProblem(null);
              }}
              accessibilityRole="button"
              accessibilityLabel={t.reuseHandoverEnterPin}
              style={S.primaryBtn}
            >
              <Text style={S.primaryBtnText}>{t.reuseHandoverEnterPin}</Text>
            </Pressable>
          </>
        )
      ) : null}
    </View>
  );
};
