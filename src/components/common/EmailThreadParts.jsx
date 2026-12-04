import { useCallback, useEffect, useRef, useState } from 'react';
import { Box, Button, Checkbox, Chip, FormControlLabel, MenuItem, TextField, Tooltip, Typography } from '@mui/material';
import { MoreHorizOutlined, ForumOutlined } from '@mui/icons-material';
import { formatDateTime } from '../../utils/dateTime';

/**
 * Small pieces of the Gmail-like conversation UI (EMAIL_THREADING.md), shared by the email composer
 * (components/common/Chatter.jsx) and the conversation view (components/common/EmailConversation.jsx).
 */

const FRAME_STYLE = `body{font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:13px;color:#0f172a;margin:8px;word-wrap:break-word}
  img{max-width:100%}table{max-width:100%}blockquote{margin:0 0 0 .8ex;border-left:1px solid #ccc;padding-left:1ex;color:#475569}`;

/**
 * Sanitised email HTML (cleaned by the backend) in a sandboxed iframe that grows with its content.
 * Scripts can never run in it (no allow-scripts); allow-same-origin only lets this page measure its height.
 */
export function EmailFrame({ html, minHeight = 40, muted = false }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(minHeight);
  const measure = useCallback(() => {
    const doc = frame.current?.contentDocument;
    if (doc?.body) setHeight(Math.max(minHeight, doc.documentElement.scrollHeight + 2));
  }, [minHeight]);
  useEffect(() => {
    const timer = setTimeout(measure, 150); // late images / fonts
    return () => clearTimeout(timer);
  }, [html, measure]);
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>${FRAME_STYLE}
    ${muted ? 'body{color:#475569}' : ''}</style></head><body>${html || ''}</body></html>`;
  return (
    <Box component="iframe" ref={frame} title="Email content" onLoad={measure}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" srcDoc={doc}
      sx={{ width: '100%', height, border: 0, display: 'block', bgcolor: 'transparent' }} />
  );
}

/** Gmail's "•••": the quoted history, folded away until asked for. */
export function QuotedToggle({ open, onClick, label = 'Show trimmed content' }) {
  return (
    <Tooltip title={open ? 'Hide the quoted conversation' : label}>
      <Button size="small" onClick={onClick} aria-label={open ? 'Hide quoted conversation' : label}
        sx={{ minWidth: 0, height: 18, px: 0.75, borderRadius: 2, bgcolor: '#E2E8F0', color: '#475569',
          '&:hover': { bgcolor: '#CBD5E1' } }}>
        <MoreHorizOutlined sx={{ fontSize: 16 }} />
      </Button>
    </Tooltip>
  );
}

/**
 * The quoted history under a reply or forward in the composer (a reply: the complete conversation): clearly apart from the new text, folded by
 * default, and removable (the email is then sent without it, still in the same conversation).
 */
export function QuotedHistory({ quoteHtml, forward, mode, count = 1, onRemove, disabled }) {
  const [open, setOpen] = useState(false);
  return (
    <Box sx={{ border: '1px dashed #CBD5E1', borderRadius: 1, bgcolor: '#F8FAFC', px: 1, py: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1 }}>
        <QuotedToggle open={open} onClick={() => setOpen((v) => !v)} />
        <Typography sx={{ fontSize: '0.6875rem', color: '#475569', fontWeight: 600 }}>
          {mode === 'forward_all' ? `Forwarded conversation: all ${count} emails (included)`
            : forward ? 'Forwarded email (included)'
              : `Complete conversation (${count} email${count === 1 ? '' : 's'}), quoted below your message`}
        </Typography>
        {!forward && onRemove && (
          <Button size="small" onClick={onRemove} disabled={disabled}
            sx={{ ml: 'auto', height: 22, fontSize: '0.625rem', textTransform: 'none', color: '#B91C1C' }}>
            Remove quoted text
          </Button>
        )}
      </Box>
      {open && <Box sx={{ mt: 0.75, borderLeft: '2px solid #CBD5E1', pl: 1 }}><EmailFrame html={quoteHtml} muted /></Box>}
    </Box>
  );
}

const conversationLabel = (t) => `${t.subject} · ${t.message_count} email${t.message_count === 1 ? '' : 's'} · ${formatDateTime(t.last_date, '')}`;

/**
 * "Include previous conversation": the earlier conversations with the recipients (each on its own: two
 * unrelated conversations with one person are never merged), or a new conversation.
 * value: 'new' or a conversation id. include: whether its history is quoted.
 */
export function ConversationPicker({ conversations, value, onChange, include, onIncludeChange, disabled, recordMode }) {
  if (!conversations.length) return null;
  const chosen = conversations.find((t) => t.id === value);
  return (
    <Box sx={{ border: '1px solid #C7D2FE', bgcolor: '#EEF2FF', borderRadius: 1, px: 1, py: 0.75 }}>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <ForumOutlined sx={{ fontSize: 16, color: '#4338CA' }} />
        <Typography sx={{ fontSize: '0.6875rem', color: '#312E81', fontWeight: 600 }}>
          {conversations.length === 1 ? 'Earlier conversation with these recipients' : `${conversations.length} earlier conversations with these recipients`}
        </Typography>
        <TextField select size="small" value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}
          sx={{ minWidth: 260, flex: 1, bgcolor: '#FFFFFF' }} InputProps={{ sx: { fontSize: '0.6875rem' } }}
          SelectProps={{ MenuProps: { PaperProps: { sx: { maxWidth: 560 } } } }}>
          <MenuItem value="new" sx={{ fontSize: '0.75rem' }}>
            {recordMode ? 'Start a new conversation' : 'New conversation (without the earlier emails)'}
          </MenuItem>
          {conversations.map((t) => (
            <MenuItem key={t.id} value={t.id} sx={{ fontSize: '0.75rem', display: 'block', whiteSpace: 'normal' }}>
              <Box sx={{ fontWeight: 600 }}>{conversationLabel(t)}{t.on_this_record ? ' · this record' : ''}</Box>
              {t.snippet && <Box sx={{ fontSize: '0.625rem', color: '#64748B' }}>{t.last_direction === 'incoming' ? 'They wrote' : 'You wrote'}: {t.snippet}</Box>}
            </MenuItem>
          ))}
        </TextField>
      </Box>
      {chosen && (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 0.5, flexWrap: 'wrap' }}>
          <FormControlLabel
            control={<Checkbox size="small" checked={include} onChange={(e) => onIncludeChange(e.target.checked)} disabled={disabled} sx={{ p: 0.25 }} />}
            label={<Typography sx={{ fontSize: '0.6875rem' }}>Include previous conversation</Typography>} sx={{ m: 0 }} />
          <Typography sx={{ fontSize: '0.625rem', color: '#475569' }}>
            The email is sent as a reply in this conversation{include ? ', with the earlier emails quoted below your text.' : ' (without quoting it).'}
          </Typography>
          {chosen.matched?.map((a) => <Chip key={a} size="small" label={a} sx={{ height: 18, fontSize: '0.5625rem' }} />)}
        </Box>
      )}
    </Box>
  );
}
