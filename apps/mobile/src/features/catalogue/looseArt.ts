/**
 * The loose catalogue photographs, keyed by `looseArtIndex.ts`'s `labelKey`.
 *
 * Split from the matcher so the `node:test` suite can pin the matching rules
 * without a Metro transform — `require` of a `.webp` does not exist under plain
 * Node. Same arrangement as `packArt.ts` / `freshArt.ts`.
 *
 * ## Provenance
 *
 * These are the founder's own studio shots (Drive: "ZAFF-IT-Loose-Products-Catalog",
 * 2026-12-10), not generated art and not scraped. 40 SKUs were photographed on
 * `#F8F6F1`; 37 are bundled here at 400×400 WebP q86 — 588 KB for the lot, which
 * is why they can all ship inside the binary. Onion, potato and tomato were left
 * out because `freshArt.ts` already carries plates for them.
 *
 * A missing key returns `null` and the card falls through to `freshImageFor`, then
 * to the emoji — never a blank tile and never a borrowed picture.
 */
import type { ImageSourcePropType } from 'react-native';
import { looseMatch } from './looseArtIndex';

/** The Metro module id a `require` yields for a bundled asset. */
export type LooseImageSource = Extract<ImageSourcePropType, number>;

const SOURCES: Record<string, LooseImageSource> = {
  looseChilliLemon: require('../../../assets/loose/04-green-chilli-lemon-combo.webp'),
  looseGingerGarlic: require('../../../assets/loose/05-ginger-garlic-combo.webp'),
  looseCorianderMint: require('../../../assets/loose/06-coriander-mint-dhaniya-pudina.webp'),
  looseClusterBeans: require('../../../assets/loose/07-cluster-beans-gawar-phali.webp'),
  looseTinda: require('../../../assets/loose/08-round-gourd-tinda.webp'),
  looseWheatAtta: require('../../../assets/loose/09-chakki-wheat-atta.webp'),
  looseBajraAtta: require('../../../assets/loose/10-rajasthani-bajra-atta.webp'),
  looseBesan: require('../../../assets/loose/11-pure-chana-besan.webp'),
  loosePoha: require('../../../assets/loose/12-poha-flattened-rice.webp'),
  looseMoongDhuli: require('../../../assets/loose/13-moong-dal-dhuli.webp'),
  looseMoongChilka: require('../../../assets/loose/14-moong-dal-chilka.webp'),
  looseMoth: require('../../../assets/loose/15-rajasthani-sabut-moth.webp'),
  looseChanaDal: require('../../../assets/loose/16-chana-dal.webp'),
  looseBasmati: require('../../../assets/loose/17-aged-basmati-rice-loose.webp'),
  looseParmal: require('../../../assets/loose/18-parmal-kolam-daily-rice.webp'),
  looseSugar: require('../../../assets/loose/19-crystal-sugar-cheeni.webp'),
  looseGud: require('../../../assets/loose/20-desi-gud-jaggery.webp'),
  looseJeera: require('../../../assets/loose/21-jeera-cumin-seeds.webp'),
  looseSaunf: require('../../../assets/loose/22-saunf-fennel-seeds.webp'),
  looseMathania: require('../../../assets/loose/23-mathania-sabut-lal-mirch.webp'),
  looseKasuriMethi: require('../../../assets/loose/24-nagauri-kasuri-methi.webp'),
  looseRai: require('../../../assets/loose/25-rai-mustard-seeds.webp'),
  loosePepperClove: require('../../../assets/loose/26-kali-mirch-laung.webp'),
  loosePeanuts: require('../../../assets/loose/27-mungfali-dana-peanuts.webp'),
  looseMakhana: require('../../../assets/loose/28-phool-makhana.webp'),
  looseKishmishBadam: require('../../../assets/loose/29-kishmish-badam-mix.webp'),
  looseKaju: require('../../../assets/loose/30-kaju-tukda-cashews.webp'),
  looseTil: require('../../../assets/loose/31-safed-til-sesame.webp'),
  looseSabudana: require('../../../assets/loose/32-sabudana-tapioca-pearls.webp'),
  looseMangodi: require('../../../assets/loose/33-rajasthani-moong-mangodi.webp'),
  loosePapad: require('../../../assets/loose/34-handmade-moong-urad-papad.webp'),
  looseBhujia: require('../../../assets/loose/35-bikaneri-bhujia-loose.webp'),
  looseBoondi: require('../../../assets/loose/36-raita-boondi-loose.webp'),
  loosePaneer: require('../../../assets/loose/37-fresh-malai-paneer.webp'),
  looseGhee: require('../../../assets/loose/38-desi-cow-ghee.webp'),
  looseKapoor: require('../../../assets/loose/39-kapoor-rui-batti-pooja.webp'),
  looseSendhaNamak: require('../../../assets/loose/40-sendha-namak-rock-salt.webp'),
};

/** The bundled loose photograph for a product name, or `null` when there is none. */
export function looseArtFor(name: string): LooseImageSource | null {
  const match = looseMatch(name);
  if (!match) return null;
  return SOURCES[match.labelKey] ?? null;
}
