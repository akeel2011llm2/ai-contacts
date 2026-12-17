export type ExternalProviderId = 'benojir' | 'truecallerjs';
export type CallerIdProviderId = 'local' | ExternalProviderId;

export interface CallerIdCreds {
  installationId: string;
  phoneNumber: string | null;
  /** ISO-3166 alpha-2 region, used as the default when a number has no +country code. */
  countryCode: string;
}

export interface CallerIdentityAddress {
  city: string | null;
  countryCode: string | null;
  timeZone: string | null;
  type: string | null;
}

export interface CallerIdentityPhone {
  value: string;
  type: string | null;
}

export interface CallerIdentityEmail {
  value: string;
  service: string | null;
  caption: string | null;
  type: string | null;
}

export interface CallerIdentitySpam {
  isSpam: boolean;
  score: number | null;
  type: string | null;
}

export interface CallerIdentity {
  provider: ExternalProviderId;
  name: string | null;
  altName: string | null;
  /** Every distinct name reported for the number (primary + other names). */
  names: string[];
  /** Names other than the primary name — the "other names" for this number. */
  otherNames: string[];
  phones: CallerIdentityPhone[];
  addresses: CallerIdentityAddress[];
  emails: CallerIdentityEmail[];
  photoUrl: string | null;
  spam: CallerIdentitySpam | null;
  tags: string[];
  badges: string[];
  score: number | null;
}

export interface CallerIdProviderStatus {
  id: CallerIdProviderId;
  label: string;
  description: string;
  sourceUrl: string | null;
  requiresLogin: boolean;
  connected: boolean;
  account: string | null;
  selected: boolean;
}

export interface CallerIdStatus {
  selected: CallerIdProviderId;
  providers: CallerIdProviderStatus[];
}

export interface ExternalLookup {
  provider: ExternalProviderId;
  providerLabel: string;
  status: 'ok' | 'not_connected' | 'error';
  identity?: CallerIdentity;
  error?: string;
}

export interface OtpRequestResult {
  message: string;
  alreadyLoggedIn?: boolean;
}

export interface OtpVerifyResult {
  message: string;
}
