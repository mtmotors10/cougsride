# CougsRide

[Open the live CougsRide app](https://cougsride.vercel.app/)

CougsRide is a carpool board for Washington State University students. Drivers can post and manage rides. Passengers can search by destination and departure date, request a seat, and check whether the driver accepted or declined. Accepting a request reduces the available seats.

## Run locally

Use Node.js 20.9 or newer. Install dependencies with `npm ci`. Apply [the database schema](supabase/schema.sql) in a dedicated Supabase project and turn off **Confirm email** for the course demo. Add the project URL and publishable key to `.env.local` as `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`. Run `npm run dev` and visit `http://localhost:3000`.

Import the public repository in Vercel as a Next.js project and add the same two variables to the production deployment.

Made for MIS325
