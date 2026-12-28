import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert, Autocomplete, Avatar, Box, Button, Card, Chip, CircularProgress, IconButton, Link, MenuItem, TextField,
  Tooltip, Typography,
} from '@mui/material';
import {
  AttachFileOutlined, BlockOutlined, DeleteOutline, EditOutlined, ForumOutlined, ForwardOutlined, ReplyAllOutlined,
  ReplyOutlined, SendOutlined,
} from '@mui/icons-material';
import { chatterService, fileToUpload } from '../../services/chatterService';
import { formatDate, formatDateTime } from '../../utils/dateTime';
import RichTextEditor from './RichTextEditor';
import apiClient from '../../services/apiClient';
import { ConversationPicker, QuotedHistory } from './EmailThreadParts';
import { mailThreadService } from '../../services/resources/mailThreadService';
import { ConversationDialog } from './EmailConversation';
import ActivityPanel from './ActivityPanel';

/**
 * Chatter
 *
 * The one communication timeline used by every form view (backend: services/chatter.py,
 * services/mail/compose.py). Give it the backend model name and the record id.
 *
 * - Send Message: an email to the record's customer / contacts (recipients suggested from the record,
 *                editable; CC / BCC; subject; formatted text; attachments; the sender address, and the
 *                outgoing server for administrators). It is queued, sent by the mail worker, and shown
 *                here with its delivery status. Replies come back to this record.
 * - Log Note:    an internal note with optional attachments. Never emailed.
 * - Timeline:    notes, emails sent and received, field changes; filters by type.
 *
 * - Activities (when `activities` is set): Schedule Activity, and the record's planned calls, meetings,
 *                emails and to-dos above the timeline (ActivityPanel). Done ones appear in the timeline.
 *
 * Props: model, recordId, refreshKey (change it to reload, e.g. after the record is saved),
 *        onActivity (called after a note or email is posted),
 *        activities (show planned activities), scheduleRequest ({ category, at }: opens Schedule Activity),
 *        onActivitiesChange(list) (the planned activities, whenever they change).
 */
const COMPOSERS = [
  { id: 'email', label: 'Send Message' },
  { id: 'log_note', label: 'Log Note' },
];

const FILTERS = [
  { id: 'all', label: 'All', types: null },
  { id: 'email', label: 'Emails', types: ['email_incoming', 'email_outgoing'] },
  { id: 'log_note', label: 'Log Notes', types: ['log_note'] },
  { id: 'message', label: 'Messages', types: ['message'] }, // older plain messages: only shown when there are some
  { id: 'activity', label: 'Activities', types: ['activity_done'] }, // only shown when there are some
  { id: 'field_change', label: 'Field Changes', types: ['field_change'] },
];

const TYPE_STYLES = {
  field_change: { label: 'Field changes', color: 'var(--text-body)', bg: 'var(--bg-subtle)', border: 'var(--border-color)' },
  log_note: { label: 'Log note · internal', color: 'var(--warning-text)', bg: 'var(--warning-soft)', border: 'var(--warning-border)' },
  message_internal: { label: 'Message · internal', color: 'var(--info-text)', bg: 'var(--info-soft)', border: 'var(--info-border)' },
  message_public: { label: 'Message · customer-facing', color: 'var(--success-text)', bg: 'var(--success-soft)', border: 'var(--success-border)' },
  email_incoming: { label: 'Email received', color: '#5B21B6', bg: '#F5F3FF', border: '#DDD6FE' },
  email_outgoing: { label: 'Email sent', color: 'var(--info-text)', bg: 'var(--info-soft)', border: 'var(--info-border)' },
  activity_done: { label: 'Activity done', color: 'var(--success-text)', bg: 'var(--success-soft)', border: 'var(--success-border)' },
};

const EMAIL_STATUS = {
  queued: { label: 'Queued', color: 'info' },
  sending: { label: 'Sending', color: 'info' },
  sent: { label: 'Sent', color: 'success' },
  delivered: { label: 'Delivered', color: 'success' },
  received: { label: 'Received', color: 'secondary' },
  failed: { label: 'Failed', color: 'error' },
  bounced: { label: 'Bounced', color: 'error' },
  cancelled: { label: 'Cancelled', color: 'default' },
};

const PENDING = ['queued', 'sending'];
const REFRESH_WHILE_PENDING_MS = 5000;
const MAX_FILE_MB = 25;
const COLLAPSED_CHANGES = 5;
const PREVIEW_CHARS = 400;
const smallButton = { height: 32, fontSize: 'var(--font-sm)', textTransform: 'none' };
const fieldProps = { size: 'small', InputProps: { sx: { fontSize: 'var(--font-base)' } }, InputLabelProps: { sx: { fontSize: 'var(--font-sm)' } } };

const styleOf = (activity) =>
  TYPE_STYLES[activity.activity_type === 'message' ? (activity.is_internal ? 'message_internal' : 'message_public') : activity.activity_type]
  || TYPE_STYLES.log_note;

const initials = (name) => (name || '?').split(' ').map((part) => part[0]).slice(0, 2).join('').toUpperCase();
const formatSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const asAddress = (recipient) => (recipient.name ? `${recipient.name} <${recipient.email}>` : recipient.email);
const fitsSize = (file) => file.size <= MAX_FILE_MB * 1024 * 1024;

/** Field-change values are stored as text; dates and times are shown in the user's time zone. */
const formatValue = (value, fieldType) => {
  if (value === null || value === undefined || value === '') return '—';
  if (fieldType === 'datetime') return formatDateTime(value);
  if (fieldType === 'date') return formatDate(value);
  return value;
};

