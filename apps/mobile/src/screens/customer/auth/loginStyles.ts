/**
 * Styles for the sign-in / OTP screen, lifted out of LoginOtpScreen.tsx.
 *
 * Verbatim: not one value changed. The screen keeps the colour constants it
 * derives (CREAM, INK, GOLD, ...) because the JSX uses them for icon strokes and
 * inline colours; this file imports the raw design tokens the sheet itself needs.
 */
import { StyleSheet } from 'react-native';

import { BRAND_COLORS, RADII, SURFACE_CREAM, TOUCH_TARGETS } from '@zaff-it/shared/tokens';

import { CARD, CREAM, CREAM_SHEET, GOLD, GOLD_DEEP, GOLD_LINE, GREEN, INK, INK_SOFT, TRUST_BG } from './authPalette';

export const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: CREAM },
  flex: { flex: 1 },
  scroll: { flexGrow: 1, paddingBottom: 0, alignItems: 'center' },
  // In landscape the row must own the full width; centring it makes flex
  // resolve the form column to min-content (one character per line).
  scrollLandscape: { alignItems: 'stretch' },
  shell: { width: '100%', maxWidth: 470, flexGrow: 1 },
  // Landscape needs the full row width; the 470 cap is a portrait constraint.
  shellWide: { maxWidth: 1180 },
  // Landscape: hero rail on the left, form on the right. No stacked wave — the
  // hero's bottom edge sits against the form's left edge instead.
  // Landscape body: exactly two children — hero rail + form.
  bodyRow: {
    width: '100%',
    flexGrow: 1,
    // Only the form is in flow here; the hero is an absolutely-positioned rail.
    paddingLeft: 0,
  },
  sheetLandscape: {
    alignSelf: 'flex-start',
    // The rail is heroRailWidth wide (never more than 300dp); keep the form
    // clear of it and give it the rest.
    marginLeft: '34%',
    width: '64%',
    maxWidth: 620,
    borderRadius: 22,
    paddingVertical: 14,
  },

  // Top bar
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 8,
    paddingBottom: 6,
  },
  brandLockup: { flexDirection: 'row', alignItems: 'center', gap: 9, flex: 1 },
  brandBar: { width: 4, height: 30, borderRadius: 2, backgroundColor: GOLD },
  brandTitle: { fontSize: 15, fontWeight: '800', color: INK, letterSpacing: 0.1 },
  brandSubtitle: { fontSize: 11.5, fontStyle: 'italic', color: '#4A4234', marginTop: 1 },
  langPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFDF6',
    borderRadius: RADII.full,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  langPillText: { fontSize: 12.5, fontWeight: '700', color: INK },

  langMenu: {
    position: 'absolute',
    top: 46,
    right: 16,
    zIndex: 30,
    backgroundColor: '#FFFDF6',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
    paddingVertical: 6,
    minWidth: 148,
    shadowColor: BRAND_COLORS.goldInkDeep,
    shadowOpacity: 0.18,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 8,
  },
  langOption: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  langOptionActive: { backgroundColor: SURFACE_CREAM.creamDeep },
  langOptionText: { fontSize: 13.5, fontWeight: '600', color: INK },
  langOptionTextActive: { fontWeight: '800' },

  // Hero
  hero: {
    position: 'relative',
    marginTop: 2,
    justifyContent: 'flex-start',
    overflow: 'hidden',
  },
  palaceBg: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 34,
    width: '100%',
    height: 170,
    opacity: 1,
  },
  mascot: { position: 'absolute', left: -10, bottom: 18 },
  logoBlock: {
    position: 'absolute',
    right: 10,
    top: '20%',
    alignItems: 'center',
  },
  logoMark: { marginBottom: 2 },
  logoWord: {
    fontSize: 30,
    fontWeight: '900',
    color: INK,
    letterSpacing: -0.6,
  },
  logoWordIt: { color: GOLD_DEEP },
  logoTag: { fontSize: 12.5, fontWeight: '600', color: INK, marginTop: 2 },
  logoSwoosh: { marginTop: 4 },
  heroWave: { position: 'absolute', left: 0, right: 0, bottom: -1 },

  // Sheet
  sheet: {
    backgroundColor: CREAM_SHEET,
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 26,
    alignItems: 'center',
  },
  welcome: {
    fontSize: 32,
    fontWeight: '900',
    color: INK,
    letterSpacing: -0.8,
    textAlign: 'center',
  },
  welcomeSub: {
    fontSize: 13.5,
    color: INK_SOFT,
    textAlign: 'center',
    marginTop: 6,
    lineHeight: 19,
    paddingHorizontal: 6,
  },
  welcomeSwoosh: { marginTop: 6, marginBottom: 14 },
  errorWrap: { alignSelf: 'stretch', marginBottom: 10 },

  // Choice cards
  choiceCard: {
    alignSelf: 'stretch',
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: GOLD_LINE,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  choiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: 16,
  },
  choiceRowPressed: { backgroundColor: SURFACE_CREAM.cream },
  choiceIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    backgroundColor: GOLD,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceTextWrap: { flex: 1 },
  choiceTitle: { fontSize: 19, fontWeight: '800', color: INK, letterSpacing: -0.3 },
  choiceSub: { fontSize: 12.5, color: INK_SOFT, marginTop: 2 },
  recommended: {
    position: 'absolute',
    top: -8,
    right: -8,
    backgroundColor: GOLD,
    borderTopLeftRadius: 12,
    borderBottomLeftRadius: 12,
    borderTopRightRadius: 16,
    borderBottomRightRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  recommendedText: { fontSize: 11.5, fontWeight: '800', color: INK },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  orLine: { flex: 1, height: 1.4, backgroundColor: SURFACE_CREAM.creamBorder },
  orPill: {
    backgroundColor: SURFACE_CREAM.creamDeep,
    borderRadius: RADII.full,
    paddingHorizontal: 14,
    paddingVertical: 5,
  },
  orText: { fontSize: 11.5, fontWeight: '800', color: SURFACE_CREAM.textSecondary, letterSpacing: 0.6 },
  passkeyNote: {
    fontSize: 12,
    color: BRAND_COLORS.goldInkDeep,
    textAlign: 'center',
    marginTop: 10,
    paddingHorizontal: 12,
    lineHeight: 17,
  },

  // Forms
  formCard: {
    alignSelf: 'stretch',
    backgroundColor: CARD,
    borderRadius: 22,
    borderWidth: 1.5,
    borderColor: GOLD_LINE,
    padding: 16,
    gap: 12,
  },
  backLink: { flexDirection: 'row', alignItems: 'center', gap: 2, alignSelf: 'flex-start' },
  backLinkText: { fontSize: 12.5, fontWeight: '700', color: INK_SOFT },
  fieldLabel: { fontSize: 12.5, fontWeight: '800', color: '#4A4234' },
  phoneRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: TOUCH_TARGETS.primaryCtaHeight - 6,
    backgroundColor: '#FFF8E4',
    borderWidth: 1.4,
    borderColor: SURFACE_CREAM.creamBorder,
  },
  phoneRowFocused: { borderColor: GOLD, backgroundColor: '#FFFAEC' },
  phoneRowError: { borderColor: '#DC2626' },
  countryCode: { fontSize: 15, fontWeight: '800', color: INK, minWidth: 34 },
  countryDivider: { width: 1, height: 22, backgroundColor: SURFACE_CREAM.borderStrong },
  input: { flex: 1, fontSize: 16, fontWeight: '700', letterSpacing: 1, color: INK },
  hint: { fontSize: 10.5, textAlign: 'center', color: INK_SOFT },

  otpHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  // Label yields width to the "Change number" link — without flexShrink the
  // 34-char label wrapped under the link and the two texts collided (CR).
  otpHeaderLabel: { flexShrink: 1, fontSize: 12 },
  textLinkBtn: { paddingVertical: 2 },
  textLinkLabel: { fontSize: 12, fontWeight: '800', color: GOLD_DEEP },

  demoBand: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    backgroundColor: SURFACE_CREAM.creamDeep,
    borderWidth: 1,
    borderColor: GOLD_LINE,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  demoBandLeft: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 },
  demoBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    backgroundColor: GOLD,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 3,
  },
  demoBadgeText: { color: INK, fontSize: 9.5, fontWeight: '900', letterSpacing: 0.5 },
  demoBandText: { flex: 1, color: '#4A4234', fontSize: 11.5, fontWeight: '600' },
  demoBandCode: { color: BRAND_COLORS.goldInkDeep, fontWeight: '900', letterSpacing: 2 },
  demoFillBtn: {
    backgroundColor: GOLD,
    borderRadius: 9,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  demoFillText: { color: INK, fontSize: 11, fontWeight: '900' },

  otpRow: { flexDirection: 'row', justifyContent: 'space-between', gap: 7 },
  // minWidth 0 + explicit width: RN-web gives <input> a default ~20ch min-width
  // and `aspectRatio` then derives height from it — six boxes rendered 280px
  // wide inside a 338px card (founder screenshot 2026-12-02). width: 0 with
  // flexGrow lets the row divide evenly and aspectRatio keeps the square shape.
  otpBox: {
    flexGrow: 1,
    flexShrink: 1,
    flexBasis: 0,
    minWidth: 0,
    width: 0,
    borderRadius: 12,
    textAlign: 'center',
    fontSize: 20,
    fontWeight: '900',
    textAlignVertical: 'center',
    includeFontPadding: false,
    backgroundColor: '#FFF8E4',
    borderWidth: 1.3,
    borderColor: SURFACE_CREAM.creamBorder,
    color: INK,
  },
  otpBoxActive: { borderColor: GOLD, borderWidth: 1.8, backgroundColor: '#FFFAEC' },
  otpBoxFilled: { borderColor: GOLD_LINE },
  verifyingText: {
    fontSize: 12.5,
    fontWeight: '800',
    textAlign: 'center',
    paddingVertical: 10,
    color: GREEN,
  },
  resendRow: { alignItems: 'center' },
  resendBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 12,
  },
  resendText: { fontSize: 12.5, fontWeight: '800', color: GOLD_DEEP },

  // Trust strip
  channelRow: { flexDirection: 'row', gap: 8, marginTop: 4 },
  channelChip: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.12)',
  },
  channelChipActive: { borderColor: '#B8860B', backgroundColor: 'rgba(184,134,11,0.10)' },
  channelChipText: { fontSize: 12, fontWeight: '700', opacity: 0.6 },
  channelChipTextActive: { opacity: 1 },
  emailWrap: { marginTop: 10 },
  noSmsCard: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: 'rgba(0,0,0,0.08)',
    backgroundColor: 'rgba(0,0,0,0.02)',
  },
  noSmsTitle: { fontSize: 12, fontWeight: '800' },
  noSmsBody: { fontSize: 11, lineHeight: 16, marginTop: 4, opacity: 0.75 },
  trustStrip: {
    alignSelf: 'stretch',
    marginTop: 16,
    backgroundColor: TRUST_BG,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  trustShield: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustCopy: { flexShrink: 1 },
  trustTitle: { fontSize: 13, fontWeight: '800', color: SURFACE_CREAM.textPrimary },
  trustSub: { fontSize: 12, fontWeight: '600', color: SURFACE_CREAM.textSecondary, marginTop: 1 },

  // Footer
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    marginTop: 16,
    flexWrap: 'wrap',
  },
  footerItem: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  footerText: { fontSize: 12, fontWeight: '600', color: '#4A4234' },
  footerDivider: { width: 1, height: 16, backgroundColor: SURFACE_CREAM.borderStrong },
  footerStrong: { fontSize: 13, fontWeight: '800', color: INK },
  footerSwoosh: { marginLeft: 4 },

  bottomWaveWrap: {
    marginTop: 'auto',
    height: 72,
    justifyContent: 'flex-end',
  },
  hiddenBack: {
    position: 'absolute',
    left: 10,
    bottom: 54,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    backgroundColor: 'rgba(255,255,255,0.55)',
    borderWidth: 1,
    borderColor: SURFACE_CREAM.creamBorder,
  },
});
