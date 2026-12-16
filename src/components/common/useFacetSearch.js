import { useCallback, useEffect, useMemo, useState } from 'react';
import { searchService } from '../../services/searchService';
import { toChatterModel } from '../../services/chatterService';
import { useAuth } from '../../context/AuthContext';
import { formatDate, toDateInputValue } from '../../utils/dateTime';
import { matchDomain } from './filterEngine';

const SEARCHABLE_TYPES = new Set(['text', 'number', 'selection', 'many2one', 'many2many']); // typed search
const FILTERABLE_TYPES = new Set([...SEARCHABLE_TYPES, 'date', 'datetime', 'boolean']);   // custom filter
const GROUPABLE_TYPES = new Set(['many2one', 'selection', 'boolean', 'date', 'datetime']);
const HIDDEN_FIELDS = /^(id|active|create_uid|write_uid)$|password|passwd|token|secret/i;
const NOT_SEARCHED = /^(created_at|updated_at)$/;
const FIRST_FIELDS = ['name', 'subject', 'title'];

/** Ready-made filters every list gets when its records have a creation date. */
const CREATED_FILTERS = [
  { key: 'created_this_month', label: 'Created this month', group: 'date',
    domain: { match: 'all', conditions: [{ field: 'created_at', operator: 'between', value: '$month_start', value2: '$month_end' }] } },
  { key: 'created_last_month', label: 'Created last month', group: 'date',
    domain: { match: 'all', conditions: [{ field: 'created_at', operator: 'between', value: '$prev_month_start', value2: '$prev_month_end' }] } },
];

const storageKeyOf = (config) =>
  `exobook_search_${[config.modelName || config.model || '', config.title || ''].join('_').toLowerCase().replace(/\s+/g, '_')}`;

/** Backend model behind a view config: explicit registryModel, chatterModel, or the config's model key. */
export const registryModelOf = (config) => config.registryModel || config.chatterModel || toChatterModel(config.model);

const readFacets = (key) => {
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    return Array.isArray(saved) ? saved : [];
  } catch {
    return [];
  }
};

const selectionLabels = (field) =>
  Object.fromEntries(
    (field.selection || '').split(';').map((pair) => pair.trim()).filter(Boolean).map((pair) => {
      const [value, ...label] = pair.split(':');
      return [value, label.join(':') || value];
    })
  );

const baseName = (name) => name.replace(/_ids?$/, '');
const idOf = (item) => (item && typeof item === 'object' ? item.id : item);

/** Display name of a related record: from the names cache, or the record's own "<field>_name". */
const relatedName = (field, row, names, id) =>
  names[field.relation]?.get(id) ?? row?.[`${baseName(field.name)}_name`] ?? row?.[`${field.name}_name`] ?? '';

/** Searchable text of one field of one record (names for relations, labels for selections). */
const textOf = (field, row, names) => {
  const value = row[field.name];
  if (value === null || value === undefined) return '';
  switch (field.type) {
    case 'many2one':
      return String(relatedName(field, row, names, value));
    case 'many2many':
      return (Array.isArray(value) ? value : [])
        .map((item) => (typeof item === 'object' ? item?.name ?? relatedName(field, row, names, item?.id) : relatedName(field, row, names, item)))
        .join(' ');
    case 'selection':
      return `${field.options?.[value] ?? ''} ${value}`;
    default:
      return typeof value === 'object' ? value.name ?? '' : String(value);
  }
};

/**
 * Records matching every facet (AND):
 * - typed search facets { field, label, values }: any of the values (OR), "contains"
 * - { kind: 'filters', items }: any of the ready-made filters (OR)
 * - { kind: 'custom', domain }: the custom condition(s)
 * Group-by facets do not filter.
 */
export const filterRecords = (data, facets, fields, names = {}, context = {}) => {
  const active = facets.filter((facet) => facet.kind !== 'groupby');
  if (active.length === 0) return data;
  const byName = Object.fromEntries(fields.map((f) => [f.name, f]));
  const text = (field, row) => textOf(field || { type: 'text' }, row, names);
  return data.filter((row) =>
    active.every((facet) => {
      if (facet.kind === 'filters') return facet.items.some((item) => matchDomain(row, item.domain, byName, context, text));
      if (facet.kind === 'custom') return matchDomain(row, facet.domain, byName, context, text);
      const value = text(byName[facet.field] || { name: facet.field, type: 'text' }, row).toLowerCase();
      return facet.values.some((v) => value.includes(String(v).toLowerCase()));
    })
  );
};

