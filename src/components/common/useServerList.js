import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import apiClient from '../../services/apiClient';
import { formatDate } from '../../utils/dateTime';
import { and, facetsToDomain, groupDomain } from './serverDomain';

/**
 * useServerList: a list that searches, sorts, pages and groups on the server (POST /records/{model}/search),
 * so the browser holds one page (or the open groups) instead of every record.
 *
 * server = {
 *   model: 'crm_lead',                     backend model
 *   domain: [['type', '=', 'lead']],       always applied (with the facets of the search bar)
 *   mapRecord: (row) => row,               shapes a server row for the columns (names of related records...)
 *   sortFields: { stage_name: 'lead_status' }   sorting a display column by a model field (optional)
 *   fields: ['name', 'state', ...]          columns (and computed values) to load; default: all but large texts
 *   reloadKey,                             change it to reload (after a save, a delete...)
 * }
 * Not grouped: { rows, total } of the requested page. Grouped: first-level groups with their counts; opening a
 * group loads its next level, or its records (up to GROUP_ROWS), from the server.
 */
export const GROUP_ROWS = 200;
// A board's only column when there is nothing to group by yet (e.g. no stages): every record, no filter
export const ALL_RECORDS = '__all_records__';
const DATE_TYPES = new Set(['date', 'datetime']);

const nameSearchIds = async (relation, text) => {
  const rows = await apiClient.post(`/records/${relation}/name_search`, { name: text, limit: 50 });
  return (rows || []).map((row) => row.id);
};

const groupSpec = (field) => (DATE_TYPES.has(field.type) ? `${field.name}:month` : field.name);

