import 'leaflet/dist/leaflet.css';
import './globals.css';

export const metadata = {
  title: 'CougsRide | WSU Carpooling',
  description: 'Find and offer carpools around Pullman and beyond.',
};

export default function RootLayout({ children }) {
  return <html lang="en"><body>{children}<footer>Made for MIS325.</footer></body></html>;
}