function ToggleButton({ active, label, onClick }) {
  return (
    <Button
      size="small"
      onClick={onClick}
      sx={{
        ...smallButton,
        backgroundColor: active ? 'var(--color-primary-soft)' : 'transparent',
        color: active ? 'var(--color-primary)' : 'var(--text-secondary)',
        '&:hover': { backgroundColor: active ? 'var(--color-primary-soft)' : 'var(--bg-subtle)' },
      }}
    >
      {label}
    </Button>
  );
}

function FieldChanges({ values }) {
  const [expanded, setExpanded] = useState(false);
  const visible = expanded ? values : values.slice(0, COLLAPSED_CHANGES);
  return (
    <Box>
      {visible.map((change) => (
        <Box key={change.field_name} sx={{ display: 'flex', gap: 1, flexWrap: 'wrap', fontSize: 'var(--font-base)', mb: 0.25 }}>
          <Typography component="span" sx={{ fontSize: 'inherit', fontWeight: 700, color: 'var(--text-primary)', minWidth: 110 }}>
            {change.field_label}
          </Typography>
          <Typography component="span" sx={{ fontSize: 'inherit', color: 'var(--text-secondary)', wordBreak: 'break-word' }}>
            {formatValue(change.old_value, change.field_type)}
          </Typography>
          <Typography component="span" sx={{ fontSize: 'inherit', color: 'var(--text-muted)' }}>→</Typography>
          <Typography component="span" sx={{ fontSize: 'inherit', color: 'var(--text-primary)', fontWeight: 600, wordBreak: 'break-word' }}>
            {formatValue(change.new_value, change.field_type)}
          </Typography>
        </Box>
      ))}
      {values.length > COLLAPSED_CHANGES && (
        <Button size="small" onClick={() => setExpanded((current) => !current)} sx={{ ...smallButton, height: 24, p: 0, color: 'var(--text-body)' }}>
          {expanded ? 'Show less' : `Show ${values.length - COLLAPSED_CHANGES} more`}
        </Button>
      )}
    </Box>
  );
}

/** Attachment chips: click to download (blocked files cannot be downloaded). */
function Attachments({ items, onDownload }) {
  if (!items?.length) return null;
  return (
    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.75 }}>
      {items.map((att) => (
        <Tooltip key={att.id} title={att.blocked ? `Blocked: ${att.blocked_reason}` : 'Download'}>
          <Chip
            size="small"
            icon={att.blocked ? <BlockOutlined sx={{ fontSize: 16 }} /> : <AttachFileOutlined sx={{ fontSize: 16 }} />}
            label={`${att.name} · ${formatSize(att.size)}`}
            onClick={att.blocked ? undefined : () => onDownload(att)}
            sx={{ height: 26, fontSize: 'var(--font-xs)', bgcolor: 'var(--bg-card)', border: '1px solid var(--border-color)',
              color: att.blocked ? 'var(--danger-text)' : 'var(--text-body)' }}
          />
        </Tooltip>
      ))}
    </Box>
  );
}

/** Files picked for a note or an email, before sending. */
function PendingFiles({ files, onRemove }) {
  if (!files.length) return null;
  return (
    <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.75 }}>
      {files.map((file, index) => (
        <Chip key={`${file.name}-${index}`} size="small" label={`${file.name} · ${formatSize(file.size)}`}
          onDelete={() => onRemove(index)} sx={{ height: 26, fontSize: 'var(--font-xs)' }} />
      ))}
    </Box>
  );
}

/** "Attach" button; files over MAX_FILE_MB are refused here already (the server checks again). */
function AttachButton({ onFiles, onError, disabled }) {
  const input = useRef(null);
  const pick = (picked) => {
    const tooBig = picked.find((file) => !fitsSize(file));
    if (tooBig) onError(`${tooBig.name} is larger than ${MAX_FILE_MB} MB.`);
    onFiles(picked.filter(fitsSize));
  };
  return (
    <>
      <input ref={input} type="file" multiple hidden onChange={(e) => { pick([...e.target.files]); e.target.value = ''; }} />
      <Button size="small" disabled={disabled} onClick={() => input.current?.click()}
        startIcon={<AttachFileOutlined sx={{ fontSize: 18 }} />} sx={{ ...smallButton, color: 'var(--text-body)' }}>
        Attach
      </Button>
    </>
  );
}

