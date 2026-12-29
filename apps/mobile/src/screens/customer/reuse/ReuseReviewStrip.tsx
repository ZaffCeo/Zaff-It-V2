/**
 * "How was this deal?" — the review card shown in a ReUse conversation once the
 * handover is done on both sides.
 *
 * ## Why here, and not a separate screen
 *
 * The moment a customer closes a deal is the only moment they remember what went
 * well. A review form somewhere in a menu is a form nobody fills; the strip under
 * the finished deal is the same place they already are. Both sides see it: the
 * buyer rates the seller, the seller rates the buyer.
 *
 * ## What it will not do
 *
 * It will not send a review the database will refuse — the star, the three-tag
 * limit and the 300 characters are checked in `final/reuseFinal.ts` first, and the RPC
 * `reuse_submit_review` (migration 253) is still the authority. A deal that is not
 * `released` cannot be rated, and one review per side is the unique key.
 */
import React, { useEffect, useState } from 'react';
import { Pressable, TextInput, View } from 'react-native';
import Ionicons from '@expo/vector-icons/Ionicons';
import { Text } from '@/components/LocalizedText';
import { WARM } from '@zaff-it/shared/warm';
import { getTranslation } from '@/i18n';
import { useAppStore } from '@/store/useAppStore';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import {
  REVIEW_BODY_MAX,
  REVIEW_RATINGS,
  REVIEW_TAGS,
  reviewProblem,
  toggleReviewTag,
  validReviewInput,
  type ReuseReviewTag,
  type ReviewProblem,
} from '@/core/reuse/final/reuseFinal';
import { UgcGuidelinesNote } from '@/features/ugc/UgcSafetyControls';
import { sellerStyles as S } from './reuseSellerStyles';

type SubmitResult = { ok?: boolean; reason?: string } | null;

export const ReuseReviewStrip: React.FC<{ dealId: string }> = ({ dealId }) => {
  const language = useAppStore((s) => s.language);
  const userId = useAppStore((s) => s.userId);
  const t = getTranslation(language);
  const [checked, setChecked] = useState(false);
  const [existing, setExisting] = useState<number | null>(null);
  const [rating, setRating] = useState(0);
  const [tags, setTags] = useState<ReuseReviewTag[]>([]);
  const [body, setBody] = useState('');
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [problem, setProblem] = useState<ReviewProblem | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!isSupabaseConfigured() || !userId) {
        setChecked(true);
        return;
      }
      const { data, error } = await supabase
        .from('reuse_reviews')
        .select('rating')
        .eq('deal_id', dealId)
        .eq('reviewer_id', userId)
        .maybeSingle();
      if (!alive) return;
      if (!error && data && typeof data.rating === 'number') setExisting(data.rating);
      setChecked(true);
    })();
    return () => {
      alive = false;
    };
  }, [dealId, userId]);

  if (!checked) return null;
  if (existing !== null) {
    return (
      <View style={S.reviewBox}>
        <Text style={S.reviewDone}>
          {t.reuseReviewAlready.replace('{stars}', String(existing))}
        </Text>
      </View>
    );
  }
  if (sent) {
    return (
      <View style={S.reviewBox}>
        <Text style={S.reviewDone}>{t.reuseReviewSent}</Text>
      </View>
    );
  }

  const tagLabels: Record<ReuseReviewTag, string> = {
    on_time: t.reuseReviewTagOnTime,
    as_described: t.reuseReviewTagAsDescribed,
    polite: t.reuseReviewTagPolite,
    careful: t.reuseReviewTagCareful,
  };

  const submit = async () => {
    if (sending || !validReviewInput(rating, tags, body)) return;
    if (!isSupabaseConfigured() || !userId) return;
    setSending(true);
    setProblem(null);
    const { data, error } = await supabase.rpc('reuse_submit_review', {
      p_deal_id: dealId,
      p_rating: rating,
      p_tags: tags,
      p_body: body.trim() || null,
    });
    setSending(false);
    const res = (error ? null : data) as SubmitResult;
    if (!res?.ok) {
      setProblem(error ? 'generic' : reviewProblem(res?.reason));
      return;
    }
    setSent(true);
  };

  const problemText = (p: ReviewProblem) =>
    p === 'exists'
      ? t.reuseReviewSent
      : p === 'not_settled'
        ? t.reuseHandoverFailed
        : t.reuseReviewFailed;

  return (
    <View style={S.reviewBox}>
      <Text style={S.reviewTitle}>{t.reuseReviewTitle}</Text>
      <View style={S.starsPicker}>
        {REVIEW_RATINGS.map((n) => (
          <Pressable
            key={n}
            onPress={() => setRating(n)}
            accessibilityRole="button"
            accessibilityState={{ selected: rating === n }}
            accessibilityLabel={t.reuseReviewStarA11y.replace('{n}', String(n))}
            style={S.starBtn}
          >
            <Ionicons name={n <= rating ? 'star' : 'star-outline'} size={24} color={WARM.cta} />
          </Pressable>
        ))}
      </View>
      <View style={S.btnRow}>
        {REVIEW_TAGS.map((tag) => {
          const active = tags.includes(tag);
          return (
            <Pressable
              key={tag}
              onPress={() => setTags((current) => toggleReviewTag(current, tag))}
              accessibilityRole="switch"
              accessibilityState={{ checked: active }}
              accessibilityLabel={tagLabels[tag]}
              style={[S.ghostBtn, active ? S.pillLive : null]}
            >
              <Text style={S.ghostBtnText}>{tagLabels[tag]}</Text>
            </Pressable>
          );
        })}
      </View>
      <TextInput
        value={body}
        onChangeText={setBody}
        placeholder={t.reuseReviewBodyPlaceholder}
        placeholderTextColor={WARM.faint}
        maxLength={REVIEW_BODY_MAX}
        multiline
        style={S.reviewInput}
        accessibilityLabel={t.reuseReviewBodyPlaceholder}
      />
      {problem ? <Text style={S.reviewError}>{problemText(problem)}</Text> : null}
      <UgcGuidelinesNote />
      <Pressable
        onPress={() => void submit()}
        disabled={sending || !validReviewInput(rating, tags, body)}
        accessibilityRole="button"
        accessibilityState={{
          disabled: sending || !validReviewInput(rating, tags, body),
          busy: sending,
        }}
        accessibilityLabel={t.reuseReviewSubmit}
        style={[
          S.primaryBtn,
          sending || !validReviewInput(rating, tags, body) ? S.primaryBtnBusy : null,
        ]}
      >
        <Text style={S.primaryBtnText}>{t.reuseReviewSubmit}</Text>
      </Pressable>
    </View>
  );
};