/**
 * useFacetSearch
 *
 * Odoo-style search for any list or Kanban view. The fields come from the model registry
 * (ir_model_field); a field is offered when the view's records actually carry it. Lists without
 * a registered model fall back to their visible columns.
 *
 * - Search bar: "Search <Field> for: <text>" facets (contains).
 * - Filters: ready-made filters (config.searchFilters + "Created this month / last month"), OR'ed.
 * - Custom filter: field / operator / value conditions, all or any (filterEngine.js).
 * - Group by (lists): a many2one / selection / yes-no field, or a date field by month.
 * Facets are kept per view for the browser session and shared between its List and Kanban.
 */
export default function useFacetSearch({ config, data = [], onFacetsChange, remote = false }) {
  // remote: the list searches on the server (useServerList): pickers get their choices from the server too
  const storageKey = storageKeyOf(config);
  const model = registryModelOf(config);
  const { user } = useAuth();
  const [registryFields, setRegistryFields] = useState(null);
  const [facets, setFacetsState] = useState(() => readFacets(storageKey));
  const [names, setNames] = useState({}); // relation -> Map<id, name>
  const [extraRelations, setExtraRelations] = useState([]); // relational fields whose names a picker needs
  const [remoteChoices, setRemoteChoices] = useState({}); // remote mode: field name -> [{ value, label }]

  useEffect(() => {
    let isMounted = true;
    if (!model) {
      setRegistryFields([]);
      return undefined;
    }
    searchService.fields(model).then(
      (fields) => isMounted && setRegistryFields(fields),
      () => isMounted && setRegistryFields([])
    );
    return () => {
      isMounted = false;
    };
  }, [model]);

  // Every field the records carry (typed search uses a subset, the custom filter all of them).
  const allFields = useMemo(() => {
    // Fields the records carry. An empty list (no records yet) cannot tell, so every registry field is
    // offered with its real type, instead of falling back to the columns as plain text.
    const keys = new Set(data.slice(0, 50).flatMap((row) => Object.keys(row)));
    const carried = (f) => data.length === 0 || keys.has(f.name);
    const fromRegistry = (registryFields || [])
      .filter((f) => FILTERABLE_TYPES.has(f.field_type) && !f.primary_key && !HIDDEN_FIELDS.test(f.name) && carried(f))
      .map((f) => ({ name: f.name, label: f.label, type: f.field_type, relation: f.relation, options: selectionLabels(f) }));
    const list = fromRegistry.length > 0
      ? fromRegistry
      : (config.columns || [])
          .filter((col) => col.field && col.field !== 'actions' && col.visible !== false)
          .map((col) => ({ name: col.field, label: col.headerName || col.field, type: 'text' }));
    const rank = (field) => (FIRST_FIELDS.includes(field.name) ? FIRST_FIELDS.indexOf(field.name) : FIRST_FIELDS.length);
    return [...list].sort((a, b) => rank(a) - rank(b) || a.label.localeCompare(b.label));
  }, [registryFields, data, config.columns]);

  const searchFields = useMemo(
    () => allFields.filter((f) => SEARCHABLE_TYPES.has(f.type) && !NOT_SEARCHED.test(f.name)),
    [allFields]
  );
  const fieldsByName = useMemo(() => Object.fromEntries(allFields.map((f) => [f.name, f])), [allFields]);
  // Group By: the view's own quick list (config.searchGroupBys) or the usual groupable fields; plus
  // "Add Custom Group": any field except many2many. An active custom grouping joins the quick list.
  const customGroupFields = useMemo(() => allFields.filter((f) => f.type !== 'many2many'), [allFields]);
  const groupFacet = facets.find((facet) => facet.kind === 'groupby');
  const groupBy = useMemo(
    () => (groupFacet ? (groupFacet.fields || [{ field: groupFacet.field }]).map((g) => g.field).filter(Boolean) : []),
    [groupFacet]
  );
  const groupFields = useMemo(() => {
    const quick = config.searchGroupBys
      ? config.searchGroupBys.map((name) => fieldsByName[name]).filter(Boolean)
      : allFields.filter((f) => GROUPABLE_TYPES.has(f.type));
    const custom = groupBy.filter((name) => fieldsByName[name] && !quick.some((f) => f.name === name));
    return [...quick, ...custom.map((name) => fieldsByName[name])];
  }, [config.searchGroupBys, allFields, fieldsByName, groupBy]);

  const presetFilters = useMemo(() => {
    const own = config.searchFilters || [];
    const created = fieldsByName.created_at || data.some((row) => row.created_at) ? CREATED_FILTERS : [];
    return [...own, ...created];
  }, [config.searchFilters, fieldsByName, data]);

  // Names of related records: for relational fields being searched, filtered, grouped or picked.
  useEffect(() => {
    let isMounted = true;
    const used = new Set(extraRelations);
    facets.forEach((facet) => {
      if (!facet.kind) used.add(facet.field);
      if (facet.kind === 'groupby') (facet.fields || [{ field: facet.field }]).forEach((g) => used.add(g.field));
      (facet.domain?.conditions || []).forEach((c) => used.add(c.field));
      (facet.items || []).forEach((item) => (item.domain?.conditions || []).forEach((c) => used.add(c.field)));
    });
    allFields.filter((f) => f.relation && used.has(f.name)).forEach((field) => {
      const ids = data.flatMap((row) => (Array.isArray(row[field.name]) ? row[field.name].map(idOf) : [row[field.name]]));
      searchService.names(field.relation, ids).then(
        (map) => isMounted && setNames((current) => ({ ...current, [field.relation]: map })),
        () => {}
      );
    });
    return () => {
      isMounted = false;
    };
  }, [allFields, facets, data, extraRelations]);

  const setFacets = useCallback((next) => {
    setFacetsState(next);
    try {
      sessionStorage.setItem(storageKey, JSON.stringify(next));
    } catch {
      // storage unavailable: the search simply is not remembered
    }
    onFacetsChange?.(next);
  }, [storageKey, onFacetsChange]);

  const addFacet = useCallback((field, value) => {
    const existing = facets.find((facet) => !facet.kind && facet.field === field.name);
    if (existing?.values.some((v) => v.toLowerCase() === value.toLowerCase())) return;
    setFacets(existing
      ? facets.map((facet) => (facet === existing ? { ...facet, values: [...facet.values, value] } : facet))
      : [...facets, { field: field.name, label: field.label, values: [value] }]);
  }, [facets, setFacets]);

  const removeFacet = useCallback((index) => setFacets(facets.filter((_, i) => i !== index)), [facets, setFacets]);

  // Ready-made filters share one facet ("My Pipeline or Unassigned"), like Odoo.
  const togglePreset = useCallback((key) => {
    const preset = presetFilters.find((p) => p.key === key);
    if (!preset) return;
    const current = facets.find((facet) => facet.kind === 'filters');
    const items = current ? [...current.items] : [];
    const at = items.findIndex((item) => item.key === key);
    if (at >= 0) items.splice(at, 1);
    else items.push({ key: preset.key, label: preset.label, domain: preset.domain });
    const rest = facets.filter((facet) => facet.kind !== 'filters');
    setFacets(items.length ? [...rest, { kind: 'filters', items }] : rest);
  }, [facets, presetFilters, setFacets]);

  const addCustomFilter = useCallback((domain, label) => {
    setFacets([...facets, { kind: 'custom', label, domain }]);
  }, [facets, setFacets]);

  // Multi-level Group By, like Odoo: each pick adds a level; picking an active field removes that level.
  const setGroupBy = useCallback((fieldName) => {
    if (!fieldsByName[fieldName]) return;
    const next = groupBy.includes(fieldName) ? groupBy.filter((name) => name !== fieldName) : [...groupBy, fieldName];
    const rest = facets.filter((facet) => facet.kind !== 'groupby');
    const levels = next.map((name) => ({ field: name, label: fieldsByName[name]?.label || name }));
    setFacets(levels.length
      ? [...rest, { kind: 'groupby', fields: levels, label: levels.map((level) => level.label).join(' > ') }]
      : rest);
  }, [facets, fieldsByName, groupBy, setFacets]);

  /** Choices for a many2one / many2many / selection value picker: the values the records have. */
  const valueOptions = useCallback((field) => {
    if (!field) return [];
    if (field.type === 'selection') {
      const present = new Set(data.map((row) => row[field.name]).filter((v) => v !== null && v !== undefined));
      const keys = Object.keys(field.options || {}).length ? Object.keys(field.options) : [...present];
      return keys.map((value) => ({ value, label: field.options?.[value] || String(value) }));
    }
    if (field.type !== 'many2one' && field.type !== 'many2many') return [];
    if (remote) return remoteChoices[field.name] || [];
    const ids = [...new Set(data.flatMap((row) => (Array.isArray(row[field.name]) ? row[field.name].map(idOf) : [row[field.name]]))
      .filter((id) => id !== null && id !== undefined && id !== ''))];
    const sample = (id) => data.find((row) => row[field.name] === id);
    return ids
      .map((id) => ({ value: id, label: relatedName(field, sample(id), names, id) || `#${id}` }))
      .sort((a, b) => String(a.label).localeCompare(String(b.label)));
  }, [data, names, remote, remoteChoices]);

  const needNames = useCallback((field) => {
    if (!field?.relation) return;
    if (remote) {
      // one page of records cannot list every value: ask the server for the related records' names
      if (remoteChoices[field.name]) return;
      setRemoteChoices((current) => ({ ...current, [field.name]: [] }));
      searchService.nameSearch(field.relation, '', 50).then(
        (rows) => setRemoteChoices((current) => ({
          ...current, [field.name]: rows.map((row) => ({ value: row.id, label: row.display_name })),
        })),
        () => {}
      );
      return;
    }
    if (!extraRelations.includes(field.name)) setExtraRelations((list) => [...list, field.name]);
  }, [extraRelations, remote, remoteChoices]);

  /** Rows split by one field: [{ key, label, rows }], empty group last. */
  const groupLevel = useCallback((rows, field) => {
    const groups = new Map();
    rows.forEach((row) => {
      const raw = row[field.name];
      let key = raw;
      let label;
      if (raw === null || raw === undefined || raw === '') {
        key = '__none__';
        label = 'None';
      } else if (field.type === 'many2one') {
        label = relatedName(field, row, names, raw) || `#${raw}`;
      } else if (field.type === 'selection') {
        label = field.options?.[raw] || String(raw);
      } else if (field.type === 'boolean') {
        key = raw ? 'yes' : 'no';
        label = raw ? 'Yes' : 'No';
      } else if (field.type === 'date' || field.type === 'datetime') {
        key = toDateInputValue(raw).slice(0, 7); // YYYY-MM in the user's zone
        label = formatDate(`${key}-01`).replace(/^\d+\s/, ''); // "Nov 2026"
      } else {
        label = String(raw);
      }
      if (!groups.has(key)) groups.set(key, { key: String(key), label, rows: [] });
      groups.get(key).rows.push(row);
    });
    const list = [...groups.values()];
    const isDate = field.type === 'date' || field.type === 'datetime';
    return list.sort((a, b) => {
      if (a.key === '__none__') return 1;
      if (b.key === '__none__') return -1;
      return isDate ? b.key.localeCompare(a.key) : String(a.label).localeCompare(String(b.label));
    });
  }, [names]);

  /**
   * Rows grouped by every group-by level: [{ id, key, label, level, rows, children? }]; `children`
   * holds the next level's groups. `id` is the path of keys (unique per group). null: not grouped.
   */
  const groupRows = useCallback((rows) => {
    const levels = groupBy.map((name) => fieldsByName[name]).filter(Boolean);
    if (levels.length === 0) return null;
    const build = (subset, level, path) => groupLevel(subset, levels[level]).map((group) => {
      const id = `${path}/${group.key}`;
      return level + 1 < levels.length
        ? { ...group, id, level, children: build(group.rows, level + 1, id) }
        : { ...group, id, level };
    });
    return build(rows, 0, '');
  }, [groupBy, fieldsByName, groupLevel]);

  const context = useMemo(() => ({ uid: user?.id }), [user?.id]);
  const filteredData = useMemo(
    () => filterRecords(data, facets, allFields, names, context),
    [data, facets, allFields, names, context]
  );

  return {
    filteredData,
    groupBy,
    groupRows,
    fieldsByName,
    facets,
    context,
    fieldsReady: registryFields !== null, // the model's fields are known (server lists wait for them)
    searchProps: {
      fields: searchFields,
      facets,
      onAdd: addFacet,
      onRemove: removeFacet,
      filterFields: allFields,
      presetFilters,
      onTogglePreset: togglePreset,
      onAddCustomFilter: addCustomFilter,
      groupFields,
      customGroupFields,
      groupBy,
      onGroupBy: setGroupBy,
      valueOptions,
      needNames,
    },
  };
}
