import { useEffect, useState, useMemo } from 'react';
import {
  Box,
  Button,
  Card,
  Alert,
  MenuItem,
  Select,
  TablePagination,
} from '@mui/material';
import { Add as AddIcon } from '@mui/icons-material';
import { EmptyState, LoadingState, PageHeader } from '../common/ui';
import SearchFacets from '../common/SearchFacets';
import useFacetSearch from '../common/useFacetSearch';
import useServerList, { ALL_RECORDS, useServerKanban } from '../common/useServerList';

const NO_GROUPS = [];

const NO_ROWS = []; // server mode: the search bar works from the model's fields, not from rows in the browser
import KanbanColumn from './KanbanColumn';
import KanbanCard from './KanbanCard';

/**
 * DynamicKanbanView - Universal, Reusable enterprise Kanban View for ExoBook ERP
 * 
 * Supports two operating modes automatically:
 * 1. GROUPED MODE (Stages / Status / Grouping field available):
 *    - Records are partitioned into distinct stage columns
 *    - Supports fluid drag-and-drop between columns with optimistic update
 *    - Dynamic column sums and counters
 * 
 * 2. UNGROUPED MODE (No stages / no grouping field configured):
 *    - Automatically detected when grouping is not configured or no valid group field exists
 *    - Displays records directly in an elegant, responsive Kanban card grid (Odoo style)
 *    - Supports pagination, search, sorting, and clicking records to open FormView
 *    - No artificial stages or backend modifications required
 */
