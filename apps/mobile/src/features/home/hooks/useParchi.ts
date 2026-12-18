/**
 * Parchi — the "paste / photograph / speak your shopping list" flow.
 *
 * This was ~200 lines of state and async logic sitting in the middle of
 * `CustomerHomeScreen`, interleaved with catalogue loading and cart rendering.
 * It is a feature in its own right: it owns seven pieces of state, calls two
 * backends (an OCR edge function and a synonym-aware search RPC), and has a
 * demo path that matches against the already-loaded catalogue.
 *
 * Extracted verbatim in behaviour. Extraction matters here because the flow
 * was untestable: every branch — empty list, nothing matched, every match from
 * a second store, a denied microphone — could only be exercised by driving a
 * browser.
 *
 * Dependencies are injected (`products`, `addToCart`, `toast`) rather than read
 * from the store inside the hook, so the logic stays pure with respect to app
 * state and a test can drive it without a renderer.
 *
 * Two behaviours below are deliberate and were previously only implied by
 * comments in the screen:
 *
 *  - **One store per cart.** The cart enforces a single store. If a pasted list
 *    matches items in two stores, only the first store's items are added and
 *    the rest are reported honestly in the toast, rather than silently dropping
 *    them or forcing a store switch the customer never agreed to.
 *  - **The microphone lock is a ref.** Two taps in one frame both saw the old
 *    `false` from a render-captured value and started two recognisers, leaving
 *    the mic hot and text arriving twice. The ref is read at call time.
 */
import React from 'react';
import * as ImagePicker from 'expo-image-picker';
import { isSupabaseConfigured, supabase } from '@/core/api/supabase';
import type { CatalogueProduct } from '@zaff-it/shared/types';
import type { CartItem } from '@/store/useAppStore';
import type { TranslationDictionary } from '@/i18n';
import type { ParchiMatch, ParchiRow, SpeechRecognitionLike } from '@/features/home/homeData';
import { splitParchiTokens, PARCHI_MAX_ITEMS } from '@/features/home/parchiTokens';

/** One pasted line, resolved to a catalogue row (or left unmatched). */
export type { ParchiMatch, ParchiRow };

export { splitParchiTokens, PARCHI_MAX_ITEMS };
/** Per-line quantity ceiling. */
export const PARCHI_MAX_QTY = 20;

export interface UseParchiOptions {
  t: TranslationDictionary;
  /** Catalogue already on screen — used for the demo-mode matcher. */
  products: CatalogueProduct[];
  addToCart: (item: Omit<CartItem, 'quantity'>) => void;
  /** Transient confirmation shown at the top of the home screen. */
  toast: (message: string) => void;
}

export interface UseParchiResult {
  open: boolean;
  setOpen: (open: boolean) => void;
  close: () => void;
  text: string;
  setText: (text: string) => void;
  tab: 'text' | 'photo';
  setTab: (tab: 'text' | 'photo') => void;
  note: string | null;
  setNote: (note: string | null) => void;
  parsing: boolean;
  matches: ParchiMatch[];
  ocrBusy: boolean;
  voiceListening: boolean;
  /** Camera or gallery → OCR → resolve into `text`. */
  pickAndOcr: (useCamera: boolean) => Promise<void>;
  /** Split the list, resolve every line through `search_products`. */
  parse: (overrideText?: string) => Promise<void>;
  bumpQty: (index: number, delta: number) => void;
  /** Add the matched lines to the cart, honouring the single-store rule. */
  addMatchesToCart: () => void;
  /** Start speech recognition, feeding text into `onText`. */
  startVoice: (onText: (text: string) => void, onFail?: (message: string) => void) => void;
}

