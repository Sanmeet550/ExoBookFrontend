import { ToggleButtonGroup, ToggleButton, Tooltip } from '@mui/material';
import {
  FormatListBulleted as ListIcon,
  ViewKanbanOutlined as KanbanIcon,
} from '@mui/icons-material';

/**
 * ViewSwitcher - Compact toggle control between List View and Kanban View
 * Designed to fit cleanly in the top action bar alongside Export and New buttons.
 */
export default function ViewSwitcher({ currentView = 'list', onViewChange }) {
  const handleChange = (event, nextView) => {
    if (nextView !== null && nextView !== currentView) {
      onViewChange(nextView);
    }
  };

  return (
    <ToggleButtonGroup
      value={currentView}
      exclusive
      onChange={handleChange}
      sx={{ '& .MuiToggleButton-root.Mui-selected, & .MuiToggleButton-root.Mui-selected:hover': { bgcolor: 'var(--color-primary)', color: 'var(--text-inverse)' } }}
    >
      <Tooltip title="List View">
        <ToggleButton value="list" aria-label="list view">
          <ListIcon sx={{ fontSize: 18 }} />
        </ToggleButton>
      </Tooltip>
      <Tooltip title="Kanban View">
        <ToggleButton value="kanban" aria-label="kanban view">
          <KanbanIcon sx={{ fontSize: 18 }} />
        </ToggleButton>
      </Tooltip>
    </ToggleButtonGroup>
  );
}

