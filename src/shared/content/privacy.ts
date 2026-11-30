// SINGLE module for all privacy / consent wording shown to users, so that legal
// review changes one file. EVERYTHING HERE IS PROVISIONAL, NOT LEGAL COPY.
//
// Hard rules (blueprint section 8.3):
//  * never claim "we don't store your information" (the app stores account,
//    profile, work and CV data, and a verification provider may process the PAN);
//  * only describe what the implementation really does, and say plainly what is
//    not decided yet (no verification provider is selected or contracted);
//  * never imply that a format check or a demo result is real verification.
// A test (npm run test:lib) fails if a forbidden claim appears in this file.
import { GST_NOTICE_VERSION } from '../../../supabase/functions/_shared/gstin.ts';
import { PAN_NOTICE_VERSION } from '../../../supabase/functions/_shared/pan.ts';

export const PRIVACY_COPY_STATUS = 'provisional-not-legal-approved' as const;

export { PAN_NOTICE_VERSION };

export type PanMode = 'unavailable' | 'sandbox' | 'provider';

type Notice = { title: string; paragraphs: string[]; consentLabel: string | null };

/** Shown on the PAN step. `unavailable` collects nothing; `sandbox` is for demos only. */
export const PAN_NOTICES: Record<PanMode, Notice> = {
  unavailable: {
    title: 'PAN verification is not available yet',
    paragraphs: [
      'The marketplace asks freelancers for a PAN verification step. The identity-verification service has not been set up yet, so we are not collecting or sending your PAN anywhere.',
      'We will record that this step is pending. You can continue with your profile now and complete verification when it becomes available. Until then you will not be shown as verified.',
    ],
    consentLabel: null,
  },
  sandbox: {
    title: 'Demo verification (test environment only)',
    paragraphs: [
      'This is a demo environment. Only the synthetic test values shown on screen are accepted; please do not enter a real PAN here.',
      'A demo result is labelled "Demo only" and is not a real identity verification.',
    ],
    consentLabel: 'I understand this is a demo and I will only use the synthetic test values.',
  },
  provider: {
    title: 'How we use your PAN',
    paragraphs: [
      'We use your PAN only to request identity verification. It is sent securely to our server and then to the authorised verification provider named at the time of the request.',
      'Provisional statement: our platform is designed not to keep your full PAN in its application database after the request completes. This will be confirmed against the final implementation and the provider\'s terms before launch. The verification provider may process or retain your PAN under its own stated terms, which will be linked here.',
      'Your PAN is never shown to employers or other users. We do store the account, profile, work and CV information needed to run your profile, applications and projects.',
    ],
    consentLabel: 'I have read this and agree to my PAN being sent for identity verification.',
  },
};

/**
 * "What is kept and who can see it", shown on the PAN step in every mode (usability test, Prompt 32: users could not
 * tell what is stored). Describes only what the implementation does; the provider line stays provisional.
 */
export const PAN_WHAT_IS_KEPT: Record<PanMode, string[]> = {
  unavailable: [
    'Your PAN is not collected while the verification service is not set up.',
    'We keep only that this step is pending and when it was recorded.',
    'Companies and other users never see your PAN or your verification details.',
  ],
  sandbox: [
    'We keep your verification status, the service that checked it, a reference number and the date.',
    'Your PAN is checked by the demo service on our server. It is not saved in your profile, applications or app data.',
    'Companies and other users never see your PAN or your verification details.',
  ],
  provider: [
    'We keep your verification status, the provider that checked it, a reference number and the date.',
    'Provisional: our platform is designed not to keep your full PAN after the request completes; the verification provider may process or retain it under its own terms.',
    'Companies and other users never see your PAN or your verification details.',
  ],
};

/** What each verification state means, in plain words. Never "verified" for a format check or a demo. */
export const VERIFICATION_STATE_TEXT: Record<string, { label: string; detail: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }> = {
  not_started: { label: 'Not started', detail: 'You have not started PAN verification.', tone: 'neutral' },
  format_checked: { label: 'Format checked, not identity verified', detail: 'The PAN has the right shape. This does not prove your identity.', tone: 'warning' },
  pending: { label: 'Verification pending', detail: 'The verification request is being processed.', tone: 'info' },
  verified: { label: 'Verified by provider', detail: 'Your identity was verified by the verification provider.', tone: 'success' },
  failed: { label: 'Verification failed', detail: 'We could not verify this PAN. Check the number and try again.', tone: 'danger' },
  needs_support: { label: 'Needs manual support', detail: 'We could not complete verification automatically. Please contact support.', tone: 'warning' },
  unavailable: { label: 'Verification unavailable / pending setup', detail: 'The verification service is not set up yet. Your PAN has not been collected.', tone: 'warning' },
  demo_verified: { label: 'Demo only, not verified', detail: 'A test value was accepted by the demo adapter. This is not a real verification.', tone: 'warning' },
};

// ---- Company: GSTIN ----------------------------------------------------------------------------

export { GST_NOTICE_VERSION };

