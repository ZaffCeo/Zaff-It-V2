/**
 * Prominent pre-permission disclosure helper required by Google Play User Data Policy.
 *
 * Shows a localized plain-language disclosure explaining WHY location, camera, or
 * library access is requested BEFORE firing the native OS permission dialog. Once a
 * user confirms a given purpose (or once OS permission is already granted), it does
 * not re-nag repeatedly.
 */
import { Alert, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getPolicyCopy } from '@/i18n/policyCopy';
import type { AppLanguage } from '@/i18n/types';

export type PermissionPurpose = 'location_customer' | 'location_rider' | 'camera' | 'library';

const ACK_PREFIX = 'zaffit_perm_ack_v1:';
const sessionAck = new Set<PermissionPurpose>();

function copyForPurpose(
  purpose: PermissionPurpose,
  language: AppLanguage,
): { title: string; body: string; continueLabel: string; laterLabel: string } {
  const c = getPolicyCopy(language);
  switch (purpose) {
    case 'location_rider':
      return {
        title: c.permLocationRiderTitle,
        body: c.permLocationRiderBody,
        continueLabel: c.permContinueBtn,
        laterLabel: c.permNotNowBtn,
      };
    case 'camera':
      return {
        title: c.permCameraTitle,
        body: c.permCameraBody,
        continueLabel: c.permContinueBtn,
        laterLabel: c.permNotNowBtn,
      };
    case 'library':
      return {
        title: c.permLibraryTitle,
        body: c.permLibraryBody,
        continueLabel: c.permContinueBtn,
        laterLabel: c.permNotNowBtn,
      };
    case 'location_customer':
    default:
      return {
        title: c.permLocationCustomerTitle,
        body: c.permLocationCustomerBody,
        continueLabel: c.permContinueBtn,
        laterLabel: c.permNotNowBtn,
      };
  }
}

/**
 * Ask the user with a prominent explanation before requesting OS permission.
 * Returns true if the user tapped Continue (or already acknowledged), false on decline.
 */
export async function confirmPermissionDisclosure(
  purpose: PermissionPurpose,
  language: AppLanguage,
): Promise<boolean> {
  // Browsers show their own inline prompt synchronously on click; blocking with
  // Alert.alert breaks web async gesture activation or window behavior.
  if (Platform.OS === 'web') return true;
  if (sessionAck.has(purpose)) return true;

  try {
    const stored = await AsyncStorage.getItem(`${ACK_PREFIX}${purpose}`);
    if (stored === '1') {
      sessionAck.add(purpose);
      return true;
    }
  } catch {
    // Non-blocking storage fallback
  }

  const msg = copyForPurpose(purpose, language);
  return new Promise<boolean>((resolve) => {
    Alert.alert(
      msg.title,
      msg.body,
      [
        {
          text: msg.laterLabel,
          style: 'cancel',
          onPress: () => resolve(false),
        },
        {
          text: msg.continueLabel,
          onPress: () => {
            sessionAck.add(purpose);
            void AsyncStorage.setItem(`${ACK_PREFIX}${purpose}`, '1').catch(() => null);
            resolve(true);
          },
        },
      ],
      { cancelable: true, onDismiss: () => resolve(false) },
    );
  });
}