const groupLabel = (field, group, spec) => {
  const value = group[spec];
  if (value === null || value === undefined) return 'None';
  if (DATE_TYPES.has(field.type)) return formatDate(String(value).slice(0, 10)).replace(/^\d+\s/, ''); // "Dec 2026"
  if (field.type === 'many2one') return group[`${field.name}__display`] || `#${value}`;
  if (field.type === 'selection') return field.options?.[value] || String(value);
  if (field.type === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
};

/** Replace the node with this id anywhere in the tree. */
const updateNode = (nodes, id, change) => nodes.map((node) => {
  if (node.id === id) return { ...node, ...change };
  return node.children ? { ...node, children: updateNode(node.children, id, change) } : node;
});

export default function useServerList({ server, facets, fieldsByName, context, orderBy, order, page, rowsPerPage, groupBy, ready = true }) {
  const [rawRows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [groups, setGroups] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [domain, setDomain] = useState(null);
  const requestRef = useRef(0);
  const enabled = Boolean(server?.model);
  const model = server?.model;
  const mapRecord = server?.mapRecord;
  // shaped when shown, so names loaded after the page (currency symbols...) still apply
  const rows = useMemo(() => (mapRecord ? rawRows.map(mapRecord) : rawRows), [rawRows, mapRecord]);

  const serverOrder = useCallback(() => {
    if (!orderBy) return undefined;
    const field = server?.sortFields?.[orderBy] || orderBy;
    if (field !== 'id' && !fieldsByName[field]) return undefined; // a display-only column: server's default order
    return `${field} ${order === 'desc' ? 'desc' : 'asc'}`;
  }, [orderBy, order, fieldsByName, server?.sortFields]);

  const fieldsKey = JSON.stringify(server?.fields || null);
  const search = useCallback(
    (body) => apiClient.post(`/records/${model}/search`, server?.fields ? { ...body, fields: server.fields } : body),
    [model, fieldsKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const shape = useCallback((list) => (mapRecord ? list.map(mapRecord) : list), [mapRecord]);

  const levelGroups = useCallback(async (parentDomain, level, parentId) => {
    const field = fieldsByName[groupBy[level]];
    if (!field) return [];
    const spec = groupSpec(field);
    const result = await search({ domain: parentDomain, group_by: [spec], limit: 500 });
    return (result.groups || []).map((group) => {
      const value = group[spec];
      return {
        id: `${parentId}/${value ?? '__none__'}`,
        key: String(value ?? '__none__'),
        label: groupLabel(field, group, spec),
        level,
        count: group.__count,
        domain: and([parentDomain, groupDomain(field, spec, value)]),
        children: null,
        rows: null,
        loading: false,
      };
    });
  }, [fieldsByName, groupBy, search]);

  // The page, or the first-level groups, whenever the search, sort, page or grouping changes.
  const facetsKey = JSON.stringify(facets);
  const baseKey = JSON.stringify(server?.domain || []);
  const groupKey = (groupBy || []).join('|');
  useEffect(() => {
    if (!enabled || !ready) return undefined; // wait for the model's fields (the facets refer to them)
    const request = ++requestRef.current;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const facetDomain = await facetsToDomain(facets, fieldsByName, context, nameSearchIds);
        const fullDomain = and([server.domain || [], facetDomain]);
        if (cancelled || request !== requestRef.current) return;
        setDomain(fullDomain);
        if (groupBy?.length) {
          const top = await levelGroups(fullDomain, 0, '');
          if (cancelled || request !== requestRef.current) return;
          setGroups(top);
          setRows([]);
          setTotal(top.reduce((sum, group) => sum + group.count, 0));
        } else {
          const result = await search({ domain: fullDomain, order: serverOrder(), limit: rowsPerPage, offset: page * rowsPerPage });
          if (cancelled || request !== requestRef.current) return;
          setGroups(null);
          setRows(result.records || []);
          setTotal(result.total || 0);
        }
      } catch (err) {
        if (!cancelled && request === requestRef.current) {
          setError(err.message || 'Failed to load records.');
          setRows([]);
          setGroups(null);
          setTotal(0);
        }
      } finally {
        if (!cancelled && request === requestRef.current) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ready, model, baseKey, facetsKey, fieldsByName, groupKey, orderBy, order, page, rowsPerPage, server?.reloadKey]);

  /** Opening a group loads its next level, or its records, once. */
  const openGroup = useCallback(async (node) => {
    if (!node || node.children || node.rows || node.loading) return;
    setGroups((current) => current && updateNode(current, node.id, { loading: true }));
    try {
      const change = node.level + 1 < groupBy.length
        ? { children: await levelGroups(node.domain, node.level + 1, node.id) }
        : { rows: shape((await search({ domain: node.domain, order: serverOrder(), limit: GROUP_ROWS })).records || []) };
      setGroups((current) => current && updateNode(current, node.id, { ...change, loading: false }));
    } catch (err) {
      setGroups((current) => current && updateNode(current, node.id, { loading: false }));
      setError(err.message || 'Failed to load the group.');
    }
  }, [groupBy, levelGroups, search, serverOrder, shape]);

  return { enabled, rows, total, groups, loading, error, domain, openGroup };
}

export const KANBAN_PAGE = 20;

/**
 * useServerKanban: a Kanban board grouped by `field` (e.g. the stage) whose columns load from the server:
 * each column's count and monetary total (one grouped request) and its first KANBAN_PAGE cards ("Load more"
 * adds the next ones). Records without a value appear in the first column, as on the in-browser board.
 */
export function useServerKanban({ server, facets, fieldsByName, context, field, columns, monetaryField, ready = true }) {
  const [cards, setCards] = useState({});       // column value -> records
  const [counts, setCounts] = useState({});     // column value -> number of records
  const [sums, setSums] = useState({});         // column value -> monetary total
  const [limits, setLimits] = useState({});     // column value -> cards requested
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [domain, setDomain] = useState(null);
  const requestRef = useRef(0);
  const enabled = Boolean(server?.model && field);
  const model = server?.model;
  const mapRecord = server?.mapRecord;
  const fieldsKey = JSON.stringify(server?.fields || null);
  const search = useCallback(
    (body) => apiClient.post(`/records/${model}/search`, server?.fields ? { ...body, fields: server.fields } : body),
    [model, fieldsKey], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const columnKey = JSON.stringify((columns || []).map((col) => col.value));
  const firstValue = columns?.[0]?.value;

  const columnDomain = useCallback((base, value) => (
    value === ALL_RECORDS ? base : value === firstValue ? and([base, ['|', [field, '=', value], [field, '=', false]]]) : and([base, [[field, '=', value]]])
  ), [field, firstValue]);

  const loadColumn = useCallback(async (base, value, limit) => {
    const result = await search({ domain: columnDomain(base, value), order: server?.order, limit });
    return (result.records || []).map((row) => (mapRecord ? mapRecord(row) : row));
  }, [columnDomain, search, server?.order, mapRecord]);

  const facetsKey = JSON.stringify(facets);
  const baseKey = JSON.stringify(server?.domain || []);
  useEffect(() => {
    if (!enabled || !ready) return undefined;
    const request = ++requestRef.current;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError(null);
      try {
        const full = and([server.domain || [], await facetsToDomain(facets, fieldsByName, context, nameSearchIds)]);
        const grouped = await search({ domain: full, group_by: [field], aggregates: monetaryField ? [`${monetaryField}:sum`] : [], limit: 500 });
        const values = (columns || []).map((col) => col.value);
        const columnCards = await Promise.all(values.map((value) => loadColumn(full, value, KANBAN_PAGE)));
        if (cancelled || request !== requestRef.current) return;
        const nextCounts = {};
        const nextSums = {};
        values.forEach((value) => { nextCounts[value] = 0; nextSums[value] = 0; });
        (grouped.groups || []).forEach((group) => {
          // no value: shown in the first column; the "all records" column counts everything
          const value = values.includes(ALL_RECORDS) ? ALL_RECORDS : (group[field] ?? firstValue);
          if (!(value in nextCounts)) return;
          nextCounts[value] += group.__count;
          nextSums[value] += Number(group[`${monetaryField}:sum`]) || 0;
        });
        setDomain(full);
        setCounts(nextCounts);
        setSums(nextSums);
        setLimits(Object.fromEntries(values.map((value) => [value, KANBAN_PAGE])));
        setCards(Object.fromEntries(values.map((value, index) => [value, columnCards[index]])));
      } catch (err) {
        if (!cancelled && request === requestRef.current) setError(err.message || 'Failed to load the board.');
      } finally {
        if (!cancelled && request === requestRef.current) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, ready, model, baseKey, facetsKey, fieldsByName, field, columnKey, monetaryField, server?.reloadKey]);

  const loadMore = useCallback(async (value) => {
    if (!domain) return;
    const limit = (limits[value] || KANBAN_PAGE) + KANBAN_PAGE;
    try {
      const more = await loadColumn(domain, value, limit);
      setLimits((current) => ({ ...current, [value]: limit }));
      setCards((current) => ({ ...current, [value]: more }));
    } catch (err) {
      setError(err.message || 'Failed to load more cards.');
    }
  }, [domain, limits, loadColumn]);

  return { enabled, cards, counts, sums, loading, error, loadMore };
}
