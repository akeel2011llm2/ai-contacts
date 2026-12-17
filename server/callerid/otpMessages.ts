/**
 * Turn a rejected OTP request/verification returned by Truecaller's
 * sendOnboardingOtp / verifyOnboardingOtp into a message the UI can show.
 *
 * The API often answers HTTP 200 with an error status in the body
 * (e.g. {"status":20003,"message":"Verification failed"}), so the body
 * message is the source of truth when present.
 */
export function otpFailureMessage(
  status: number | null | undefined,
  message: string | null | undefined,
  context: 'request' | 'verify',
): string {
  const msg = (message ?? '').trim();
  if (msg) {
    switch (msg) {
      case 'Verification failed':
        return context === 'request'
          ? 'Truecaller could not start the login for that number. Use a phone number that is registered with a Truecaller account.'
          : 'That code did not match the pending login request.';
      case 'Invalid phone number':
        return 'Enter a valid phone number.';
      case 'Phone number limit reached':
        return 'That number is at the Truecaller limit. Try a different number.';
      case 'Secret token pending':
        return 'That number already has a pending login. Try again later.';
      case 'Unavailable for legal reasons':
        return 'Truecaller is unavailable for that number/region.';
      default:
        return msg;
    }
  }
  const statusCode = typeof status === 'number' && Number.isFinite(status) ? status : 0;
  return `Truecaller rejected the OTP ${context} (status ${statusCode}).`;
}
