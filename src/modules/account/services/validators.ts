const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const OTP_PATTERN = /^\d{6}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const PINCODE_PATTERN = /^[1-9]\d{5}$/;

export type FieldErrors = Record<string, string>;

export function validateEmailAddress(email: string): string | null {
  const trimmed = email.trim();
  if (trimmed.length === 0) {
    return 'Email address is required.';
  }
  if (trimmed.length > 200 || !EMAIL_PATTERN.test(trimmed)) {
    return 'Enter a valid email address.';
  }
  return null;
}

export function validateLoginForm(email: string, password: string): FieldErrors {
  const errors: FieldErrors = {};
  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }
  if (password.length === 0) {
    errors.password = 'Enter your password.';
  }
  return errors;
}

export function validateOtpRequestForm(email: string): FieldErrors {
  const errors: FieldErrors = {};
  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }
  return errors;
}

export function validateOtpVerifyForm(email: string, otp: string): FieldErrors {
  const errors = validateOtpRequestForm(email);
  if (!OTP_PATTERN.test(otp.trim())) {
    errors.otp = 'Enter the 6-digit OTP code.';
  }
  return errors;
}

export function validateRegisterForm(input: {
  name: string;
  email: string;
  password: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) {
    errors.name = 'Name must be between 2 and 100 characters.';
  }
  const emailError = validateEmailAddress(input.email);
  if (emailError) {
    errors.email = emailError;
  }
  if (input.password.length < 8) {
    errors.password = 'Password must be at least 8 characters.';
  }
  return errors;
}

export function validateForgotPasswordRequestForm(email: string): FieldErrors {
  const errors: FieldErrors = {};
  const emailError = validateEmailAddress(email);
  if (emailError) {
    errors.email = emailError;
  }
  return errors;
}

export function validateResetPasswordForm(input: {
  email: string;
  code: string;
  newPassword: string;
  confirmPassword: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const emailError = validateEmailAddress(input.email);
  if (emailError) {
    errors.email = emailError;
  }
  if (!OTP_PATTERN.test(input.code.trim())) {
    errors.code = 'Enter the 6-digit reset code.';
  }
  if (input.newPassword.length < 8) {
    errors.newPassword = 'Password must be at least 8 characters.';
  }
  if (input.confirmPassword !== input.newPassword) {
    errors.confirmPassword = 'Passwords do not match.';
  }
  return errors;
}

export function validateProfileForm(input: {
  name: string;
  email: string;
  birth_date: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  const name = input.name.trim();
  if (name.length < 2 || name.length > 100) {
    errors.name = 'Name must be between 2 and 100 characters.';
  }
  const email = input.email.trim();
  if (email.length > 0 && !EMAIL_PATTERN.test(email)) {
    errors.email = 'Enter a valid email address.';
  }
  const birthDate = input.birth_date.trim();
  if (birthDate.length > 0) {
    if (!DATE_PATTERN.test(birthDate)) {
      errors.birth_date = 'Use YYYY-MM-DD format.';
    } else {
      const parsed = new Date(`${birthDate}T00:00:00.000Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== birthDate) {
        errors.birth_date = 'Enter a valid calendar date.';
      }
    }
  }
  return errors;
}

export function validateAddressForm(input: {
  label: string;
  line1: string;
  city: string;
  state: string;
  pincode: string;
}): FieldErrors {
  const errors: FieldErrors = {};
  if (input.label.trim().length < 1 || input.label.trim().length > 50) {
    errors.label = 'Enter a short label (e.g. Home, Work).';
  }
  if (input.line1.trim().length < 3 || input.line1.trim().length > 200) {
    errors.line1 = 'Street address must be at least 3 characters.';
  }
  if (input.city.trim().length < 2) {
    errors.city = 'Enter a valid city name.';
  }
  if (input.state.trim().length < 2) {
    errors.state = 'Enter a valid state name.';
  }
  if (!PINCODE_PATTERN.test(input.pincode.trim())) {
    errors.pincode = 'Enter a valid 6-digit Indian pincode.';
  }
  return errors;
}
