# Buffer queue pilot (non-deploying)

This branch is a cloud-readiness test, not a publisher. It makes no writes to Buffer and never schedules a social post. Its branch-specific GitHub Actions workflow uses artificial fixture data only; no secrets or real channel IDs are present. It does not change existing schedules.

Run locally on Node.js 22: `node --test buffer-pilot/pilot.test.mjs`.

The first real check should be a read-only request with the official Buffer API from a private runtime. Use a scoped key if available; keys and organization/channel configuration go in host secrets, never source, conversations or public Actions logs. The key used by a ChatGPT connector is not assumed to be available to a different runtime. The input backlog must be a private approved manifest with an authorized channel ID, post ID, caption and provider-compatible assets. No unpublished creative should be copied to this public repository.

Only consider a live pilot after verifying read-only connectivity, the selected channel’s queue limit, automatic publishing support, an approved backlog and a private persistent ledger that reconciles Buffer and alternate publishers. Keep one writer per channel or use a lock shared across publishers; skip ambiguous writes until reconciliation, confirm the Buffer queue receipt and then verify native publication. A rehearsal does not prove a live refill works.

API: https://developers.buffer.com/guides/posts-and-scheduling.html
