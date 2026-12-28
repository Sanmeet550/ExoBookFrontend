import { useState, useMemo, useEffect, useCallback, useLayoutEffect, useRef } from 'react';
import {
  Box,
  Card,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TableSortLabel,
  Button,
  IconButton,
  Chip,
  Typography,
  Tooltip,
  Alert,
  Checkbox,
  Select,
  MenuItem,
  Divider,
  Popover,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogContentText,
  DialogActions,
} from '@mui/material';
import {
  Add as AddIcon,
  DeleteOutline as DeleteIcon,
  FileDownloadOutlined as ExportIcon,
  DragIndicator as DragIndicatorIcon,
  NavigateBefore as ChevronLeftIcon,
  NavigateNext as ChevronRightIcon,
  Tune as TuneIcon,
  ContentCopy as ContentCopyIcon,
  ArchiveOutlined as ArchiveIcon,
  Settings as SettingsIcon,
  KeyboardArrowDown as GroupOpenIcon,
  KeyboardArrowRight as GroupClosedIcon,
} from '@mui/icons-material';
import SearchFacets from './common/SearchFacets';
import useFacetSearch from './common/useFacetSearch';
import useServerList from './common/useServerList';
import { EmptyState, LoadingState, PageHeader, StatusBadge, statusTone } from './common/ui';

const NO_ROWS = []; // server mode: the search bar works from the model's fields, not from rows in the browser
import { metadataService } from '../services/metadataService';
import { formatAny } from '../utils/dateTime';
import { useAuth } from '../context/AuthContext';
import { registryModelOf } from './common/useFacetSearch';

// Numbers and money line up on the right; a column's own `align` wins.
const alignOf = (col) => col.align || (['currency', 'number'].includes(col.type) ? 'right' : 'left');
// Columns that hold a document status, shown as a badge when the value is a known status.
const STATUS_FIELD = /^(state|status)(_label|_name)?$/;

/**
 * DynamicListView
 *
 * Reusable data grid across all ERP modules:
 * 1. Page header: title, subtitle, view switcher, Export and New (primary).
 * 2. Toolbar on top of the table: search with filters / group by, and pagination.
 * 3. Bulk Record Actions toolbar (Delete, Archive, Duplicate) with confirmations and notifications.
 * 4. Dynamic Column Configuration popover (Tune icon in header) with field checkboxes,
 *    drag-and-drop column reordering, Reset to Default, and per-user/model localStorage persistence.
 * 5. Full row selection (checkbox per row + master header checkbox) and optional row reordering.
 *
 * Server mode (prop `server`, see common/useServerList.js): the search bar, filters, sorting, pages and
 * group-by run on the server, so only one page (or the open groups) is loaded. `onRowsChange(rows)`
 * tells the screen which records are shown (record navigation in the form).
 */
