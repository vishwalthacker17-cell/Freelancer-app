// Pure, dependency-free form validation for the auth screens. Client-side
// validation improves usability only: Supabase Auth and the database enforce
// the real rules (password policy, unique e-mail, role) on the server.

export type AccountType = 'freelancer' | 'company';

export type FieldErrors<K extends string> = Partial<Record<K, string>>;

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export const PASSWORD_MIN = 8;
// bcrypt (used by Supabase Auth) ignores anything beyond 72 bytes.
export const PASSWORD_MAX = 72;

export function normaliseEmail(value: string): string {
  return value.trim().toLowerCase();
}

export function validateEmail(value: string): string | null {
  const v = normaliseEmail(value);
  if (!v) return 'Enter your email address.';
  if (v.length > 254 || !EMAIL.test(v)) return 'Enter a valid email address.';
  return null;
}

export function validateNewPassword(value: string): string | null {
  if (!value) return 'Choose a password.';
  if (value.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (value.length > PASSWORD_MAX) return `Use at most ${PASSWORD_MAX} characters.`;
  if (!/[A-Za-z]/.test(value) || !/[0-9]/.test(value)) return 'Include at least one letter and one number.';
  return null;
}

export function validateDisplayName(value: string): string | null {
  const v = value.trim();
  if (!v) return 'Enter your name.';
  if (v.length > 80) return 'Use at most 80 characters.';
  return null;
}

export function validateAccountType(value: string | null): value is AccountType {
  return value === 'freelancer' || value === 'company';
}

export type SignUpInput = {
  accountType: AccountType | null;
  displayName: string;
  email: string;
  password: string;
  confirmPassword: string;
};
export type SignUpField = 'accountType' | 'displayName' | 'email' | 'password' | 'confirmPassword';

export function validateSignUp(input: SignUpInput): FieldErrors<SignUpField> {
  const errors: FieldErrors<SignUpField> = {};
  if (!validateAccountType(input.accountType)) errors.accountType = 'Choose Freelancer or Company.';
  const name = validateDisplayName(input.displayName);
  if (name) errors.displayName = name;
  const email = validateEmail(input.email);
  if (email) errors.email = email;
  const pw = validateNewPassword(input.password);
  if (pw) errors.password = pw;
  else if (input.confirmPassword !== input.password) errors.confirmPassword = 'The passwords do not match.';
  return errors;
}

export function validateLogin(input: { email: string; password: string }): FieldErrors<'email' | 'password'> {
  const errors: FieldErrors<'email' | 'password'> = {};
  const email = validateEmail(input.email);
  if (email) errors.email = email;
  if (!input.password) errors.password = 'Enter your password.';
  return errors;
}

export function validatePasswordChange(input: { password: string; confirmPassword: string }): FieldErrors<'password' | 'confirmPassword'> {
  const errors: FieldErrors<'password' | 'confirmPassword'> = {};
  const pw = validateNewPassword(input.password);
  if (pw) errors.password = pw;
  else if (input.confirmPassword !== input.password) errors.confirmPassword = 'The passwords do not match.';
  return errors;
}
