# Freelancer monetisation options (decision document)

Scope: IMPLEMENTATION_MAP PW-01 to PW-04, D-02, T-52. **No model, price, limit or entitlement is approved.** Nothing here is enabled: applying is free and unlimited, there is no checkout, no payment record and no access rule that depends on a plan. This document exists so the team can decide; every number below is deliberately missing.

## 1. Current state (what the app does today)

- Applying is free for every freelancer, with no limit. The only existing apply rules are product rules (one application per job, a CV, the profile checks), never a plan.
- Accounts has a **Plans** page that says "Not enabled for this demo" and describes the three options in words. It has no button that pays, subscribes or reserves anything, no price and no limit.
- No table, function, webhook or provider integration for payments or plans exists.
- The project milestone tracker is **not escrow and not payment protection**. It records agreed terms only and does not hold or move money. Monetisation must never be described as protecting either side's payment.

## 2. The three options from the PRD

| | A. Monthly unlimited applications | B. Pay per application | C. Free limit, then pay |
|---|---|---|---|
| What the freelancer gets | Apply to as many jobs as they like for a recurring fee | Each application costs a fee | A number of free applications, then a fee to continue |
| Price, limit, period | **Not decided** | **Not decided** | **Not decided** (free amount and reset period also undecided) |

### Advantages

- **A:** predictable for heavy users; simple message; revenue recurs; no per-click friction once subscribed.
- **B:** fees follow actual use; light users pay little; easy to explain; no commitment.
- **C:** lets everyone try the product; a natural upgrade moment; limits low-quality mass applying without charging at the start.

### Risks

- **A:** a recurring fee before a freelancer has seen results is a large ask; needs subscription management, cancellation and refund handling; may favour freelancers who can afford it.
- **B:** every application becomes a cost, which can discourage applying and feel like paying for rejection; pushes people towards fewer, safer applications; refund questions when a job closes unread.
- **C:** the limit must be chosen well; a hard stop mid-search is a frustrating moment; people may create extra accounts to reset; needs a clear rule for how and when the free allowance renews.

### Likely effect on marketplace liquidity

Liquidity here means enough applications for companies to hire from, and enough open jobs for freelancers. These are hypotheses to test, not findings.

- **A:** may reduce applications from new and occasional freelancers but raise volume from subscribers; company-side effect depends on whether the extra applications are relevant.
- **B:** likely the largest drag on application volume, especially early, when there are few jobs and trust is still being built; could thin out the pool companies see.
- **C:** the least disruptive at the start (applying stays free for most people) but behaviour near the limit is the key unknown.
- All three also change what companies see: fewer, more deliberate applications may help quality but hurt a cold-start marketplace. Applying free for hackathon users avoids this entirely.

### What user research would validate each

| Option | Questions and evidence to collect |
|---|---|
| A | Do freelancers apply often enough to value "unlimited"? How many applications do active users send per month today? Would they pay before their first hire? What do they compare it with? Willingness to pay (asked, then tested) at several price points, measured by real intent not stated interest |
| B | How do freelancers react to a cost per application? Does it change how many and which jobs they apply to? What do they expect when a job is closed or the company never opens the application? |
| C | What free number feels fair, and what happens when it runs out: upgrade, wait, or leave? How would a limit affect first-time freelancers versus experienced ones? Is the renewal period understood? |
| All | Freelancer share who ever hit a limit in a pilot; company-side hiring rate and applicant quality with and without a charge; legal and tax treatment in India; payment method coverage (UPI, cards); support load from refunds |

### Decision still needed

Which option (or none), whether to charge at all before the marketplace has liquidity, and the price, limit and currency treatment. These belong to the team and to evidence from the research above. Nothing in the repository assumes an answer.

## 3. What is built now and what is deliberately not

| Built | Deliberately not built |
|---|---|
| Plans page under Accounts, labelled "Not enabled for this demo", with the three options described in words | Prices, currencies, conversions, entitlements, application limits |
| A line stating applying is free | Checkout, pay, subscribe, upgrade or "reserve" buttons; simulated success; payment or invoice records |
| This document | Any rule that blocks or throttles a user because of a plan |

A test fails if the Plans content contains a currency symbol, a number of applications, a payment verb used as an action, or a plan-based check in the apply path.

## 4. Server-side entitlements architecture (for later; NOT enabled)

Principle: entitlements live in the database and are enforced by the same server-side functions that already enforce applying. The client may display an entitlement but never decides it.

1. **Catalogue:** `plans` (id, code, state, per-plan rules in a versioned JSON the team approves) and `plan_prices` (provider price reference, currency, amount in integer minor units, active from/to). Amounts exist only after approval.
2. **Subscriptions and balances:** `subscriptions` (user, plan, state, period start/end, provider reference) and, for pay-per-use or limits, an append-only `entitlement_ledger` (user, kind, delta, reason, application id, created at). Balances are derived from the ledger, never edited.
3. **Enforcement point:** `submit_application` (the existing atomic, idempotent RPC) would call one internal function, for example `check_and_consume_entitlement`, in the same transaction. It would return a clear, safe reason code the app can explain. The consume step and the application insert succeed or fail together, so a failed apply never charges and a retry never double-charges.
4. **Row-level security:** users can read only their own subscription and ledger rows; no client write grants; plan and price tables are readable but not writable by clients. Admin changes go through reviewed functions with audit events.
5. **Feature flag:** a single `app_settings` switch (default off). With it off, the function returns "allowed" without reading any plan, so the hackathon behaviour cannot be changed by accident. Turning it on requires the approvals in section 5.
6. **Observability without personal data:** counters only (consumed, refused, errors); no names, no payment details in logs.
7. **Tests required before enabling:** forged requests (another user's balance, negative deltas, replayed webhooks), concurrency (two applications at the limit), atomicity (apply fails, nothing is consumed), refund restores exactly what was consumed, flag off means no behaviour change.

## 5. Future payment safety (design and review BEFORE any implementation)

If the team approves payments, none of the following is optional, and none starts until the team approves a model and a provider.

1. **Legal and compliance review first:** consumer-protection and refund rules, GST and invoicing, data protection for payment data, provider terms, and any payment-aggregator requirements in India. Do not describe fees as "payment protection".
2. **Provider integration:** a licensed payment provider's hosted checkout so card/UPI details never touch our app or database; provider keys only as server secrets; the client receives only a session reference.
3. **Webhook verification:** verify the provider's signature, reject stale or replayed events, process each event id once (idempotency table), and treat the webhook, not the redirect, as the source of truth for payment state.
4. **Transaction history:** an append-only record per payment (provider reference, state, amount in integer minor units, currency, time) visible to its owner, with invoices as the provider or compliance requires. No card numbers.
5. **Refund and cancellation flow:** written rules for cancelling a subscription, what happens to the current period, refund windows and who decides; refunds issued through the provider and recorded in the ledger.
6. **Dispute handling:** a process and owner for chargebacks and complaints, evidence retention, and user-facing contact route.
7. **Security review and test plan:** RLS negative tests, webhook forgery tests, double-submit and race tests, secrets review, and sandbox-only testing with the provider's test mode before any live key exists.
8. **Staged rollout:** feature flag, a small pilot, monitoring, and a rollback plan.

Until all of that exists, the product must not show a price, take a payment or imply that one is coming on a date.

## 6. Open items

- D-02: model and price (team, with user research).
- Legal sign-off and provider choice (nothing selected).
- Whether companies are ever charged (out of scope here; no company monetisation is proposed).