function ActivityItem({ activity, onEdit, onDelete, onDownload, onConversation }) {
  const [draft, setDraft] = useState(null);
  const [expanded, setExpanded] = useState(false);
  const style = styleOf(activity);
  const isFieldChange = activity.activity_type === 'field_change';
  const isEmail = activity.activity_type.startsWith('email');
  const author = activity.author_display || activity.author_name || (isFieldChange ? 'System' : 'Unknown user');
  const status = EMAIL_STATUS[activity.email_status];
  const text = activity.body || '';
  const long = isEmail && text.length > PREVIEW_CHARS;

  const saveDraft = async () => {
    try {
      await onEdit(activity, draft);
      setDraft(null);
    } catch {
      // the Chatter shows the error; keep the draft open
    }
  };

  return (
    <Box sx={{ display: 'flex', gap: 1, mb: 1 }}>
      <Avatar sx={{ width: 26, height: 26, fontSize: 'var(--font-xs)', bgcolor: activity.activity_type === 'email_incoming' ? '#6D28D9' : 'var(--color-primary)' }}>
        {initials(author)}
      </Avatar>
      <Box sx={{ flexGrow: 1, minWidth: 0, p: 2, borderRadius: 'var(--radius-md)', border: `1px solid ${style.border}`, bgcolor: style.bg }}>
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.5, flexWrap: 'wrap' }}>
          <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 700, color: 'var(--text-primary)' }}>
            {isFieldChange ? `Changes made by ${author}` : author}
          </Typography>
          <Chip size="small" label={style.label} sx={{ height: 22, fontSize: 'var(--font-2xs)', fontWeight: 700, color: style.color, bgcolor: 'var(--bg-card)', border: `1px solid ${style.border}` }} />
          {status && activity.activity_type === 'email_outgoing' && (
            <Chip size="small" color={status.color} label={status.label} sx={{ height: 22, fontSize: 'var(--font-2xs)', fontWeight: 700 }} />
          )}
          <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', ml: 'auto' }}>{formatDateTime(activity.created_at)}</Typography>
          {activity.can_edit && draft === null && (
            <>
              <Tooltip title="Edit"><IconButton size="small" onClick={() => setDraft(activity.body || '')} sx={{ p: 0.25 }}><EditOutlined sx={{ fontSize: 16 }} /></IconButton></Tooltip>
              <Tooltip title="Delete"><IconButton size="small" onClick={() => onDelete(activity)} sx={{ p: 0.25 }}><DeleteOutline sx={{ fontSize: 16 }} /></IconButton></Tooltip>
            </>
          )}
        </Box>

        {activity.subject && <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700 }}>{activity.subject}</Typography>}
        {isEmail && (
          <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)', mb: 0.5, wordBreak: 'break-word' }}>
            From {activity.email_from || '—'} · To {activity.email_to || '—'}
            {activity.email_cc ? ` · Cc ${activity.email_cc}` : ''}
            {activity.email_bcc ? ` · Bcc ${activity.email_bcc}` : ''}
          </Typography>
        )}
        {isEmail && activity.email_error && (
          <Alert severity={['failed', 'bounced'].includes(activity.email_status) ? 'error' : 'warning'}
            sx={{ py: 0.75, mb: 0.5, fontSize: 'var(--font-sm)' }}>
            {activity.email_error}
          </Alert>
        )}
        {isFieldChange && <FieldChanges values={activity.tracking_values || []} />}

        {draft !== null ? (
          <Box>
            <TextField fullWidth multiline minRows={2} size="small" value={draft} onChange={(e) => setDraft(e.target.value)} InputProps={{ sx: { fontSize: 'var(--font-base)', bgcolor: 'var(--bg-card)' } }} />
            <Box sx={{ display: 'flex', gap: 0.5, mt: 0.5 }}>
              <Button size="small" variant="contained" disabled={!draft.trim()} onClick={saveDraft} sx={{ ...smallButton, backgroundColor: 'var(--color-primary)' }}>Save</Button>
              <Button size="small" onClick={() => setDraft(null)} sx={{ ...smallButton, color: 'var(--text-secondary)' }}>Cancel</Button>
            </Box>
          </Box>
        ) : (
          text && (
            <Box>
              <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                {long && !expanded ? `${text.slice(0, PREVIEW_CHARS)}…` : text}
              </Typography>
              {long && (
                <Link component="button" onClick={() => setExpanded((v) => !v)} sx={{ fontSize: 'var(--font-xs)' }}>
                  {expanded ? 'Show less' : 'Show the whole email'}
                </Link>
              )}
            </Box>
          )
        )}
        <Attachments items={activity.attachments} onDownload={onDownload} />
        {isEmail && activity.thread_id && onConversation && (
          <Box sx={{ display: 'flex', gap: 0.25, mt: 0.75, flexWrap: 'wrap' }}>
            {[['reply', 'Reply', ReplyOutlined], ['reply_all', 'Reply all', ReplyAllOutlined], ['forward', 'Forward', ForwardOutlined]].map(([mode, label, Icon]) => (
              <Button key={mode} size="small" onClick={() => onConversation(activity, mode)}
                startIcon={<Icon sx={{ fontSize: 16 }} />} sx={{ ...smallButton, height: 26, color: 'var(--text-body)' }}>{label}</Button>
            ))}
            <Button size="small" onClick={() => onConversation(activity, null)}
              startIcon={<ForumOutlined sx={{ fontSize: 16 }} />} sx={{ ...smallButton, height: 26, color: 'var(--text-body)' }}>View conversation</Button>
          </Box>
        )}
      </Box>
    </Box>
  );
}

const ADDRESS_RE = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
const isAddress = (item) => ADDRESS_RE.test((String(item).match(/<([^>]+)>\s*$/)?.[1] || String(item)).trim());

/** Splits typed or pasted text into addresses: comma, semicolon or new line between them. */
const splitAddresses = (text) => String(text).split(/[,;\n]+/).map((v) => v.trim()).filter(Boolean);

/**
 * Addresses as chips: pick a suggestion or type any address manually. A typed address becomes a chip on
 * Enter, comma, semicolon or when the field loses focus; pasting several addresses at once adds them all.
 */
