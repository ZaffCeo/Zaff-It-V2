/**
 * Standalone HTML legal, privacy, refund, support, and account-deletion pages
 * served directly by the ZAFF-IT edge worker so Google Play Console, partners,
 * and customers always have public HTTPS URLs matching in-app disclosures.
 */

export interface LegalPageSpec {
  path: string;
  title: string;
  subtitle: string;
  bodyHtml: string;
}

const SHARED_CSS = `
:root { color-scheme: light; }
* { box-sizing: border-box; }
body {
  margin: 0;
  font-family: 'Plus Jakarta Sans', system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
  background: #FDFBF7;
  color: #181A20;
  line-height: 1.6;
}
header {
  background: linear-gradient(135deg, #FFF3D1 0%, #FDFBF7 100%);
  border-bottom: 1px solid #EFECE6;
  padding: 28px 20px;
}
.wrap {
  max-width: 780px;
  margin: 0 auto;
}
.brand {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  font-weight: 800;
  font-size: 14px;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: #8A5200;
}
h1 {
  margin: 10px 0 6px;
  font-size: 28px;
  line-height: 1.25;
}
.sub {
  margin: 0;
  color: #5C5F66;
  font-size: 15px;
}
main {
  padding: 24px 20px 48px;
}
.card {
  background: #FFFFFF;
  border: 1px solid #E5DFD3;
  border-radius: 16px;
  padding: 20px;
  margin-bottom: 16px;
  box-shadow: 0 4px 16px rgba(24, 26, 32, 0.05);
}
h2 {
  margin: 0 0 8px;
  font-size: 18px;
}
p, li {
  margin: 0 0 8px;
  color: #3B3E45;
  font-size: 14.5px;
}
ul {
  margin: 6px 0 0 18px;
  padding: 0;
}
nav {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  margin-top: 14px;
}
nav a {
  text-decoration: none;
  color: #181A20;
  background: rgba(255, 255, 255, 0.85);
  border: 1px solid #DCD4C6;
  padding: 6px 12px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 600;
}
footer {
  border-top: 1px solid #EFECE6;
  padding: 20px;
  color: #5C5F66;
  font-size: 13px;
}
.badge {
  display: inline-block;
  background: #E6F4EA;
  color: #137333;
  font-weight: 700;
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
  margin-bottom: 10px;
}
`;

