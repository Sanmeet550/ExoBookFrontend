import React from 'react';
import { formatAny } from '../../utils/dateTime';
import {
  Box,
  Typography,
  Chip,
  Avatar,
  Tooltip,
} from '@mui/material';
import {
  CalendarTodayOutlined as CalendarIcon,
  TagOutlined as TagIcon,
} from '@mui/icons-material';

/**
 * KanbanCard - Reusable enterprise card component for Kanban View
 * 
 * Works identically in both grouped (stages/columns) and ungrouped (card grid) layouts:
 * - Auto-detects primary/secondary/date/currency/extra fields from config.columns if kanbanCard is not specified
 * - Supports drag-and-drop if onDragStart is provided (disabled in ungrouped view)
 * - Renders consistent compact SaaS styling
 */
export default function KanbanCard({
  record,
  config,
  primaryKey = 'id',
  onClick,
  onDragStart,
  onDragEnd,
  isDragging = false,
  isDraggable = true,
}) {
  const cardConfig = config?.kanban?.kanbanCard || config?.kanbanCard || {};
  const columns = config?.columns || [];

  // 1. Resolve title field (fallback to first text column or 'name' or 'id')
  const titleField =
    cardConfig.titleField ||
    (columns.find((c) => c.field === 'name' || c.field === 'title')?.field) ||
    columns[1]?.field ||
    columns[0]?.field ||
    'name';

  // 2. Resolve subtitle field (fallback to second column or code / customer / email)
  const subtitleField =
    cardConfig.subtitleField !== undefined
      ? cardConfig.subtitleField
      : (columns.find((c) => ['customer_name', 'code', 'email', 'country_id', 'department_id'].includes(c.field))?.field) ||
        (columns[2]?.field !== titleField ? columns[2]?.field : null);

  // 3. Resolve monetary field (auto-detect type: 'currency' from config.columns if not explicitly configured)
  const monetaryField =
    cardConfig.monetaryField ||
    columns.find((c) => c.type === 'currency' || c.field?.includes('price') || c.field?.includes('revenue') || c.field?.includes('total') || c.field?.includes('amount'))?.field;

  // 4. Resolve date field (auto-detect date fields)
  const dateField =
    cardConfig.dateField ||
    columns.find((c) => c.field?.includes('date') || c.field?.includes('created_at'))?.field;

  // 5. Extra fields: auto-derive remaining columns (up to 3) if not explicitly set
  const extraFields = React.useMemo(() => {
    if (cardConfig.extraFields && cardConfig.extraFields.length > 0) {
      return cardConfig.extraFields;
    }
    // Auto-derive from columns not used as title, subtitle, monetary, or date
    const usedFields = new Set([primaryKey, titleField, subtitleField, monetaryField, dateField]);
    return columns
      .filter((col) => !usedFields.has(col.field) && col.field !== 'actions')
      .slice(0, 3)
      .map((col) => ({ name: col.field, label: col.headerName || col.field }));
  }, [cardConfig.extraFields, columns, primaryKey, titleField, subtitleField, monetaryField, dateField]);

  const tagsField = cardConfig.tagsField;
  // renderFooter(record): an extra indicator at the footer's left (e.g. the CRM's next activity)
  const footerExtra = cardConfig.renderFooter ? cardConfig.renderFooter(record) : null;
  const avatarField = cardConfig.avatarField;

  const id = record[primaryKey];
  const title = record[titleField] !== undefined && record[titleField] !== null && record[titleField] !== ''
    ? String(record[titleField])
    : `Record #${id}`;

  const subtitle = subtitleField && record[subtitleField] !== undefined && record[subtitleField] !== null
    ? String(record[subtitleField])
    : null;

  const monetaryValue = monetaryField ? record[monetaryField] : null;
  const dateValue = dateField && record[dateField] ? formatAny(record[dateField]) : null;
  const tags = tagsField && Array.isArray(record[tagsField]) ? record[tagsField] : null;

  // Format monetary value in the record's own currency (as the list view does); no symbol when unknown
  const currencySymbol = record.currency_symbol || record.currency_name || '';
  const formattedMoney = React.useMemo(() => {
    if (monetaryValue === null || monetaryValue === undefined || monetaryValue === '') return null;
    const num = Number(monetaryValue);
    if (isNaN(num)) return String(monetaryValue);
    const amount = num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return currencySymbol ? `${currencySymbol} ${amount}` : amount;
  }, [monetaryValue, currencySymbol]);

  const canDrag = Boolean(isDraggable && onDragStart);

  return (
    <Box
      draggable={canDrag}
      onDragStart={canDrag ? (e) => onDragStart(e, record) : undefined}
      onDragEnd={canDrag ? (e) => onDragEnd?.(e) : undefined}
      onClick={() => onClick?.(record)}
      sx={{
        bgcolor: 'var(--bg-card)',
        borderRadius: 'var(--radius-md)',
        p: 2,
        border: '1px solid var(--border-color)',
        boxShadow: isDragging ? 'var(--shadow-lg)' : 'var(--shadow-sm)',
        flexShrink: 0,
        cursor: canDrag ? 'grab' : 'pointer',
        opacity: isDragging ? 0.45 : 1,
        transition: 'border-color 0.15s ease, box-shadow 0.15s ease',
        userSelect: 'none',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        '&:hover': {
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-md)',
        },
        '&:active': {
          cursor: canDrag ? 'grabbing' : 'pointer',
        },
      }}
    >
      {/* Top Section */}
      <Box>
        {/* Header: Title + Avatar */}
        <Box sx={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 1, mb: 0.5 }}>
          <Typography
            variant="subtitle2"
            sx={{
              fontWeight: 600,
              fontSize: 'var(--font-base)',
              color: 'var(--text-primary)',
              lineHeight: 1.3,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
            }}
          >
            {title}
          </Typography>

          {avatarField && record[avatarField] ? (
            <Avatar
              sx={{
                width: 22,
                height: 22,
                fontSize: 'var(--font-xs)',
                bgcolor: 'var(--color-primary)',
                color: 'var(--text-inverse)',
                flexShrink: 0,
              }}
            >
              {String(record[avatarField]).charAt(0).toUpperCase()}
            </Avatar>
          ) : null}
        </Box>

        {/* Subtitle / Reference / Code */}
        {subtitle && subtitle !== '—' && (
          <Typography
            variant="body2"
            sx={{
              fontSize: 'var(--font-sm)',
              color: 'var(--text-secondary)',
              fontWeight: 500,
              mb: 0.8,
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {subtitle}
          </Typography>
        )}

        {/* Tags if available */}
        {tags && tags.length > 0 && (
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5, mb: 0.8 }}>
            {tags.map((tag, idx) => (
              <Chip
                key={idx}
                label={tag}
                size="small"
                icon={<TagIcon sx={{ fontSize: 'var(--font-base) !important' }} />}
                sx={{
                  height: 22,
                  fontSize: 'var(--font-xs)',
                  fontWeight: 600,
                  bgcolor: 'var(--bg-subtle)',
                  color: 'var(--text-body)',
                }}
              />
            ))}
          </Box>
        )}

        {/* Extra info fields */}
        {extraFields.length > 0 && (
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.35, mb: 0.8 }}>
            {extraFields.map((field) => {
              const val = record[field.name];
              if (val === undefined || val === null || val === '' || val === '—') return null;
              return (
                <Box key={field.name} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1.5, fontSize: 'var(--font-sm)' }}>
                  <Typography component="span" sx={{ color: 'var(--text-secondary)', fontSize: 'inherit' }}>
                    {field.label}:
                  </Typography>
                  <Typography component="span" sx={{ color: 'var(--text-body)', fontWeight: 500, fontSize: 'inherit', textAlign: 'right' }}>
                    {String(val)}
                  </Typography>
                </Box>
              );
            })}
          </Box>
        )}
      </Box>

      {/* Footer: Date on left, Money / Key Metric on right */}
      {(dateValue || formattedMoney || footerExtra) && (
        <Box
          sx={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            columnGap: 1.5,
            rowGap: 0.5,
            pt: 1.25,
            borderTop: '1px solid var(--border-subtle)',
            mt: 1,
          }}
        >
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
            {dateValue && dateValue !== '—' ? (
              <Tooltip title={`Date: ${dateValue}`}>
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5, color: 'var(--text-secondary)' }}>
                  <CalendarIcon sx={{ fontSize: 'var(--font-base)', color: 'var(--text-muted)' }} />
                  <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 500 }}>
                    {dateValue}
                  </Typography>
                </Box>
              </Tooltip>
            ) : null}
            {footerExtra}
          </Box>

          {formattedMoney && (
            <Typography
              sx={{
                fontSize: 'var(--font-base)',
                ml: 'auto',
                whiteSpace: 'nowrap',
                fontWeight: 600,
                color: 'var(--color-primary)',
                whiteSpace: 'nowrap',
              }}
            >
              {formattedMoney}
            </Typography>
          )}
        </Box>
      )}
    </Box>
  );
}
