// Static wording for the Plans placeholder. Nothing here is a price, a limit, an entitlement or an action:
// the screen only explains that plans are not enabled and what is under discussion. No I/O, no data.

export const PLANS_STATUS = 'Not enabled for this demo';

export const PLANS_FREE_NOTE = 'Applying to jobs is free for everyone in this demo, with no limit. Nothing on this page can be bought or reserved.';

export type PlanOption = { id: 'monthly' | 'per_application' | 'free_limit'; name: string; idea: string };

/** The three options under discussion. They are ideas, not offers: no price, limit or period is decided. */
export const PLAN_OPTIONS: PlanOption[] = [
  { id: 'monthly', name: 'Option A: monthly unlimited applications', idea: 'A recurring fee for applying as often as you like.' },
  { id: 'per_application', name: 'Option B: pay per application', idea: 'A fee each time you apply.' },
  { id: 'free_limit', name: 'Option C: free limit, then pay', idea: 'A number of free applications, then a fee to continue.' },
];

export const PLANS_UNDECIDED = 'The team has not chosen a model, a price or any limit. Nothing is decided, and no plan will change how the app works today.';

export const PLANS_PAYMENTS_NOTE =
  'No payment is taken and no payment details are collected here. The project milestone tracker is not escrow and does not protect payments.';
