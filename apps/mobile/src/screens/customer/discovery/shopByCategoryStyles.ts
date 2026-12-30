/**
 * Shop-by-category styles — one screen, one style module.
 *
 * Layout is the designed 4-across grid. The card is sized from the window, so
 * the maths below is the single place the grid is defined; the screen reads
 * `CARD_WIDTH` and never recomputes it.
 *
 * Colour does not appear here. Every value is applied inline from the token
 * engine or from `PASTEL` (see categoryTiles.ts), because a StyleSheet with a
 * baked hex is exactly how a second palette starts.
 */
import { Platform, StyleSheet, type ViewStyle } from 'react-native';
import { RADII, SPACING } from '@zaff-it/shared/tokens';
import { CARD_EDGE_TOKENS, CARD_SHADOW, GLASS_SURFACE } from '@zaff-it/shared/warm';

/*
 * The card grid itself is `features/catalogue/components/CategoryGrid` — it is
 * shared with Home, so its width maths lives there and this file only styles the
 * screen around it.
 */
const HORIZONTAL_PADDING = 12;

export const styles = StyleSheet.create({
  safe: { flex: 1 },

  scrollContent: {
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: SPACING.sm,
  },

  /* ── top bar ──────────────────────────────────────────────────────────── */
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: HORIZONTAL_PADDING,
    paddingTop: SPACING.xs,
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
  },
  iconBtn: {
    width: 38,
    height: 38,
    borderRadius: RADII.full,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  topTitleWrap: { flex: 1 },
  topTitle: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  topSubtitle: {
    fontSize: 11,
    marginTop: 1,
  },

  /* ── tier jump tabs ───────────────────────────────────────────────────── */
  tierTabs: {
    flexDirection: 'row',
    gap: 8,
    marginTop: SPACING.sm,
    marginBottom: SPACING.md,
  },
  tierTab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 7,
    paddingHorizontal: 8,
    borderRadius: RADII.full,
    borderWidth: 1,
    ...(Platform.OS === 'web'
      ? ({
          backdropFilter: GLASS_SURFACE.light.blurSubtle,
          WebkitBackdropFilter: GLASS_SURFACE.light.blurSubtle,
          boxShadow: CARD_EDGE_TOKENS.webGlassShadow,
        } as unknown as ViewStyle)
      : null),
  },
  /* Icon and name on one row, the promise underneath. See the note in the screen. */
  tierTabHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  tierTabText: {
    fontSize: 12,
    fontWeight: '800',
  },
  tierTabBadge: {
    fontSize: 11,
    lineHeight: 13,
    fontWeight: '700',
    marginTop: 1,
  },

  /* ── tier panel ───────────────────────────────────────────────────────── */
  /*
   * Each tier is its own room: a tinted, bordered panel with breathing room, not a
   * heading floating over a shared background. Two services, two rooms.
   */
  tierPanel: {
    borderRadius: RADII.lg,
    borderWidth: 1,
    padding: SPACING.sm,
    paddingTop: SPACING.sm + 2,
    ...CARD_SHADOW,
    ...(Platform.OS === 'web'
      ? ({ boxShadow: CARD_EDGE_TOKENS.webShadow } as unknown as ViewStyle)
      : null),
  },
  tierHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginBottom: 10,
  },
  tierIconDisc: {
    width: 26,
    height: 26,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tierTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  tierBlurb: {
    fontSize: 11,
    marginTop: 1,
  },
  tierPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: RADII.full,
  },
  tierPillText: {
    fontSize: 11,
    fontWeight: '800',
  },

  /* ── Request-It banner ────────────────────────────────────────────────── */
  requestBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: SPACING.lg,
    padding: SPACING.sm,
    borderRadius: RADII.md,
    borderWidth: 1,
  },
  requestBannerIcon: {
    width: 36,
    height: 36,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  requestBannerTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  requestBannerSub: {
    fontSize: 11,
    marginTop: 1,
  },

  browseAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    marginTop: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADII.full,
    borderWidth: 1.2,
  },
  browseAllText: {
    fontSize: 12.5,
    fontWeight: '800',
  },

  /* ── honest empty state for a tile with no catalogue stock yet ────────── */
  noteRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: SPACING.md,
    paddingHorizontal: 2,
  },
  noteText: {
    fontSize: 11,
    lineHeight: 15,
    flex: 1,
  },
});
