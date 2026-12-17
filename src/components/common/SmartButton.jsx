import { Box, Button, Typography } from '@mui/material';

/**
 * SmartButton: a count and its label that opens the related records (Odoo's smart buttons), e.g. 2 Invoices.
 *   <SmartButton icon={<ReceiptLongOutlined />} count={2} label={['Invoice', 'Invoices']} onClick={open} />
 */
export default function SmartButton({ icon, count, label, onClick }) {
  return (
    <Button variant="outlined" onClick={onClick} disabled={count === 0} startIcon={icon}
      sx={{ textTransform: 'none', borderColor: '#E2E8F0', color: '#0F172A', py: 0.25, px: 1.5, lineHeight: 1.1,
        display: 'flex', alignItems: 'center' }}>
      <Box sx={{ textAlign: 'left' }}>
        <Typography sx={{ fontSize: '0.8rem', fontWeight: 700, lineHeight: 1.1 }}>{count}</Typography>
        <Typography sx={{ fontSize: '0.65rem', color: '#64748B', lineHeight: 1.1 }}>{count === 1 ? label[0] : label[1]}</Typography>
      </Box>
    </Button>
  );
}
