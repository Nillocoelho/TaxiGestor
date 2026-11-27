/** @jest-environment node */
import { formatBRL, parseMoney, paymentStatus, centsToInput } from '@/domain/money';
import { directionsUrl, searchUrl, splitRoute, whatsappUrl } from '@/domain/maps';
import { averageConsumption, estimatedRangeKm } from '@/domain/fuel';
import { addFix, trackDistance, haversineM, type TrackState } from '@/domain/gps';
import { checkReplacementCompatibility, isValidPlate } from '@/domain/vehicles';
import { addDays, parseBRDate, parseTimeInput, periodRange, relativeDayLabel } from '@/domain/dates';

describe('money', () => {
  it('formats BRL', () => {
    expect(formatBRL(4000)).toBe('R$ 40,00');
    expect(formatBRL(123456)).toBe('R$ 1.234,56');
  });
  it.each([
    ['40', 4000],
    ['40,5', 4050],
    ['R$ 1.234,56', 123456],
    ['1.200', 120000],
    ['12.50', 1250],
    ['abc', null],
    ['', null],
    ['-5', null],
  ])('parseMoney(%s)', (input, cents) => {
    expect(parseMoney(input)).toBe(cents);
  });
  it('round-trips input text', () => {
    expect(centsToInput(4050)).toBe('40,50');
    expect(parseMoney(centsToInput(99))).toBe(99);
  });
  it('computes payment status for partial payments', () => {
    expect(paymentStatus(4000, 0)).toBe('pendente');
    expect(paymentStatus(4000, 1000)).toBe('parcial');
    expect(paymentStatus(4000, 4000)).toBe('pago');
    expect(paymentStatus(0, 0)).toBe('pago');
  });
});

describe('dates', () => {
  it('parses Brazilian input', () => {
    expect(parseBRDate('28/11', '2026-11-27')).toBe('2026-11-28');
    expect(parseBRDate('31/02/2026')).toBeNull();
    expect(parseTimeInput('7')).toBe('07:00');
    expect(parseTimeInput('7h30')).toBe('07:30');
    expect(parseTimeInput('25:00')).toBeNull();
  });
  it('builds week and month ranges', () => {
    expect(periodRange('semana', '2026-11-27')).toEqual({ start: '2026-11-23', end: '2026-11-29' });
    expect(periodRange('mes', '2026-02-10')).toEqual({ start: '2026-02-01', end: '2026-02-28' });
  });
  it('labels relative days', () => {
    expect(relativeDayLabel('2026-11-28', '2026-11-27')).toBe('Amanhã');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('maps', () => {
  it('encodes search and directions URLs', () => {
    expect(searchUrl({ address: 'Rua das Trincheiras, 410' })).toBe(
      'https://www.google.com/maps/search/?api=1&query=Rua%20das%20Trincheiras%2C%20410',
    );
    const url = directionsUrl({ destination: { address: 'Rodoviária CG' }, waypoints: [{ address: 'A' }, { address: 'B' }] });
    expect(url).toContain('destination=Rodovi%C3%A1ria%20CG');
    expect(url).toContain('waypoints=A%7CB');
    expect(url).not.toContain('origin=');
  });
  it('prefers coordinates when present', () => {
    expect(searchUrl({ address: 'x', lat: -7.1, lng: -34.8 })).toContain('query=-7.1%2C-34.8');
  });
  it('splits long routes into legs that chain', () => {
    const stops = Array.from({ length: 12 }, (_, i) => ({ address: `P${i}` }));
    const legs = splitRoute(stops, 3);
    expect(legs).toHaveLength(3);
    expect(legs[0]).toContain('destination=P3');
    expect(legs[1]).toContain('origin=P3');
    expect(legs[2]).toContain('destination=P11');
  });
  it('rejects too many waypoints', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({ address: `W${i}` }));
    expect(() => directionsUrl({ destination: { address: 'D' }, waypoints: many })).toThrow();
  });
  it('builds WhatsApp links with country code', () => {
    expect(whatsappUrl('(83) 98800-1122')).toBe('https://wa.me/5583988001122');
    expect(whatsappUrl('123')).toBeNull();
  });
});

describe('fuel', () => {
  it('uses consecutive full tanks including partial fills', () => {
    const r = averageConsumption([
      { odometerKm: 1000, liters: 40, fullTank: true },
      { odometerKm: 1300, liters: 10, fullTank: false },
      { odometerKm: 1600, liters: 30, fullTank: true },
    ]);
    expect(r.kmPerLiter).toBeCloseTo(15);
    expect(r.intervals).toBe(1);
  });
  it('returns null without two full tanks', () => {
    expect(averageConsumption([{ odometerKm: 1, liters: 30, fullTank: true }]).kmPerLiter).toBeNull();
    expect(estimatedRangeKm(null, 50)).toBeNull();
    expect(estimatedRangeKm(15, 43)).toBe(645);
  });
});

describe('gps', () => {
  const p = (lat: number, lng: number, ts: number, accuracy = 5) => ({ lat, lng, ts, accuracy });
  it('accumulates real movement', () => {
    const d = trackDistance([p(-7.1, -34.85, 0), p(-7.101, -34.85, 10_000), p(-7.102, -34.85, 20_000)]);
    expect(d).toBeGreaterThan(200);
    expect(d).toBeLessThan(240);
  });
  it('ignores imprecise fixes, jumps and jitter while parked', () => {
    let s: TrackState = { distanceM: 0, last: null };
    s = addFix(s, p(-7.1, -34.85, 0)).state;
    expect(addFix(s, p(-7.2, -34.85, 1000, 5)).reason).toBe('salto');
    expect(addFix(s, p(-7.1001, -34.85, 1000, 80)).reason).toBe('impreciso');
    expect(addFix(s, p(-7.10003, -34.85, 5000, 5)).reason).toBe('parado');
  });
  it('haversine is sane', () => {
    expect(haversineM({ lat: 0, lng: 0 }, { lat: 0, lng: 1 })).toBeCloseTo(111_195, -2);
  });
});

describe('vehicle replacement compatibility', () => {
  it('flags seats that do not exist and trips over capacity', () => {
    const issues = checkReplacementCompatibility(
      [
        { tripId: 'a', tripLabel: 'A', seatKey: 'tc' },
        { tripId: 'b', tripLabel: 'B', seatKey: 'fd' },
      ],
      '4_lugares',
    );
    expect(issues).toHaveLength(1);
    expect(issues[0].tripId).toBe('a');
  });
  it('accepts compatible trips', () => {
    expect(checkReplacementCompatibility([{ tripId: 'a', tripLabel: 'A', seatKey: 'td' }], '5_lugares')).toEqual([]);
  });
  it('validates plates', () => {
    expect(isValidPlate('ABC-1234')).toBe(true);
    expect(isValidPlate('BRA2E19')).toBe(true);
    expect(isValidPlate('12345')).toBe(false);
  });
});
