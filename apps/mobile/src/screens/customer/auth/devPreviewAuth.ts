// Dev-only preview sign-in for the founder's test number. This module is only
// active when __DEV__ is true; production bundles remove the branch entirely.
export const DEV_PREVIEW_PHONE = '+918320070695';
export const DEV_PREVIEW_CODE = '000000';

export const isDevPreviewPhone = (phone: string): boolean =>
  __DEV__ && phone === DEV_PREVIEW_PHONE;

export const shouldSkipDevPreviewSms = (phone: string): boolean =>
  __DEV__ && phone === DEV_PREVIEW_PHONE;