export default function DynamicListView({
  config,
  data = [],
  loading: loadingProp = false,
  error: errorProp = null,
  server = null,
  onRowsChange,
  onRowClick,
  onCreateClick,
  onDeleteClick,
  onBulkDelete,
  onBulkArchive,
  onBulkDuplicate,
  onRefresh,
  onReorderRows,
  breadcrumbs = [],
  viewSwitchControl = null,
  headerActions = null, // more buttons in the page header, before Export
  filterBar = null,     // the screen's own filters and notices, between the header and the table
}) {
  // Sticky header: the rows scroll inside the table, which fills the window down to its bottom edge
  // (re-measured after every render and on resize, as alerts, facets and the bulk bar move it).
  const tableBoxRef = useRef(null);
  const [tableMaxHeight, setTableMaxHeight] = useState(null);
  const measureTable = useCallback(() => {
    const box = tableBoxRef.current;
    if (!box) return;
    const top = box.getBoundingClientRect().top + window.scrollY;
    const height = Math.max(240, Math.floor(window.innerHeight - top - 24));
    setTableMaxHeight((current) => (current === height ? current : height));
  }, []);
  useLayoutEffect(measureTable);
  useEffect(() => {
    window.addEventListener('resize', measureTable);
    return () => window.removeEventListener('resize', measureTable);
  }, [measureTable]);

  // Access rights: New / Duplicate need Create, Archive needs Edit, Delete needs Delete.
  const { can } = useAuth();
  const accessModel = registryModelOf(config);
  // config.readOnly: a log-style list (e.g. Email Logs) with no New / Archive / Delete, whatever the rights.
  // config.allowCreate: such a list may still offer New (onCreateClick), e.g. Email Logs > New email.
  const canCreate = config?.allowCreate || (!config?.readOnly && can(accessModel, 'create'));
  const canWrite = !config?.readOnly && can(accessModel, 'write');
  const canDelete = !config?.readOnly && can(accessModel, 'delete');
  if (!config) {
    return (
      <Box sx={{ p: 2, textAlign: 'center' }}>
        <Typography variant="body2" color="text.secondary">
          No configuration found for this view.
        </Typography>
      </Box>
    );
  }

  const {
    title = 'Records',
    primaryKey = 'id',
    columns: initialConfigColumns = [],
    createButtonText = 'New',
    model,
    modelName,
    service,
  } = config;

  // Model key for localStorage persistence
  const effectiveModelKey = (model || modelName || title || 'default')
    .toLowerCase()
    .replace(/\s+/g, '_');
  const storageKey = `exobook_columns_${effectiveModelKey}`;

  // ---------------------------------------------------------
  // State: Search, Sort, Pagination
  // ---------------------------------------------------------
  // Search, sorting and pagination are remembered per list for the browser session, so going
  // into a record (or refreshing) and coming back restores the list as the user left it.
  const listStateKey = `exobook_list_${effectiveModelKey}`;
  const [savedListState] = useState(() => {
    try {
      return JSON.parse(sessionStorage.getItem(listStateKey)) || {};
    } catch {
      return {};
    }
  });
  // Initial sort: config.defaultOrderBy / defaultOrder ('asc' | 'desc'), e.g. newest first for logs.
  const [orderBy, setOrderBy] = useState(
    savedListState.orderBy ??
    (config.defaultOrderBy || (config.draggableRows ? 'sequence' : initialConfigColumns[0]?.field || 'id'))
  );
  const [order, setOrder] = useState(savedListState.order ?? config.defaultOrder ?? 'asc');
  const [page, setPage] = useState(savedListState.page ?? 0);
  const [rowsPerPage, setRowsPerPage] = useState(savedListState.rowsPerPage ?? (config.draggableRows ? 50 : 10));

  useEffect(() => {
    try {
      sessionStorage.setItem(listStateKey, JSON.stringify({ orderBy, order, page, rowsPerPage }));
    } catch {
      // storage unavailable: the list simply starts fresh next time
    }
  }, [listStateKey, orderBy, order, page, rowsPerPage]);

  // ---------------------------------------------------------
  // State: Row Selection & Bulk Actions
  // ---------------------------------------------------------
  const [selectedIds, setSelectedIds] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [confirmDialog, setConfirmDialog] = useState({
    open: false,
    type: null, // 'delete' | 'archive' | 'duplicate'
    count: 0,
  });
  const [notification, setNotification] = useState(null);

  // Auto-dismiss notification after 4 seconds
  useEffect(() => {
    if (!notification) return;
    const timer = setTimeout(() => setNotification(null), 4000);
    return () => clearTimeout(timer);
  }, [notification]);

  // ---------------------------------------------------------
  // State: Row Drag-and-Drop (when draggableRows is true)
  // ---------------------------------------------------------
  const [draggedRowIndex, setDraggedRowIndex] = useState(null);
  const [dragOverRowIndex, setDragOverRowIndex] = useState(null);

  // ---------------------------------------------------------
  // State: Dynamic Column Configuration
  // ---------------------------------------------------------
  const [columnAnchorEl, setColumnAnchorEl] = useState(null);
  const [columnSearchTerm, setColumnSearchTerm] = useState('');
  const [metadataFields, setMetadataFields] = useState([]);
  const [columnPrefs, setColumnPrefs] = useState([]);
  const [draggedColIndex, setDraggedColIndex] = useState(null);
  const [dragOverColIndex, setDragOverColIndex] = useState(null);

  // Fetch model metadata dynamically if available
  useEffect(() => {
    let isMounted = true;
    const targetModel = model || modelName;
    if (targetModel) {
      metadataService
        .getModelMetadata(targetModel)
        .then((meta) => {
          if (isMounted && meta?.fields && Array.isArray(meta.fields)) {
            setMetadataFields(meta.fields);
          }
        })
        .catch(() => { });
    }
    return () => {
      isMounted = false;
    };
  }, [model, modelName]);

  // Initialize and merge column preferences (config columns + metadata + localStorage)
  const initializeColumns = useCallback(
    (defaultCols = [], metaFields = [], sampleData = []) => {
      let savedList = null;
      try {
        const saved = localStorage.getItem(storageKey);
        if (saved) savedList = JSON.parse(saved);
      } catch {
        savedList = null;
      }

      const fieldMap = new Map();

      // 1. Add configured default columns
      defaultCols.forEach((col) => {
        fieldMap.set(col.field, {
          ...col,
          headerName: col.headerName || col.label || col.field,
          visible: col.visible !== false,
          sortable: col.sortable !== false,
        });
      });

      // 2. Add metadata fields if not already defined
      metaFields.forEach((meta) => {
        const fieldKey = meta.name || meta.field;
        if (!fieldKey || fieldMap.has(fieldKey)) return;
        fieldMap.set(fieldKey, {
          field: fieldKey,
          headerName:
            meta.label ||
            meta.title ||
            fieldKey.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
          type: meta.type || 'text',
          width: 130,
          sortable: true,
          visible: false,
        });
      });

      // 3. Add fields from sample data row
      if (sampleData && sampleData.length > 0) {
        Object.keys(sampleData[0]).forEach((k) => {
          if (k.startsWith('_') || fieldMap.has(k)) return;
          fieldMap.set(k, {
            field: k,
            headerName: k.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()),
            type: typeof sampleData[0][k] === 'number' ? 'number' : 'text',
            width: 120,
            sortable: true,
            visible: false,
          });
        });
      }

      const allFields = Array.from(fieldMap.values());

      // 4. Apply saved preferences if they exist
      if (Array.isArray(savedList) && savedList.length > 0) {
        const ordered = [];
        savedList.forEach((s) => {
          const found = fieldMap.get(s.field);
          if (found) {
            ordered.push({ ...found, visible: s.visible !== false });
            fieldMap.delete(s.field);
          }
        });
        // Append any remaining newly-discovered fields (respect default column visibility)
        fieldMap.forEach((remaining) => {
          const isConfigDefault = defaultCols.some((dc) => dc.field === remaining.field);
          const defaultColObj = defaultCols.find((dc) => dc.field === remaining.field);
          const isVis = isConfigDefault ? (defaultColObj?.visible !== false) : false;
          ordered.push({ ...remaining, visible: isVis });
        });
        setColumnPrefs(ordered);
      } else {
        setColumnPrefs(allFields);
      }
    },
    [storageKey]
  );

  // Initialize columns on mount or when dependencies update
  useEffect(() => {
    initializeColumns(initialConfigColumns, metadataFields, data);
  }, [initializeColumns, initialConfigColumns, metadataFields, data]);

  // Active columns currently rendered in the table
  const activeColumns = useMemo(() => {
    return columnPrefs.filter((c) => c.visible !== false);
  }, [columnPrefs]);

  // Filtered available columns in the configuration popover
  const filteredAvailableColumns = useMemo(() => {
    if (!columnSearchTerm.trim()) return columnPrefs;
    const term = columnSearchTerm.toLowerCase();
    return columnPrefs.filter(
      (c) =>
        (c.headerName && c.headerName.toLowerCase().includes(term)) ||
        (c.field && c.field.toLowerCase().includes(term))
    );
  }, [columnPrefs, columnSearchTerm]);

  // Toggle single column visibility
  const handleToggleColumn = (field) => {
    const target = columnPrefs.find((c) => c.field === field);
    if (!target) return;

    const isCurrentlyVisible = target.visible !== false;
    const visibleCount = columnPrefs.filter((c) => c.visible !== false).length;

    if (isCurrentlyVisible && visibleCount <= 1) {
      setNotification({
        type: 'warning',
        message: 'At least one column must remain visible in the List View.',
      });
      return;
    }

    const updated = columnPrefs.map((c) =>
      c.field === field ? { ...c, visible: !isCurrentlyVisible } : c
    );
    setColumnPrefs(updated);
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(
          updated.map((c) => ({
            field: c.field,
            visible: c.visible !== false,
          }))
        )
      );
    } catch (err) {
      console.warn('Failed to save column preferences to localStorage:', err);
    }
  };

  // Drag and Drop reordering of columns in the Popover
  const handleColDragStart = (e, index) => {
    setDraggedColIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));
  };

  const handleColDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverColIndex !== index) {
      setDragOverColIndex(index);
    }
  };

  const handleColDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedColIndex === null || draggedColIndex === targetIndex) {
      setDraggedColIndex(null);
      setDragOverColIndex(null);
      return;
    }
    const updated = [...columnPrefs];
    const [moved] = updated.splice(draggedColIndex, 1);
    updated.splice(targetIndex, 0, moved);
    setColumnPrefs(updated);
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(
          updated.map((c) => ({
            field: c.field,
            visible: c.visible !== false,
          }))
        )
      );
    } catch (err) {
      console.warn('Failed to save column preferences to localStorage:', err);
    }
    setDraggedColIndex(null);
    setDragOverColIndex(null);
  };

  // Reset columns back to initial config
  const handleResetColumns = () => {
    try {
      localStorage.removeItem(storageKey);
    } catch (err) {
      console.warn('Failed to remove column preferences from localStorage:', err);
    }
    initializeColumns(initialConfigColumns, metadataFields, data);
    setNotification({
      type: 'info',
      message: 'Columns have been reset to default configuration.',
    });
  };

  // ---------------------------------------------------------
  // Sorting & Filtering
  // ---------------------------------------------------------
  const handleSort = (field) => {
    const isAsc = orderBy === field && order === 'asc';
    setOrder(isAsc ? 'desc' : 'asc');
    setOrderBy(field);
  };

  // Odoo-style field search (fields from the model registry); a new search starts on page 1.
  const { filteredData, searchProps, groupBy, groupRows, fieldsByName, facets, context, fieldsReady } = useFacetSearch({
    config, data: server ? NO_ROWS : data, onFacetsChange: () => setPage(0), remote: Boolean(server),
  });
  const serverList = useServerList({
    server, facets, fieldsByName, context, orderBy, order, page, rowsPerPage, groupBy, ready: fieldsReady,
  });
  const loading = loadingProp || serverList.loading;
  const error = errorProp || serverList.error;
  useEffect(() => {
    if (server) onRowsChange?.(serverList.rows);
  }, [server, serverList.rows]); // eslint-disable-line react-hooks/exhaustive-deps

  const sortedData = useMemo(() => {
    if (server) return serverList.rows; // sorted by the server
    return [...filteredData].sort((a, b) => {
      let aVal = a[orderBy];
      let bVal = b[orderBy];

      if (aVal === null || aVal === undefined) aVal = '';
      if (bVal === null || bVal === undefined) bVal = '';

      if (typeof aVal === 'number' && typeof bVal === 'number') {
        return order === 'asc' ? aVal - bVal : bVal - aVal;
      }

      return order === 'asc'
        ? String(aVal).localeCompare(String(bVal))
        : String(bVal).localeCompare(String(aVal));
    });
  }, [server, serverList.rows, filteredData, orderBy, order]);

  // ---------------------------------------------------------
  // Pagination Calculations
  // ---------------------------------------------------------
  const totalCount = server ? serverList.total : filteredData.length;
  const totalPages = Math.max(1, Math.ceil(totalCount / rowsPerPage));
  const currentPageClamped = Math.min(page, totalPages - 1);

  // Group By: rows split into collapsible groups (all rows, no paging), collapsed by default like Odoo.
  const groups = useMemo(() => {
    if (server) return serverList.groups;
    return groupBy?.length ? groupRows(sortedData) : null;
  }, [server, serverList.groups, groupBy, groupRows, sortedData]);
  const [openGroups, setOpenGroups] = useState(() => new Set());
  const groupKey = (groupBy || []).join('|');
  useEffect(() => setOpenGroups(new Set()), [groupKey]);
  const toggleGroup = (key, node) => {
    if (server && node && !openGroups.has(key)) serverList.openGroup(node); // loads its level or records once
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const paginatedData = useMemo(() => {
    if (server) return sortedData; // already one page (or empty when grouped)
    if (groups) return sortedData;
    const start = currentPageClamped * rowsPerPage;
    return sortedData.slice(start, start + rowsPerPage);
  }, [server, groups, sortedData, currentPageClamped, rowsPerPage]);

  const startRecord = totalCount === 0 ? 0 : currentPageClamped * rowsPerPage + 1;
  const endRecord = Math.min(totalCount, (currentPageClamped + 1) * rowsPerPage);

  // ---------------------------------------------------------
  // Row Selection Handlers
  // ---------------------------------------------------------
  const handleSelectAll = (event) => {
    if (event.target.checked) {
      const allPageIds = paginatedData.map((row) => row[primaryKey]);
      const union = Array.from(new Set([...selectedIds, ...allPageIds]));
      setSelectedIds(union);
    } else {
      const pageIdSet = new Set(paginatedData.map((row) => row[primaryKey]));
      setSelectedIds(selectedIds.filter((id) => !pageIdSet.has(id)));
    }
  };

  const handleSelectRow = (event, id) => {
    event.stopPropagation();
    if (selectedIds.includes(id)) {
      setSelectedIds(selectedIds.filter((item) => item !== id));
    } else {
      setSelectedIds([...selectedIds, id]);
    }
  };

  const isAllSelected =
    paginatedData.length > 0 &&
    paginatedData.every((row) => selectedIds.includes(row[primaryKey]));
  const isSomeSelected =
    paginatedData.some((row) => selectedIds.includes(row[primaryKey])) &&
    !isAllSelected;

  // ---------------------------------------------------------
  // Bulk Actions Handlers (Delete, Archive, Duplicate)
  // ---------------------------------------------------------
  const handleTriggerBulkAction = (type) => {
    if (selectedIds.length === 0) return;
    setConfirmDialog({
      open: true,
      type,
      count: selectedIds.length,
    });
  };

  const handleConfirmBulkAction = async () => {
    const actionType = confirmDialog.type;
    const count = confirmDialog.count;
    setConfirmDialog({ open: false, type: null, count: 0 });
    setBulkLoading(true);

    try {
      const selectedRecords = data.filter((r) => selectedIds.includes(r[primaryKey]));

      if (actionType === 'delete') {
        if (onBulkDelete) {
          await onBulkDelete(selectedIds);
        } else if (service?.delete) {
          await Promise.all(selectedIds.map((id) => service.delete(id)));
        } else if (onDeleteClick) {
          for (const id of selectedIds) {
            await onDeleteClick(id, { skipConfirm: true });
          }
        }
        setSelectedIds([]);
        if (onRefresh) await onRefresh();
        setNotification({
          type: 'success',
          message: `Successfully deleted ${count} selected record${count > 1 ? 's' : ''}.`,
        });
      } else if (actionType === 'archive') {
        if (onBulkArchive) {
          await onBulkArchive(selectedIds, selectedRecords);
        } else if (service?.update) {
          await Promise.all(
            selectedIds.map((id) => service.update(id, { active: false }))
          );
        } else if (service?.patch) {
          await Promise.all(
            selectedIds.map((id) => service.patch(id, { active: false }))
          );
        }
        setSelectedIds([]);
        if (onRefresh) await onRefresh();
        setNotification({
          type: 'success',
          message: `Successfully archived ${count} selected record${count > 1 ? 's' : ''}.`,
        });
      } else if (actionType === 'duplicate') {
        if (onBulkDuplicate) {
          await onBulkDuplicate(selectedIds, selectedRecords);
        } else if (service?.create) {
          await Promise.all(
            selectedRecords.map((record) => {
              const payload = { ...record };
              delete payload[primaryKey];
              delete payload.id;
              delete payload.created_at;
              delete payload.updated_at;
              if (payload.name) {
                payload.name = `${payload.name} (Copy)`;
              }
              return service.create(payload);
            })
          );
        }
        setSelectedIds([]);
        if (onRefresh) await onRefresh();
        setNotification({
          type: 'success',
          message: `Successfully duplicated ${count} record${count > 1 ? 's' : ''}.`,
        });
      }
    } catch (err) {
      console.error(`Bulk ${actionType} error:`, err);
      setNotification({
        type: 'error',
        message: err.message || `Failed to perform bulk ${actionType}.`,
      });
    } finally {
      setBulkLoading(false);
    }
  };

  // ---------------------------------------------------------
  // Row Drag-and-Drop (when draggableRows is enabled)
  // ---------------------------------------------------------
  const handleDragStart = (e, index, row) => {
    setDraggedRowIndex(index);
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(index));

    // Custom Odoo-style black drag preview badge: [ Not Contacted ]
    try {
      const label = row?.name || row?.title || row?.stage_name || row?.code || 'Record';
      const dragPill = document.createElement('div');
      dragPill.innerText = label;
      dragPill.style.position = 'fixed';
      dragPill.style.top = '-9999px';
      dragPill.style.left = '-9999px';
      dragPill.style.backgroundColor = '#000000';
      dragPill.style.color = '#FFFFFF';
      dragPill.style.padding = '4px 10px';
      dragPill.style.borderRadius = '4px';
      dragPill.style.fontSize = '12px';
      dragPill.style.fontWeight = '600';
      dragPill.style.fontFamily = 'Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      dragPill.style.boxShadow = '0 2px 10px rgba(0,0,0,0.4)';
      dragPill.style.zIndex = '999999';
      dragPill.style.pointerEvents = 'none';
      document.body.appendChild(dragPill);
      e.dataTransfer.setDragImage(dragPill, 20, 15);
      setTimeout(() => {
        if (document.body.contains(dragPill)) {
          document.body.removeChild(dragPill);
        }
      }, 0);
    } catch {
      // Fallback to standard drag ghost if DOM manipulation fails
    }
  };

  const handleDragOver = (e, index) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (dragOverRowIndex !== index) {
      setDragOverRowIndex(index);
    }
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
  };

  const handleDrop = (e, targetIndex) => {
    e.preventDefault();
    if (draggedRowIndex === null || draggedRowIndex === targetIndex) {
      setDraggedRowIndex(null);
      setDragOverRowIndex(null);
      return;
    }
    if (onReorderRows) {
      onReorderRows(draggedRowIndex, targetIndex, paginatedData);
    }
    setDraggedRowIndex(null);
    setDragOverRowIndex(null);
  };

  const handleDragEnd = () => {
    setDraggedRowIndex(null);
    setDragOverRowIndex(null);
  };

  // ---------------------------------------------------------
  // Render Cell Content
  // ---------------------------------------------------------
  const renderCellContent = (row, col) => {
    // col.render(row): a cell of its own (e.g. a status with an icon, or a row button: stop the click
    // there with event.stopPropagation(), or the row opens).
    if (col.render) return col.render(row);
    let value = row[col.field];

    // Handle nested relation objects (e.g. partner.name or partner_name)
    if (value === undefined && row[`${col.field}_name`]) {
      value = row[`${col.field}_name`];
    } else if (value && typeof value === 'object' && value.name) {
      value = value.name;
    }

    if (col.type === 'chip') {
      return <StatusBadge label={value || 'N/A'} color={col.chipColors?.[value] || 'default'} />;
    }

    if (col.type === 'currency') {
      const num = Number(value) || 0;
      const currSymbol = row.currency_symbol || row.currency_name || '$';
      return (
        <Typography variant="body2" noWrap sx={{ fontWeight: 600 }}>
          {currSymbol} {num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </Typography>
      );
    }

    if (col.type === 'boolean' || typeof value === 'boolean') {
      return (
        <Chip
          label={value ? 'Yes' : 'No'}
          size="small"
          color={value ? 'success' : 'default'}
        />
      );
    }

    if (STATUS_FIELD.test(col.field) && statusTone(value)) return <StatusBadge label={value} />;

    const empty = value === undefined || value === null || value === '';
    return (
      <Typography
        variant="body2"
        noWrap
        title={empty ? undefined : String(formatAny(value))}
        sx={{ maxWidth: 360, color: empty ? 'var(--text-muted)' : 'var(--text-primary)', fontWeight: col.field === 'name' ? 600 : 400 }}
      >
        {value !== undefined && value !== null ? String(formatAny(value)) : '—'}
      </Typography>
    );
  };

  // One table row of a record (also used inside Group By groups).
  const renderRow = (row, index) => {
    const rowId = row[primaryKey];
    const isSelected = selectedIds.includes(rowId);
    const isDraggingThis = draggedRowIndex === index;
    const isDragOverThis = dragOverRowIndex === index;

    return (
      <TableRow
        key={rowId}
        hover
        selected={isSelected}
        onClick={() => onRowClick?.(row)}
        onDragOver={(e) => handleDragOver(e, index)}
        onDragLeave={handleDragLeave}
        onDrop={(e) => handleDrop(e, index)}
        onDragEnd={handleDragEnd}
        sx={{
          cursor: 'pointer',
          opacity: isDraggingThis ? 0.35 : 1,
          bgcolor: isDragOverThis ? 'var(--info-soft)' : 'inherit',
          borderTop: isDragOverThis ? '2px solid var(--info)' : 'none',
          '& > td': { height: 54 },
          '& .row-action': { opacity: 0.55, transition: 'opacity 0.15s ease' },
          '&:hover .row-action, & .row-action:focus-visible': { opacity: 1 },
          '&.Mui-selected, &.Mui-selected:hover': { backgroundColor: 'var(--color-primary-soft)' },
          '&.Mui-selected > td:first-of-type': { boxShadow: 'inset 3px 0 0 var(--color-secondary)' },
        }}
      >
        {/* Selection Checkbox */}
        <TableCell
          padding="checkbox"
          onClick={(e) => handleSelectRow(e, rowId)}
          sx={{ pl: 1.5, pr: 0, width: 48, minWidth: 48 }}
        >
          <Checkbox checked={isSelected} />
        </TableCell>

        {/* Drag Handle Column */}
        {config.draggableRows && (
          <TableCell
            draggable={!groups}
            onDragStart={(e) => handleDragStart(e, index, row)}
            onClick={(e) => e.stopPropagation()}
            sx={{
              width: 28,
              minWidth: 28,
              p: 0,
              textAlign: 'center',
              cursor: 'grab',
              userSelect: 'none',
              '&:active': { cursor: 'grabbing' },
            }}
          >
            <DragIndicatorIcon
              sx={{
                fontSize: 'var(--font-xl)',
                color: 'var(--text-muted)',
                verticalAlign: 'middle',
                '&:hover': { color: 'var(--text-body)' },
              }}
            />
          </TableCell>
        )}

        {/* Dynamic Columns Data */}
        {activeColumns.map((col) => (
          <TableCell key={col.field} align={alignOf(col)}>
            {renderCellContent(row, col)}
          </TableCell>
        ))}

        {/* Single Record Row Actions (Delete) */}
        <TableCell
          align="right"
          onClick={(e) => e.stopPropagation()}
          sx={{ width: 56, minWidth: 56, p: 0, pr: 1.5, textAlign: 'right' }}
        >
          {canDelete && <Tooltip title="Delete record">
            <IconButton
              size="small"
              onClick={() => onDeleteClick?.(rowId)}
              className="row-action"
              aria-label="Delete record"
              sx={{ color: 'var(--text-secondary)', '&:hover': { color: 'var(--danger-text)', bgcolor: 'var(--danger-soft)' } }}
            >
              <DeleteIcon sx={{ fontSize: 19 }} />
            </IconButton>
          </Tooltip>}
        </TableCell>
      </TableRow>
    );
  };

  // Group By rows: a header per group (indented per level, with its record count), then, when open,
  // its sub-groups (next level) or its records.
  const renderGroups = (nodes) => nodes.flatMap((group) => {
    const open = openGroups.has(group.id);
    return [
      <TableRow
        key={`group-${group.id}`}
        onClick={() => toggleGroup(group.id, group)}
        sx={{ cursor: 'pointer', bgcolor: 'var(--bg-app)', '&:hover': { bgcolor: 'var(--bg-subtle)' } }}
      >
        <TableCell colSpan={activeColumns.length + (config.draggableRows ? 3 : 2)} sx={{ py: 1.25, pl: 1.5 + group.level * 2.5 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
            {open
              ? <GroupOpenIcon sx={{ fontSize: 20, color: 'var(--text-body)' }} />
              : <GroupClosedIcon sx={{ fontSize: 20, color: 'var(--text-body)' }} />}
            <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: group.level === 0 ? 700 : 600, color: 'var(--text-primary)' }}>{group.label}</Typography>
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>({group.count ?? group.rows?.length ?? 0})</Typography>
          </Box>
        </TableCell>
      </TableRow>,
      ...(open
        ? (group.children
          ? renderGroups(group.children)
          : group.rows
            ? group.rows.map((row, index) => renderRow(row, index))
            : [
              <TableRow key={`group-loading-${group.id}`}>
                <TableCell colSpan={activeColumns.length + (config.draggableRows ? 3 : 2)}
                  sx={{ py: 1.25, pl: 3 + group.level * 2.5, fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>
                  Loading…
                </TableCell>
              </TableRow>,
            ])
        : []),
    ];
  });

  const columnCount = activeColumns.length + (config.draggableRows ? 3 : 2);
  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <PageHeader
        title={title}
        subtitle={config.subtitle}
        breadcrumbs={breadcrumbs}
        titleAdornment={config.showSettingsIcon && (
          <SettingsIcon sx={{ fontSize: 20, color: 'var(--text-secondary)', cursor: 'pointer' }} />
        )}
        actions={(
          <>
            {/* Optional View Switcher control */}
            {viewSwitchControl}
            {headerActions}
            <Button variant="outlined" startIcon={<ExportIcon />}>
              Export
            </Button>
            {onCreateClick && canCreate && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={onCreateClick} disabled={loading || bulkLoading}>
                {config?.createLabel || 'New'}
              </Button>
            )}
          </>
        )}
      />

      {filterBar}

      {/* Notifications / Alerts */}
      {notification && (
        <Alert severity={notification.type} onClose={() => setNotification(null)} sx={{ mb: 2 }}>
          {notification.message}
        </Alert>
      )}

      {/* API Error Notification */}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <Card sx={{ width: '100%', minWidth: 0, overflow: 'hidden' }}>
        {/* Toolbar: search with its filters, then the pages; replaced by the bulk actions while rows are selected */}
        {selectedIds.length > 0 && (
          <Box
            sx={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 1.5,
              px: 2,
              py: 1.25,
              bgcolor: 'var(--color-primary-soft)',
              borderBottom: '1px solid var(--border-color)',
            }}
          >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 600, color: 'var(--color-primary)' }}>
                {selectedIds.length} {selectedIds.length === 1 ? 'record' : 'records'} selected
              </Typography>
              <Button onClick={() => setSelectedIds([])}>Clear selection</Button>
            </Box>

            <Box sx={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
              {canCreate && (
                <Button variant="outlined" startIcon={<ContentCopyIcon />} onClick={() => handleTriggerBulkAction('duplicate')} disabled={bulkLoading}>
                  Duplicate
                </Button>
              )}
              {canWrite && (
                <Button variant="outlined" startIcon={<ArchiveIcon />} onClick={() => handleTriggerBulkAction('archive')} disabled={bulkLoading}>
                  Archive
                </Button>
              )}
              {canDelete && (
                <Button variant="outlined" color="error" startIcon={<DeleteIcon />} onClick={() => handleTriggerBulkAction('delete')} disabled={bulkLoading}>
                  Delete
                </Button>
              )}
            </Box>
          </Box>
        )}
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 1.5,
            px: 2,
            py: 1.5,
            borderBottom: '1px solid var(--border-color)',
          }}
        >
          <Box sx={{ flex: '1 1 280px', maxWidth: 560 }}>
            <SearchFacets {...searchProps} placeholder="Search..." />
          </Box>

          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, flexShrink: 0, color: 'var(--text-body)' }}>
            {/* Records per page selector */}
            <Select
              variant="standard"
              disableUnderline
              value={rowsPerPage}
              inputProps={{ 'aria-label': 'Records per page' }}
              onChange={(e) => {
                setRowsPerPage(Number(e.target.value));
                setPage(0);
              }}
              sx={{ fontSize: 'var(--font-sm)', fontWeight: 500, color: 'inherit' }}
            >
              <MenuItem value={10}>10 / page</MenuItem>
              <MenuItem value={25}>25 / page</MenuItem>
              <MenuItem value={50}>50 / page</MenuItem>
              <MenuItem value={100}>100 / page</MenuItem>
            </Select>

            {/* Range & Total Records Indicator */}
            <Tooltip title={`Page ${currentPageClamped + 1} of ${totalPages} (${totalCount} records)`} arrow>
              <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 500, whiteSpace: 'nowrap', userSelect: 'none', fontVariantNumeric: 'tabular-nums' }}>
                {totalCount === 0
                  ? '0-0 / 0'
                  : `${startRecord}-${endRecord} / ${totalCount}`}
              </Typography>
            </Tooltip>

            {/* Prev & Next Navigation Buttons */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
              <Tooltip title={currentPageClamped === 0 ? 'First page' : 'Previous page'}>
                <span>
                  <IconButton
                    aria-label="Previous page"
                    disabled={currentPageClamped === 0 || loading || bulkLoading}
                    onClick={() => setPage((prev) => Math.max(0, prev - 1))}
                    sx={{ color: 'inherit' }}
                  >
                    <ChevronLeftIcon sx={{ fontSize: 20 }} />
                  </IconButton>
                </span>
              </Tooltip>
              <Tooltip title={currentPageClamped >= totalPages - 1 ? 'Last page' : 'Next page'}>
                <span>
                  <IconButton
                    aria-label="Next page"
                    disabled={currentPageClamped >= totalPages - 1 || loading || bulkLoading}
                    onClick={() => setPage((prev) => Math.min(totalPages - 1, prev + 1))}
                    sx={{ color: 'inherit' }}
                  >
                    <ChevronRightIcon sx={{ fontSize: 20 }} />
                  </IconButton>
                </span>
              </Tooltip>
            </Box>
          </Box>
        </Box>

        <TableContainer ref={tableBoxRef} sx={{ width: '100%', overflow: 'auto', maxHeight: tableMaxHeight || undefined }}>
          <Table size="small" stickyHeader sx={{ width: '100%' }}>
            <TableHead sx={{ '& .MuiTableCell-head': { zIndex: 2, height: 46, py: 0 } }}>
              <TableRow>
                {/* Multi-record Selection Master Checkbox */}
                <TableCell padding="checkbox" sx={{ width: 48, minWidth: 48, pl: 1.5, pr: 0 }}>
                  <Checkbox
                    indeterminate={isSomeSelected}
                    checked={isAllSelected}
                    onChange={handleSelectAll}
                    inputProps={{ 'aria-label': 'select all records' }}
                  />
                </TableCell>

                {/* Reorder drag handle column when draggableRows is enabled */}
                {config.draggableRows && (
                  <TableCell sx={{ width: 28, minWidth: 28, p: 0 }} />
                )}

                {/* Active Dynamic Columns */}
                {activeColumns.map((col) => (
                  <TableCell key={col.field} align={alignOf(col)} sx={{ width: col.width, minWidth: col.width, whiteSpace: 'nowrap' }}>
                    {col.sortable !== false ? (
                      <TableSortLabel
                        active={orderBy === col.field}
                        direction={orderBy === col.field ? order : 'asc'}
                        onClick={() => handleSort(col.field)}
                      >
                        {col.headerName}
                      </TableSortLabel>
                    ) : (
                      col.headerName
                    )}
                  </TableCell>
                ))}

                {/* Configure Columns */}
                <TableCell align="right" sx={{ width: 56, minWidth: 56, p: 0, pr: 1.5, textAlign: 'right' }}>
                  <Tooltip title="Configure Columns" arrow>
                    <IconButton aria-label="Configure Columns" onClick={(e) => setColumnAnchorEl(e.currentTarget)} sx={{ color: 'var(--color-primary)' }}>
                      <TuneIcon sx={{ fontSize: 19 }} />
                    </IconButton>
                  </Tooltip>
                </TableCell>
              </TableRow>
            </TableHead>

            <TableBody>
              {loading || bulkLoading ? (
                <TableRow>
                  <TableCell colSpan={columnCount} align="center">
                    <LoadingState label={bulkLoading ? 'Processing records...' : 'Loading data...'} />
                  </TableCell>
                </TableRow>
              ) : (groups ? groups.length === 0 : paginatedData.length === 0) ? (
                <TableRow>
                  <TableCell colSpan={columnCount} align="center">
                    <EmptyState hint={facets.length ? 'Try removing a filter or searching for something else.' : null} />
                  </TableCell>
                </TableRow>
              ) : (
                groups
                  ? renderGroups(groups)
                  : paginatedData.map((row, index) => renderRow(row, index))
              )}
            </TableBody>
          </Table>
        </TableContainer>
      </Card>

      {/* =========================================================
          Popover: Configure Columns / Fields (checkbox list)
         ========================================================= */}
      <Popover
        open={Boolean(columnAnchorEl)}
        anchorEl={columnAnchorEl}
        onClose={() => setColumnAnchorEl(null)}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }}
        transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        PaperProps={{
          sx: {
            width: 280,
            maxHeight: 440,
            mt: 0.5,
            py: 0.75,
            px: 0,
            display: 'flex',
            flexDirection: 'column',
          },
        }}
      >
        {/* Scrollable Columns List */}
        <Box
          sx={{
            flex: 1,
            overflowY: 'auto',
            maxHeight: 380,
            '&::-webkit-scrollbar': { width: 6 },
            '&::-webkit-scrollbar-thumb': { bgcolor: 'var(--border-strong)', borderRadius: 3 },
            '&::-webkit-scrollbar-thumb:hover': { bgcolor: 'var(--text-muted)' },
          }}
        >
          {columnPrefs.map((col) => {
            const isVisible = col.visible !== false;

            return (
              <Box
                key={col.field}
                onClick={() => handleToggleColumn(col.field)}
                sx={{
                  display: 'flex',
                  alignItems: 'center',
                  px: 2,
                  py: 0.9,
                  cursor: 'pointer',
                  userSelect: 'none',
                  '&:hover': { bgcolor: 'var(--bg-subtle)' },
                  transition: 'background-color 0.1s ease',
                }}
              >
                <Checkbox
                  size="small"
                  checked={isVisible}
                  sx={{
                    p: 0,
                    mr: 1.5,
                    color: 'var(--border-strong)',
                    '&.Mui-checked': {
                      color: 'var(--color-primary)',
                    },
                    '& .MuiSvgIcon-root': {
                      fontSize: 20,
                      borderRadius: '2px',
                    },
                  }}
                />
                <Typography
                  sx={{
                    fontSize: 'var(--font-base)',
                    color: isVisible ? 'var(--text-primary)' : 'var(--text-body)',
                    fontWeight: isVisible ? 500 : 400,
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap',
                    flex: 1,
                  }}
                >
                  {col.headerName || col.label || col.field}
                </Typography>
              </Box>
            );
          })}
        </Box>

        {/* Subtle Reset link at bottom */}
        <Divider sx={{ my: 0.5, borderColor: 'var(--bg-subtle)' }} />
        <Box sx={{ px: 2, py: 0.75, display: 'flex', justifyContent: 'flex-end' }}>
          <Typography
            variant="caption"
            onClick={handleResetColumns}
            sx={{
              fontSize: 'var(--font-sm)',
              color: 'var(--color-primary)',
              cursor: 'pointer',
              fontWeight: 500,
              '&:hover': { color: 'var(--color-primary)', textDecoration: 'underline' },
            }}
          >
            Reset to default
          </Typography>
        </Box>
      </Popover>

      {/* =========================================================
          Bulk Action Confirmation Dialog
         ========================================================= */}
      <Dialog
        open={confirmDialog.open}
        onClose={() => setConfirmDialog({ open: false, type: null, count: 0 })}
        maxWidth="xs"
        fullWidth
      >
        <DialogTitle>
          {confirmDialog.type === 'delete'
            ? 'Confirm Bulk Deletion'
            : confirmDialog.type === 'archive'
              ? 'Confirm Bulk Archive'
              : 'Confirm Bulk Duplicate'}
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {confirmDialog.type === 'delete'
              ? `Are you sure you want to permanently delete the ${confirmDialog.count} selected record(s)? This action cannot be undone.`
              : confirmDialog.type === 'archive'
                ? `Are you sure you want to archive the ${confirmDialog.count} selected record(s)? They will be marked as inactive.`
                : `Create duplicate copies of the ${confirmDialog.count} selected record(s)?`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => setConfirmDialog({ open: false, type: null, count: 0 })}
          >
            Cancel
          </Button>
          <Button
            variant="contained"
            color={confirmDialog.type === 'delete' ? 'error' : 'primary'}
            onClick={handleConfirmBulkAction}
          >
            {confirmDialog.type === 'delete'
              ? 'Delete Records'
              : confirmDialog.type === 'archive'
                ? 'Archive Records'
                : 'Duplicate Records'}
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