export function useParchi({ t, products, addToCart, toast }: UseParchiOptions): UseParchiResult {
  const [open, setOpen] = React.useState(false);
  const [text, setText] = React.useState('');
  const [parsing, setParsing] = React.useState(false);
  const [matches, setMatches] = React.useState<ParchiMatch[]>([]);
  const [note, setNote] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<'text' | 'photo'>('text');
  const [ocrBusy, setOcrBusy] = React.useState(false);

  const close = () => {
    setOpen(false);
    setNote(null);
  };

  // ── Voice ────────────────────────────────────────────────────────────────
  // `voiceActiveRef` is the lock, not `voiceListening`: state is captured by the
  // closure at render time, so two taps in one tick both saw `false`.
  const [voiceListening, setVoiceListening] = React.useState(false);
  const voiceActiveRef = React.useRef(false);
  const releaseVoice = () => {
    voiceActiveRef.current = false;
    setVoiceListening(false);
  };
  const startVoice = (onText: (value: string) => void, onFail?: (message: string) => void) => {
    const W = globalThis as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    };
    const SR = W.SpeechRecognition ?? W.webkitSpeechRecognition;
    if (!SR) {
      onFail?.('Voice typing is not available in this browser — try Chrome.');
      return;
    }
    if (voiceActiveRef.current) return;
    const rec = new SR();
    rec.lang = 'hi-IN';
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onstart = () => setVoiceListening(true);
    rec.onend = releaseVoice;
    rec.onerror = () => {
      releaseVoice();
      onFail?.('The voice could not be heard — try speaking again.');
    };
    rec.onresult = (event) => {
      const heard = String(event.results?.[0]?.[0]?.transcript ?? '').trim();
      if (heard) onText(heard);
    };
    // Take the lock before starting: `start()` throws synchronously when the mic
    // is blocked, and an uncaught throw would leave the lock held for the session.
    voiceActiveRef.current = true;
    try {
      rec.start();
    } catch {
      releaseVoice();
      onFail?.('Microphone permission was blocked — allow it and try again.');
    }
  };

  // ── OCR ──────────────────────────────────────────────────────────────────
  const pickAndOcr = async (useCamera: boolean) => {
    if (ocrBusy) return;
    try {
      const res = useCamera
        ? await ImagePicker.launchCameraAsync({ quality: 0.6, base64: true, exif: false })
        : await ImagePicker.launchImageLibraryAsync({
            quality: 0.6,
            base64: true,
            exif: false,
            mediaTypes: ['images'],
          });
      if (res.canceled) return;
      const b64 = res.assets?.[0]?.base64 ?? null;
      if (!b64) {
        setNote(t.homeErrImageRead);
        return;
      }
      setOcrBusy(true);
      setNote(null);
      const { data, error } = await supabase.functions.invoke('parchi-ocr', {
        body: { image_base64: b64, mime: 'image/jpeg' },
      });
      if (error) {
        setNote(`OCR failed: ${error.message ?? 'unknown error'}`);
        return;
      }
      const items = ((data as { items?: Array<{ name: string; qty: number }> })?.items ??
        []) as Array<{
        name: string;
        qty: number;
      }>;
      if (items.length === 0) {
        setNote(t.homeErrNoItemsOcr);
        return;
      }
      const asText = items
        .map((item) => (item.qty > 1 ? `${item.name} ${item.qty}` : item.name))
        .join('\n');
      setText(asText);
      setTab('text');
      setNote(`OCR done — ${items.length} items found. Check the list and add them to the cart.`);
      await parse(asText);
    } catch (e) {
      setNote(`OCR error: ${String(e).slice(0, 120)}`);
    } finally {
      setOcrBusy(false);
    }
  };

  // ── Matching ─────────────────────────────────────────────────────────────
  const parse = async (overrideText?: string) => {
    const tokens = splitParchiTokens(overrideText ?? text);
    if (tokens.length === 0) {
      setNote(t.homeErrPasteFirst);
      return;
    }
    setParsing(true);
    setNote(null);
    try {
      const resolved: ParchiMatch[] = [];
      /* One failed lookup is not "not in the catalogue". Before this, an RPC
       * error left `row: null`, and the note below told the customer their item
       * does not exist — when in fact we never got an answer. */
      let lookupFailed = false;
      if (isSupabaseConfigured()) {
        for (const token of tokens) {
          const { data, error } = await supabase.rpc('search_products', {
            p_query: token,
            p_store_id: null,
            p_category_id: null,
            p_limit: 1,
          });
          if (error) lookupFailed = true;
          resolved.push({
            query: token,
            row: (data?.[0] as ParchiRow | undefined) ?? null,
            qty: 1,
          });
        }
      } else {
        // Demo mode: match against the catalogue already on screen.
        for (const token of tokens) {
          const hit = products.find((product) =>
            product.name.toLowerCase().includes(token.toLowerCase()),
          );
          resolved.push({ query: token, row: hit ?? null, qty: 1 });
        }
      }
      setMatches(resolved);
      if (lookupFailed) {
        setNote(t.homeErrCatalogueUnreachable);
      } else if (resolved.every((match) => match.row === null)) {
        setNote(t.homeErrNotInCatalogue);
      }
    } finally {
      setParsing(false);
    }
  };

  const bumpQty = (index: number, delta: number) => {
    setMatches((prev) =>
      prev.map((match, i) =>
        i === index
          ? { ...match, qty: Math.max(0, Math.min(PARCHI_MAX_QTY, match.qty + delta)) }
          : match,
      ),
    );
  };

  // ── Add to cart ──────────────────────────────────────────────────────────
  const addMatchesToCart = () => {
    /* The predicate narrows `row` to non-nullable, so the body below reads `row`
     * directly. It used to be `usable[0].row!` and seven more `row!`s: the filter
     * already guaranteed non-null, and the assertion only silenced the compiler
     * instead of telling it the truth. */
    type ResolvedMatch = ParchiMatch & { row: ParchiRow };
    const usable = matches.filter(
      (match): match is ResolvedMatch => match.row !== null && match.qty > 0,
    );
    if (usable.length === 0) {
      setNote(t.homeErrMatchFirst);
      return;
    }

    // Cart is single-store: only add items from the first matched store so the
    // basket stays valid; anything else is reported honestly.
    const primaryStoreId = usable[0].row.store_id;
    let added = 0;
    let skippedOtherStore = 0;
    for (const match of usable) {
      const { row } = match;
      if (row.store_id !== primaryStoreId) {
        skippedOtherStore += 1;
        continue;
      }
      for (let i = 0; i < match.qty; i += 1) {
        addToCart({
          productId: row.product_id,
          storeId: row.store_id,
          storeName: row.store_name,
          name: row.name,
          unitLabel: row.unit_label,
          unitPricePaise: row.selling_price_paise,
          mrpPaise: row.mrp_paise,
        });
      }
      added += match.qty;
    }
    close();
    setText('');
    setMatches([]);
    const extra =
      skippedOtherStore > 0
        ? ` (${skippedOtherStore} items from another store were skipped — one store per cart)`
        : '';
    toast(`${added} items added from your list${extra}`);
  };

  return {
    open,
    setOpen,
    close,
    text,
    setText,
    tab,
    setTab,
    note,
    setNote,
    parsing,
    matches,
    ocrBusy,
    voiceListening,
    pickAndOcr,
    parse,
    bumpQty,
    addMatchesToCart,
    startVoice,
  };
}
