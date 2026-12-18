/**
 * Styles for the wallet screen.
 *
 * Extracted verbatim (371 of the screen's 1,513 lines). Pure data — no component
 * state is read here, so this move cannot change behaviour.
 */
import { StyleSheet } from 'react-native';

import { brandAlpha, BRAND_COLORS, RADII } from '@zaff-it/shared/tokens';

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
    borderRadius: 999,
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
    borderRadius: 999,
    paddingVertical: 13,
    paddingHorizontal: 26,
  },
  celeBtnText: {
    color: BRAND_COLORS.charcoalBlack,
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
    paddingBottom: 6,
  },
  headerTitle: { fontSize: 22, fontWeight: '800', letterSpacing: 0.2 },
  headerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: BRAND_COLORS.goldenYellow,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  headerChipText: { fontSize: 11, fontWeight: '700', color: BRAND_COLORS.charcoalBlack },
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
  },
  tierRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  tierTitle: { fontSize: 15, fontWeight: '800' },
  tierNext: { fontSize: 12, marginLeft: 'auto' },
  tierRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingVertical: 4,
  },
  tierRetryText: { fontSize: 12, fontWeight: '800', color: BRAND_COLORS.goldenYellowPressed },
  tierTrack: {
    height: 10,
    borderRadius: 999,
    marginTop: 12,
    overflow: 'hidden',
  },
  tierFill: { height: '100%', borderRadius: 999 },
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
    borderRadius: 999,
  },
  rewardCoinText: { fontSize: 12, fontWeight: '800' },
  ledgerRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 12 },
  ledgerMid: { flex: 1 },
  ledgerLabel: { fontSize: 13.5, fontWeight: '600' },
  ledgerWhen: { fontSize: 11, marginTop: 2 },
  ledgerCoins: { fontSize: 15, fontWeight: '900' },
  faqRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
  },
  faqQ: { fontSize: 13.5, fontWeight: '700', flex: 1, paddingRight: 8 },
  faqA: { fontSize: 12.5, lineHeight: 18, paddingBottom: 12 },
  footNote: { fontSize: 11, textAlign: 'center', marginTop: 16, paddingHorizontal: 24 },
  // ---- Stitch wallet: header ----
  backBtn: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 6,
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
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  hotChipText: { fontSize: 11, fontWeight: '900', color: '#EA580C' },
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
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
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
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  missionHintText: { fontSize: 11, fontWeight: '800', color: BRAND_COLORS.goldenYellowPressed },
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
    borderRadius: 999,
    marginTop: 6,
    overflow: 'hidden',
  },
  missionFill: { height: '100%', borderRadius: 999 },
  missionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: BRAND_COLORS.goldenYellow,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  missionBtnText: { fontSize: 12, fontWeight: '900', color: BRAND_COLORS.charcoalBlack },
  // ---- Bazaar ----
  bazaarChips: { gap: 8, paddingBottom: 8, paddingRight: 16 },
  bazaarChip: {
    borderRadius: 999,
    paddingHorizontal: 13,
    paddingVertical: 7,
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
    borderRadius: 999,
    backgroundColor: 'rgba(18,20,22,0.08)',
  },
  ledgerSkeletonBar: {
    height: 11,
    borderRadius: 4,
    backgroundColor: 'rgba(18,20,22,0.08)',
  },
});
