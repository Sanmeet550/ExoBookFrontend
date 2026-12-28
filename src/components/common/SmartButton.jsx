import { Box, Button, Typography } from '@mui/material';

/**
 * SmartButton: a count and its label that opens the related records (Odoo's smart buttons), e.g. 2 Invoices.
 *   <SmartButton icon={<ReceiptLongOutlined />} count={2} label={['Invoice', 'Invoices']} onClick={open} />
 */
export default function SmartButton({ icon, count, label, onClick }) {
  return (
    <Button variant="outlined" onClick={onClick} disabled={count === 0} startIcon={icon}
      sx={{ borderColor: 'var(--border-color)', py: 0.5, minHeight: 44, '& .MuiButton-startIcon': { mr: 1.25, color: 'var(--color-primary)' } }}>
      <Box sx={{ textAlign: 'left' }}>
        <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, lineHeight: 1.2 }}>{count}</Typography>
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', lineHeight: 1.3 }}>{count === 1 ? label[0] : label[1]}</Typography>
      </Box>
    </Button>
  );
}
