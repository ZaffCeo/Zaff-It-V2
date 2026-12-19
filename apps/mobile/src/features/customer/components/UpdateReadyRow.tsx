/**
 * "A new bundle has downloaded — restart to use it."
 *
 * Renders nothing unless the download has actually finished, which is the whole point:
 * an update offer that does nothing when tapped is worse than no offer, and a restart
 * mid-checkout is worse than both. `updatePolicy` decides the visibility, `useUpdateGate`
 * does the work, and this is the twelve lines of chrome around them.
 *
 * It lives in its own file because the Account screen has a line budget, and because a
 * row that only exists for one platform state is the sort of thing that quietly grows
 * three conditions when it is inline.
 */
import React from 'react';
import { BRAND_COLORS } from '@zaff-it/shared/tokens';
import { LinkRow, SectionCard, type ChromeMode } from '@/components/Chrome';
import type { TranslationDictionary } from '@/i18n';
import { useUpdateGate } from '@/core/updates/useUpdateGate';
import { updateRowVisible } from '@/core/updates/updatePolicy';

export interface UpdateReadyRowProps {
  mode: ChromeMode;
  t: TranslationDictionary;
  /** Wrapper style, so the card matches the section it sits in. */
  style?: React.ComponentProps<typeof SectionCard>['style'];
}

export const UpdateReadyRow: React.FC<UpdateReadyRowProps> = ({ mode, t, style }) => {
  const { status, apply } = useUpdateGate();
  if (!updateRowVisible(status)) return null;

  return (
    <SectionCard mode={mode} style={style}>
      <LinkRow
        mode={mode}
        icon="cloud-download-outline"
        title={t.updateReadyTitle}
        subtitle={t.updateReadySubtitle}
        tint={BRAND_COLORS.electricGreen}
        onPress={apply}
      />
    </SectionCard>
  );
};

export default UpdateReadyRow;