function AddressField({ label, value, onChange, options, disabled }) {
  const [input, setInput] = useState('');

  const add = (items) => {
    const next = [...value];
    items.forEach((item) => {
      if (!next.some((v) => v.toLowerCase() === item.toLowerCase())) next.push(item);
    });
    onChange(next);
  };

  const commit = () => {
    const items = splitAddresses(input);
    if (items.length) add(items);
    setInput('');
  };

  return (
    <Autocomplete
      multiple freeSolo size="small" disabled={disabled}
      options={options} value={value}
      inputValue={input}
      onInputChange={(_, text, reason) => {
        if (reason === 'reset') return; // keeps MUI from clearing / refilling the text on its own
        if (/[,;\n]/.test(text)) {
          // A separator was typed or several addresses were pasted: everything before the last one becomes chips.
          const parts = text.split(/[,;\n]/);
          const rest = parts.pop();
          add(parts.map((v) => v.trim()).filter(Boolean));
          setInput(rest.trimStart());
        } else {
          setInput(text);
        }
      }}
      onChange={(_, next) => {
        onChange([...new Set(next.flatMap(splitAddresses))]);
        setInput('');
      }}
      onBlur={commit}
      renderTags={(items, getTagProps) => items.map((item, index) => (
        <Chip size="small" label={item} {...getTagProps({ index })} key={item}
          color={isAddress(item) ? 'default' : 'error'} title={isAddress(item) ? item : 'Not a valid email address'}
          sx={{ height: 24, fontSize: 'var(--font-xs)' }} />
      ))}
      renderInput={(params) => (
        <TextField {...params} label={label} placeholder={value.length ? '' : 'Type an email address (Enter or comma to add)'}
          InputLabelProps={{ ...params.InputLabelProps, sx: { fontSize: 'var(--font-sm)' } }}
          InputProps={{ ...params.InputProps, sx: { fontSize: 'var(--font-base)' } }} />
      )}
    />
  );
}

const FORWARD_MODES = ['forward', 'forward_all'];
const addressOf = (value) => (String(value).match(/<([^<>]+)>/)?.[1] || String(value)).trim().toLowerCase();
/** The composer's view of GET /mail_thread/compose: the email answered and the complete conversation quoted. */
const historyFrom = (context) => ({
  replyToId: context.reply_to_id, mode: context.mode, quoteHtml: context.quote_html, threadId: context.thread_id,
  attachments: context.attachments || [], count: context.history_count || 1, participants: context.participants || [],
  historyAttachments: context.history_attachments || [],
});

/**
 * The email composer. In a chatter it sends from the record (model / recordId). `standalone` (Email Logs >
 * New) sends an email linked to no record: `loadDefaults()` and `sendEmail(payload)` replace the record's
 * calls, and `onSent(mail)` receives the sent email (the caller reports its result).
 *
 * Conversations (EMAIL_THREADING.md), Gmail style:
 * - `reply` (from GET /mail_thread/compose: Reply / Reply all / Forward / Forward conversation) starts with
 *   the recipients, the subject and the COMPLETE conversation quoted (every earlier email once); the history
 *   can be shown, folded or removed. A recipient new to the conversation receives that history and, unless
 *   removed, the conversation's earlier attachments (shown before sending);
 * - otherwise, once recipients are entered, the earlier conversations with them are offered ("Include
 *   previous conversation"); none for someone never written to. In a record's chatter the record's own
 *   conversation is chosen by default (it always continued it), and "Start a new conversation" is there.
 * The quote itself is built by the server from the stored email: the browser only says which email.
 */
