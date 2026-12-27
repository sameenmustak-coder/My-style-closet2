export interface TailorProfileDto {
  id: number;
  name: string;
  profile_image: string;
  contact_info: string;
  location: string;
  service_areas: string[];
  experience_years: number;
  stitching_skills: string[];
  services_offered: string[];
  rating: number;
  verification_status: 'verified' | 'pending' | 'suspended';
  service_type: 'local' | 'online' | 'hybrid';
  account_status: 'active' | 'inactive';
}

export interface TailorServiceItemDto {
  id: number;
  tailor_id: number;
  name: string;
  description: string;
  estimated_days: number;
  requires_quotation: boolean;
  available: boolean;
}

export interface TailorAvailabilityDto {
  id: number;
  tailor_id: number;
  date: string;
  time_slots: string[];
  max_capacity: number;
  booked_count: number;
}

export type BookingStatus =
  'Pending' | 'Accepted' | 'Rejected' | 'Confirmed' | 'In Progress' | 'Completed' | 'Cancelled';

export interface TailorBookingDto {
  id: number;
  customer_id: number;
  tailor_id: number;
  service_id: number;
  requested_date: string;
  delivery_date: string;
  requirements: string;
  status: BookingStatus;
}

export interface TailorQuotationDto {
  id: number;
  booking_id: number;
  tailor_id: number;
  price_paise: number;
  additional_charges_paise: number;
  estimated_delivery_date: string;
  status: 'sent' | 'accepted' | 'declined' | 'expired';
}

export const MOCK_TAILORS: TailorProfileDto[] = [
  {
    id: 1,
    name: 'Master Ramesh Boutique',
    profile_image:
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&q=80&w=300',
    contact_info: '+91 98765 43210',
    location: 'Gokak, Karnataka',
    service_areas: ['Gokak', 'Belagavi', 'Online'],
    experience_years: 15,
    stitching_skills: ['Blouse', 'Kurti', 'Wedding Lehanga', 'Traditional Wear'],
    services_offered: ['Blouse stitching', 'Kurti stitching', 'Wedding dress stitching'],
    rating: 4.8,
    verification_status: 'verified',
    service_type: 'hybrid',
    account_status: 'active',
  },
  {
    id: 2,
    name: 'Sita Designer Studio',
    profile_image:
      'https://images.unsplash.com/photo-1544005313-94ddf0286df2?auto=format&fit=crop&q=80&w=300',
    contact_info: '+91 91234 56789',
    location: 'Online Studio',
    service_areas: ['Pan India Online'],
    experience_years: 10,
    stitching_skills: ['Custom Dresses', 'Alterations', 'Designer Gowns'],
    services_offered: ['Dress stitching', 'Custom stitching', 'Alterations'],
    rating: 4.6,
    verification_status: 'verified',
    service_type: 'online',
    account_status: 'active',
  },
];

export const MOCK_TAILOR_SERVICES: TailorServiceItemDto[] = [
  {
    id: 101,
    tailor_id: 1,
    name: 'Blouse stitching',
    description: 'Designer princess-cut and traditional heavy-work blouse stitching.',
    estimated_days: 3,
    requires_quotation: true,
    available: true,
  },
  {
    id: 102,
    tailor_id: 1,
    name: 'Wedding dress stitching',
    description: 'Bridal lehengas and heavy embroidered reception gowns.',
    estimated_days: 10,
    requires_quotation: true,
    available: true,
  },
  {
    id: 201,
    tailor_id: 2,
    name: 'Custom stitching',
    description: 'Bespoke western and ethnic dresses tailored to exact measurements.',
    estimated_days: 5,
    requires_quotation: true,
    available: true,
  },
];

export const MOCK_AVAILABILITY: TailorAvailabilityDto[] = [
  {
    id: 1,
    tailor_id: 1,
    date: '2026-12-28',
    time_slots: ['10:00 AM', '02:00 PM', '04:30 PM'],
    max_capacity: 3,
    booked_count: 1,
  },
  {
    id: 2,
    tailor_id: 2,
    date: '2026-12-28',
    time_slots: ['11:00 AM', '03:00 PM'],
    max_capacity: 2,
    booked_count: 0,
  },
];
