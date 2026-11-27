/**
 * Google Maps URLs (https://developers.google.com/maps/documentation/urls/get-started).
 * No API key needed. Links open the installed Google Maps app, or the browser as fallback.
 */

export interface MapPlace {
  address: string;
  lat?: number | null;
  lng?: number | null;
}

/** Google allows up to 9 waypoints in the app (3 in some mobile browsers). */
export const MAX_WAYPOINTS = 9;

function placeParam(p: MapPlace): string {
  if (p.lat != null && p.lng != null) return `${p.lat},${p.lng}`;
  return p.address.trim();
}

export function searchUrl(place: MapPlace): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(placeParam(place))}`;
}

/**
 * Directions URL. Without `origin`, Google uses the phone's current location.
 * Throws if more waypoints are passed than allowed; use `splitRoute` first.
 */
export function directionsUrl(opts: { destination: MapPlace; origin?: MapPlace; waypoints?: MapPlace[]; navigate?: boolean }): string {
  const waypoints = opts.waypoints ?? [];
  if (waypoints.length > MAX_WAYPOINTS) throw new Error(`Máximo de ${MAX_WAYPOINTS} paradas intermediárias por rota`);
  const params = [`api=1`, `travelmode=driving`, `destination=${encodeURIComponent(placeParam(opts.destination))}`];
  if (opts.origin) params.push(`origin=${encodeURIComponent(placeParam(opts.origin))}`);
  if (waypoints.length) params.push(`waypoints=${encodeURIComponent(waypoints.map(placeParam).join('|'))}`);
  if (opts.navigate) params.push('dir_action=navigate');
  return `https://www.google.com/maps/dir/?${params.join('&')}`;
}

/**
 * Splits an ordered list of stops into legs that each fit Google's waypoint limit.
 * The first leg starts at the current location; every next leg starts where the previous ended.
 */
export function splitRoute(stops: MapPlace[], maxWaypoints = MAX_WAYPOINTS): string[] {
  if (stops.length === 0) return [];
  const urls: string[] = [];
  let origin: MapPlace | undefined;
  let i = 0;
  while (i < stops.length) {
    const chunk = stops.slice(i, i + maxWaypoints + 1);
    const destination = chunk[chunk.length - 1];
    urls.push(directionsUrl({ origin, destination, waypoints: chunk.slice(0, -1) }));
    origin = destination;
    i += chunk.length;
  }
  return urls;
}

/** WhatsApp link for a Brazilian phone number. Opening it is always an explicit driver action. */
export function whatsappUrl(phone: string): string | null {
  let digits = phone.replace(/\D/g, '');
  if (digits.length === 10 || digits.length === 11) digits = `55${digits}`;
  if (digits.length < 12) return null;
  return `https://wa.me/${digits}`;
}

export function telUrl(phone: string): string | null {
  const digits = phone.replace(/[^\d+]/g, '');
  return digits.length >= 8 ? `tel:${digits}` : null;
}
