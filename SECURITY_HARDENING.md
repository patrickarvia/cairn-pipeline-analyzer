# ZAP passive-scan hardening — preview candidate

Branch: `security/zap-hardening-20261205` (not merged into `main`).

## Changes

- Extracted existing embedded CSS and executable JavaScript into same-origin `assets/analyzer.css` and `assets/analyzer.js`. This is a mechanical extraction: the application logic is unchanged.
- Added response headers through `vercel.json`: Content Security Policy, frame-ancestors/X-Frame-Options DENY, X-Content-Type-Options nosniff, Referrer-Policy, and Permissions-Policy.
- Restricted the homepage's exposed `Access-Control-Allow-Origin` from `*` to the exact production origin; verify effective response headers on the preview host.
- Added a SHA-384 Subresource Integrity attribute and anonymous CORS mode to the pinned SheetJS 0.20.3 CDN import. The SHA-384 value was independently verified against the vendor-hosted file in GitHub Actions; repeat the check when updating SheetJS. A browser smoke test is still required.
- The policy now prohibits HTML inline styles. Former static styles use CSS classes; dynamic waterfall geometry uses CSSOM style property assignments. Recheck browser functionality and CSP logs after this change.
- Third-party HSTS warnings from SheetJS and Google are not application-server findings.

## Required pre-merge checks

1. Confirm the Vercel preview build succeeds and `vercel.json` headers are effective on both `/` and `/api/hubspot/status`.
2. Confirm the homepage loads without CSP or SRI violations in the browser console. Validate that JSON-LD schema remains present.
3. Test demo analysis, field mapping, Evidence Waterfall, filtering, reset, CSV export, and both CSV and **Excel** import. A failing SheetJS integrity check will break Excel imports.
4. Run `node tests/evidence-core.cjs`, `node tests/contradictions.cjs`, `node tests/next-proof.cjs`, and `node tests/premium-production.cjs`, plus available browser tests.
5. Run a new scoped ZAP passive scan against the preview; separately run an **authorized active DAST scan** of a disposable Salesforce-enabled test environment before submitting to Salesforce.
6. Inspect CORS from the deployed preview: ensure no wildcard remains on Cairn HTML, and verify that sensitive CRM endpoints are same-origin and not cross-origin readable.
7. Do not claim clean security-scanner results or select “no false positives” until the real report has been reviewed.

## Follow-up

Vendor a license-compliant, checksum-verified SheetJS build locally if desired to eliminate reliance on the cross-domain CDN; SRI currently mitigates CDN tampering but does not eliminate third-party inclusion.
