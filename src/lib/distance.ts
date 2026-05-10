import 'dotenv/config';

export function haversine(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLng = ((lng2 - lng1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function distanceFromHome(coords: { lat: number; lng: number }): number {
  const homeLat = parseFloat(process.env.HOME_LAT ?? '0');
  const homeLng = parseFloat(process.env.HOME_LNG ?? '0');
  return Math.round(haversine(homeLat, homeLng, coords.lat, coords.lng) * 10) / 10;
}