const PAGES: Record<string, LegalPageSpec> = {
  '/privacy-policy': {
    path: '/privacy-policy',
    title: 'ZAFF-IT Privacy Policy',
    subtitle: 'Operated by ZaffmIND Technology · Effective November 26, 2026 (Updated December 2026)',
    bodyHtml: `
      <div class="card">
        <span class="badge">DPDP Act 2023 Compliant</span>
        <h2>1. Information We Collect</h2>
        <ul>
          <li><strong>Account & Identity:</strong> Phone number (OTP verification), optional display name/email, and saved delivery addresses (landmark, street, zone coordinates).</li>
          <li><strong>Orders & Payments:</strong> Cart items, receipts, coupon redemptions, and Z-Coins reward history. Card/UPI credentials are handled directly by Razorpay inside its encrypted checkout session.</li>
          <li><strong>Optional User Uploads & Camera:</strong> Only when you actively attach a product photo, handwritten shopping list (Parchi), ReUse/Property listing photo, prescription document, or Seller/Rider verification photo (UPI/DL/GST/FSSAI/shift verification).</li>
          <li><strong>Foreground Location (When Permitted):</strong> Requested only with your explicit confirmation to verify delivery serviceability or route active deliveries.</li>
          <li><strong>App Diagnostics:</strong> First-party product usage events and crash reports (via Sentry when enabled) to fix bugs. We never include advertising SDKs and never sell or rent user data.</li>
        </ul>
      </div>
      <div class="card">
        <h2>2. How Data Is Shared</h2>
        <p>Order items and delivery destination are shared strictly with the fulfilling merchant shop and assigned delivery partner (via masked contact workflows). Core infrastructure processors include Supabase (account database & storage), Razorpay (payments), Cloudflare R2/Workers (media & web hosting), and optional Sentry error diagnostics under contractual confidentiality.</p>
      </div>
      <div class="card">
        <h2>3. Retention & Account Deletion</h2>
        <p>Active addresses, profile contact details, and credentials are erased or permanently anonymized upon deletion. Financial tax invoices, order records, ReUse transactions, and rider COD ledgers required under Indian GST and accounting law are retained with all direct PII stripped ("Deleted User"). You can delete your account anytime inside the app (Customer, Seller, and Rider apps) or via our <a href="/account-deletion">Account Deletion guide</a>.</p>
      </div>
      <div class="card">
        <h2>4. Grievance Officer & Contact (India E-Commerce Rules)</h2>
        <p><strong>Entity:</strong> ZaffmIND Technology, Marble Mandi Road, Makrana, Rajasthan 341505, India<br>
        <strong>Grievance Desk:</strong> <a href="mailto:care@zafftechnology.in">care@zafftechnology.in</a><br>
        <strong>Resolution SLA:</strong> Complaints are acknowledged within 48 hours and resolved within 30 days.</p>
      </div>
    `,
  },
  '/terms': {
    path: '/terms',
    title: 'ZAFF-IT Terms of Service',
    subtitle: 'Clear marketplace rules for buyers, neighborhood stores, service providers, and delivery partners.',
    bodyHtml: `
      <div class="card">
        <h2>1. Platform Role</h2>
        <p>ZAFF-IT connects local customers with independent neighborhood shops, pharmacies, home-service technicians, and community ReUse/Property posters across Rajasthan. Shops are responsible for item quality, pricing, and applicable taxes/licenses.</p>
      </div>
      <div class="card">
        <h2>2. Transparent Pricing & Payments</h2>
        <p>Item prices are set by merchants and shown before checkout. Delivery fees, platform handling fees, and coupon discounts are itemised prior to payment. Supported payment modes are UPI, Cash on Delivery (subject to eligibility), and approved checkout instruments.</p>
      </div>
      <div class="card">
        <h2>3. Pharmacy & Medicine Orders</h2>
        <p>ZAFF-IT is not an emergency medical service. Prescription-scheduled medicines require a valid doctor prescription reviewed by a licensed fulfilling pharmacy prior to dispatch. Do not use ZAFF-IT for urgent medical care.</p>
      </div>
      <div class="card">
        <h2>4. Z-Coins Loyalty Program</h2>
        <p>Z-Coins are closed-loop marketplace discount rewards (10 Z-Coins = ₹1, redeemable up to 10% of product subtotal, excluding delivery/handling fees). Earned/bonus Z-Coins expire 90 days after credit; refunded Z-Coins expire 180 days after credit. Z-Coins are non-transferable and have no cash withdrawal value.</p>
      </div>
      <div class="card">
        <h2>5. Community & UGC Conduct</h2>
        <p>Fraudulent orders, rider abuse, counterfeit goods, prohibited listings, spam, and harassment are strictly prohibited. Users can report and block any abusive listing, review, or chat participant in-app; moderated violations lead to suspension.</p>
      </div>
    `,
  },
  '/account-deletion': {
    path: '/account-deletion',
    title: 'ZAFF-IT Account & Data Deletion',
    subtitle: 'Available across ZAFF-IT Customer, ZAFF-IT Seller, and ZAFF-IT Rider.',
    bodyHtml: `
      <div class="card">
        <h2>1. Delete Directly In-App (Instant)</h2>
        <ul>
          <li><strong>ZAFF-IT Customer:</strong> Open <em>Account</em> tab → scroll to the compliance section → tap <strong>Delete Account</strong> and confirm.</li>
          <li><strong>ZAFF-IT Seller:</strong> Open <em>Store / Account</em> tab → tap <strong>Privacy & Delete Account</strong> → confirm deletion. Owned stores are automatically marked closed.</li>
          <li><strong>ZAFF-IT Rider:</strong> Open <em>Profile / Shift & KYC</em> tab (or the application status footer) → tap <strong>Delete Account</strong> and confirm.</li>
        </ul>
      </div>
      <div class="card">
        <h2>2. Request Deletion Without App Access</h2>
        <p>If you cannot sign in on your device, email <a href="mailto:care@zafftechnology.in?subject=Account%20Deletion%20Request">care@zafftechnology.in</a> from or referencing your registered phone/email with the subject <strong>Account Deletion Request</strong>. Requests are verified and processed within 7 working days.</p>
      </div>
      <div class="card">
        <h2>3. What Is Deleted vs. Retained</h2>
        <p><strong>Erased immediately:</strong> Saved delivery addresses, phone/email credentials, profile photo, active authentication sessions, and owned store open status.<br>
        <strong>Retained for statutory compliance (anonymized):</strong> If you have completed orders, ReUse deals, service bookings, or rider COD settlements, tax-mandated ledger references remain under Indian law with your identity replaced by <em>"Deleted User"</em>. Deletion cannot proceed while an active order or delivery task is in progress.</p>
      </div>
    `,
  },
  '/refund-policy': {
    path: '/refund-policy',
    title: 'ZAFF-IT Cancellation & Refund Policy',
    subtitle: 'Fair, transparent resolution for missing, wrong, or damaged items.',
    bodyHtml: `
      <div class="card">
        <h2>1. Free Pre-Acceptance Cancellation</h2>
        <p>You may cancel any order with zero penalty before the store accepts and begins packing it. Once packing or dispatch starts, contact Help from the Order Tracking screen.</p>
      </div>
      <div class="card">
        <h2>2. Missing, Damaged, or Incorrect Items</h2>
        <p>Report missing, expired, damaged, or mismatched items from <strong>Orders → Return / Support</strong> within 24 hours of delivery. Approved refunds are credited to your original UPI/payment instrument (usually 3–5 banking days) or instant store/wallet credit within 48 hours.</p>
      </div>
    `,
  },
  '/support': {
    path: '/support',
    title: 'ZAFF-IT Support & Grievance Desk',
    subtitle: 'Help for customers, partner stores, and riders.',
    bodyHtml: `
      <div class="card">
        <h2>Contact ZaffmIND Technology</h2>
        <p><strong>Email:</strong> <a href="mailto:care@zafftechnology.in">care@zafftechnology.in</a><br>
        <strong>Grievance & Privacy Desk:</strong> Grievance Officer Desk, ZaffmIND Technology, Marble Mandi Road, Makrana, Rajasthan 341505, India<br>
        <strong>In-App Help:</strong> Open <em>Orders → Help</em> or <em>Ask Zaffy Help</em> inside any ZAFF-IT app.</p>
      </div>
    `,
  },
};

