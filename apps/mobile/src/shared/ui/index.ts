export { AddToCartPill, ADD_PILL_METRICS } from './AddToCartPill';
export type { AddToCartPillProps } from './AddToCartPill';
/**
 * The UI kit's public surface.
 *
 * Import from '@/shared/ui', not from a file inside it. Two reasons, both about
 * the person who inherits this:
 *
 *   1. Moving a component between files becomes a one-line change here, not a
 *      sweep through thirty screens.
 *   2. The list below IS the inventory of what the kit offers. Twenty lines read
 *      instead of opening a 900-line file to find out.
 *
 * PremiumKit and CoreKit still live where they were — they are 900 and 400 lines
 * respectively and splitting them is a mechanical change with no behaviour gain,
 * so it waits until someone actually needs to touch one component in isolation.
 * What matters now is that every screen imports from here, so that split becomes
 * possible without touching a single screen.
 */

// ── Premium kit ─────────────────────────────────────────────────────────────
export {
  PressableScale,
  GlowButton,
  ShimmerBox,
  GlassCard,
  GradientBanner,
  BentoTile,
  FreeDeliveryProgressBar,
  SavingsChip,
  AssuranceStrip,
  StaggerIn,
  PulsingDot,
  SectionHeading,
} from './PremiumKit';
export type { BannerSlide } from './PremiumKit';

// ── Core kit ────────────────────────────────────────────────────────────────
export {
  formatRupees,
  PrimaryButton,
  SecondaryButton,
  PriceText,
  OffBadge,
  StatusChip,
  QuantityStepper,
  ShopRow,
  TrustStrip,
  CircleIconButton,
  ProductImage,
} from './CoreKit';

// ── Product imagery ─────────────────────────────────────────────────────────
// The staged treatment: a blurred copy of the product photo behind the sharp
// one, fading into the card. `ProductImage` above is the plain version for
// small chrome (order lines, cart rows) where the glow would be noise.
export { ProductStage } from './ProductStage';
export type { ProductStageProps } from './ProductStage';
export { ScreenShell } from './ScreenShell';
export type { ScreenShellProps } from './ScreenShell';
export { BottomSheetModal } from './BottomSheetModal';
export type { BottomSheetModalProps } from './BottomSheetModal';
export { ConfirmSheet } from './ConfirmSheet';
export type { ConfirmSheetProps } from './ConfirmSheet';

// ── Motion & Glass primitives ───────────────────────────────────────────────
// Entrance / press animations that are not tied to a visual style. Kept in their
// own file because screens use them without wanting the kit's look and feel.
export { PopInView, BouncePress, LiftPress } from './HomeMotion';

// ── Material depth ──────────────────────────────────────────────────────────
// Glass and soft-UI surfaces, shared so the whole app has one definition of
// each material (see Morphism.tsx for why the blur is web-only).
export {
  GlassPanel,
  SoftPanel,
  GLASS_PALETTE,
  SOFT_SHADOW,
  glassBlurStyle,
  glassPathBlurStyle,
} from './Morphism';
export type { GlassPanelProps, SoftPanelProps, GlassTone } from './Morphism';
export { SectionReveal } from './SectionReveal';
export {
  webGlassStyle,
  elevatedCardSurface,
  frostedChromeStyle,
  FrostedSurface,
  SubtleEntrance,
  usePressSpring,
} from './GlassEffects';

// ── Screen states ───────────────────────────────────────────────────────────
// One failure screen for the dark app surfaces. Seven screens had drawn this by
// hand; see the file for what differed and why the majority shape won.
export { ScreenErrorState } from './ScreenState';
export type { ScreenErrorStateProps } from './ScreenState';
export { ScreenSkeleton } from './ScreenSkeleton';
export type { ScreenSkeletonProps } from './ScreenSkeleton';
export { ScreenEmptyState } from './ScreenState';
export type { ScreenEmptyStateProps } from './ScreenState';
export { InlineEmptyCard } from './ScreenState';
export type { InlineEmptyCardProps } from './ScreenState';
export { PartnerComplianceFooter } from './PartnerComplianceFooter';
export type { PartnerComplianceFooterProps } from './PartnerComplianceFooter';
