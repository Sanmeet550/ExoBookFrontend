/**
 * Filter engine for the Odoo-style search: conditions on a record's fields, by field type.
 *
 *   condition = { field, operator, value, value2 }      e.g. { field: 'expected_revenue', operator: '>', value: 10000 }
 *   domain    = { match: 'all' | 'any', conditions: [...] }
 *
 * Values may be tokens resolved when the filter runs: '$uid' (signed-in user id) and, for dates,
 * '$today', '$month_start', '$month_end', '$prev_month_start', '$prev_month_end', '$year_start'.
 * Dates and date-times are compared as calendar days of the user's time zone.
 */
import { formatDate, toDateInputValue, todayInUserZone } from '../../utils/dateTime';

export const OPERATORS = {
  text: [
    ['ilike', 'contains'], ['not ilike', 'does not contain'], ['=', 'is'], ['!=', 'is not'],
    ['set', 'is set'], ['not set', 'is not set'],
  ],
  number: [
    ['=', '='], ['!=', '≠'], ['>', '>'], ['>=', '≥'], ['<', '<'], ['<=', '≤'], ['between', 'is between'],
    ['set', 'is set'], ['not set', 'is not set'],
  ],
  date: [
    ['=', 'is'], ['<', 'is before'], ['>', 'is after'], ['between', 'is between'],
    ['set', 'is set'], ['not set', 'is not set'],
  ],
  many2one: [['in', 'is in'], ['not in', 'is not in'], ['set', 'is set'], ['not set', 'is not set']],
  many2many: [['in', 'contains any of'], ['not in', 'contains none of'], ['set', 'is set'], ['not set', 'is not set']],
  selection: [['in', 'is in'], ['not in', 'is not in'], ['set', 'is set'], ['not set', 'is not set']],
  boolean: [['true', 'is Yes'], ['false', 'is No']],
};

/** Operators of a field type (datetime behaves like date: whole days of the user's zone). */
export const operatorsFor = (type) => OPERATORS[type === 'datetime' ? 'date' : type] || OPERATORS.text;
export const NO_VALUE = new Set(['set', 'not set', 'true', 'false']);

const pad = (n) => String(n).padStart(2, '0');
const dayText = (date) => `${date.getUTCFullYear()}-${pad(date.getUTCMonth() + 1)}-${pad(date.getUTCDate())}`;

/** Resolves '$...' tokens; dates relative to today in the user's time zone. */
export const resolveToken = (value, context = {}) => {
  if (typeof value !== 'string' || !value.startsWith('$')) return value;
  if (value === '$uid') return context.uid ?? null;
  const [y, m] = todayInUserZone().split('-').map(Number);
  switch (value) {
    case '$today': return todayInUserZone();
    case '$month_start': return dayText(new Date(Date.UTC(y, m - 1, 1)));
    case '$month_end': return dayText(new Date(Date.UTC(y, m, 0)));
    case '$prev_month_start': return dayText(new Date(Date.UTC(y, m - 2, 1)));
    case '$prev_month_end': return dayText(new Date(Date.UTC(y, m - 1, 0)));
    case '$year_start': return `${y}-01-01`;
    default: return value;
  }
};

const isEmpty = (value) => value === null || value === undefined || value === '' || (Array.isArray(value) && value.length === 0);
const idOf = (item) => (item && typeof item === 'object' ? item.id : item);
const asList = (value) => (Array.isArray(value) ? value : isEmpty(value) ? [] : [value]);

/** True when the record matches one condition. `textOf(field, row)` gives searchable text (names for relations). */
export const matchCondition = (row, condition, field, context, textOf) => {
  const type = field?.type || 'text';
  const raw = row[condition.field];
  const op = condition.operator;
  if (op === 'set') return !isEmpty(raw) && raw !== false;
  if (op === 'not set') return isEmpty(raw) || raw === false;
  if (op === 'true') return raw === true;
  if (op === 'false') return raw === false || isEmpty(raw);
  const value = resolveToken(condition.value, context);
  const value2 = resolveToken(condition.value2, context);

  switch (type) {
    case 'number': {
      if (isEmpty(raw)) return op === '!=';
      const n = Number(raw);
      const v = Number(value);
      if (op === '=') return n === v;
      if (op === '!=') return n !== v;
      if (op === '>') return n > v;
      if (op === '>=') return n >= v;
      if (op === '<') return n < v;
      if (op === '<=') return n <= v;
      if (op === 'between') return n >= v && n <= Number(value2);
      return false;
    }
    case 'date':
    case 'datetime': {
      if (isEmpty(raw)) return false;
      const day = toDateInputValue(raw); // "YYYY-MM-DD" in the user's zone: compares as text
      if (op === '=') return day === value;
      if (op === '<') return day < value;
      if (op === '>') return day > value;
      if (op === 'between') return day >= value && day <= value2;
      return false;
    }
    case 'many2one':
    case 'many2many':
    case 'selection': {
      const wanted = new Set(asList(value).map((v) => String(idOf(v))));
      const has = asList(raw).some((item) => wanted.has(String(idOf(item))));
      return op === 'not in' ? !has : has;
    }
    default: {
      const text = String(textOf ? textOf(field, row) : raw ?? '').toLowerCase();
      const needle = String(value ?? '').toLowerCase();
      if (op === 'ilike') return text.includes(needle);
      if (op === 'not ilike') return !text.includes(needle);
      if (op === '=') return text === needle;
      if (op === '!=') return text !== needle;
      return false;
    }
  }
};

export const matchDomain = (row, domain, fieldsByName, context, textOf) => {
  const conditions = domain?.conditions || [];
  if (conditions.length === 0) return true;
  const test = (condition) => matchCondition(row, condition, fieldsByName[condition.field], context, textOf);
  return domain.match === 'any' ? conditions.some(test) : conditions.every(test);
};

/** Human text of a condition, e.g. "Expected Revenue > 10,000" or "Stage is in New, Won". */
export const describeCondition = (condition, field, valueLabel = (v) => v) => {
  const label = field?.label || condition.field;
  const operatorLabel = (operatorsFor(field?.type).find(([op]) => op === condition.operator) || [])[1] || condition.operator;
  if (NO_VALUE.has(condition.operator)) return `${label} ${operatorLabel}`;
  const show = (value) => {
    const resolved = typeof value === 'string' && value.startsWith('$') ? value : value;
    if (field?.type === 'date' || field?.type === 'datetime') {
      return typeof resolved === 'string' && resolved.startsWith('$') ? resolved.slice(1).replace(/_/g, ' ') : formatDate(resolved);
    }
    if (Array.isArray(resolved)) return resolved.map(valueLabel).join(', ');
    if (field?.type === 'number') return Number(resolved).toLocaleString();
    return valueLabel(resolved);
  };
  if (condition.operator === 'between') return `${label} ${operatorLabel} ${show(condition.value)} and ${show(condition.value2)}`;
  return `${label} ${operatorLabel} ${show(condition.value)}`;
};

/** Is the condition complete enough to apply? */
export const isConditionReady = (condition) => {
  if (!condition.field || !condition.operator) return false;
  if (NO_VALUE.has(condition.operator)) return true;
  if (Array.isArray(condition.value)) return condition.value.length > 0;
  if (isEmpty(condition.value)) return false;
  return condition.operator !== 'between' || !isEmpty(condition.value2);
};
