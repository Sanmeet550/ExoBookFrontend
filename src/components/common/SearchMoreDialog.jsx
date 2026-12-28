import { useEffect, useRef, useState } from 'react';
import {
  Box, Button, CircularProgress, Dialog, DialogActions, DialogContent, DialogTitle, IconButton, Table, TableBody,
  TableCell, TableHead, TableRow, TextField, Typography,
} from '@mui/material';
import { ChevronLeft, ChevronRight } from '@mui/icons-material';
import apiClient from '../../services/apiClient';

const PAGE = 20;
const cellSx = { fontSize: 'var(--font-sm)', py: 1 };

/**
 * "Search More…" of a many2one field (Odoo's): every record of the model that matches, page by page, to pick
 * one that the dropdown's few suggestions did not show. Searches the server (POST /records/{model}/search).
 */
export default function SearchMoreDialog({ open, model, domain = [], title, initialText = '', onSelect, onClose }) {
  const [text, setText] = useState(initialText);
  const [page, setPage] = useState(0);
  const [rows, setRows] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const request = useRef(0);

  useEffect(() => {
    if (open) {
      setText(initialText);
      setPage(0);
    }
  }, [open, initialText]);

  useEffect(() => {
    if (!open || !model) return undefined;
    const id = ++request.current;
    const timer = setTimeout(async () => {
      setLoading(true);
      setError(null);
      try {
        const filter = text.trim() ? [['name', 'ilike', text.trim()]] : [];
        const result = await apiClient.post(`/records/${model}/search`, {
          domain: [...domain, ...filter], order: 'name asc', limit: PAGE, offset: page * PAGE,
        });
        if (id !== request.current) return;
        setRows(result.records || []);
        setTotal(result.total || 0);
      } catch (err) {
        if (id === request.current) setError(err.message || 'Search failed.');
      } finally {
        if (id === request.current) setLoading(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [open, model, JSON.stringify(domain), text, page]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages = Math.max(1, Math.ceil(total / PAGE));
  return (
    <Dialog open={open} onClose={onClose} maxWidth="sm" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-lg)', fontWeight: 700, pb: 1 }}>Search: {title}</DialogTitle>
      <DialogContent sx={{ pt: '4px !important' }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
          <TextField
            autoFocus size="small" fullWidth placeholder="Search…" value={text}
            onChange={(e) => { setText(e.target.value); setPage(0); }}
            inputProps={{ style: { fontSize: 'var(--font-base)' } }}
          />
          {loading && <CircularProgress size={16} />}
          <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
            {total === 0 ? '0' : `${page * PAGE + 1}-${Math.min(total, (page + 1) * PAGE)} / ${total}`}
          </Typography>
          <IconButton size="small" aria-label="Previous page" disabled={page === 0} onClick={() => setPage(page - 1)}>
            <ChevronLeft fontSize="small" />
          </IconButton>
          <IconButton size="small" aria-label="Next page" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>
            <ChevronRight fontSize="small" />
          </IconButton>
        </Box>
        {error && <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--danger-text)', mb: 1 }}>{error}</Typography>}
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell sx={{ ...cellSx, fontWeight: 700, color: 'var(--text-secondary)' }}>Name</TableCell>
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id} hover sx={{ cursor: 'pointer' }} onClick={() => onSelect({ value: row.id, label: row.name ?? `#${row.id}` })}>
                <TableCell sx={cellSx}>{row.name ?? `#${row.id}`}</TableCell>
              </TableRow>
            ))}
            {!loading && rows.length === 0 && (
              <TableRow>
                <TableCell sx={{ ...cellSx, color: 'var(--text-muted)', textAlign: 'center' }}>No records found.</TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </DialogContent>
      <DialogActions>
        <Button size="small" onClick={onClose} sx={{ textTransform: 'none' }}>Cancel</Button>
      </DialogActions>
    </Dialog>
  );
}
