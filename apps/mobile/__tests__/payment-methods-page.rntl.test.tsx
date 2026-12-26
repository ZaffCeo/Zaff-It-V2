import { fireEvent, render, userEvent } from '@testing-library/react-native';
import React from 'react';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { en } from '@/i18n/locales/en';
import { PaymentMethodsPage } from '@/screens/customer/cart/PaymentMethodsPage';

const SAFE_METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 44, left: 0, right: 0, bottom: 34 },
};

async function renderPage(overrides: Partial<React.ComponentProps<typeof PaymentMethodsPage>> = {}) {
  const onClose = jest.fn();
  const onChoose = jest.fn();
  const view = await render(
    <SafeAreaProvider initialMetrics={SAFE_METRICS}>
      <PaymentMethodsPage
        visible
        amountLabel="₹357"
        selectedMethod="razorpay"
        codEnabled
        t={en}
        onClose={onClose}
        onChoose={onChoose}
        {...overrides}
      />
    </SafeAreaProvider>,
  );
  return { view, onClose, onChoose };
}

describe('PaymentMethodsPage', () => {
  it('submits UPI instant flow by default instead of hardcoding card', async () => {
    const { view, onChoose } = await renderPage();

    await userEvent.press(view.getByTestId('payment-pay-cta'));

    expect(onChoose).toHaveBeenCalledTimes(1);
    expect(onChoose).toHaveBeenCalledWith({
      method: 'razorpay',
      rail: 'upi_intent',
      app: 'googlepay',
    });
  });

  it('syncs with COD selection and dispatches COD when COD is chosen', async () => {
    const { view, onChoose } = await renderPage({ selectedMethod: 'cod', codEnabled: true });

    expect(view.getByText(en.payPlaceCodCta)).toBeOnTheScreen();
    await userEvent.press(view.getByTestId('payment-pay-cta'));

    expect(onChoose).toHaveBeenCalledWith({ method: 'cod' });
  });

  it('switches to Cash on Delivery from the radio card on tap', async () => {
    const { view, onChoose } = await renderPage({ selectedMethod: 'razorpay', codEnabled: true });

    await userEvent.press(view.getByText(en.paySheetCod));
    await userEvent.press(view.getByTestId('payment-pay-cta'));

    expect(onChoose).toHaveBeenCalledWith({ method: 'cod' });
  });

  it('switches primary CTA to NetBanking or Card rail when selected', async () => {
    const { view, onChoose } = await renderPage();

    await userEvent.press(view.getByText(en.payMoreWays));
    await userEvent.press(view.getByText(en.payNetBanking));
    await userEvent.press(view.getByTestId('payment-pay-cta'));

    expect(onChoose).toHaveBeenCalledWith({
      method: 'razorpay',
      rail: 'netbanking',
    });
  });

  it('opens inline @upi input directly inside the UPI card and validates VPA', async () => {
    const { view, onChoose } = await renderPage();

    await userEvent.press(view.getByText('UPI ID'));
    const input = view.getByPlaceholderText(en.paySheetVpaPlaceholder);
    fireEvent.changeText(input, 'bad-vpa');
    await userEvent.press(view.getByTestId('payment-pay-cta'));

    expect(onChoose).not.toHaveBeenCalled();
    expect(view.getByText(en.paySheetVpaBad)).toBeOnTheScreen();

    fireEvent.changeText(input, 'ramesh@okaxis');
    await userEvent.press(view.getByTestId('payment-pay-cta'));

    expect(onChoose).toHaveBeenCalledWith({
      method: 'razorpay',
      rail: 'upi_collect',
      vpa: 'ramesh@okaxis',
    });
  });

  it('displays coin recalculation banner while updatingTotal is true', async () => {
    const { view } = await renderPage({ updatingTotal: true });

    expect(view.getByText(en.payUpdatingTotal)).toBeOnTheScreen();
  });
});
