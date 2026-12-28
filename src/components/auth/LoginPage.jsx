import { useState } from 'react';
import { Alert, Box, Button, CircularProgress, TextField, Typography } from '@mui/material';
import { CorporateFare } from '@mui/icons-material';
import { useAuth } from '../../context/AuthContext';

/** The product's mark and name; inverse on the navy panel. */
function Brand({ inverse = false }) {
  return (
    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
      <Box sx={{ width: 40, height: 40, borderRadius: 'var(--radius-md)', bgcolor: 'var(--color-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        <CorporateFare sx={{ color: 'var(--color-primary)', fontSize: 24 }} />
      </Box>
      <Typography sx={{ fontSize: 'var(--font-2xl)', fontWeight: 700, color: inverse ? 'var(--text-inverse)' : 'var(--color-primary)' }}>ExoBook</Typography>
    </Box>
  );
}

/**
 * LoginPage
 *
 * Full-screen sign-in shown before any ERP screen. After a successful sign-in the app opens
 * the page that was requested (the URL is kept), so deep links survive the login.
 */
export default function LoginPage() {
  const { login } = useAuth();
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await login(loginName.trim(), password);
    } catch (err) {
      setError(err.status === 401 ? 'Invalid login or password.' : err.message || 'Sign in failed.');
      setSubmitting(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'minmax(360px, 5fr) 7fr' }, bgcolor: 'var(--bg-card)' }}>
      {/* Brand panel (from tablet landscape up) */}
      <Box
        sx={{
          display: { xs: 'none', md: 'flex' },
          flexDirection: 'column',
          justifyContent: 'space-between',
          p: 6,
          bgcolor: 'var(--color-primary)',
          borderRight: '6px solid var(--color-secondary)',
        }}
      >
        <Brand inverse />
        <Typography sx={{ maxWidth: 420, fontSize: 36, fontWeight: 700, lineHeight: 1.2, letterSpacing: '-0.02em', color: 'var(--text-inverse)' }}>
          Sales, stock, production and accounts in one book.
        </Typography>
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'rgba(255, 255, 255, 0.72)' }}>Enterprise ERP</Typography>
      </Box>

      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: 'center', p: 3 }}>
      <Box component="form" onSubmit={handleSubmit} noValidate sx={{ width: '100%', maxWidth: 380 }}>
        <Box sx={{ display: { xs: 'block', md: 'none' }, mb: 5 }}><Brand /></Box>

        <Typography component="h1" variant="h4">Sign in</Typography>
        <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)', mt: 0.5, mb: 3.5 }}>Use your ExoBook login and password.</Typography>

        {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

        <TextField
          fullWidth
          size="small"
          label="Login"
          value={loginName}
          onChange={(e) => setLoginName(e.target.value)}
          autoComplete="username"
          autoFocus
          required
          disabled={submitting}
          sx={{ mb: 2 }}
        />
        <TextField
          fullWidth
          size="small"
          type="password"
          label="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete="current-password"
          required
          disabled={submitting}
          sx={{ mb: 3 }}
        />
        <Button
          fullWidth
          type="submit"
          variant="contained"
          disabled={submitting || !loginName.trim() || !password}
          startIcon={submitting ? <CircularProgress size={14} color="inherit" /> : null}
          sx={{ height: 44 }}
        >
          {submitting ? 'Signing in...' : 'Sign in'}
        </Button>
      </Box>
      </Box>
    </Box>
  );
}