export const GST_WHY_REQUIRED =
  'Freelancers need to know a real business is behind a job post. We ask for your GSTIN so a company can be checked against an authorised verification service before it publishes jobs. Until your company is verified you can set up your profile, but you cannot publish jobs.';

export const GST_HOW_USED = [
  'We send your GSTIN from our server to the authorised verification service and compare the business name it returns with the company name you entered. We store only the result: the state, the provider, a reference, the time, and whether the name matched and the registration is active. We do not store the business name or other details the provider returns.',
  'Your GSTIN contains your business PAN, so we treat it as private. It is never shown on job cards or to freelancers. We do store your company profile and the contact details you enter here to run your account, and the verification provider may process or retain the GSTIN under its own terms.',
];

/** Shown on the GSTIN field: a format check only. */
export const GSTIN_FORMAT_NOTE = 'Format check only: this confirms the GSTIN is written correctly, not that it belongs to your business.';

export const GST_NOTICES: Record<PanMode, Notice> = {
  unavailable: {
    title: 'GST verification is not available yet',
    paragraphs: [
      'The GST verification service has not been set up yet, so your GSTIN has not been sent anywhere. We will record that this step is pending.',
      'You can finish setting up your company now. You will not be shown as verified, and you cannot publish jobs until verification is completed.',
    ],
    consentLabel: null,
  },
  sandbox: {
    title: 'Demo verification (test environment only)',
    paragraphs: [
      'This is a demo environment. Only the synthetic test GSTINs shown on screen are accepted. Please do not use a real GSTIN here.',
      'A demo result is labelled "Demo only" and is not a real verification. It never gives your company a verified badge.',
    ],
    consentLabel: 'I understand this is a demo and I am using only the synthetic test GSTINs.',
  },
  provider: {
    title: 'How we use your GSTIN',
    paragraphs: GST_HOW_USED,
    consentLabel: 'I have read this and agree to my GSTIN being sent for verification.',
  },
};

/** Company verification states in plain words. A format check or a demo is never shown as verified. */
export const GST_STATE_TEXT: Record<string, { label: string; detail: string; next: string; tone: 'neutral' | 'info' | 'success' | 'warning' | 'danger' }> = {
  not_started: { label: 'Not submitted', detail: 'You have not started GST verification.', next: 'Review the notice below and submit your GSTIN for verification.', tone: 'neutral' },
  format_checked: { label: 'Format checked, not verified', detail: 'The GSTIN is written correctly. That does not prove it belongs to your business.', next: 'Submit it for verification to continue.', tone: 'warning' },
  pending: { label: 'Verification pending', detail: 'The verification service is still processing your request.', next: 'Check again in a little while. You do not need to submit again.', tone: 'info' },
  verified: { label: 'Verified by provider', detail: 'The verification provider confirmed this GSTIN and a matching business name.', next: 'You can publish jobs.', tone: 'success' },
  failed: { label: 'Failed, needs attention', detail: 'We could not verify this GSTIN for your company.', next: 'Check the GSTIN and company name in your details, correct them, then submit again.', tone: 'danger' },
  needs_support: { label: 'Needs attention: manual support', detail: 'We could not complete verification automatically.', next: 'Try again later. If it keeps happening, contact support.', tone: 'warning' },
  unavailable: { label: 'Verification unavailable / pending setup', detail: 'The verification service is not set up yet. Your GSTIN has not been sent anywhere.', next: 'You can continue setting up. Publishing stays off until verification is available and completed.', tone: 'warning' },
  demo_verified: { label: 'Demo verified (demo only)', detail: 'A synthetic test GSTIN was accepted by the demo adapter. This is not a real verification.', next: 'In this demo environment you can try publishing. It would not be allowed in production.', tone: 'warning' },
};

/** Reasons a verification failed, by stored code (fixed codes, no provider data). */
export const GST_FAILURE_TEXT: Record<string, string> = {
  gstin_not_found: 'The GSTIN was not found by the verification service.',
  gstin_inactive: 'The GSTIN is registered but is not active.',
  name_mismatch: 'The business name on record does not match the company name you entered.',
  identity_not_returned: 'The verification service did not return enough information to compare.',
  missing_reference: 'The verification service did not return a reference.',
  provider_error: 'The verification service had a problem. Nothing was marked as verified.',
  sandbox_synthetic_values_only: 'Only the synthetic demo GSTINs are accepted in this demo environment.',
};

export const COMPANY_CONTACT_NOTICE =
  'Your company email, phone number and address are private. They are never shown on job cards or public pages. Freelancers see your company name, description, city and logo.';

export const PHONE_NOTICE = 'Your phone number is private. Employers only see it after you apply to one of their jobs.';
export const AGE_NOTICE = 'Your age is private and is never used to rank or filter applicants.';
export const LOCATION_NOTICE = 'Enter your city or area only. Please do not enter your home address.';
export const CV_NOTICE =
  'Your CV is stored privately. A company can open it only if you apply to one of its jobs; the CV you submit with an application stays attached to that application even if you upload a new one later.';
