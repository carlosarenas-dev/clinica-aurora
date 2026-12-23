import { addDays, hhmm, limaDateTime, limaDayRange, minutes, toLima } from './time.js';

describe('hora de Lima', () => {
  it('convierte de Lima a UTC y de vuelta', () => {
    const d = limaDateTime('2026-12-31', '22:15');
    expect(d.toISOString()).toBe('2027-01-01T03:15:00.000Z');
    expect(toLima(d)).toEqual({ date: '2026-12-31', time: '22:15', weekday: 4 });
  });
  it('el día va de medianoche a medianoche de Lima', () => {
    const { start, end } = limaDayRange('2026-12-12');
    expect([start.toISOString(), end.toISOString()]).toEqual(['2026-12-12T05:00:00.000Z', '2026-12-13T05:00:00.000Z']);
  });
  it('suma días cruzando de año', () => expect(addDays('2026-12-28', 7)).toBe('2027-01-04'));
  it('minutos y HH:mm son inversos', () => expect(hhmm(minutes('09:45'))).toBe('09:45'));
});