export function EmailComposer({
  model, recordId, onSent, onError, standalone = false, loadDefaults: loadStandaloneDefaults, sendEmail,
  reply = null, onCancel,
}) {
  const [defaults, setDefaults] = useState(null);
  const [loadingDefaults, setLoadingDefaults] = useState(true);
  const [to, setTo] = useState([]);
  const [cc, setCc] = useState([]);
  const [bcc, setBcc] = useState([]);
  const [showCopies, setShowCopies] = useState(false);
  const [subject, setSubject] = useState('');
  const [html, setHtml] = useState('');
  const [resetKey, setResetKey] = useState(0);
  // Email templates (CRM leads; CRM_ROADMAP.md point 18): choosing one fills the subject and the body.
  const [templates, setTemplates] = useState([]);
  const [templateHtml, setTemplateHtml] = useState('');
  useEffect(() => {
    if (standalone || model !== 'crm_lead') return;
    apiClient.get('/mail_template/view/all').then((rows) => setTemplates(rows || [])).catch(() => setTemplates([]));
  }, [model, standalone]);
  const applyTemplate = async (templateId) => {
    if (!templateId) return;
    try {
      const rendered = await apiClient.get(`/mail_template/render/${templateId}/${model}/${recordId}`);
      setSubject(rendered.subject);
      setTemplateHtml(rendered.body_html);
      setHtml(rendered.body_html);
      setResetKey((key) => key + 1);
    } catch (err) {
      onError?.(err.message || 'Could not use the template.');
    }
  };
  const [emailFrom, setEmailFrom] = useState('');
  const [serverId, setServerId] = useState('');
  const [files, setFiles] = useState([]);
  const [sending, setSending] = useState(false);
  // Conversation: the earlier conversations found, the choice ('auto' until decided, 'new' or an id), the
  // email answered with its quoted history, and whether the history is included.
  const [conversations, setConversations] = useState([]);
  const [choice, setChoice] = useState('auto');
  const [history, setHistory] = useState(null); // { replyToId, mode, quoteHtml, threadId, attachments }
  const [includeHistory, setIncludeHistory] = useState(true);
  const [forwardKept, setForwardKept] = useState(null); // ids of the forwarded email's attachments kept
  // Reply: the conversation's earlier files, sent along to recipients who were not in it yet (ids kept).
  const [historyKept, setHistoryKept] = useState([]);
  const defaultSubject = useRef('');
  const [suggestRound, setSuggestRound] = useState(0); // looks for conversations again after a send

  const loadDefaults = useCallback(async () => {
    setLoadingDefaults(true);
    try {
      const data = standalone ? await loadStandaloneDefaults() : await chatterService.emailDefaults(model, recordId);
      setDefaults(data);
      if (reply) {
        setTo(reply.to || []);
        setCc(reply.cc || []);
        if (reply.cc?.length) setShowCopies(true);
        setSubject(reply.subject || '');
        setHistory(historyFrom(reply));
        setForwardKept((reply.attachments || []).map((a) => a.id));
        setHistoryKept((reply.history_attachments || []).map((a) => a.id));
        setIncludeHistory(true);
        setChoice(reply.thread_id || 'new');
      } else {
        setTo(data.recipients.slice(0, 1).map(asAddress)); // the main contact; the others are suggestions
        setSubject(data.subject || '');
        defaultSubject.current = data.subject || '';
      }
      setEmailFrom(data.senders[0]?.email || '');
    } catch (err) {
      onError(err.message || 'Could not prepare the email.');
    } finally {
      setLoadingDefaults(false);
    }
  }, [model, recordId, reply]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    loadDefaults();
  }, [loadDefaults]);

  // Earlier conversations with the recipients (not for a reply / forward: that conversation is given).
  const recipientKey = [...to, ...cc].map((a) => (String(a).match(/<([^>]+)>\s*$/)?.[1] || String(a)).trim().toLowerCase())
    .filter((a) => ADDRESS_RE.test(a)).sort().join(',');
  useEffect(() => {
    if (reply || !recipientKey) {
      if (!reply) setConversations([]);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const found = await mailThreadService.suggest(recipientKey.split(','), standalone ? null : model, standalone ? null : recordId);
        if (!cancelled) setConversations(Array.isArray(found) ? found : []);
      } catch {
        if (!cancelled) setConversations([]); // the composer works without suggestions
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [recipientKey, reply, model, recordId, standalone, suggestRound]);

  const pickConversation = useCallback(async (value) => {
    setChoice(value);
    if (value === 'new' || value === 'auto') {
      setHistory(null);
      return;
    }
    const thread = conversations.find((t) => t.id === value);
    if (!thread) return;
    try {
      const context = await mailThreadService.compose(thread.last_message_id, 'reply');
      setHistory(historyFrom(context));
      setHistoryKept((context.history_attachments || []).map((a) => a.id));
      setIncludeHistory(true);
      // The subject follows the conversation unless the user wrote their own.
      setSubject((current) => (!current.trim() || current === defaultSubject.current ? context.subject : current));
    } catch (err) {
      onError(err.message || 'Could not load the conversation.');
      setChoice('new');
      setHistory(null);
    }
  }, [conversations, onError]);

  // In a record's chatter the record's conversation stays the default (as before); elsewhere a new one.
  useEffect(() => {
    if (reply || choice !== 'auto' || !conversations.length) return;
    const own = conversations.find((t) => t.on_this_record);
    if (!standalone && own) pickConversation(own.id);
  }, [conversations, choice, reply, standalone, pickConversation]);

  const resetAfterSend = () => {
    setHtml('');
    setTemplateHtml('');
    setResetKey((k) => k + 1);
    setFiles([]);
    setCc([]);
    setBcc([]);
    setChoice('auto');
    setHistory(null);
    setConversations([]);
    setSuggestRound((n) => n + 1);
  };

  // "Start a new conversation" is what the picker shows until another choice: it is what is sent then.
  // Without earlier conversations shown, a record keeps continuing its own conversation (as before).
  const startsNew = choice === 'new' || (choice === 'auto' && conversations.length > 0);

  const forwarding = FORWARD_MODES.includes(history?.mode);
  // Recipients who were not in the conversation: they receive its complete history (and its files).
  const known = new Set(history?.participants || []);
  const newcomers = history && !forwarding
    ? [...new Set([...to, ...cc, ...bcc].map(addressOf).filter((a) => a && !known.has(a)))]
    : [];

  const send = async () => {
    setSending(true);
    onError(null);
    try {
      const attachments = await Promise.all(files.map(fileToUpload));
      const payload = {
        to, cc, bcc, subject: subject.trim(), body_html: html, email_from: emailFrom || null,
        server_id: serverId ? Number(serverId) : null, attachments,
      };
      if (history) {
        Object.assign(payload, { reply_to_id: history.replyToId, mode: history.mode, include_history: includeHistory });
        if (FORWARD_MODES.includes(history.mode)) payload.forward_attachment_ids = forwardKept || [];
        // Earlier files only to recipients new to the conversation (the server checks this as well).
        else payload.history_attachment_ids = newcomers.length && includeHistory ? historyKept : [];
      } else if (startsNew) {
        payload.new_conversation = true; // the user chose (or was shown) a new conversation, not an earlier one
      }
      const mail = standalone ? await sendEmail(payload) : await chatterService.sendEmail(model, recordId, payload);
      if (standalone) {
        await onSent(mail);
        return;
      }
      resetAfterSend();
      await onSent(mail);
      if (!reply) loadDefaults(); // the next email continues the conversation ("Re: ...")
      // The backend sends at once: tell the user when it did not go out (it stays in the timeline and Email Logs).
      if (mail?.email_status === 'failed' || mail?.email_status === 'bounced') {
        onError(`The email was not sent: ${mail.email_error || 'the mail server refused it.'} It can be sent again from Email Logs.`);
      } else if (mail?.email_status === 'queued') {
        onError(`The email is not sent yet: ${mail.email_error || 'the mail server asked to try again later.'}`);
      }
    } catch (err) {
      onError(err.message || 'The email could not be sent.'); // the draft stays as it is
    } finally {
      setSending(false);
    }
  };

  if (loadingDefaults && !defaults) {
    return <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={18} sx={{ color: 'var(--color-primary)' }} /></Box>;
  }
  if (!defaults) return null;
  if (!defaults.senders.length) {
    return (
      <Alert severity="info" sx={{ py: 0.75, fontSize: 'var(--font-sm)' }}>
        {standalone
          ? 'There is no address to send from: create a General Inbox Email Alias, or set the company email.'
          : 'There is no address to send from: create an Email Alias for this kind of record, or set the company email.'}
      </Alert>
    );
  }

  const suggestions = defaults.recipients.map(asAddress);
  const disabled = sending;
  const hasText = html.replace(/<[^>]*>|&nbsp;/g, '').trim().length > 0;
  const chosenThread = conversations.find((t) => t.id === choice);
  let hint;
  if (history && reply) {
    if (history.mode === 'forward_all') hint = `Forwards the whole conversation (${history.count} emails) with its attachments.`;
    else hint = forwarding ? 'Forwards this email with its attachments.' : 'Replies in this conversation.';
  }
  else if (history) hint = `Continues the conversation "${chosenThread?.subject || subject}".`;
  else if (standalone) hint = 'Not linked to any record: it is kept in the Email Logs.';
  else hint = startsNew ? 'Starts a new conversation.' : `${defaults.reply_to_thread ? 'Continues this record\'s email conversation. ' : ''}`;
  if (!standalone) hint += ' Replies come back to this record.';
  return (
    <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
      {!defaults.configured && (
        <Alert severity="warning" sx={{ py: 0.75, fontSize: 'var(--font-sm)' }}>
          No outgoing mail server is set up yet: the email will stay Queued in the Email Logs and goes out once one is
          added (Settings &gt; Technical · Email &gt; Outgoing Mail Servers).
        </Alert>
      )}
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'center', flexWrap: 'wrap' }}>
        <TextField select label="From" value={emailFrom} onChange={(e) => setEmailFrom(e.target.value)} disabled={disabled}
          sx={{ minWidth: 240, flex: 1 }} {...fieldProps}>
          {defaults.senders.map((s) => <MenuItem key={s.email} value={s.email} sx={{ fontSize: 'var(--font-base)' }}>{s.label}</MenuItem>)}
        </TextField>
        {defaults.can_choose_server && (
          <TextField select label="Outgoing Server" value={serverId} onChange={(e) => setServerId(e.target.value)} disabled={disabled}
            sx={{ minWidth: 170 }} {...fieldProps}
            SelectProps={{ displayEmpty: true }} InputLabelProps={{ ...fieldProps.InputLabelProps, shrink: true }}>
            <MenuItem value="" sx={{ fontSize: 'var(--font-base)' }}>Automatic</MenuItem>
            {defaults.servers.map((s) => <MenuItem key={s.id} value={s.id} sx={{ fontSize: 'var(--font-base)' }}>{s.name}</MenuItem>)}
          </TextField>
        )}
      </Box>
      <Box sx={{ display: 'flex', gap: 1, alignItems: 'flex-start' }}>
        <Box sx={{ flex: 1 }}><AddressField label="To" value={to} onChange={setTo} options={suggestions} disabled={disabled} /></Box>
        {!showCopies && (
          <Button size="small" onClick={() => setShowCopies(true)} sx={{ ...smallButton, mt: 0.5, color: 'var(--text-body)' }}>Cc / Bcc</Button>
        )}
      </Box>
      {showCopies && (
        <Box sx={{ display: 'flex', gap: 1, flexWrap: 'wrap' }}>
          <Box sx={{ flex: 1, minWidth: 200 }}><AddressField label="Cc" value={cc} onChange={setCc} options={suggestions} disabled={disabled} /></Box>
          <Box sx={{ flex: 1, minWidth: 200 }}><AddressField label="Bcc" value={bcc} onChange={setBcc} options={suggestions} disabled={disabled} /></Box>
        </Box>
      )}
      {!reply && (
        <ConversationPicker conversations={conversations} value={choice === 'auto' ? 'new' : choice}
          onChange={pickConversation} include={includeHistory} onIncludeChange={setIncludeHistory}
          disabled={disabled} recordMode={!standalone} />
      )}
      {templates.length > 0 && (
        <TextField select label="Use a template" value="" onChange={(e) => applyTemplate(e.target.value)} disabled={disabled} fullWidth {...fieldProps}>
          {templates.map((t) => <MenuItem key={t.id} value={t.id} sx={{ fontSize: 'var(--font-base)' }}>{t.name}</MenuItem>)}
        </TextField>
      )}
      <TextField label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} disabled={disabled} fullWidth {...fieldProps} />
      <RichTextEditor resetKey={resetKey} initialHtml={templateHtml} onChange={setHtml} disabled={disabled}
        placeholder={forwarding ? 'Add a message (optional)...' : 'Write your email...'} />
      {history && (includeHistory || forwarding) && history.quoteHtml && (
        <QuotedHistory quoteHtml={history.quoteHtml} forward={forwarding} mode={history.mode} count={history.count} disabled={disabled}
          onRemove={() => setIncludeHistory(false)} />
      )}
      {history && !includeHistory && !forwarding && (
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>
          The quoted conversation is removed.{' '}
          <Link component="button" onClick={() => setIncludeHistory(true)} sx={{ fontSize: 'inherit' }}>Include it again</Link>
        </Typography>
      )}
      {newcomers.length > 0 && includeHistory && (
        <Alert severity="info" icon={false} sx={{ py: 0.75, px: 1, fontSize: 'var(--font-sm)', '& .MuiAlert-message': { width: '100%' } }}>
          <Box>
            <b>{newcomers.join(', ')}</b> {newcomers.length === 1 ? 'was' : 'were'} not in this conversation and
            will receive its complete history ({history.count} email{history.count === 1 ? '' : 's'}) below your message
            {history.historyAttachments.length ? ', with its earlier attachments:' : '.'}
          </Box>
          {history.historyAttachments.length > 0 && (
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.5, alignItems: 'center' }}>
              {history.historyAttachments.filter((a) => historyKept.includes(a.id)).map((a) => (
                <Chip key={a.id} size="small" icon={<AttachFileOutlined sx={{ fontSize: 16 }} />} label={`${a.name} · ${formatSize(a.size)}`}
                  onDelete={disabled ? undefined : () => setHistoryKept((prev) => prev.filter((id) => id !== a.id))}
                  sx={{ height: 26, fontSize: 'var(--font-xs)', bgcolor: 'var(--bg-card)' }} />
              ))}
              {historyKept.length < history.historyAttachments.length && (
                <Link component="button" onClick={() => setHistoryKept(history.historyAttachments.map((a) => a.id))} sx={{ fontSize: 'var(--font-xs)' }}>
                  Attach all again
                </Link>
              )}
            </Box>
          )}
        </Alert>
      )}
      {forwarding && history.attachments?.length > 0 && (
        <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap' }}>
          {history.attachments.filter((a) => forwardKept?.includes(a.id)).map((a) => (
            <Chip key={a.id} size="small" icon={<AttachFileOutlined sx={{ fontSize: 16 }} />} label={`${a.name} · ${formatSize(a.size)}`}
              onDelete={() => setForwardKept((prev) => prev.filter((id) => id !== a.id))} sx={{ height: 26, fontSize: 'var(--font-xs)' }} />
          ))}
        </Box>
      )}
      <PendingFiles files={files} onRemove={(index) => setFiles((prev) => prev.filter((_, i) => i !== index))} />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, flexWrap: 'wrap' }}>
        <AttachButton onFiles={(picked) => setFiles((prev) => [...prev, ...picked])} onError={onError} disabled={disabled} />
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>{hint.trim()}</Typography>
        <Box sx={{ ml: 'auto', display: 'flex', gap: 0.5 }}>
          {onCancel && <Button size="small" onClick={onCancel} disabled={disabled} sx={{ ...smallButton, color: 'var(--text-secondary)' }}>Discard</Button>}
          <Button
            size="small" variant="contained" onClick={send}
            disabled={sending || !to.length || !subject.trim() || (!hasText && !files.length && !forwarding)}
            startIcon={sending ? <CircularProgress size={12} color="inherit" /> : <SendOutlined sx={{ fontSize: 16 }} />}
            sx={{ ...smallButton, backgroundColor: 'var(--color-primary)', '&:hover': { backgroundColor: 'var(--color-primary-dark)' } }}
          >
            Send
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

