/**
 * Styles for the wallet screen.
 *
 * Extracted verbatim (371 of the screen's 1,513 lines). Pure data — no component
 * state is read here, so this move cannot change behaviour.
 */
import { StyleSheet } from 'react-native';
import {
  brandAlpha,
  BRAND_COLORS,
  BRAND_FAMILY,
  RADII,
  STATUS_COLORS,
} from '@zaff-it/shared/tokens';
import { CARD_SHADOW } from '@zaff-it/shared/warm';

export const styles = StyleSheet.create({
  celeRoot: {
    flex: 1,
    backgroundColor: 'rgba(10,10,12,0.82)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  celeCoin: {
    position: 'absolute',
    top: 0,
  },
  celeCard: {
    width: '84%',
    maxWidth: 420,
    borderRadius: 24,
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    alignItems: 'center',
    paddingVertical: 26,
    paddingHorizontal: 22,
    gap: 8,
  },
  celeBadge: {
    width: 72,
    height: 72,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: brandAlpha(0.14),
    borderWidth: 1.5,
    borderColor: BRAND_COLORS.goldenYellow,
    marginBottom: 6,
  },
  celeKicker: {
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 2.5,
    color: BRAND_COLORS.goldenYellow,
  },
  celeTitle: {
    fontSize: 24,
    fontWeight: '900',
  },
  celePerk: {
    fontSize: 13,
    textAlign: 'center',
    lineHeight: 19,
  },
  celeBtn: {
    marginTop: 12,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: RADII.full,
    paddingVertical: 13,
    paddingHorizontal: 26,
  },
  celeBtnText: {
    color: BRAND_FAMILY.onBrand,
    fontSize: 14,
    fontWeight: '900',
  },

  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
  },
  /*
   * 20/25, one line. The title used to carry "• Wallet" as well and wrapped at 360dp
   * into "Z Coins & Rewards •" / "Wallet" — an ampersand dangling at the end of a line,
   * which reads as a truncation even though nothing was truncated. Dropping the
   * redundant suffix was not enough: measured in the export, "Z Coins & Rewards" needs
   * 236pt at 22 and the header gives it 222. At 20 it needs 215, so it fits with slack
   * — and 20 is still the largest thing on the screen after the coin card.
   */
  headerTitle: { fontSize: 20, lineHeight: 25, fontWeight: '800', letterSpacing: 0.2 },
  headerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.full,
  },
  headerChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: BRAND_FAMILY.onBrand,
    fontVariant: ['tabular-nums'],
  },
  scroll: { paddingBottom: 96 },
  rewardCoinInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniCoinIcon: {
    width: 14,
    height: 14,
    marginRight: 4,
  },
  card: {
    marginHorizontal: 16,
    marginTop: 14,
    borderRadius: 16,
    padding: 14,
    ...CARD_SHADOW,
  },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierTitle: { fontSize: 15, fontWeight: '800' },
  /* The trailing line takes what is left and wraps inside it, so the tier name
     never breaks: "Silver Tier" was rendering as "Silver" over "Tier" at 360dp. */
  tierNext: { fontSize: 12, marginLeft: 'auto', flexShrink: 1, textAlign: 'right', maxWidth: 190 },
  tierRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    minHeight: 44,
    paddingVertical: 4,
  },
  tierRetryText: { fontSize: 12, fontWeight: '800', color: BRAND_COLORS.goldInkDeep },
  tierTrack: {
    height: 10,
    borderRadius: RADII.full,
    marginTop: 12,
    overflow: 'hidden',
  },
  tierFill: { height: '100%', borderRadius: RADII.full },
  tierLegend: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  tierLegendText: { fontSize: 11, fontWeight: '700' },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '800',
    marginTop: 20,
    marginBottom: 10,
    marginHorizontal: 16,
  },
  rewardsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 16,
  },
  rewardCard: {
    flexGrow: 1,
    flexBasis: '47%',
    borderRadius: 16,
    borderWidth: 1.5,
    padding: 12,
    gap: 4,
  },
  rewardLabel: { fontSize: 15, fontWeight: '800' },
  rewardSub: { fontSize: 11 },
  rewardCoinTag: {
    alignSelf: 'flex-start',
    marginTop: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADII.full,
  },
  rewardCoinText: { fontSize: 12, fontWeight: '800' },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  ledgerMid: { flex: 1 },
  ledgerLabel: { fontSize: 13.5, fontWeight: '600' },
  ledgerWhen: { fontSize: 11, marginTop: 2 },
  ledgerCoins: { fontSize: 15, fontWeight: '900', fontVariant: ['tabular-nums'] },
  faqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    minHeight: 44,
    paddingVertical: 12,
  },
  faqQ: { fontSize: 13.5, fontWeight: '700', flex: 1, paddingRight: 8 },
  faqA: { fontSize: 12.5, lineHeight: 18, paddingBottom: 12 },
  footNote: { fontSize: 11, textAlign: 'center', marginTop: 16, paddingHorizontal: 24 },
  // ---- Stitch wallet: header ----
  backBtn: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 4,
  },
  headerTitleWrap: { flex: 1 },
  headerKicker: { fontSize: 11, fontWeight: '800', letterSpacing: 1 },
  headerCoinIcon: { width: 15, height: 15 },
  // ---- Stitch wallet: gold hero ----
  /*
   * The funded/expiry lines sit under the rate chip, not inside it: the chip is
   * the programme's terms (unchanging), these are facts about *this* balance.
   * Same row shape, quieter weight, so they read as footnotes to the chip.
   */
  guestHero: { borderRadius: RADII.lg, overflow: 'hidden' },
  guestHeroGradient: { padding: 18, gap: 16 },
  guestHeroTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  guestHeroTitle: {
    fontSize: 17,
    fontWeight: '900',
    color: BRAND_COLORS.softWhite,
    marginBottom: 4,
  },
  guestHeroSub: { fontSize: 12, color: '#C9C5B8', lineHeight: 17 },
  guestHeroCta: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: RADII.full,
  },
  guestHeroCtaText: { fontSize: 13, fontWeight: '900', color: '#1C1B18' },
  // ---- Streak ----
  streakHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  streakTitleWrap: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  streakTitle: { fontSize: 15, fontWeight: '900' },
  hotChip: {
    backgroundColor: 'rgba(234,88,12,0.14)',
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  /* #EA580C on the 14% ember wash measured 3.0:1 — below AA for 11px bold. The
     semantic warning-text token is contrast-guaranteed against a light surface. */
  hotChipText: { fontSize: 11, fontWeight: '900', color: STATUS_COLORS.warningTextLight },
  streakSub: { fontSize: 11, marginTop: 4 },
  streakRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 12,
    paddingHorizontal: 2,
  },
  streakDayWrap: { alignItems: 'center', gap: 4 },
  streakCircle: {
    width: 30,
    height: 30,
    borderRadius: RADII.full,
    alignItems: 'center',
    justifyContent: 'center',
  },
  /* `RADII.full`, not 3: a hand-picked radius on a 5pt dot is off the scale and the
     design ratchet counts it. */
  streakDot: { width: 5, height: 5, borderRadius: RADII.full },
  streakDayLabel: { fontSize: 11, fontWeight: '800' },
  streakRewardBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginTop: 12,
  },
  streakRewardText: { flex: 1, fontSize: 11, fontWeight: '700' },
  // ---- Missions ----
  sectionHeadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 20,
    marginBottom: 8,
  },
  sectionSeeAll: { fontSize: 11, fontWeight: '600' },
  missionHintChip: {
    backgroundColor: brandAlpha(0.18),
    borderRadius: RADII.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  missionHintText: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.goldInkDeep },
  missionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 16,
    padding: 12,
    marginBottom: 8,
    gap: 10,
  },
  missionIcon: {
    width: 40,
    height: 40,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  missionMid: { flex: 1 },
  missionTitle: { fontSize: 13, fontWeight: '800' },
  missionSub: { fontSize: 11, marginTop: 2 },
  missionTrack: {
    height: 5,
    borderRadius: RADII.full,
    marginTop: 6,
    overflow: 'hidden',
  },
  missionFill: { height: '100%', borderRadius: RADII.full },
  missionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    minHeight: 44,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  missionBtnText: { fontSize: 12, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  // ---- Bazaar ----
  bazaarChips: { gap: 8, paddingBottom: 8, paddingRight: 16 },
  bazaarChip: {
    minHeight: 44,
    justifyContent: 'center',
    borderRadius: RADII.full,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bazaarChipText: { fontSize: 12, fontWeight: '800' },
  rewardTagRow: { marginBottom: 3 },
  rewardTagText: { fontSize: 11, fontWeight: '900', letterSpacing: 0.5 },
  /*
   * Passbook loading placeholders. Same row height as a real entry so the card
   * does not grow when the data lands — a statement that reflows as it loads reads
   * as a glitch on the one screen where steadiness is the point.
   */
  ledgerSkeletonIcon: {
    width: 22,
    height: 22,
    borderRadius: RADII.full,
    backgroundColor: 'rgba(18,20,22,0.08)',
  },
  ledgerSkeletonBar: {
    height: 11,
    borderRadius: 4,
    backgroundColor: 'rgba(18,20,22,0.08)',
  },
});
