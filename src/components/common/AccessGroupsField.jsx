import { useEffect, useMemo, useState } from 'react';
import { Box, Checkbox, Chip, FormControlLabel, Grid, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import { relationCacheService } from '../../services/relationCacheService';

const sectionSx = { fontSize: '0.7rem', fontWeight: 700, color: '#64748B', textTransform: 'uppercase', letterSpacing: '0.06em', mb: 1 };
const textSx = { fontSize: '0.75rem' };
const bySequence = (a, b) => (a.sequence ?? 10) - (b.sequence ?? 10) || a.id - b.id;

/**
 * AccessGroupsField: a user's groups, like Odoo's "Access Rights" tab.
 *
 *   Sales            [ User: Own Documents Only | User: All Documents | Administrator ]   one level per privilege
 *   Administration   [ Access Rights | Settings ]
 *   Other            [x] Internal User ...                                               groups without a privilege
 *   Added automatically: Sales / User: Own Documents Only, Internal User ...             implied by the choices
 *
 * value: the user's group ids; onChange(ids).
 */
export default function AccessGroupsField({ value, onChange, disabled = false }) {
  const [groups, setGroups] = useState([]);
  const [privileges, setPrivileges] = useState([]);

  useEffect(() => {
    let alive = true;
    Promise.all([
      relationCacheService.getRelationRecords('/res_groups/view/all'),
      relationCacheService.getRelationRecords('/res_groups_privilege/view/all'),
    ]).then(([groupRows, privilegeRows]) => {
      if (!alive) return;
      setGroups([...groupRows].sort(bySequence));
      setPrivileges([...privilegeRows].sort(bySequence));
    });
    return () => {
      alive = false;
    };
  }, []);

  const selected = useMemo(() => new Set((value || []).map(Number)), [value]);
  const byId = useMemo(() => Object.fromEntries(groups.map((group) => [group.id, group])), [groups]);
  const levels = (privilege) => groups.filter((group) => group.privilege_id === privilege.id);
  const others = groups.filter((group) => !group.privilege_id);

  // Groups the chosen ones imply (transitively), not chosen themselves
  const implied = useMemo(() => {
    const found = new Set();
    const stack = [...selected];
    while (stack.length) {
      const group = byId[stack.pop()];
      (group?.implied_ids || []).forEach((id) => {
        if (!found.has(id) && !selected.has(id)) {
          found.add(id);
          stack.push(id);
        }
      });
    }
    return [...found].map((id) => byId[id]).filter(Boolean).sort(bySequence);
  }, [selected, byId]);

  const levelOf = (privilege) => {
    const chosen = levels(privilege).filter((group) => selected.has(group.id));
    return chosen.length ? chosen[chosen.length - 1].id : '';
  };
  const chooseLevel = (privilege, groupId) => {
    const ids = new Set(levels(privilege).map((group) => group.id));
    const next = [...selected].filter((id) => !ids.has(id));
    if (groupId) next.push(Number(groupId));
    onChange(next);
  };
  const toggle = (groupId, on) => onChange(on ? [...selected, groupId] : [...selected].filter((id) => id !== groupId));

  return (
    <Box sx={{ border: '1px solid #E2E8F0', borderRadius: '4px', p: 1.5 }}>
      <Box sx={sectionSx}>Access Rights</Box>
      <Grid container spacing={1.5}>
        {privileges.filter((privilege) => levels(privilege).length > 0).map((privilege) => (
          <Grid item xs={12} sm={6} key={privilege.id}>
            <TextField
              select
              fullWidth
              size="small"
              label={privilege.name}
              value={levelOf(privilege)}
              disabled={disabled}
              onChange={(e) => chooseLevel(privilege, e.target.value)}
              helperText={privilege.description || ' '}
              InputProps={{ sx: textSx }}
              InputLabelProps={{ sx: textSx }}
              FormHelperTextProps={{ sx: { fontSize: '0.625rem' } }}
            >
              <MenuItem value="" sx={textSx}><em>No access</em></MenuItem>
              {levels(privilege).map((group) => (
                <MenuItem key={group.id} value={group.id} sx={textSx}>{group.name}</MenuItem>
              ))}
            </TextField>
          </Grid>
        ))}
      </Grid>

      {others.length > 0 && (
        <>
          <Box sx={{ ...sectionSx, mt: 1 }}>Other</Box>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2 }}>
            {others.map((group) => (
              <Tooltip key={group.id} title={group.comment || ''}>
                <FormControlLabel
                  control={(
                    <Checkbox size="small" checked={selected.has(group.id)} disabled={disabled}
                      onChange={(e) => toggle(group.id, e.target.checked)} />
                  )}
                  label={<Typography sx={textSx}>{group.name}</Typography>}
                />
              </Tooltip>
            ))}
          </Box>
        </>
      )}

      {implied.length > 0 && (
        <Box sx={{ mt: 1 }}>
          <Typography sx={{ fontSize: '0.65rem', color: '#64748B', mb: 0.5 }}>Added automatically</Typography>
          <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 0.5 }}>
            {implied.map((group) => (
              <Chip key={group.id} size="small" label={group.full_name}
                sx={{ height: 20, fontSize: '0.625rem', bgcolor: '#F1F5F9', color: '#334155' }} />
            ))}
          </Box>
        </Box>
      )}
    </Box>
  );
}
