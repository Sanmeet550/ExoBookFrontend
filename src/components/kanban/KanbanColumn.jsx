import React, { useState } from 'react';
import {
  Box,
  Typography,
  Chip,
  IconButton,
  Tooltip,
} from '@mui/material';
import {
  Add as AddIcon,
} from '@mui/icons-material';
import KanbanCard from './KanbanCard';

/**
 * KanbanColumn - Reusable column component representing a group/stage
 * 
 * Responsibilities:
 * - Displays column header with title, color indicator, record count, and total sum (if monetary field configured)
 * - Droppable container receiving dragged cards
 * - Renders KanbanCard components
 * - Clean empty state when no cards match the group
 */
export default function KanbanColumn({
  column,
  records = [],
  config,
  primaryKey = 'id',
  onCardClick,
  onAddClick,
  onDropCard,
  onCardDragStart,
  onCardDragEnd,
  draggedCard,
  totalCount = null,   // server mode: records in the column (more than the cards loaded)
  totalAmount = null,  // server mode: the column's monetary total over all its records
  onLoadMore = null,   // server mode: load the next cards
}) {
  const [isDragOver, setIsDragOver] = useState(false);

  const cardConfig = config?.kanbanCard || {};
  const monetaryField = cardConfig.monetaryField;

  // Calculate total sum of monetary field in this column
  const columnTotal = React.useMemo(() => {
    if (!monetaryField) return null;
    if (totalAmount !== null) return totalAmount;
    const sum = records.reduce((acc, r) => acc + (Number(r[monetaryField]) || 0), 0);
    return sum;
  }, [records, monetaryField, totalAmount]);

  // The column's currency symbol only when every card shares it: a total across currencies has no single symbol.
  const totalSymbol = React.useMemo(() => {
    const symbols = new Set(records.map((r) => r.currency_symbol || r.currency_name || ''));
    return symbols.size === 1 ? [...symbols][0] : '';
  }, [records]);

  const formattedTotal = React.useMemo(() => {
    if (columnTotal === null) return null;
    const amount = columnTotal.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 });
    return totalSymbol ? `${totalSymbol} ${amount}` : amount;
  }, [columnTotal, totalSymbol]);

  const handleDragOver = (e) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    if (!isDragOver) setIsDragOver(true);
  };

  const handleDragLeave = (e) => {
    // Only deactivate if leaving the column boundary
    if (!e.currentTarget.contains(e.relatedTarget)) {
      setIsDragOver(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    setIsDragOver(false);
    onDropCard?.(column.value);
  };

  return (
    <Box
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      sx={{
        width: 300,
        minWidth: 280,
        maxWidth: 340,
        bgcolor: isDragOver ? 'var(--color-primary-soft)' : 'var(--bg-subtle)',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid',
        borderColor: isDragOver ? 'var(--color-primary)' : 'var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        maxHeight: 'calc(100vh - 260px)',
        transition: 'border-color 0.15s ease, background-color 0.15s ease',
        flexShrink: 0,
      }}
    >
      {/* Column Header */}
      <Box
        sx={{
          p: 2,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          pb: 1,
        }}
      >
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, minWidth: 0 }}>
          {/* Status Color Dot or Bar */}
          <Box
            sx={{
              width: 10,
              height: 10,
              borderRadius: '50%',
              bgcolor: column.color || 'var(--color-primary)',
              flexShrink: 0,
            }}
          />

          <Typography
            variant="subtitle2"
            sx={{
              fontWeight: 600,
              fontSize: 'var(--font-base)',
              color: 'var(--text-primary)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {column.label}
          </Typography>

          <Chip
            label={totalCount ?? records.length}
            size="small"
            sx={{
              height: 22,
              fontSize: 'var(--font-xs)',
              fontWeight: 600,
              bgcolor: 'var(--bg-card)',
              color: 'var(--text-body)',
              px: 0.2,
            }}
          />
        </Box>

        {/* Right Header Side: Column Sum + Quick Add */}
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, flexShrink: 0 }}>
          {formattedTotal !== null && (
            <Typography
              sx={{
                fontSize: 'var(--font-sm)',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                mr: 0.5,
              }}
            >
              {formattedTotal}
            </Typography>
          )}

          {onAddClick && (
            <Tooltip title={`Add ${config.createButtonText || 'Record'} to ${column.label}`}>
              <IconButton
                size="small"
                onClick={() => onAddClick(column.value)}
                aria-label={`Add to ${column.label}`}
                sx={{
                  width: 28,
                  height: 28,
                  color: 'var(--text-secondary)',
                  '&:hover': { bgcolor: 'var(--bg-card)', color: 'var(--color-primary)' },
                }}
              >
                <AddIcon sx={{ fontSize: 18 }} />
              </IconButton>
            </Tooltip>
          )}
        </Box>
      </Box>

      {/* Cards Scrollable Container */}
      <Box
        sx={{
          p: 1.5,
          pt: 0.5,
          gap: 1.25,
          flexGrow: 1,
          overflowY: 'auto',
          overflowX: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          '&::-webkit-scrollbar': { width: 5 },
          '&::-webkit-scrollbar-thumb': { bgcolor: 'var(--border-strong)', borderRadius: 4 },
        }}
      >
        {records.length > 0 ? (
          records.map((rec) => (
            <KanbanCard
              key={rec[primaryKey]}
              record={rec}
              config={config}
              primaryKey={primaryKey}
              onClick={onCardClick}
              onDragStart={onCardDragStart}
              onDragEnd={onCardDragEnd}
              isDragging={Boolean(draggedCard && draggedCard[primaryKey] === rec[primaryKey])}
            />
          ))
        ) : (
          <Box
            sx={{
              py: 4,
              px: 2,
              textAlign: 'center',
              border: '1px dashed var(--border-strong)',
              borderRadius: 'var(--radius-md)',
              bgcolor: 'rgba(255, 255, 255, 0.6)',
            }}
          >
            <Typography variant="body2" sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)' }}>
              No records in this stage
            </Typography>
          </Box>
        )}
        {onLoadMore && totalCount !== null && totalCount > records.length && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 0.75 }}>
            <Typography
              component="button"
              type="button"
              onClick={() => onLoadMore(column.value)}
              sx={{ border: 0, bgcolor: 'transparent', cursor: 'pointer', fontSize: 'var(--font-sm)', fontWeight: 600,
                color: 'var(--color-primary)', '&:hover': { textDecoration: 'underline' } }}
            >
              Load more ({totalCount - records.length} more)
            </Typography>
          </Box>
        )}
      </Box>
    </Box>
  );
}

