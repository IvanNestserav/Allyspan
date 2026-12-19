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
