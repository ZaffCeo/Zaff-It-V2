import React from 'react';
import { BackToTopButton } from '@/features/home/components/BackToTopButton';
import { HomeToast } from '@/features/home/components/HomeToast';
import { CartPreviewSheet } from './CartPreviewSheet';

export interface HomeOverlaysProps {
  showBackToTop: boolean;
  backToTopLabel: string;
  backToTopBottomOffset: number;
  onScrollToTop: () => void;
  toastMessage: string | null;
  cartPreview: React.ComponentProps<typeof CartPreviewSheet>;
}

/**
 * Floating overlays on the customer home screen: back-to-top button,
 * action toast, and cart preview bottom sheet.
 */
export const HomeOverlays: React.FC<HomeOverlaysProps> = ({
  showBackToTop,
  backToTopLabel,
  backToTopBottomOffset,
  onScrollToTop,
  toastMessage,
  cartPreview,
}) => (
  <>
    {/*
      The way back up. Above the dock, below the sheets: the sheets are modal and
      take the whole screen when open, so a control that floated over them would be
      a button on top of a dialog.
    */}
    <BackToTopButton
      visible={showBackToTop}
      label={backToTopLabel}
      bottomOffset={backToTopBottomOffset}
      onPress={onScrollToTop}
    />

    {/* Home toast — real action feedback */}
    <HomeToast message={toastMessage} />

    {/*
      Cart preview — a fast look, not the cart.

      Tapping the compact pill used to jump straight to the CartTab, which is a
      full page navigation for what is usually a glance ("what did I add? what
      is it costing me?"). This sheet answers those two questions in place and
      leaves the real cart one tap away at the bottom.
    */}
    <CartPreviewSheet {...cartPreview} />
  </>
);
