# Email confirmation and auth redirects (Supabase setup)

> **Hackathon mode (current): immediate registration.** "Confirm email" is turned OFF in the hosted project
> (Authentication → Sign In / Providers → Email). Sign-up returns a real Supabase session, the sign-up trigger creates
> the profile with the chosen role, and the app opens the role's dashboard with "Account created successfully" and a
> "Finish setting up your profile" prompt. This is an intentional, temporary reduction in email-verification security.
> No other auth or security setting changes. If sign-up returns no session (confirmation still on), the app stays on
> the sign-up page and says so; it never fakes a sign-in. To restore verification after the hackathon, turn
> "Confirm email" back ON: the callback route, check-inbox screen and resend flow below are still in place.

## How the app returns from emails
- Sign-up and "Resend confirmation email" send `emailRedirectTo = <current origin>/auth/callback`:
  - `https://workola.vercel.app/auth/callback` in production;
  - `http://localhost:8081/auth/callback` in local development;
  - `freelancerapp://auth/callback` on native.
- Password reset sends `<origin>/update-password` (unchanged).
- `app/auth/callback.tsx` (`AuthCallbackScreen`) completes the link with the existing Supabase client:
  - `?code=` (PKCE, the default template): `exchangeCodeForSession` (supabase-js may already have done it on load);
  - `?token_hash=&type=email` (the recommended template below): `verifyOtp({ token_hash, type })`;
  - `?error_code=otp_expired` and other errors: a clear message plus a resend form.
- After confirming, it shows "Email confirmed" and continues to `/`, which routes by the account's own role:
  - new accounts continue to the existing onboarding (freelancer or company);
  - onboarded accounts go to the Freelancer or Employer Dashboard.
- Codes and tokens are removed from the address bar immediately and never logged. Confirming never creates an account; the profile and role come from the existing sign-up trigger.

## 1. Required: URL Configuration (Supabase Dashboard → Authentication → URL Configuration)
**Site URL:** `https://workola.vercel.app` (it is currently the default `http://localhost:3000`, which is where production links were sent).

**Redirect URLs** (add all):
```
https://workola.vercel.app/**
http://localhost:8081/**
freelancerapp://**
```
Optional: `https://*-<your-vercel-team>.vercel.app/**` for Vercel preview deployments.

If a redirect is not on this list, Supabase silently falls back to the Site URL. That is the root cause of the localhost:3000 links.

## 2. Recommended: "Confirm signup" email template (Authentication → Email Templates → Confirm signup)
Replace the link so it points at the app with a token hash instead of a one-time `/verify` URL:
```html
<h2>Confirm your Workola account</h2>
<p>Welcome to Workola! Confirm your email address to activate your account.</p>
<p><a href="{{ .RedirectTo }}?token_hash={{ .TokenHash }}&type=email">Confirm email address</a></p>
<p>If you did not create a Workola account, you can ignore this email.</p>
```
Why:
- **Email scanners:** many security scanners (Outlook Safe Links, some Gmail and corporate filters) open links automatically. With the default `{{ .ConfirmationURL }}` that visit uses up the single-use token, so the user's own click gets `otp_expired`. With the token hash, the token is redeemed only by the app's JavaScript after the page loads, and scanners do not run it.
- **Other devices:** the default PKCE link only finishes sign-in in the browser that signed up. The token hash works on any device. With the default link on another device the app now says "Your email is confirmed. Log in to continue."
- **No secrets:** `{{ .RedirectTo }}` is the allow-listed callback; the link contains only the single-use hash. No password, keys or secrets.

Leave "Reset password" on its default template (the `/update-password` flow is unchanged).

## 3. Expiry and sending
- Authentication → Providers → Email:
  - "Confirm email": OFF during the hackathon (see the note at the top); ON again afterwards;
  - "Email OTP expiration" can be 3600 s (1 hour) or up to 86400 s (24 hours).
- Each resend makes older links stop working, so always open the newest email.
- Supabase's built-in email sender is heavily rate-limited (a few emails per hour). For a public launch or demo day, set up custom SMTP (Authentication → SMTP Settings).

## Link vs. code
Confirmation stays **link-based**: email confirmation is unchanged, it uses the same Supabase method, and passwords work the same. The token-hash template removes the scanner problem, so a six-digit OTP flow is not needed. Switching to typed codes would change the sign-up experience and needs a team decision first.
