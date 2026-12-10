import { useCallback, useEffect, useRef, useState } from 'react';
import {
  generateZiseIdempotencyKey,
  getZiseOcrStatus,
  uploadToZise,
  ZiseClientError,
  type ZiseConfirmResponse,
  type ZiseNamespace,
  type ZiseOcrResultItem,
  type ZiseOcrStatus,
} from '@/services/ziseClient';

export type ZiseUploadPhase =
  | 'idle'
  | 'optimizing'
  | 'uploading'
  | 'polling_ocr'
  | 'completed'
  | 'error';

export interface StartZiseUploadParams {
  uri: string;
  namespace: ZiseNamespace;
  fileName?: string;
  mimeType?: string;
  entityId?: string;
  /** Enable OCR polling (defaults to true for `medical-private`) */
  enableOcrPolling?: boolean;
}

export interface UseZiseUploadOptions {
  /** Max automatic retries on flaky 4G network / 5xx errors (default: 3) */
  maxRetries?: number;
  /** OCR polling interval in ms (default: 2500) */
  ocrPollIntervalMs?: number;
  /** Max OCR polling attempts before timing out gracefully (default: 24 ~= 60s) */
  maxOcrPollAttempts?: number;
}

export interface UseZiseUploadState {
  phase: ZiseUploadPhase;
  progress: number;
  assetId: string | null;
  publicUrls: ZiseConfirmResponse['publicUrls'] | null;
  ocrStatus: ZiseOcrStatus | null;
  ocrText: string | null;
  ocrItems: ZiseOcrResultItem[];
  error: string | null;
  isUploading: boolean;
  isPollingOcr: boolean;
  retryCount: number;
  upload: (params: StartZiseUploadParams) => Promise<ZiseConfirmResponse | null>;
  retry: () => Promise<ZiseConfirmResponse | null>;
  cancel: () => void;
  reset: () => void;
}

function sleepWithAbort(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new ZiseClientError('Cancelled', { code: 'ABORTED', retryable: false }));
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ZiseClientError('Cancelled', { code: 'ABORTED', retryable: false }));
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

function isTerminalOcrStatus(status: ZiseOcrStatus): boolean {
  return status === 'needs_review' || status === 'verified' || status === 'failed';
}

/**
 * Non-blocking React hook for ZISE uploads:
 * - Tracks upload progress (0-100)
 * - Automatically retries on flaky 4G networks with exponential backoff + jitter
 * - Preserves `idempotency_key` across retries to prevent duplicate Tigris/DB assets
 * - Polls Zaff Meds / Parchi-scan OCR status (`processing` -> `needs_review` / `verified`)
 */
