// Uses Nominatim (OpenStreetMap) — free, no API key, no billing required.
// Rate limit: 1 request/second (enforced by caller via 1100ms delay).

interface NominatimResult {
  lat: string;
  lon: string;
  display_name: string;
}

export async function geocodeAddress(
  address: string
): Promise<{ lat: number; lng: number } | null> {
  const url =
    `https://nominatim.openstreetmap.org/search?` +
    `q=${encodeURIComponent(address)}&format=json&limit=1&countrycodes=ca`;

  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'waterloo-daycare-finder/1.0 (personal project)',
        'Accept-Language': 'en',
      },
    });

    if (!res.ok) {
      console.warn(`[geocode] HTTP ${res.status} for: ${address}`);
      return null;
    }

    const data = (await res.json()) as NominatimResult[];
    if (!data.length) {
      console.warn(`[geocode] No result for: ${address}`);
      return null;
    }

    return { lat: parseFloat(data[0].lat), lng: parseFloat(data[0].lon) };
  } catch (err) {
    console.error(`[geocode] Error for: ${address}`, err);
    return null;
  }
}
