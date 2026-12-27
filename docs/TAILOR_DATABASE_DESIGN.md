# Tailor Database Design — My Style Closet

## 1. Tailors (`tailor_profiles`)
- `id`: number
- `name`: string
- `profile_image`: string
- `contact_info`: string
- `location`: string
- `service_areas`: string[]
- `experience_years`: number
- `stitching_skills`: string[]
- `services_offered`: string[]
- `rating`: number
- `verification_status`: 'pending' | 'verified' | 'suspended'
- `service_type`: 'local' | 'online' | 'hybrid'
- `account_status`: 'active' | 'inactive'

## 2. Tailor Services (`tailor_services`)
- `id`: number
- `tailor_id`: number
- `name`: string
- `description`: string
- `estimated_days`: number
- `requires_quotation`: boolean
- `available`: boolean

## 3. Availability (`tailor_availability`)
- `id`: number
- `tailor_id`: number
- `date`: string (YYYY-MM-DD)
- `time_slots`: string[]
- `max_capacity`: number
- `booked_count`: number

## 4. Bookings (`tailor_bookings`)
- `id`: number
- `customer_id`: number
- `tailor_id`: number
- `service_id`: number
- `requested_date`: string
- `delivery_date`: string
- `requirements`: string
- `status`: 'Pending' | 'Accepted' | 'Rejected' | 'Confirmed' | 'In Progress' | 'Completed' | 'Cancelled'

## 5. Quotations (`tailor_quotations`)
- `id`: number
- `booking_id`: number
- `tailor_id`: number
- `price_paise`: number
- `additional_charges_paise`: number
- `estimated_delivery_date`: string
- `status`: 'sent' | 'accepted' | 'declined' | 'expired'
