/**
 * Seller variant root — the entire navigation tree for the seller app.
 *
 * Metro resolves the specifier `variant-root` here when `APP_VARIANT=seller`
 * (see metro.config.js). Nothing else in the repo imports this file by path, so
 * this one line is the whole decision of what ships in a seller build.
 *
 * Keep it a re-export of `SellerApp`: the boundary that matters is the module
 * graph, not the file layout, and moving the navigator body here later needs no
 * call-site change.
 */
export { default } from '@/navigation/SellerApp';
