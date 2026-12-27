# Zaff reUse — Developer-Ready PRD (from blueprint)

Scope: convert the reUse blueprint into a buildable plan. Phased. Local-first (Makrana-Borawar).

## 1. Product goal
A local recommerce, rental and verified-trust marketplace. Buy, sell, rent, exchange, give away, repair used items. Trust via Zaff Check + Zaff Experts. Free expert membership always.

## 2. Modules (7)
1. Marketplace (buy/sell)
2. Sell (listing creation)
3. Rent
4. Zaff Check (expert inspection)
5. Exchange
6. Repair & Restore
7. Give Away (reUse Give)

## 3. Navigation
Bottom nav: Home, Explore, Sell (+), Inbox, My reUse. Profile/wallet/help/settings inside My reUse. Home personalized by role (buyer/seller/renter/expert).

## 4. Categories
Configurable in DB (enable/disable, custom attributes, photos, inspection checklist, allowed transaction types). Priority: Electronics (expert inspection), Furniture, Tools, Sports, Events, Books/Toys. Plus vehicles, instruments, fashion, baby, commercial.

## 5. Listing creation (6 stages)
1. Purpose: sell/rent/exchange/giveaway
2. Product: category, brand, model, variant, year, specs
3. Photos: front/back/sides/defects/accessories/video
4. Condition: age, usage, repair history, defects, warranty, invoice
5. Price & terms: price, negotiable, rental rates, deposit, availability
6. Preview & publish: AI suggestions, health score, policy accept

Features: AI listing assistant, smart price assistant, photo quality checker, auto-save draft, listing health score.

## 6. Condition system
Standardized: New/Unused, Like New, Good, Fair, For Parts/Repair. Plus functional status: Fully functional, Partially functional, Not working, Not tested. Seller-declared vs expert-verified visually distinct.

## 7. Zaff Check
4 services: Basic Check, Advanced Check, Authenticity Check (limited), Rental Check. Report: physical, functional, completeness scores. No lifetime/authenticity/future-condition guarantee. Report validity category-specific.

## 8. Buyer PDP
Images, Zaff Checked badge, price, distance, condition summary, report link, seller info, verified badge, chat, buy now, make offer, ask question, compare, wishlist, share, report, request Zaff Check, schedule viewing, reserve, seller's other listings. No exact home address; approximate distance.

## 9. Messaging
Text/image/limited attachments, suggested offers, counter offers, offer expiry, mark sold/reserved, block/report, spam detection, transaction-linked chat, OTP/off-platform payment warnings. Phone numbers hidden by default.

## 10. Rental
Owner: daily/weekly/monthly rent, refundable deposit, min duration, availability calendar, delivery/pickup, usage restrictions, damage/late-return policy, cancellation, accessories, inspection. Renter: search + dates, price breakdown, approval, digital agreement, before-handover photos/video, tracking, reminders, extension, return inspection, deposit settlement/dispute. Deposit handled by payment partner, not Zaff wallet escrow.

## 11. Exchange
Item-for-item, item + cash, multiple offers, valuation assistance, both-item inspection, mutual acceptance, handover record.

## 12. Give Away
Free items, nearby discovery, donation category. Charity/NGO verification separate; no sensitive recipient display.

## 13. Repair & Restore
Local repair technicians, repair listings, request+quote, restoration, relist repaired, post-repair Zaff Check. Rule: repairing expert cannot independently certify that repair.

## 14. Zaff Expert Network
Free membership forever. Zaff team onboards/approves. Category-wise approval, multi-category. Expert ID ZE-0001. QR profile + skill card. Expert Desk: jobs, earnings, inspections, reports, calendar, quality score. Job allocation by qualification, distance, availability, workload, quality. Levels: Applicant, Zaff Expert, Senior, Lead (by experience/quality, not payment).

## 15. Revenue
Basic Zaff Check ₹99/₹199 (proposed, final TBD). Advanced inspection category-based. Home visit distance-based. Rental 5-10% pilot commission. Sponsored listing ₹29-₹99. Repair referrals disclosed fee. Expert share proposed 50/50, paid on valid completed inspection + accepted report, not on sale.

## 16. Zaff SafeDeal
Verified payment status, handover confirmation, delivery evidence, complaint window, eligible refund, fake payment screenshot warnings, OTP/suspicious link warnings, report/block, safe meetup, no-show tracking. No escrow/guaranteed protection claims without compliant partner.

## 17. Zaffy AI
Listing title/description, category suggestion, local price estimate, comparison, rental calculator, report explanation, suspicious listing warnings, negotiation suggestions, similar items, buyer/seller assistance. Never fabricate inspection evidence or issue certificates.

## 18. Admin Web Control Centre
Users/sellers, listings/categories, experts/approval, inspection bookings, reports/certificates (revoke/supersede), orders/rentals, payments/payouts, refunds/disputes, sponsored listings, promotions, support, analytics, audit logs. Every admin action logged (who/when/what/why).

## 19. Tech stack
Android: Expo/React Native. Backend: Cloudflare Workers. DB: Supabase Postgres. Auth: existing Zaff-It. Storage: object storage. Images: CDN + thumbnails. Notifications: FCM. Admin: web. reUse as module inside Zaff-It; standalone later.

## 20. Database tables (suggested)
Core: reuse_listings, reuse_categories, reuse_media.
Marketplace: reuse_offers, reuse_orders, reuse_messages.
Rental: reuse_bookings, reuse_availability, reuse_handover.
Experts: reuse_experts, reuse_expert_skills, reuse_expert_jobs.
Inspection: reuse_inspections, reuse_checklists, reuse_reports.
Trust: reuse_reviews, reuse_disputes, reuse_reports_flags.
Finance: reuse_payment_ledger, reuse_payouts, reuse_refunds.
Growth: reuse_wishlist, reuse_saved_searches, reuse_promotions.
Security: Supabase RLS, server validation, immutable financial audit records.

## 21. Roadmap
Phase 1 Marketplace MVP: buy/sell, free listings, categories, search, seller profiles, chat, offers, wishlist, moderation.
Phase 2 Zaff Check: expert onboarding, approvals, inspection booking, checklist, certificates, QR verification, payouts.
Phase 3 Rental & Exchange: bookings, deposits, handover, exchange, giveaway.
Phase 4 Advanced: repair & restore, fraud detection, smart pricing, partnerships, analytics.

## 22. KPIs
Active listings, listing-to-inquiry conversion, inquiry-to-sale conversion, time to first inquiry, completed transactions, checked vs unchecked conversion, inspection quality, rental utilization, dispute rate, repeat customers, revenue per transaction.

## 23. Strategic decisions
One account multiple roles. Universal item record (sell/rent/exchange/giveaway, no conflicting bookings). Trust-first ranking (verified reports + quality; sponsored clearly labeled). Local-first launch. Standalone app later. Don't compete with OLX day one; build trusted local marketplace with Zaff Check + Expert Network as differentiator.

## 24. Next deliverables
- Developer-ready PRD (this doc) — done.
- Screen-by-screen UI spec.
- Supabase schema + RLS.
- Phase 1 implementation.