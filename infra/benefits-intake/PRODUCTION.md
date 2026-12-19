# Beside You production cutover

The existing public FormSubmit form is the fallback until production resources and a fictional request are verified. Repeat the private staging checks for this revision with separate data, keys and bindings. A previous fixture does not verify the new build. Keep PR #80 in draft until the public cutover gate is satisfied.

Stop if the www Access callback returns 404 or if either private path lacks protection. Resolve authorization separately before testing. Keep the production site key placeholder out of the release.

1. Provision a separate D1 outbox and apply the migration. Constrain the email binding to the owner-approved verified staff destination. Keep its exact address and the Turnstile secret in Worker bindings, not Git. Use a distinct production Turnstile widget restricted to `www.allyspan.org`; no test keys or preview credentials.
2. Route only `www.allyspan.org/api/benefits-intake` to the receipt Worker. Disable `workers.dev` and version previews on this Worker. Set `INTAKE_ENABLED=false` until the origin, binding names, notifier and Access-protected smoke test are ready. Do not change MX or the public hello address.
3. Verify privately on the production hostname with one fictional request. For a pre-cutover deployment, protect the smoke path and submit endpoint with Access before enabling writes, and verify both are inaccessible signed out. Test quick thank-you, one durable record, and later staff email with the same reference. Confirm the pending payload was cleared when the email service accepted it. Verify a scheduled invocation before public traffic; Cloudflare notes that schedule changes can take up to 15 minutes to propagate.
4. Update the form and privacy notice together, clear stale HTML caches if necessary, and expose only the production submit path after the private check. If cutover fails, restore the previous form, but keep processing accepted outbox requests. Do not delete the outbox during a rollback.

## Staff's daily check

In the private Cloudflare D1 console for the production outbox, run this *count-only* query:

```sql
SELECT COUNT(*) AS pending,
       COUNT(CASE WHEN created < unixepoch()-86400 THEN 1 END) AS older_than_one_day
FROM intake_outbox
WHERE notified IS NULL;
```

- A small pending count can be normal during the notification retry window. If any are older than a day or repeatedly retrying, check Worker logs for `benefits_outbox_older_than_one_day` and `benefits_mail_retry_scheduled`, and troubleshoot the email binding. If needed, retrieve only the specific pending request privately to follow up. Do not copy request contents into public tickets or logs.
- A receipt states that Allyspan saved the request, not that email reached Gmail. The notification may still be sorted into Spam. Follow the mailbox check separately.
- The active outbox erases a request payload once the email service accepts its notification. A receipt ID without form answers remains for seven days to prevent repeat submissions. Undelivered requests are not silently deleted; staff resolve them privately. [Cloudflare D1 backup retention](https://developers.cloudflare.com/d1/reference/time-travel/) and the inbox's retention are separate from active outbox deletion.

## Release preparation for PR #80

The staging build 18d8ab1b accepted a distinct fictional request. Its immediate mail path differs from this release. Production build 75bb7113 is a private single-fixture diagnostic and rewrites request IDs. Never publish the new form against that build. The replacement entry point is worker.mjs. Keep the current public FormSubmit page available until verification.

1. Use Node 24 and run `node --test *.test.mjs` here. With MAIL_TO supplied privately from the approved verified destination, create a temporary config outside the checkout with `node production-config.mjs /private/temp/wrangler.json`. Use a fresh file path. Never publish the generated config or Wrangler output. Keep the encrypted Worker secrets MAIL_TO and TURNSTILE_SECRET in Cloudflare. Check the destination matches MAIL_TO.
2. Run `wrangler deploy --dry-run --config /private/temp/wrangler.json`. Check the existing production database schema, route, rate limit, email binding and two-minute schedule. This config disables intake by default. A dry run does not install triggers. The route list is for final cutover only and omits the temporary preflight path.
3. Before any live change, verify access protection on both private paths. Use the exact release handler behind the private gate without overriding incoming IDs or answers. Serve the candidate form on the protected preview path. Verify two distinct fictional requests and one retry of the same ID produce two records and two messages. Check scheduled invocation history separately. Stop if any check fails. Do not remove Access to resolve a failed login.
4. Only after approval and the private checks, generate a fresh cutover config with the final argument `--enable-intake`. Coordinate API and Pages releases. Verify the new API before publishing the HTML. Keep the prior public form available for rollback. If rolling back, disable new writes while retaining the scheduled handler and bindings until all accepted requests are processed.
