### B2. ~~`get_price_drops(limit)` does not exist~~ — **done 2026-11-26**

B3 status: policy 182 now requires a delivered order the writer owns that contains
the reviewed store_product; `get_product_rating_summary` and `get_product_reviews`
read it (product-level, first name only), and the PDP draws the block at 4.3/4
reviews or the honest zero. Still open: the customer-facing "rate this line"
screen on a delivered order, which is why production still shows zeros.
