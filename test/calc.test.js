import { describe, expect, it } from 'vitest';
import { calculate } from '../src/lib/calc.js';

describe('calculate', () => {
  it('evaluates maths and units', () => {
    expect(calculate('2 + 2 * 3')).toBe('8');
    expect(calculate('sqrt(144)')).toBe('12');
    expect(calculate('5 km to m')).toBe('5000 m');
  });
  it('refuses dangerous or invalid input', () => {
    expect(() => calculate('import({a:1}, {})')).toThrow();
    expect(() => calculate('evaluate("1+1")')).toThrow();
    expect(() => calculate('1 +')).toThrow();
    expect(() => calculate('x'.repeat(300))).toThrow(/too long/);
    expect(() => calculate('')).toThrow();
  });
});