function NoteComposer({ model, recordId, onPosted, onError }) {
  const [body, setBody] = useState('');
  const [files, setFiles] = useState([]);
  const [posting, setPosting] = useState(false);

  const post = async () => {
    setPosting(true);
    onError(null);
    try {
      const attachments = await Promise.all(files.map(fileToUpload));
      await chatterService.logNote(model, recordId, body.trim(), attachments);
      setBody('');
      setFiles([]);
      await onPosted();
    } catch (err) {
      onError(err.message || 'The note could not be saved.');
    } finally {
      setPosting(false);
    }
  };

  return (
    <>
      <TextField fullWidth multiline minRows={2} size="small" placeholder="Log an internal note..." value={body}
        onChange={(e) => setBody(e.target.value)} disabled={posting}
        InputProps={{ sx: { fontSize: 'var(--font-base)', bgcolor: 'var(--warning-soft)' } }} />
      <PendingFiles files={files} onRemove={(index) => setFiles((prev) => prev.filter((_, i) => i !== index))} />
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mt: 1, flexWrap: 'wrap' }}>
        <AttachButton onFiles={(picked) => setFiles((prev) => [...prev, ...picked])} onError={onError} disabled={posting} />
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>Log notes are internal and never sent to anyone.</Typography>
        <Button size="small" variant="contained" onClick={post} disabled={posting || !body.trim()}
          startIcon={posting ? <CircularProgress size={12} color="inherit" /> : null}
          sx={{ ...smallButton, ml: 'auto', backgroundColor: 'var(--color-primary)', '&:hover': { backgroundColor: 'var(--color-primary-dark)' } }}>
          Log
        </Button>
      </Box>
    </>
  );
}