export default function DynamicKanbanView({
  config,
  data = [],
  loading: loadingProp = false,
  error: errorProp = null,
  server = null,       // server mode (common/useServerList.js useServerKanban): columns load from the server
  onRowsChange,        // server mode: the cards loaded (record navigation in the form)
  onCardClick,
  onCreateClick,
  onRecordMove,
  breadcrumbs = [],
  viewSwitchControl = null,
}) {
  const kanbanConfig = config?.kanban || {};
  const primaryKey = config?.primaryKey || 'id';
  const title = config?.title || 'Kanban';
  const createButtonText = config?.createButtonText || 'New Record';

  // Grouping configuration detection
  const groupingOptions = kanbanConfig.groupingOptions || [];
  const defaultGrouping = kanbanConfig.defaultGroupField || groupingOptions[0]?.field || null;

  // Has valid grouping? (true if explicit columns or groupingOptions/defaultGroupField is defined)
  const isGrouped = Boolean(
    (defaultGrouping && defaultGrouping !== 'none') ||
    (kanbanConfig.columns && kanbanConfig.columns.length > 0) ||
    groupingOptions.length > 0
  );

  const [activeGroupField, setActiveGroupField] = useState(defaultGrouping || '');


  // Pagination for ungrouped grid mode
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(12);

  // Dragging state for grouped mode
  const [draggedCard, setDraggedCard] = useState(null);
  const [actionError, setActionError] = useState(null);
  const [movingId, setMovingId] = useState(null);

  // Active grouping details
  const activeGroup = useMemo(() => {
    if (!isGrouped) return null;
    return groupingOptions.find((g) => g.field === activeGroupField) || {
      field: activeGroupField,
      label: 'Stage',
      columns: kanbanConfig.columns || [],
    };
  }, [isGrouped, groupingOptions, activeGroupField, kanbanConfig.columns]);

  // Determine distinct columns when in grouped mode
  const columns = useMemo(() => {
    if (!isGrouped || !activeGroup) return [];

    if (activeGroup.columns && activeGroup.columns.length > 0) {
      return activeGroup.columns;
    }

    // Auto-discover distinct values from data if not explicitly declared
    const distinctVals = Array.from(
      new Set(data.map((item) => item[activeGroupField]).filter((val) => val !== undefined && val !== null))
    );

    if (distinctVals.length === 0) {
      return [
        { value: ALL_RECORDS, label: 'All Records', color: 'var(--color-primary)' },
      ];
    }

    return distinctVals.map((val) => ({
      value: val,
      label: String(val).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
      color: 'var(--color-primary)',
    }));
  }, [isGrouped, activeGroup, data, activeGroupField]);

  // Odoo-style field search, shared with the List view of the same screen.
  const { filteredData, searchProps, fieldsByName, facets, context, fieldsReady } = useFacetSearch({
    config: config || {}, data: server ? NO_ROWS : data, onFacetsChange: () => setPage(0), remote: Boolean(server),
  });
  const board = useServerKanban({
    server, facets, fieldsByName, context, field: isGrouped ? activeGroupField : null, columns,
    monetaryField: config?.kanban?.kanbanCard?.monetaryField, ready: fieldsReady,
  });
  // Server mode without columns: a card grid paged on the server, like the list view
  const grid = useServerList({
    server: server && !isGrouped ? server : null, facets, fieldsByName, context,
    page, rowsPerPage, groupBy: NO_GROUPS, ready: fieldsReady,
  });
  const loading = loadingProp || board.loading || grid.loading;
  const error = errorProp || board.error || grid.error;
  useEffect(() => {
    if (!server) return;
    onRowsChange?.(isGrouped ? Object.values(board.cards).flat() : grid.rows);
  }, [server, isGrouped, board.cards, grid.rows]); // eslint-disable-line react-hooks/exhaustive-deps

  // Group filtered records by column (for grouped mode)
  const groupedRecords = useMemo(() => {
    if (!isGrouped) return {};
    if (server) return board.cards;

    const map = {};
    columns.forEach((col) => {
      map[col.value] = [];
    });

    const definedVals = new Set(columns.map((c) => String(c.value)));
    const unassignedKey = columns[0]?.value || 'unassigned';

    filteredData.forEach((record) => {
      const groupVal = record[activeGroupField];
      const strVal = groupVal !== undefined && groupVal !== null ? String(groupVal) : '';

      if (definedVals.has(strVal)) {
        map[groupVal].push(record);
      } else {
        const matchedCol = columns.find((c) => String(c.value).toLowerCase() === strVal.toLowerCase());
        if (matchedCol) {
          map[matchedCol.value].push(record);
        } else if (map[unassignedKey]) {
          map[unassignedKey].push(record);
        }
      }
    });

    return map;
  }, [isGrouped, server, board.cards, columns, filteredData, activeGroupField]);

  // Paginated records for ungrouped card grid mode
  const paginatedGridData = useMemo(() => {
    if (isGrouped) return filteredData;
    if (server) return grid.rows; // already this page
    const start = page * rowsPerPage;
    return filteredData.slice(start, start + rowsPerPage);
  }, [isGrouped, server, grid.rows, filteredData, page, rowsPerPage]);
  const gridTotal = server ? grid.total : filteredData.length;

  // Drag-and-drop handlers (grouped mode only)
  const handleDragStart = (e, record) => {
    if (!isGrouped) return;
    setDraggedCard(record);
    setActionError(null);
    e.dataTransfer.setData('text/plain', String(record[primaryKey]));
    e.dataTransfer.effectAllowed = 'move';
  };

  const handleDragEnd = () => {
    setDraggedCard(null);
  };

  const handleDropCard = async (targetColumnValue) => {
    if (!draggedCard || !isGrouped) return;

    const sourceColumnValue = draggedCard[activeGroupField];
    if (sourceColumnValue === targetColumnValue) {
      setDraggedCard(null);
      return;
    }

    const cardToMove = draggedCard;
    setDraggedCard(null);
    setMovingId(cardToMove[primaryKey]);
    setActionError(null);

    try {
      if (onRecordMove) {
        await onRecordMove(cardToMove, targetColumnValue, activeGroupField);
      }
    } catch (err) {
      console.error('Failed to move Kanban card:', err);
      setActionError(err.message || 'Failed to update record stage. Changes reverted.');
    } finally {
      setMovingId(null);
    }
  };

  return (
    <Box sx={{ width: '100%', minWidth: 0 }}>
      <PageHeader
        title={title}
        subtitle={config?.subtitle}
        breadcrumbs={breadcrumbs}
        actions={(
          <>
            {/* View Switch Buttons (List / Kanban) */}
            {viewSwitchControl}
            {onCreateClick && (
              <Button variant="contained" startIcon={<AddIcon />} onClick={() => onCreateClick()} disabled={loading}>
                {createButtonText === 'New Record' ? 'New' : createButtonText}
              </Button>
            )}
          </>
        )}
      />

      {/* Search, and the grouping when the screen has several */}
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2 }}>
        <Box sx={{ flex: '1 1 280px', maxWidth: 560 }}>
          <SearchFacets {...searchProps} allowGroupBy={false} placeholder="Search..." />
        </Box>
        {groupingOptions.length > 1 && (
          <Select
            size="small"
            value={activeGroupField}
            inputProps={{ 'aria-label': 'Group by' }}
            onChange={(e) => setActiveGroupField(e.target.value)}
            sx={{ minWidth: 160 }}
          >
            {groupingOptions.map((opt) => (
              <MenuItem key={opt.field} value={opt.field}>
                Group: {opt.label}
              </MenuItem>
            ))}
          </Select>
        )}
      </Box>

      {/* API / Move Error Notification */}
      {(error || actionError) && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {error || actionError}
        </Alert>
      )}

      {/* Main Content Area */}
      {loading ? (
        <LoadingState />
      ) : isGrouped ? (
        /* 1. GROUPED MODE: Horizontal Stage Columns with Drag & Drop */
        <Box
          sx={{
            display: 'flex',
            gap: 2,
            overflowX: 'auto',
            pb: 2,
            pt: 0.5,
            width: '100%',
            minHeight: 'calc(100vh - 260px)',
            alignItems: 'flex-start',
            '&::-webkit-scrollbar': { height: 8 },
            '&::-webkit-scrollbar-thumb': { bgcolor: 'var(--border-strong)', borderRadius: 4 },
            '&::-webkit-scrollbar-track': { bgcolor: 'var(--bg-subtle)' },
          }}
        >
          {columns.map((col) => (
            <KanbanColumn
              key={String(col.value)}
              column={col}
              records={groupedRecords[col.value] || []}
              config={config}
              primaryKey={primaryKey}
              onCardClick={onCardClick}
              onAddClick={onCreateClick ? (stageVal) => onCreateClick({ [activeGroupField]: stageVal }) : null}
              onDropCard={handleDropCard}
              onCardDragStart={onRecordMove ? handleDragStart : undefined}
              onCardDragEnd={handleDragEnd}
              draggedCard={draggedCard}
              totalCount={server ? (board.counts[col.value] ?? 0) : null}
              totalAmount={server ? (board.sums[col.value] ?? 0) : null}
              onLoadMore={server ? board.loadMore : null}
            />
          ))}
        </Box>
      ) : (
        /* 2. UNGROUPED MODE: Universal Responsive Card Grid */
        <Box sx={{ width: '100%' }}>
          {paginatedGridData.length > 0 ? (
            <Box
              sx={{
                display: 'grid',
                gridTemplateColumns: {
                  xs: '1fr',
                  sm: 'repeat(2, 1fr)',
                  md: 'repeat(3, 1fr)',
                  lg: 'repeat(4, 1fr)',
                },
                gap: 2,
                pb: 2,
                pt: 0.5,
              }}
            >
              {paginatedGridData.map((rec) => (
                <KanbanCard
                  key={rec[primaryKey]}
                  record={rec}
                  config={config}
                  primaryKey={primaryKey}
                  onClick={onCardClick}
                  isDraggable={false}
                />
              ))}
            </Box>
          ) : (
            <Card><EmptyState /></Card>
          )}

          {/* Grid Pagination */}
          {gridTotal > rowsPerPage && (
            <Box
              sx={{
                display: 'flex',
                justifyContent: 'flex-end',
                bgcolor: 'var(--bg-card)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--border-color)',
                mt: 1,
              }}
            >
              <TablePagination
                component="div"
                count={gridTotal}
                page={page}
                onPageChange={(e, newPage) => setPage(newPage)}
                rowsPerPage={rowsPerPage}
                onRowsPerPageChange={(e) => {
                  setRowsPerPage(parseInt(e.target.value, 10));
                  setPage(0);
                }}
                rowsPerPageOptions={[12, 24, 48]}
                sx={{
                  '& .MuiTablePagination-toolbar': { minHeight: 44, height: 36, fontSize: 'var(--font-sm)' },
                  '& .MuiTablePagination-selectLabel, & .MuiTablePagination-displayedRows': {
                    fontSize: 'var(--font-sm)',
                    color: 'var(--text-body)',
                  },
                }}
              />
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}
