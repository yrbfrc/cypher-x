import { all, create } from 'mathjs';
import { UserError } from '../core/errors.js';

const math = create(all);
const evaluateSafe = math.evaluate.bind(math);

// Lock down functions that could be used to escape the expression sandbox.
const blocked = () => {
  throw new Error('Function is disabled');
};
math.import(
  {
    import: blocked,
    createUnit: blocked,
    reviver: blocked,
    evaluate: blocked,
    parse: blocked,
    simplify: blocked,
    derivative: blocked,
    resolve: blocked,
  },
  { override: true },
);

export function calculate(expression) {
  const expr = String(expression).trim();
  if (!expr) throw new UserError('Give me something to calculate.');
  if (expr.length > 200) throw new UserError('That expression is too long.');
  try {
    const result = evaluateSafe(expr);
    if (typeof result === 'function' || result === undefined) throw new Error('not a value');
    return math.format(result, { precision: 14 });
  } catch {
    throw new UserError('🧮 I could not evaluate that expression.');
  }
}
