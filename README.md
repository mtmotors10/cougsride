# CougsRide

[Open the live CougsRide app](https://cougsride.vercel.app/)

CougsRide is a carpool board for Washington State University students. Drivers can post and manage rides. Passengers can search by destination and departure date, request a seat, and check whether the driver accepted or declined. Accepting a request reduces the available seats.

## Run locally

Use Node.js 20.9 or newer. Install dependencies with `npm ci`. Apply [the database schema](supabase/schema.sql) in a dedicated Supabase project and turn off **Confirm email** for the course demo. Add the project URL and publishable key to `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Run `npm run dev` and visit `http://localhost:3000`.

Import the public repository in Vercel as a Next.js project and add the same two variables to the production deployment.

Made for MIS325

## Student access and ride management

Apply [community.sql](supabase/community.sql) after the base schema. It adds vehicle details and the student-access queue. The two pre-existing classroom demo accounts retain access for grading. Other users must sign up with a WSU address and request access. In Supabase, review the pending rows in `public.student_access`. Confirm email ownership through a message to the school address and independently confirm current enrollment before setting that row's status to `approved`. The app keeps pending and other unapproved accounts out of the ride board. An email domain alone does not prove enrollment.

Drivers can mark a ride complete after its departure.

Apply [public-browse.sql](supabase/public-browse.sql) after the community migration to allow signed-out and unapproved visitors to browse ride summaries for common destinations. The public results omit driver identities, exact pickup details, and vehicle information. Requests and new listings still require approved access.

Apply [product.sql](supabase/product.sql) last. It adds pending-request cancellation, labels demonstration rides, and supports an optional contact email shared only with the other participant in a confirmed ride.

Apply [audit.sql](supabase/audit.sql) after product.sql to let a passenger release their own pending or confirmed seat before departure. Booking approval and cancellation use the same ride lock to keep seat availability consistent.
