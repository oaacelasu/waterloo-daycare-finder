import 'dotenv/config';

export async function geocodeAddress(
  address: string
): Promise<{ lat: number; lng: number } | null> {
  const key = process.env.GOOGLE_MAPS_API_KEY;
  if (!key) {
    console.warn('[geocode] GOOGLE_MAPS_API_KEY not set — skipping');
    return null;
  }

  const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(address)}&key=${key}`;
  try {
    const res = await fetch(url);
    const data = (await res.json()) as {
      status: string;
      results: { geometry: { location: { lat: number; lng: number } } }[];
    };
    if (data.status !== 'OK' || !data.results.length) {
      console.warn(`[geocode] No result for: ${address} (status: ${data.status})`);
      return null;
    }
    return data.results[0].geometry.location;
  } catch (err) {
    console.error(`[geocode] Error for: ${address}`, err);
    return null;
  }
}
