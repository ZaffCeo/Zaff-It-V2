### B2. ~~`get_price_drops(limit)` does not exist~~ — **done 2026-11-26**

B3 status: policy 182 now requires a delivered order the writer owns that contains
the reviewed store_product; `get_product_rating_summary` and `get_product_reviews`
read it (product-level, first name only), and the PDP draws the block at 4.3/4
reviews or the honest zero. Still open: the customer-facing "rate this line"
screen on a delivered order, which is why production still shows zeros.

## Cart and checkout — a bug found while checking (2026-11-26)

The pay control was **under the floating tab dock**. On a 390×844 export the
`checkout-infinity-slider` measured `top: 770, height: 62` in an 844-high viewport —
the dock covers that strip, so the last action before money leaves was dim,
half-visible and impossible to start. Measured after the fix: `top: 636`.

Two more things came with it:

- the footer now reports its own height (`onHeight`) and the list pads for it, so
  the last payment card is never hidden behind the footer;
- a dimmed slider with nothing next to it reads as "the button is broken", so the
  footer says why: _Choose a delivery address to pay_ / _Checking prices before
  you pay_.

Checked and found healthy: `create_checkout_quote` exists in production (SECURITY
DEFINER), `checkout-create-order` is ACTIVE (v30), the address selector does reach
`AddressBook`, COD toggles, the promo field accepts input, and no console or HTTP
error fires anywhere in the flow.
