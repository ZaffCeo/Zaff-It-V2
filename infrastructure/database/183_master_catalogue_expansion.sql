-- 183 — master catalogue expansion: 161 grocery SKUs
--
-- ## What this is, and what it deliberately is not
--
-- `products` is the canonical product table: who makes it, what it is, what pack
-- size. It is not a price list and not a stock claim — those live on
-- `store_products` / `inventory`, one row per shop that actually sells the item,
-- and nothing here writes to either. So these rows add products without inventing
-- a price, a seller or an availability.
--
-- `verification_status` stays `unverified`: brand, pack size and unit are known
-- facts, but no merchant has confirmed that a shop stocks the item.
--
-- Images are NULL on purpose. The app resolves a picture from its own bundled art
-- by product name (`catalogueArtFor`) and falls back to an emoji tile; a web photo
-- of a packet nobody verified would be a stronger claim than we can back. When a
-- merchant lists one of these, the seller's own photo wins — that path already
-- exists in `ProductThumb`.
--
-- Provenance: curated Indian kirana + fresh list, 2026-11-26. Open Food Facts
-- India (the source `productLookup.ts` already chains) was tried first for the bulk
-- pull, but its country-filtered search returns mostly European biscuits under
-- these category tags, so it was not used as a bulk source. Recorded, not implied.
--
-- Slugs are prefixed `zafcat-` so this can never collide with a merchant's own
-- slug; SKUs are derived from the slug. Re-runnable: `ON CONFLICT (sku) DO NOTHING`
-- and no existing row is ever updated.