const ALIASES: Record<string, string> = {
  '/privacy': '/privacy-policy',
  '/terms-of-service': '/terms',
  '/delete-account': '/account-deletion',
  '/data-safety': '/privacy-policy',
};

export function renderLegalHtmlPage(pathname: string): string | null {
  const normalized = pathname.replace(/\/+$/, '') || '/';
  const key = ALIASES[normalized] ?? normalized;
  const page = PAGES[key];
  if (!page) return null;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${page.title}</title>
  <style>${SHARED_CSS}</style>
</head>
<body>
  <header>
    <div class="wrap">
      <div class="brand">&#8734; ZAFF-IT &middot; ZaffmIND Technology</div>
      <h1>${page.title}</h1>
      <p class="sub">${page.subtitle}</p>
      <nav aria-label="Legal navigation">
        <a href="/privacy-policy">Privacy & Data Safety</a>
        <a href="/terms">Terms of Service</a>
        <a href="/refund-policy">Refund Policy</a>
        <a href="/account-deletion">Account Deletion</a>
        <a href="/support">Support & Grievance</a>
        <a href="/">Open ZAFF-IT App</a>
      </nav>
    </div>
  </header>
  <main>
    <div class="wrap">
      ${page.bodyHtml}
    </div>
  </main>
  <footer>
    <div class="wrap">
      &copy; ${new Date().getUTCFullYear()} ZaffmIND Technology &middot; Makrana, Rajasthan, India &middot; care@zafftechnology.in
    </div>
  </footer>
</body>
</html>`;
}
