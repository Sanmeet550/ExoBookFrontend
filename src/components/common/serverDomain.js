/**
 * Search facets -> server domain (Odoo notation, services/domain.py), for lists that search on the server.
 *
 *   facetsToDomain(facets, fieldsByName, context, nameSearch) -> Promise<domain>
 *
 * The same facets as the in-browser search (useFacetSearch / filterEngine), with the same meaning:
 * - typed search { field, values }: any value (OR), "contains"; on a relation, records whose name contains it
 * - { kind: 'filters', items }: any ready-made filter (OR); { kind: 'custom', domain }: its conditions
 * - every facet must match (AND); group-by facets do not filter
 * Days are the user's time-zone days: a date compares as text, a date-time as the UTC span of that day.
 * nameSearch(relation, text) -> Promise<ids>: records of a related model whose name contains text.
 */
import { NO_VALUE, resolveToken } from './filterEngine';
import { zonedToUtcISO } from '../../utils/dateTime';

// A domain with several top-level terms ("a, b" = a AND b) becomes ONE term ('&', a, b) before it is
// combined, so that OR-ing "date from-to" with another filter keeps the from-to together.
const termCount = (domain) =>
  domain.filter((item) => Array.isArray(item)).length - domain.filter((item) => item === '&' || item === '|').length;
const asTerm = (domain) => {
  const count = termCount(domain);
  return count > 1 ? [...Array(count - 1).fill('&'), ...domain] : domain;
};
const combine = (operator, parts) => {
  const domains = parts.filter((part) => part && part.length).map(asTerm);
  return domains.length ? [...Array(domains.length - 1).fill(operator), ...domains.flat()] : [];
};

export const and = (parts) => combine('&', parts);
export const or = (parts) => combine('|', parts);

const NOTHING = [[0, '=', 1]]; // matches no record (a name search that found nothing)
const idOf = (item) => (item && typeof item === 'object' ? item.id : item);
const asList = (value) => (Array.isArray(value) ? value : value === null || value === undefined || value === '' ? [] : [value]);

const nextDay = (day) => {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date.toISOString().slice(0, 10);
};

/** A user-zone day (or span of days) on a date or date-time field. */
const daySpan = (field, from, to) => {
  if (field.type === 'datetime') {
    return [[field.name, '>=', zonedToUtcISO(from)], [field.name, '<', zonedToUtcISO(nextDay(to))]];
  }
  return [[field.name, '>=', from], [field.name, '<=', to]];
};

/** One condition { field, operator, value, value2 } of a custom or ready-made filter. */
export const conditionDomain = (condition, field, context = {}) => {
  const name = condition.field;
  const type = field?.type || 'text';
  const op = condition.operator;
  if (op === 'set') return [[name, '!=', false]];
  if (op === 'not set') return [[name, '=', false]];
  if (op === 'true') return [[name, '=', true]];
  if (op === 'false') return [[name, '!=', true]]; // No, or not filled in
  if (NO_VALUE.has(op)) return [];
  const value = resolveToken(condition.value, context);
  const value2 = resolveToken(condition.value2, context);
  switch (type) {
    case 'number': {
      if (op === 'between') return and([[[name, '>=', Number(value)]], [[name, '<=', Number(value2)]]]);
      return [[name, op, Number(value)]];
    }
    case 'date':
    case 'datetime': {
      const day = String(value).slice(0, 10);
      if (op === '=') return and([daySpan(field, day, day)]);
      if (op === 'between') return and([daySpan(field, day, String(value2).slice(0, 10))]);
      if (type === 'datetime') {
        return op === '<' ? [[name, '<', zonedToUtcISO(day)]] : [[name, '>=', zonedToUtcISO(nextDay(day))]];
      }
      return [[name, op, day]];
    }
    case 'many2one':
    case 'many2many':
    case 'selection': {
      const ids = asList(value).map(idOf);
      if (op === 'not in') {
        // like the in-browser filter, records without a value are "not in" the list
        return type === 'many2many' ? [[name, 'not in', ids]] : or([[[name, 'not in', ids]], [[name, '=', false]]]);
      }
      return [[name, 'in', ids]];
    }
    default:
      return [[name, op, value ?? '']];
  }
};

const filterDomain = (domain, fieldsByName, context) => {
  const parts = (domain?.conditions || []).map((c) => conditionDomain(c, fieldsByName[c.field], context));
  return domain?.match === 'any' ? or(parts) : and(parts);
};

/** "Search <field> for: <text>" on one field. */
const typedDomain = async (field, text, nameSearch) => {
  if (!field) return [];
  switch (field.type) {
    case 'many2one':
    case 'many2many': {
      const ids = await nameSearch(field.relation, text);
      return ids.length ? [[field.name, 'in', ids]] : NOTHING;
    }
    case 'selection': {
      const needle = String(text).toLowerCase();
      const keys = Object.entries(field.options || {})
        .filter(([key, label]) => String(label).toLowerCase().includes(needle) || String(key).toLowerCase().includes(needle))
        .map(([key]) => key);
      return keys.length ? [[field.name, 'in', keys]] : NOTHING;
    }
    case 'number': {
      const number = Number(String(text).replace(/,/g, ''));
      return Number.isFinite(number) ? [[field.name, '=', number]] : NOTHING;
    }
    default:
      return [[field.name, 'ilike', text]];
  }
};

export const facetsToDomain = async (facets, fieldsByName, context, nameSearch) => {
  const parts = await Promise.all((facets || []).filter((facet) => facet.kind !== 'groupby').map(async (facet) => {
    if (facet.kind === 'filters') return or(facet.items.map((item) => filterDomain(item.domain, fieldsByName, context)));
    if (facet.kind === 'custom') return filterDomain(facet.domain, fieldsByName, context);
    const field = fieldsByName[facet.field] || { name: facet.field, type: 'text' };
    return or(await Promise.all(facet.values.map((text) => typedDomain(field, text, nameSearch))));
  }));
  return and(parts);
};

/** Domain of one group of a server-side Group By (value as the server returned it). */
export const groupDomain = (field, spec, value) => {
  if (value === null || value === undefined) return [[field.name, '=', false]];
  if (spec.includes(':')) {
    const start = String(value).slice(0, 10); // month start, "YYYY-MM-01"
    const date = new Date(`${start}T00:00:00Z`);
    date.setUTCMonth(date.getUTCMonth() + 1);
    const end = date.toISOString().slice(0, 10);
    return [[field.name, '>=', field.type === 'datetime' ? `${start}T00:00:00+00:00` : start],
      [field.name, '<', field.type === 'datetime' ? `${end}T00:00:00+00:00` : end]];
  }
  if (field.type === 'boolean') return value ? [[field.name, '=', true]] : [[field.name, '!=', true]];
  return [[field.name, '=', value]];
};