WITH incoming(slug, name, brand, unit_label, gst_bps, is_veg, cat_slug) AS (
  VALUES
  ('zafcat-amul-amul-taaza-toned-milk-1-l', 'Amul Taaza Toned Milk', 'Amul', '1 L', 0, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-gold-full-cream-milk-1-l', 'Amul Gold Full Cream Milk', 'Amul', '1 L', 0, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-sagar-skimmed-milk-500-ml', 'Amul Sagar Skimmed Milk', 'Amul', '500 ml', 0, true, 'dairy-breakfast'),
  ('zafcat-mother-dairy-mother-dairy-toned-milk-1-l', 'Mother Dairy Toned Milk', 'Mother Dairy', '1 L', 0, true, 'dairy-breakfast'),
  ('zafcat-paras-paras-toned-milk-500-ml', 'Paras Toned Milk', 'Paras', '500 ml', 0, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-butter-500-g', 'Amul Butter', 'Amul', '500 g', 500, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-masti-dahi-400-g', 'Amul Masti Dahi', 'Amul', '400 g', 0, true, 'dairy-breakfast'),
  ('zafcat-mother-dairy-mother-dairy-curd-400-g', 'Mother Dairy Curd', 'Mother Dairy', '400 g', 0, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-paneer-200-g', 'Amul Paneer', 'Amul', '200 g', 0, true, 'dairy-breakfast'),
  ('zafcat-mother-dairy-mother-dairy-paneer-200-g', 'Mother Dairy Paneer', 'Mother Dairy', '200 g', 0, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-pure-ghee-500-ml', 'Amul Pure Ghee', 'Amul', '500 ml', 500, true, 'dairy-breakfast'),
  ('zafcat-gowardhan-gowardhan-pure-cow-ghee-500-ml', 'Gowardhan Pure Cow Ghee', 'Gowardhan', '500 ml', 500, true, 'dairy-breakfast'),
  ('zafcat-amul-amul-cheese-slices-200-g', 'Amul Cheese Slices', 'Amul', '200 g', 1200, true, 'dairy-breakfast'),
  ('zafcat-britannia-britannia-brown-bread-400-g', 'Britannia Brown Bread', 'Britannia', '400 g', 500, true, 'dairy-breakfast'),
  ('zafcat-harvest-gold-harvest-gold-white-bread-400-g', 'Harvest Gold White Bread', 'Harvest Gold', '400 g', 500, true, 'dairy-breakfast'),
  ('zafcat-kissan-kissan-mixed-fruit-jam-500-g', 'Kissan Mixed Fruit Jam', 'Kissan', '500 g', 1200, true, 'dairy-breakfast'),
  ('zafcat-dabur-dabur-honey-500-g', 'Dabur Honey', 'Dabur', '500 g', 500, true, 'dairy-breakfast'),
  ('zafcat-cadbury-bournvita-health-drink-500-g', 'Bournvita Health Drink', 'Cadbury', '500 g', 1800, true, 'dairy-breakfast'),
  ('zafcat-horlicks-horlicks-classic-malt-500-g', 'Horlicks Classic Malt', 'Horlicks', '500 g', 1800, true, 'dairy-breakfast'),
  ('zafcat-nestle-nestle-everyday-whitener-400-g', 'Nestle Everyday Whitener', 'Nestle', '400 g', 500, true, 'dairy-breakfast'),
  ('zafcat-aashirvaad-aashirvaad-whole-wheat-atta-5-kg', 'Aashirvaad Whole Wheat Atta', 'Aashirvaad', '5 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-pillsbury-pillsbury-whole-wheat-atta-5-kg', 'Pillsbury Whole Wheat Atta', 'Pillsbury', '5 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-patanjali-patanjali-whole-wheat-atta-5-kg', 'Patanjali Whole Wheat Atta', 'Patanjali', '5 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-mill-chakki-fresh-atta-10-kg', 'Chakki Fresh Atta', 'Local Mill', '10 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-bansi-bansi-sooji-rava-500-g', 'Bansi Sooji Rava', 'Bansi', '500 g', 500, true, 'atta-rice-dal'),
  ('zafcat-rajdhani-rajdhani-maida-1-kg', 'Rajdhani Maida', 'Rajdhani', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-laxmi-laxmi-besan-500-g', 'Laxmi Besan', 'Laxmi', '500 g', 500, true, 'atta-rice-dal'),
  ('zafcat-india-gate-india-gate-basmati-rice-classic-1-kg', 'India Gate Basmati Rice Classic', 'India Gate', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-tibar-tibar-basmati-rice-1-kg', 'Tibar Basmati Rice', 'Tibar', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-daawat-daawat-rozana-gold-basmati-1-kg', 'Daawat Rozana Gold Basmati', 'Daawat', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-local-kolam-rice-1-kg', 'Kolam Rice', 'Local', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-local-sona-masoori-rice-5-kg', 'Sona Masoori Rice', 'Local', '5 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-local-moong-dal-dhuli-1-kg', 'Moong Dal Dhuli', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-moong-dal-chilka-1-kg', 'Moong Dal Chilka', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-masoor-dal-1-kg', 'Masoor Dal', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-urad-dal-dhuli-1-kg', 'Urad Dal Dhuli', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-chana-dal-1-kg', 'Chana Dal', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-arhar-toor-dal-1-kg', 'Arhar Toor Dal', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-kabuli-chana-1-kg', 'Kabuli Chana', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-rajma-chitra-1-kg', 'Rajma Chitra', 'Local', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-uttam-uttam-refined-sugar-1-kg', 'Uttam Refined Sugar', 'Uttam', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-tata-tata-salt-iodised-1-kg', 'Tata Salt Iodised', 'Tata', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-tata-tata-salt-rock-sendha-1-kg', 'Tata Salt Rock Sendha', 'Tata', '1 kg', 0, true, 'atta-rice-dal'),
  ('zafcat-local-poha-thick-1-kg', 'Poha Thick', 'Local', '1 kg', 500, true, 'atta-rice-dal'),
  ('zafcat-fortune-fortune-sunflower-refined-oil-1-l', 'Fortune Sunflower Refined Oil', 'Fortune', '1 L', 500, true, 'oils-masala'),
  ('zafcat-saffola-saffola-gold-oil-1-l', 'Saffola Gold Oil', 'Saffola', '1 L', 500, true, 'oils-masala'),
  ('zafcat-dhara-dhara-mustard-oil-kachi-ghani-1-l', 'Dhara Mustard Oil Kachi Ghani', 'Dhara', '1 L', 500, true, 'oils-masala'),
  ('zafcat-engine-engine-brand-mustard-oil-1-l', 'Engine Brand Mustard Oil', 'Engine', '1 L', 500, true, 'oils-masala'),
  ('zafcat-fortune-fortune-groundnut-oil-1-l', 'Fortune Groundnut Oil', 'Fortune', '1 L', 500, true, 'oils-masala'),
  ('zafcat-patanjali-patanjali-cow-ghee-1-l', 'Patanjali Cow Ghee', 'Patanjali', '1 L', 500, true, 'oils-masala'),
  ('zafcat-everest-everest-turmeric-powder-200-g', 'Everest Turmeric Powder', 'Everest', '200 g', 500, true, 'oils-masala'),
  ('zafcat-mdh-mdh-deggi-mirch-100-g', 'MDH Deggi Mirch', 'MDH', '100 g', 500, true, 'oils-masala'),
  ('zafcat-catch-catch-coriander-powder-100-g', 'Catch Coriander Powder', 'Catch', '100 g', 500, true, 'oils-masala'),
  ('zafcat-everest-everest-cumin-powder-100-g', 'Everest Cumin Powder', 'Everest', '100 g', 500, true, 'oils-masala'),
  ('zafcat-mdh-mdh-garam-masala-100-g', 'MDH Garam Masala', 'MDH', '100 g', 500, true, 'oils-masala'),
  ('zafcat-everest-everest-kitchen-king-100-g', 'Everest Kitchen King', 'Everest', '100 g', 500, true, 'oils-masala'),
  ('zafcat-catch-catch-black-pepper-powder-50-g', 'Catch Black Pepper Powder', 'Catch', '50 g', 500, true, 'oils-masala'),
  ('zafcat-tata-sampann-tata-sampann-hing-50-g', 'Tata Sampann Hing', 'Tata Sampann', '50 g', 500, true, 'oils-masala'),
  ('zafcat-catch-catch-sambhar-masala-100-g', 'Catch Sambhar Masala', 'Catch', '100 g', 500, true, 'oils-masala'),
  ('zafcat-everest-everest-chana-masala-100-g', 'Everest Chana Masala', 'Everest', '100 g', 500, true, 'oils-masala'),
  ('zafcat-local-whole-coriander-seeds-250-g', 'Whole Coriander Seeds', 'Local', '250 g', 0, true, 'oils-masala'),
  ('zafcat-local-whole-cumin-seeds-200-g', 'Whole Cumin Seeds', 'Local', '200 g', 0, true, 'oils-masala'),
  ('zafcat-local-bay-leaves-tej-patta-50-g', 'Bay Leaves Tej Patta', 'Local', '50 g', 0, true, 'oils-masala'),
  ('zafcat-local-cinnamon-dalchini-50-g', 'Cinnamon Dalchini', 'Local', '50 g', 0, true, 'oils-masala'),
  ('zafcat-local-cloves-laung-50-g', 'Cloves Laung', 'Local', '50 g', 0, true, 'oils-masala'),
  ('zafcat-local-green-cardamom-choti-elaichi-25-g', 'Green Cardamom Choti Elaichi', 'Local', '25 g', 0, true, 'oils-masala'),
  ('zafcat-parle-parle-g-original-glucose-biscuit-800-g', 'Parle-G Original Glucose Biscuit', 'Parle', '800 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-britannia-britannia-good-day-cashew-200-g', 'Britannia Good Day Cashew', 'Britannia', '200 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-britannia-britannia-marie-gold-250-g', 'Britannia Marie Gold', 'Britannia', '250 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-sunfeast-sunfeast-dark-fantasy-choco-fills-75-g', 'Sunfeast Dark Fantasy Choco Fills', 'Sunfeast', '75 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-oreo-oreo-vanilla-creme-biscuit-120-g', 'Oreo Vanilla Creme Biscuit', 'Oreo', '120 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-britannia-bourbon-chocolate-cream-biscuit-150-g', 'Bourbon Chocolate Cream Biscuit', 'Britannia', '150 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-parle-hide-seek-chocolate-chip-200-g', 'Hide & Seek Chocolate Chip', 'Parle', '200 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-parle-krackjack-sweet-salty-200-g', 'Krackjack Sweet & Salty', 'Parle', '200 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-lays-lays-classic-salted-chips-52-g', 'Lays Classic Salted Chips', 'Lays', '52 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-kurkure-kurkure-masala-munch-90-g', 'Kurkure Masala Munch', 'Kurkure', '90 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-bingo-bingo-mad-angles-achaari-66-g', 'Bingo Mad Angles Achaari', 'Bingo', '66 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-maggi-maggi-2-minute-masala-noodles-280-g', 'Maggi 2 Minute Masala Noodles', 'Maggi', '280 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-yippee-yippee-magic-masala-noodles-280-g', 'Yippee Magic Masala Noodles', 'Yippee', '280 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-top-ramen-top-ramen-curry-noodles-280-g', 'Top Ramen Curry Noodles', 'Top Ramen', '280 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-britannia-britannia-rusk-toastea-300-g', 'Britannia Rusk Toastea', 'Britannia', '300 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-balaji-balaji-wafers-masala-90-g', 'Balaji Wafers Masala', 'Balaji', '90 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-coca-cola-coca-cola-750-ml', 'Coca-Cola', 'Coca-Cola', '750 ml', 2800, true, 'cold-drinks'),
  ('zafcat-thums-up-thums-up-750-ml', 'Thums Up', 'Thums Up', '750 ml', 2800, true, 'cold-drinks'),
  ('zafcat-sprite-sprite-750-ml', 'Sprite', 'Sprite', '750 ml', 2800, true, 'cold-drinks'),
  ('zafcat-limca-limca-600-ml', 'Limca', 'Limca', '600 ml', 2800, true, 'cold-drinks'),
  ('zafcat-pepsi-pepsi-750-ml', 'Pepsi', 'Pepsi', '750 ml', 2800, true, 'cold-drinks'),
  ('zafcat-mirinda-mirinda-orange-750-ml', 'Mirinda Orange', 'Mirinda', '750 ml', 2800, true, 'cold-drinks'),
  ('zafcat-real-real-orange-juice-1-l', 'Real Orange Juice', 'Real', '1 L', 1200, true, 'juices'),
  ('zafcat-tropicana-tropicana-mixed-fruit-juice-1-l', 'Tropicana Mixed Fruit Juice', 'Tropicana', '1 L', 1200, true, 'juices'),
  ('zafcat-frooti-frooti-mango-drink-600-ml', 'Frooti Mango Drink', 'Frooti', '600 ml', 1200, true, 'juices'),
  ('zafcat-slice-slice-mango-drink-600-ml', 'Slice Mango Drink', 'Slice', '600 ml', 1200, true, 'juices'),
  ('zafcat-bisleri-bisleri-packaged-water-1-l', 'Bisleri Packaged Water', 'Bisleri', '1 L', 1800, true, 'packaged-water'),
  ('zafcat-kinley-kinley-packaged-water-1-l', 'Kinley Packaged Water', 'Kinley', '1 L', 1800, true, 'packaged-water'),
  ('zafcat-bailley-bailley-packaged-water-1-l', 'Bailley Packaged Water', 'Bailley', '1 L', 1800, true, 'packaged-water'),
  ('zafcat-coca-cola-coca-cola-can-300-ml', 'Coca-Cola Can', 'Coca-Cola', '300 ml', 2800, true, 'beverage-cans'),
  ('zafcat-sprite-sprite-can-300-ml', 'Sprite Can', 'Sprite', '300 ml', 2800, true, 'beverage-cans'),
  ('zafcat-red-bull-red-bull-energy-drink-250-ml', 'Red Bull Energy Drink', 'Red Bull', '250 ml', 2800, true, 'beverage-cans'),
  ('zafcat-sting-sting-energy-drink-250-ml', 'Sting Energy Drink', 'Sting', '250 ml', 2800, true, 'beverage-cans'),
  ('zafcat-tata-tea-tata-tea-premium-500-g', 'Tata Tea Premium', 'Tata Tea', '500 g', 500, true, 'tea-coffee'),
  ('zafcat-brooke-bond-red-label-natural-care-tea-500-g', 'Red Label Natural Care Tea', 'Brooke Bond', '500 g', 500, true, 'tea-coffee'),
  ('zafcat-taj-mahal-taj-mahal-tea-500-g', 'Taj Mahal Tea', 'Taj Mahal', '500 g', 500, true, 'tea-coffee'),
  ('zafcat-wagh-bakri-wagh-bakri-tea-500-g', 'Wagh Bakri Tea', 'Wagh Bakri', '500 g', 500, true, 'tea-coffee'),
  ('zafcat-society-society-masala-tea-500-g', 'Society Masala Tea', 'Society', '500 g', 500, true, 'tea-coffee'),
  ('zafcat-nescafe-nescafe-classic-coffee-100-g', 'Nescafe Classic Coffee', 'Nescafe', '100 g', 1800, true, 'tea-coffee'),
  ('zafcat-bru-bru-instant-coffee-100-g', 'Bru Instant Coffee', 'Bru', '100 g', 1800, true, 'tea-coffee'),
  ('zafcat-continental-continental-xtra-coffee-100-g', 'Continental Xtra Coffee', 'Continental', '100 g', 1800, true, 'tea-coffee'),
  ('zafcat-tetley-green-tea-bags-25-pc', 'Green Tea Bags', 'Tetley', '25 pc', 1800, true, 'tea-coffee'),
  ('zafcat-cadbury-cadbury-dairy-milk-55-g', 'Cadbury Dairy Milk', 'Cadbury', '55 g', 1800, true, 'chocolates'),
  ('zafcat-cadbury-5-star-chocolate-40-g', '5 Star Chocolate', 'Cadbury', '40 g', 1800, true, 'chocolates'),
  ('zafcat-cadbury-perk-chocolate-22-g', 'Perk Chocolate', 'Cadbury', '22 g', 1800, true, 'chocolates'),
  ('zafcat-nestle-kitkat-37-3-g', 'KitKat', 'Nestle', '37.3 g', 1800, true, 'chocolates'),
  ('zafcat-nestle-munch-chocolate-28-g', 'Munch Chocolate', 'Nestle', '28 g', 1800, true, 'chocolates'),
  ('zafcat-mars-snickers-50-g', 'Snickers', 'Mars', '50 g', 1800, true, 'chocolates'),
  ('zafcat-ferrero-ferrero-rocher-gift-pack-8-pc', 'Ferrero Rocher Gift Pack', 'Ferrero', '8 pc', 1800, true, 'chocolates'),
  ('zafcat-parle-melody-toffee-250-g', 'Melody Toffee', 'Parle', '250 g', 1800, true, 'chocolates'),
  ('zafcat-surf-excel-surf-excel-easy-wash-1-kg', 'Surf Excel Easy Wash', 'Surf Excel', '1 kg', 1800, true, 'household-cleaning'),
  ('zafcat-ariel-ariel-matic-front-load-1-kg', 'Ariel Matic Front Load', 'Ariel', '1 kg', 1800, true, 'household-cleaning'),
  ('zafcat-tide-tide-plus-detergent-powder-1-kg', 'Tide Plus Detergent Powder', 'Tide', '1 kg', 1800, true, 'household-cleaning'),
  ('zafcat-rin-rin-bar-250-g', 'Rin Bar', 'Rin', '250 g', 1800, true, 'household-cleaning'),
  ('zafcat-vim-vim-dishwash-bar-300-g', 'Vim Dishwash Bar', 'Vim', '300 g', 1800, true, 'household-cleaning'),
  ('zafcat-vim-vim-dishwash-gel-500-ml', 'Vim Dishwash Gel', 'Vim', '500 ml', 1800, true, 'household-cleaning'),
  ('zafcat-pril-pril-dishwash-liquid-500-ml', 'Pril Dishwash Liquid', 'Pril', '500 ml', 1800, true, 'household-cleaning'),
  ('zafcat-lizol-lizol-floor-cleaner-975-ml', 'Lizol Floor Cleaner', 'Lizol', '975 ml', 1800, true, 'household-cleaning'),
  ('zafcat-harpic-harpic-toilet-cleaner-1-l', 'Harpic Toilet Cleaner', 'Harpic', '1 L', 1800, true, 'household-cleaning'),
  ('zafcat-colin-colin-glass-cleaner-500-ml', 'Colin Glass Cleaner', 'Colin', '500 ml', 1800, true, 'household-cleaning'),
  ('zafcat-scotch-brite-scotch-brite-scrub-pad-3-pc', 'Scotch Brite Scrub Pad', 'Scotch Brite', '3 pc', 1800, true, 'household-cleaning'),
  ('zafcat-generic-garbage-bags-medium-30-pc', 'Garbage Bags Medium', 'Generic', '30 pc', 1800, true, 'household-cleaning'),
  ('zafcat-domex-domex-toilet-cleaner-500-ml', 'Domex Toilet Cleaner', 'Domex', '500 ml', 1800, true, 'household-cleaning'),
  ('zafcat-good-knight-good-knight-coil-10-pc', 'Good Knight Coil', 'Good Knight', '10 pc', 1800, true, 'household-cleaning'),
  ('zafcat-mortein-mortein-refill-45-ml', 'Mortein Refill', 'Mortein', '45 ml', 1800, true, 'household-cleaning'),
  ('zafcat-colgate-colgate-strong-teeth-200-g', 'Colgate Strong Teeth', 'Colgate', '200 g', 1800, true, 'personal-care'),
  ('zafcat-pepsodent-pepsodent-germicheck-200-g', 'Pepsodent Germicheck', 'Pepsodent', '200 g', 1800, true, 'personal-care'),
  ('zafcat-dove-dove-soap-100-g', 'Dove Soap', 'Dove', '100 g', 1800, true, 'personal-care'),
  ('zafcat-santoor-santoor-sandal-soap-125-g', 'Santoor Sandal Soap', 'Santoor', '125 g', 1800, true, 'personal-care'),
  ('zafcat-lifebuoy-lifebuoy-total-soap-125-g', 'Lifebuoy Total Soap', 'Lifebuoy', '125 g', 1800, true, 'personal-care'),
  ('zafcat-dettol-dettol-original-soap-125-g', 'Dettol Original Soap', 'Dettol', '125 g', 1800, true, 'personal-care'),
  ('zafcat-head-shoulders-head-shoulders-shampoo-340-ml', 'Head & Shoulders Shampoo', 'Head & Shoulders', '340 ml', 1800, true, 'personal-care'),
  ('zafcat-clinic-plus-clinic-plus-shampoo-340-ml', 'Clinic Plus Shampoo', 'Clinic Plus', '340 ml', 1800, true, 'personal-care'),
  ('zafcat-parachute-parachute-coconut-oil-200-ml', 'Parachute Coconut Oil', 'Parachute', '200 ml', 500, true, 'personal-care'),
  ('zafcat-colgate-colgate-toothbrush-1-pc', 'Colgate Toothbrush', 'Colgate', '1 pc', 1800, true, 'personal-care'),
  ('zafcat-gillette-gillette-mach3-razor-1-pc', 'Gillette Mach3 Razor', 'Gillette', '1 pc', 1800, true, 'personal-care'),
  ('zafcat-nivea-nivea-body-lotion-200-ml', 'Nivea Body Lotion', 'Nivea', '200 ml', 1800, true, 'personal-care'),
  ('zafcat-dettol-dettol-handwash-200-ml', 'Dettol Handwash', 'Dettol', '200 ml', 1800, true, 'personal-care'),
  ('zafcat-whisper-whisper-ultra-sanitary-pads-15-pc', 'Whisper Ultra Sanitary Pads', 'Whisper', '15 pc', 500, true, 'personal-care'),
  ('zafcat-gillette-gillette-guard-cartridge-2-pc', 'Gillette Guard Cartridge', 'Gillette', '2 pc', 1800, true, 'personal-care'),
  ('zafcat-local-farm-onion-pyaz-1-kg', 'Onion Pyaz', 'Local Farm', '1 kg', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-potato-aloo-1-kg', 'Potato Aloo', 'Local Farm', '1 kg', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-tomato-tamatar-500-g', 'Tomato Tamatar', 'Local Farm', '500 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-green-chilli-hari-mirch-100-g', 'Green Chilli Hari Mirch', 'Local Farm', '100 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-coriander-dhaniya-100-g', 'Coriander Dhaniya', 'Local Farm', '100 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-ginger-adrak-250-g', 'Ginger Adrak', 'Local Farm', '250 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-garlic-lehsun-250-g', 'Garlic Lehsun', 'Local Farm', '250 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-banana-kela-1-dozen', 'Banana Kela', 'Local Farm', '1 dozen', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-apple-shimla-1-kg', 'Apple Shimla', 'Local Farm', '1 kg', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-lemon-nimbu-4-pc', 'Lemon Nimbu', 'Local Farm', '4 pc', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-cucumber-kheera-500-g', 'Cucumber Kheera', 'Local Farm', '500 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-spinach-palak-250-g', 'Spinach Palak', 'Local Farm', '250 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-cauliflower-gobhi-1-pc', 'Cauliflower Gobhi', 'Local Farm', '1 pc', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-carrot-gajar-500-g', 'Carrot Gajar', 'Local Farm', '500 g', 0, true, 'fruits-veggies'),
  ('zafcat-local-farm-brinjal-baingan-500-g', 'Brinjal Baingan', 'Local Farm', '500 g', 0, true, 'fruits-veggies')
,
  ('zafcat-kelloggs-corn-flakes-475-g', 'Kellogg''s Corn Flakes', 'Kellogg''s', '475 g', 1200, true, 'dairy-breakfast'),
  ('zafcat-bagrrys-oats-500-g', 'Bagrry''s Oats', 'Bagrry''s', '500 g', 500, true, 'dairy-breakfast'),
  ('zafcat-haldirams-punjabi-tadka-namkeen-200-g', 'Punjabi Tadka Namkeen', 'Haldiram''s', '200 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-haldirams-aloo-bhujia-200-g', 'Aloo Bhujia', 'Haldiram''s', '200 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-haldirams-moong-dal-namkeen-200-g', 'Moong Dal Namkeen', 'Haldiram''s', '200 g', 1800, true, 'snacks-biscuits'),
  ('zafcat-haldirams-khatta-meetha-mixture-200-g', 'Khatta Meetha Mixture', 'Haldiram''s', '200 g', 1800, true, 'snacks-biscuits')
)
INSERT INTO public.products (sku, name, slug, brand, unit_label, gst_bps, is_veg,
                             category_id, source_system, verification_status, is_active)
SELECT 'ZAF-CAT-' || upper(left(replace(i.slug, 'zafcat-', ''), 44)),
       i.name, i.slug, i.brand, i.unit_label, i.gst_bps, i.is_veg,
       c.id, 'platform', 'unverified', true
  FROM incoming i JOIN public.categories c ON c.slug = i.cat_slug
ON CONFLICT (sku) DO NOTHING;

-- ── the produce rows get the Hindi name Hindi search looks for --------------
--
-- These fifteen landed without `hi_name` while the rest of the fruits-and-veg
-- shelf (018, 099) has it, so a customer typing "आलू" or "pyaz" found nothing —
-- `fresh_produce_shelf.sql` F2 exists for exactly that. The Devanagari spelling
-- is a transcription of the transliteration already in the name ("Potato Aloo",
-- "Brinjal Baingan"), not a new product claim, and it is written only where the
-- column is still empty, so a reviewed name is never overwritten.
--
-- The other ~146 rows of this file are still without Hindi names on purpose: that
-- is a copy pass over branded packets, and it is the founder's call, not a
-- find-and-replace. This statement fixes the shelf that is searched in Hindi
-- today — produce — and nothing else.
update public.products p
   set hi_name = v.hi_name
  from (values
  ('zafcat-local-farm-onion-pyaz-1-kg', 'प्याज़'),
  ('zafcat-local-farm-potato-aloo-1-kg', 'आलू'),
  ('zafcat-local-farm-tomato-tamatar-500-g', 'टमाटर'),
  ('zafcat-local-farm-green-chilli-hari-mirch-100-g', 'हरी मिर्च'),
  ('zafcat-local-farm-coriander-dhaniya-100-g', 'धनिया'),
  ('zafcat-local-farm-ginger-adrak-250-g', 'अदरक'),
  ('zafcat-local-farm-garlic-lehsun-250-g', 'लहसुन'),
  ('zafcat-local-farm-banana-kela-1-dozen', 'केला (दर्जन)'),
  ('zafcat-local-farm-apple-shimla-1-kg', 'सेब (शिमला)'),
  ('zafcat-local-farm-lemon-nimbu-4-pc', 'नींबू'),
  ('zafcat-local-farm-cucumber-kheera-500-g', 'खीरा'),
  ('zafcat-local-farm-spinach-palak-250-g', 'पालक'),
  ('zafcat-local-farm-cauliflower-gobhi-1-pc', 'फूलगोभी'),
  ('zafcat-local-farm-carrot-gajar-500-g', 'गाजर'),
  ('zafcat-local-farm-brinjal-baingan-500-g', 'बैंगन')
  ) as v(slug, hi_name)
 where p.slug = v.slug
   and (p.hi_name is null or btrim(p.hi_name) = '');