export default function Chatter({ model, recordId, refreshKey = null, onActivity, activities: withActivities = false,
  scheduleRequest = null, onActivitiesChange }) {
  const [activities, setActivities] = useState([]);
  const [available, setAvailable] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [composer, setComposer] = useState('email');
  const [filter, setFilter] = useState('all');
  const [conversation, setConversation] = useState(null); // { threadId, focusId, replyRequest }
  // Schedule Activity: the chatter's own button, or a request from the form (e.g. its Meeting button)
  const [ownScheduleRequest, setOwnScheduleRequest] = useState(null);
  const [panelRequest, setPanelRequest] = useState(null);
  useEffect(() => { if (scheduleRequest) setPanelRequest(scheduleRequest); }, [scheduleRequest]);
  useEffect(() => { if (ownScheduleRequest) setPanelRequest(ownScheduleRequest); }, [ownScheduleRequest]);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!model || !recordId) return;
    if (!quiet) setLoading(true);
    try {
      setActivities(await chatterService.list(model, recordId));
      setAvailable(true);
    } catch (err) {
      // 404 = this model has no chatter on the backend: render nothing instead of an error.
      if (err.status === 404) setAvailable(false);
      else if (!quiet) setError(err.message || 'Failed to load the history.');
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [model, recordId]);

  useEffect(() => {
    setError(null);
    load();
  }, [load, refreshKey]);

  // While an email is waiting to be sent, refresh quietly so its status changes (Queued -> Sent) show up.
  const pending = activities.some((a) => a.activity_type === 'email_outgoing' && PENDING.includes(a.email_status));
  useEffect(() => {
    if (!pending) return undefined;
    const timer = setInterval(() => load({ quiet: true }), REFRESH_WHILE_PENDING_MS);
    return () => clearInterval(timer);
  }, [pending, load]);

  const filters = useMemo(
    () => FILTERS.filter((f) => !['message', 'activity'].includes(f.id)
      || activities.some((a) => f.types.includes(a.activity_type))),
    [activities],
  );
  const visible = useMemo(() => {
    const types = FILTERS.find((item) => item.id === filter)?.types;
    return types ? activities.filter((activity) => types.includes(activity.activity_type)) : activities;
  }, [activities, filter]);

  /** Runs a write call, then reloads the timeline. */
  const run = async (action) => {
    setError(null);
    try {
      await action();
      await load();
    } catch (err) {
      setError(err.message || 'The action could not be completed.');
      throw err;
    }
  };

  const afterPost = async () => {
    await load();
    onActivity?.();
  };

  const handleDelete = (activity) => {
    if (window.confirm('Delete this entry?')) run(() => chatterService.remove(activity.id)).catch(() => {});
  };

  const download = async (attachment) => {
    try {
      await chatterService.downloadAttachment(attachment);
    } catch (err) {
      setError(err.message || 'Download failed.');
    }
  };

  if (!model || !recordId || !available) return null;

  return (
    <Card sx={{ mt: 2.5, p: { xs: 2, md: 2.5 } }}>
      <Box sx={{ display: 'flex', gap: 0.5, mb: 1.5, flexWrap: 'wrap' }}>
        {COMPOSERS.map((item) => (
          <ToggleButton key={item.id} label={item.label} active={composer === item.id} onClick={() => { setError(null); setComposer(item.id); }} />
        ))}
        {withActivities && (
          <ToggleButton label="Schedule Activity" active={false} onClick={() => setOwnScheduleRequest({ category: null, at: Date.now() })} />
        )}
      </Box>

      {composer === 'email'
        ? <EmailComposer key={`${model}-${recordId}`} model={model} recordId={recordId} onSent={afterPost} onError={setError} />
        : <NoteComposer model={model} recordId={recordId} onPosted={afterPost} onError={setError} />}

      {error && <Alert severity="error" sx={{ mt: 1, py: 0.75, fontSize: 'var(--font-sm)' }} onClose={() => setError(null)}>{error}</Alert>}

      {withActivities && (
        <ActivityPanel model={model} recordId={recordId} refreshKey={refreshKey} scheduleRequest={panelRequest}
          onActivitiesChange={onActivitiesChange} onTimelineChanged={afterPost} />
      )}

      <Box sx={{ display: 'flex', gap: 0.5, mt: 2, mb: 1, pt: 1, borderTop: '1px solid var(--border-color)', flexWrap: 'wrap' }}>
        {filters.map((item) => (
          <ToggleButton key={item.id} label={item.label} active={filter === item.id} onClick={() => setFilter(item.id)} />
        ))}
      </Box>

      {loading && activities.length === 0 && (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 2 }}><CircularProgress size={18} sx={{ color: 'var(--color-primary)' }} /></Box>
      )}
      {!loading && visible.length === 0 && (
        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-muted)', textAlign: 'center', py: 1.5 }}>
          {activities.length === 0 ? 'No history yet.' : 'Nothing in this filter.'}
        </Typography>
      )}
      {visible.map((activity) => (
        <ActivityItem
          key={activity.id}
          activity={activity}
          onEdit={(item, text) => run(() => chatterService.update(item.id, text.trim()))}
          onDelete={handleDelete}
          onDownload={download}
          onConversation={(item, mode) => setConversation({
            threadId: item.thread_id, focusId: item.id, replyRequest: mode ? { messageId: item.id, mode } : null,
          })}
        />
      ))}
      <ConversationDialog open={Boolean(conversation)} onClose={() => setConversation(null)}
        threadId={conversation?.threadId} focusId={conversation?.focusId} replyRequest={conversation?.replyRequest}
        composer={{ model, recordId }} onDownload={download} onSent={afterPost} />
    </Card>
  );
}