export function useZiseUpload(
  options: UseZiseUploadOptions = {},
): UseZiseUploadState {
  const maxRetries = options.maxRetries ?? 3;
  const ocrPollIntervalMs = options.ocrPollIntervalMs ?? 2_500;
  const maxOcrPollAttempts = options.maxOcrPollAttempts ?? 24;

  const [phase, setPhase] = useState<ZiseUploadPhase>('idle');
  const [progress, setProgress] = useState<number>(0);
  const [assetId, setAssetId] = useState<string | null>(null);
  const [publicUrls, setPublicUrls] = useState<ZiseConfirmResponse['publicUrls'] | null>(null);
  const [ocrStatus, setOcrStatus] = useState<ZiseOcrStatus | null>(null);
  const [ocrText, setOcrText] = useState<string | null>(null);
  const [ocrItems, setOcrItems] = useState<ZiseOcrResultItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState<number>(0);

  const abortControllerRef = useRef<AbortController | null>(null);
  const lastParamsRef = useRef<(StartZiseUploadParams & { idempotencyKey: string }) | null>(null);
  const isMountedRef = useRef<boolean>(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      abortControllerRef.current?.abort();
    };
  }, []);

  const cancel = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    if (isMountedRef.current) {
      setPhase('idle');
      setProgress(0);
    }
  }, []);

  const reset = useCallback(() => {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    lastParamsRef.current = null;
    if (isMountedRef.current) {
      setPhase('idle');
      setProgress(0);
      setAssetId(null);
      setPublicUrls(null);
      setOcrStatus(null);
      setOcrText(null);
      setOcrItems([]);
      setError(null);
      setRetryCount(0);
    }
  }, []);

  const pollOcrLoop = useCallback(
    async (targetAssetId: string, signal: AbortSignal): Promise<void> => {
      if (!isMountedRef.current) return;
      setPhase('polling_ocr');
      setOcrStatus('processing');

      for (let attempt = 0; attempt < maxOcrPollAttempts; attempt += 1) {
        if (signal.aborted || !isMountedRef.current) return;

        try {
          const statusRes = await getZiseOcrStatus(targetAssetId, signal);
          if (!isMountedRef.current || signal.aborted) return;

          setOcrStatus(statusRes.ocrStatus);
          if (statusRes.extractedText !== undefined) {
            setOcrText(statusRes.extractedText);
          }
          if (statusRes.items) {
            setOcrItems(statusRes.items);
          }

          if (isTerminalOcrStatus(statusRes.ocrStatus)) {
            if (statusRes.ocrStatus === 'failed') {
              setError(statusRes.errorMessage ?? 'OCR extraction failed. Please retake photo.');
              setPhase('error');
            } else {
              setPhase('completed');
            }
            return;
          }
        } catch (err) {
          if (signal.aborted || !isMountedRef.current) return;
          const retryable = err instanceof ZiseClientError ? err.retryable : true;
          if (!retryable) {
            setError(err instanceof Error ? err.message : 'OCR status check failed.');
            setPhase('error');
            return;
          }
          // Transient 4G hiccup during polling — continue to next poll tick
        }

        await sleepWithAbort(ocrPollIntervalMs, signal);
      }

      if (isMountedRef.current && !signal.aborted) {
        setOcrStatus('needs_review');
        setPhase('completed');
      }
    },
    [maxOcrPollAttempts, ocrPollIntervalMs],
  );

  const executeUpload = useCallback(
    async (
      params: StartZiseUploadParams & { idempotencyKey: string },
    ): Promise<ZiseConfirmResponse | null> => {
      abortControllerRef.current?.abort();
      const controller = new AbortController();
      abortControllerRef.current = controller;

      if (isMountedRef.current) {
        setPhase('optimizing');
        setProgress(0);
        setError(null);
        setOcrStatus(null);
        setOcrText(null);
        setOcrItems([]);
      }

      let lastErr: unknown = null;

      for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
        if (controller.signal.aborted || !isMountedRef.current) return null;

        try {
          if (attempt > 0 && isMountedRef.current) {
            setRetryCount(attempt);
          }

          const result = await uploadToZise({
            uri: params.uri,
            namespace: params.namespace,
            fileName: params.fileName,
            mimeType: params.mimeType,
            entityId: params.entityId,
            idempotencyKey: params.idempotencyKey,
            signal: controller.signal,
            onProgress: (pct) => {
              if (!isMountedRef.current || controller.signal.aborted) return;
              setPhase(pct < 25 ? 'optimizing' : 'uploading');
              setProgress(pct);
            },
          });

          if (!isMountedRef.current || controller.signal.aborted) return null;

          setAssetId(result.assetId);
          setPublicUrls(result.publicUrls ?? null);

          const shouldPollOcr =
            params.enableOcrPolling ?? params.namespace === 'medical-private';

          if (shouldPollOcr) {
            // Non-blocking OCR polling; upload is already confirmed
            void pollOcrLoop(result.assetId, controller.signal);
          } else {
            setPhase('completed');
          }

          return result;
        } catch (err) {
          lastErr = err;
          if (controller.signal.aborted || !isMountedRef.current) return null;

          const retryable = err instanceof ZiseClientError ? err.retryable : false;
          if (!retryable || attempt >= maxRetries) {
            break;
          }

          // Exponential backoff with jitter for flaky 4G (800ms, 1600ms, 3200ms...)
          const baseDelay = 800 * Math.pow(2, attempt);
          const jitter = Math.floor(Math.random() * 400);
          await sleepWithAbort(baseDelay + jitter, controller.signal);
        }
      }

      if (isMountedRef.current && !controller.signal.aborted) {
        const message =
          lastErr instanceof Error
            ? lastErr.message
            : 'Upload failed on network. Please retry.';
        setError(message);
        setPhase('error');
      }

      return null;
    },
    [maxRetries, pollOcrLoop],
  );

  const upload = useCallback(
    async (params: StartZiseUploadParams): Promise<ZiseConfirmResponse | null> => {
      const idempotencyKey = generateZiseIdempotencyKey(
        params.namespace,
        params.entityId,
      );
      const enriched = { ...params, idempotencyKey };
      lastParamsRef.current = enriched;
      setRetryCount(0);
      return executeUpload(enriched);
    },
    [executeUpload],
  );

  const retry = useCallback(async (): Promise<ZiseConfirmResponse | null> => {
    if (!lastParamsRef.current) return null;
    return executeUpload(lastParamsRef.current);
  }, [executeUpload]);

  return {
    phase,
    progress,
    assetId,
    publicUrls,
    ocrStatus,
    ocrText,
    ocrItems,
    error,
    isUploading: phase === 'optimizing' || phase === 'uploading',
    isPollingOcr: phase === 'polling_ocr',
    retryCount,
    upload,
    retry,
    cancel,
    reset,
  };
}
