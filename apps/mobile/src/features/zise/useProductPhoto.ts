/**
 * One photo, four steps, and every one of them can fail.
 *
 * The hook exists to make those failures visible instead of collapsing them into
 * a single spinner that never stops. `phase` is the honest name of what is
 * happening; `failure` says what to tell the merchant.
 */
import { useCallback, useRef, useState } from 'react';
import { Platform } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import type { ZiseFailure } from '@zaff-it/shared/zise';
import { useAppStore } from '@/store/useAppStore';
import { confirmPermissionDisclosure } from '@/shared/utils/permissionDisclosure';

import {
  abortUpload,
  confirmUpload,
  initUpload,
  preparePhoto,
  uploadBytes,
  type InitResult,
} from './ziseClient';
import {
  isAcceptedSourceMime,
  merchantMessageFor,
  planPhoto,
  type PhotoPurpose,
  type UploadPlan,
} from './uploadPlan';

export type PhotoPhase = 'idle' | 'preparing' | 'uploading' | 'confirming' | 'done' | 'error';

export interface UploadedPhoto {
  assetId: string;
  url: string | null;
  width: number;
  height: number;
}

export interface UseProductPhoto {
  phase: PhotoPhase;
  /** 0–1, coarse but monotonic. Good enough for a progress bar. */
  progress: number;
  failure: string | null;
  photo: UploadedPhoto | null;
  pickAndUpload: (options: {
    purpose: PhotoPurpose;
    entityType?: string;
    entityId?: string;
    capture?: 'library' | 'camera';
  }) => Promise<UploadedPhoto | null>;
  retry: () => Promise<UploadedPhoto | null>;
  reset: () => void;
}

const PROGRESS: Record<PhotoPhase, number> = {
  idle: 0,
  preparing: 0.15,
  uploading: 0.55,
  confirming: 0.85,
  done: 1,
  error: 0,
};

export function useProductPhoto(): UseProductPhoto {
  const [phase, setPhase] = useState<PhotoPhase>('idle');
  const [failure, setFailure] = useState<string | null>(null);
  const [photo, setPhoto] = useState<UploadedPhoto | null>(null);
  const lastPicked = useRef<{
    uri: string;
    purpose: PhotoPurpose;
    plan: UploadPlan;
    entityType?: string;
    entityId?: string;
  } | null>(null);
  const inFlight = useRef(false);

  const run = useCallback(async (): Promise<UploadedPhoto | null> => {
    if (inFlight.current) return null;
    inFlight.current = true;
    const picked = lastPicked.current;
    setFailure(null);

    let reserved: InitResult | null = null;
    try {
      if (!picked) throw new Error('No photo selected.');

      setPhase('preparing');
      const prepared = await preparePhoto(picked.uri, picked.plan);

      reserved = await initUpload({
        purpose: picked.purpose,
        byteSize: prepared.byteSize,
        sha256: prepared.sha256,
        entityType: picked.entityType,
        entityId: picked.entityId,
      });

      setPhase('uploading');
      await uploadBytes(reserved.upload, prepared.uri);

      setPhase('confirming');
      const confirmed = await confirmUpload(reserved.asset_id);

      const uploaded: UploadedPhoto = {
        assetId: reserved.asset_id,
        url: confirmed.public_url,
        width: prepared.width,
        height: prepared.height,
      };
      setPhoto(uploaded);
      setPhase('done');
      return uploaded;
    } catch (error) {
      // The client throws a tagged object, not an Error — a gateway rejection is
      // data, not an exception, and it carries the contract's own error code.
      const message =
        error && typeof error === 'object' && 'failure' in error
          ? merchantMessageFor((error as { failure: ZiseFailure }).failure)
          : error instanceof Error
            ? error.message
            : 'The upload did not finish.';
      setFailure(message);
      setPhase('error');
      // A reservation that never became an object must not sit in the registry
      // waiting for the sweeper.
      if (reserved) void abortUpload(reserved.asset_id);
      return null;
    } finally {
      inFlight.current = false;
    }
  }, []);

  const pickAndUpload = useCallback<UseProductPhoto['pickAndUpload']>(
    async (options) => {
      setFailure(null);
      setPhase('preparing');

      const useCamera = options.capture === 'camera' && Platform.OS !== 'web';
      const existing = useCamera
        ? await ImagePicker.getCameraPermissionsAsync()
        : await ImagePicker.getMediaLibraryPermissionsAsync();
      let permission = existing;
      if (!existing.granted) {
        const lang = useAppStore.getState().language;
        const ok = await confirmPermissionDisclosure(useCamera ? 'camera' : 'library', lang);
        if (!ok) {
          setPhase(photo ? 'done' : 'idle');
          return null;
        }
        permission = useCamera
          ? await ImagePicker.requestCameraPermissionsAsync()
          : await ImagePicker.requestMediaLibraryPermissionsAsync();
      }
      if (!permission.granted) {
        setFailure(
          useCamera
            ? 'We need camera access for live verification. You can allow it in Settings.'
            : 'We need access to your photos to add one. You can allow it in Settings.',
        );
        setPhase('error');
        return null;
      }

      const result = useCamera
        ? await ImagePicker.launchCameraAsync({
            mediaTypes: ['images'],
            quality: 1,
            exif: false,
            cameraType: ImagePicker.CameraType.front,
          })
        : await ImagePicker.launchImageLibraryAsync({
            mediaTypes: ['images'],
            quality: 1, // quality is applied after resize, in preparePhoto
            exif: false, // we never want the metadata we are about to strip anyway
            allowsMultipleSelection: false,
          });
      if (result.canceled || !result.assets?.[0]) {
        setPhase(photo ? 'done' : 'idle');
        return null;
      }

      const asset = result.assets[0];
      if (!isAcceptedSourceMime(asset.mimeType)) {
        // HEIC and friends are converted later; only a MIME the contract rejects
        // outright is refused here.
      }

      const gate = planPhoto(
        {
          uri: asset.uri,
          width: asset.width,
          height: asset.height,
          byteSize: asset.fileSize ?? null,
          mimeType: asset.mimeType ?? null,
        },
        options.purpose,
      );
      if (!gate.ok) {
        setFailure(gate.message);
        setPhase('error');
        return null;
      }

      lastPicked.current = {
        uri: asset.uri,
        purpose: options.purpose,
        plan: gate.plan,
        entityType: options.entityType,
        entityId: options.entityId,
      };
      return run();
    },
    [photo, run],
  );

  const retry = useCallback(() => run(), [run]);

  const reset = useCallback(() => {
    lastPicked.current = null;
    setPhoto(null);
    setFailure(null);
    setPhase('idle');
  }, []);

  return { phase, progress: PROGRESS[phase], failure, photo, pickAndUpload, retry, reset };
}
