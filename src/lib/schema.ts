export type ApplicationStatus =
  | 'not_started'
  | 'applied'
  | 'waitlisted'
  | 'rejected'
  | 'accepted'
  | 'needs_more_info';

export type ProviderType =
  | 'licensed-daycare'
  | 'homecare'
  | 'nursery-school'
  | 'other';

export interface Provider {
  id: string;
  name: string;
  type: ProviderType;
  address: string;
  coordinates: { lat: number; lng: number } | null;
  distance_km: number | null;
  phone: string;
  email: string;
  website: string;
  one_list_url: string;
  accepts_infant: boolean;
  min_age_months: number | null;
  max_age_months: number | null;
  monthly_fee_estimate: number | null;
  subsidy_available: boolean | null;
  sources: string[];
  application_status: ApplicationStatus;
  applied_at: string | null;
  notes: string;
  last_updated: string;
}

export function emptyProvider(id: string): Provider {
  return {
    id,
    name: '',
    type: 'other',
    address: '',
    coordinates: null,
    distance_km: null,
    phone: '',
    email: '',
    website: '',
    one_list_url: '',
    accepts_infant: false,
    min_age_months: null,
    max_age_months: null,
    monthly_fee_estimate: null,
    subsidy_available: null,
    sources: [],
    application_status: 'not_started',
    applied_at: null,
    notes: '',
    last_updated: new Date().toISOString().split('T')[0],
  };
}
