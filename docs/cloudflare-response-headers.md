# Allyspan website response headers (draft for Ivan)

No rule has been applied. In Cloudflare, create a **Response Header Transform Rule** using the custom filter below. For each row, use **Set static**. This covers the website and its error responses, and deliberately excludes Classroom Studio and the submission Worker.

```
(http.host in {"allyspan.org" "www.allyspan.org"})
```

| Header | Exact value |
| --- | --- |
| Strict-Transport-Security | `max-age=86400` |
| X-Content-Type-Options | `nosniff` |
| Referrer-Policy | `strict-origin-when-cross-origin` |
| X-Frame-Options | `DENY` |
| Content-Security-Policy-Report-Only | `default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com https://static.cloudflareinsights.com; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; frame-src https://challenges.cloudflare.com; connect-src 'self' https://challenges.cloudflare.com https://cloudflareinsights.com https://classroomstudio.allyspan.org https://allyspan-journal-submissions.ivannestserav-msw.workers.dev` |

HSTS starts at one day, without preload or includeSubDomains. X-Frame-Options blocks other sites from embedding the website; it does not block Turnstile inside the submission form. Existing pages use inline scripts and styles. The Classroom Studio connection supports the article poll and workshop review. Same-origin connections include the proxied Analytics endpoint.

First test with the report-only header above. Review the browser console on the home page, language chooser, QR generation/download, article poll, workshop review and the submission form with Turnstile. Check responses on both hosts, including error pages. No external report collector is configured. Once those checks pass and Ivan separately approves enforcement, replace the header name **Content-Security-Policy-Report-Only** with **Content-Security-Policy**, keeping the value identical. Check for any existing enforced CSP before rollout: browsers enforce overlapping policies together.

References: https://developers.cloudflare.com/rules/transform/response-header-modification/ · https://developers.cloudflare.com/turnstile/reference/content-security-policy/ · https://developers.cloudflare.com/web-analytics/get-started/
