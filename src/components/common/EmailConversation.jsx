import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Alert, Avatar, Box, Button, Card, Chip, CircularProgress, Dialog, DialogContent, DialogTitle, IconButton,
  Tooltip, Typography,
} from '@mui/material';
import {
  AttachFileOutlined, BlockOutlined, CloseOutlined, ForwardOutlined, ForwardToInboxOutlined, ReplyAllOutlined, ReplyOutlined,
  UnfoldLessOutlined, UnfoldMoreOutlined,
} from '@mui/icons-material';
import { EmailComposer } from './Chatter';
import { EmailFrame, QuotedToggle } from './EmailThreadParts';
import { mailThreadService } from '../../services/resources/mailThreadService';
import { formatDateTime } from '../../utils/dateTime';

/**
 * A Gmail-like conversation (backend: GET /mail_thread/view/{id}, EMAIL_THREADING.md).
 *
 * Every email of the conversation, oldest first, sent and received together. Earlier emails are folded
 * to one line (sender, start of the text, date); the latest (and `focusId`) are open. An open email shows
 * sender, recipients (To, Cc, and Bcc for its author and administrators), date, its new text, and the
 * history it quotes folded under "•••". Reply / Reply all / Forward open the composer under the
 * conversation, with the quoted history and the right threading headers (built by the server).
 * Answers quote the COMPLETE conversation (every earlier email once, rebuilt by the server from the stored
 * emails). "Forward this email" forwards one email; "Forward conversation" (header) forwards every email
 * with all the files. Long conversations fold the middle emails ("N older emails").
 *
 * composer: how answers are sent: { model, recordId } (a record's chatter) or { standalone: true,
 * loadDefaults, sendEmail } (Email Logs). replyRequest: { messageId, mode } opens the composer at once.
 */
const STATUS = {
  queued: { label: 'Queued', color: 'info' }, sending: { label: 'Sending', color: 'info' },
  failed: { label: 'Failed', color: 'error' }, bounced: { label: 'Bounced', color: 'error' },
  cancelled: { label: 'Cancelled', color: 'default' }, delivered: { label: 'Delivered', color: 'success' },
};
const MODE_LABELS = { reply: 'Reply', reply_all: 'Reply all', forward: 'Forward this email', forward_all: 'Forward the whole conversation' };
// Long conversations: the first email, "N older emails", and the latest ones (as Gmail folds them).
const FOLD_ABOVE = 8;
const KEEP_LATEST = 3;
const smallButton = { height: 32, fontSize: 'var(--font-sm)', textTransform: 'none' };
const initials = (name) => (name || '?').replace(/[<>"]/g, '').split(/[\s@.]+/).filter(Boolean).map((p) => p[0]).slice(0, 2).join('').toUpperCase();
const formatSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

function Recipients({ message }) {
  const rows = [['From', message.email_from], ['To', message.email_to], ['Cc', message.email_cc], ['Bcc', message.email_bcc]]
    .filter(([, value]) => value);
  return (
    <Box sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)', mb: 0.75 }}>
      {rows.map(([label, value]) => (
        <Box key={label} sx={{ display: 'flex', gap: 0.75 }}>
          <Box component="span" sx={{ minWidth: 30, color: 'var(--text-muted)' }}>{label}</Box>
          <Box component="span" sx={{ wordBreak: 'break-word', color: 'var(--text-body)' }}>{value}</Box>
        </Box>
      ))}
      <Box sx={{ display: 'flex', gap: 0.75 }}>
        <Box component="span" sx={{ minWidth: 30, color: 'var(--text-muted)' }}>Date</Box>
        <Box component="span" sx={{ color: 'var(--text-body)' }}>{formatDateTime(message.date, '—')}</Box>
      </Box>
    </Box>
  );
}

function MessageCard({ message, open, onToggle, threadSubject, onReply, onDownload, replyDisabled }) {
  const [showQuote, setShowQuote] = useState(false);
  const incoming = message.direction === 'incoming';
  const status = STATUS[message.email_status];
  const sender = message.sender_name || message.email_from || 'Unknown sender';
  const hasQuote = Boolean(message.quoted_html_safe || message.quoted_text);
  return (
    <Box sx={{ borderBottom: '1px solid var(--border-color)', '&:last-of-type': { borderBottom: 0 } }}>
      <Box onClick={onToggle} role="button" aria-expanded={open}
        sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.25, py: 0.75, cursor: 'pointer', '&:hover': { bgcolor: 'var(--bg-app)' } }}>
        <Avatar sx={{ width: 26, height: 26, fontSize: 'var(--font-xs)', bgcolor: incoming ? '#6D28D9' : 'var(--color-primary)' }}>{initials(sender)}</Avatar>
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, flexWrap: 'wrap' }}>
            <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--text-primary)' }}>{sender}</Typography>
            <Chip size="small" label={incoming ? 'Received' : 'Sent'} variant="outlined"
              sx={{ height: 22, fontSize: 'var(--font-2xs)', color: incoming ? '#5B21B6' : 'var(--info-text)', borderColor: incoming ? '#DDD6FE' : 'var(--info-border)' }} />
            {status && !incoming && <Chip size="small" color={status.color} label={status.label} sx={{ height: 22, fontSize: 'var(--font-2xs)' }} />}
            {message.attachments?.length > 0 && <AttachFileOutlined sx={{ fontSize: 16, color: 'var(--text-secondary)' }} />}
          </Box>
          {!open && (
            <Typography noWrap sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)' }}>{message.snippet || '(no text)'}</Typography>
          )}
        </Box>
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-muted)', whiteSpace: 'nowrap' }}>{formatDateTime(message.date, '')}</Typography>
      </Box>
      {open && (
        <Box sx={{ px: 1.25, pb: 1.25, pl: 5.5 }}>
          <Recipients message={message} />
          {message.subject && message.subject.replace(/^((re|fwd?):\s*)+/i, '') !== threadSubject && (
            <Typography sx={{ fontSize: 'var(--font-sm)', fontWeight: 700, mb: 0.5 }}>{message.subject}</Typography>
          )}
          {message.email_error && (
            <Alert severity={['failed', 'bounced'].includes(message.email_status) ? 'error' : 'warning'} sx={{ py: 0.75, mb: 0.75, fontSize: 'var(--font-sm)' }}>
              {message.email_error}
            </Alert>
          )}
          {message.body_html_safe ? <EmailFrame html={message.body_html_safe} /> : (
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-body)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
              {message.body_text || '(no text)'}
            </Typography>
          )}
          {hasQuote && (
            <Box sx={{ mt: 0.5 }}>
              <QuotedToggle open={showQuote} onClick={() => setShowQuote((v) => !v)} />
              {showQuote && (
                <Box sx={{ mt: 0.5, borderLeft: '2px solid var(--border-color)', pl: 1 }}>
                  {message.quoted_html_safe ? <EmailFrame html={message.quoted_html_safe} muted /> : (
                    <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>{message.quoted_text}</Typography>
                  )}
                </Box>
              )}
            </Box>
          )}
          {message.attachments?.length > 0 && (
            <Box sx={{ display: 'flex', gap: 0.5, flexWrap: 'wrap', mt: 0.75 }}>
              {message.attachments.map((att) => (
                <Tooltip key={att.id} title={att.blocked ? `Blocked: ${att.blocked_reason}` : 'Download'}>
                  <Chip size="small" onClick={att.blocked || !onDownload ? undefined : () => onDownload(att)}
                    icon={att.blocked ? <BlockOutlined sx={{ fontSize: 16 }} /> : <AttachFileOutlined sx={{ fontSize: 16 }} />}
                    label={`${att.name} · ${formatSize(att.size)}`}
                    sx={{ height: 26, fontSize: 'var(--font-xs)', bgcolor: 'var(--bg-card)', border: '1px solid var(--border-color)', color: att.blocked ? 'var(--danger-text)' : 'var(--text-body)' }} />
                </Tooltip>
              ))}
            </Box>
          )}
          {onReply && (
            <Box sx={{ display: 'flex', gap: 0.5, mt: 1 }}>
              <Button size="small" variant="outlined" disabled={replyDisabled} onClick={() => onReply(message, 'reply')}
                startIcon={<ReplyOutlined sx={{ fontSize: 18 }} />} sx={smallButton}>Reply</Button>
              <Button size="small" variant="outlined" disabled={replyDisabled} onClick={() => onReply(message, 'reply_all')}
                startIcon={<ReplyAllOutlined sx={{ fontSize: 18 }} />} sx={smallButton}>Reply all</Button>
              <Button size="small" variant="outlined" disabled={replyDisabled} onClick={() => onReply(message, 'forward')}
                startIcon={<ForwardOutlined sx={{ fontSize: 18 }} />} sx={smallButton}>Forward this email</Button>
            </Box>
          )}
        </Box>
      )}
    </Box>
  );
}

export function ConversationView({ threadId, focusId, replyRequest, composer, onDownload, onSent, canReply = true }) {
  const [thread, setThread] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [openIds, setOpenIds] = useState(new Set());
  const [reply, setReply] = useState(null); // compose context of the open composer
  const [replyFor, setReplyFor] = useState(null);
  const [composerError, setComposerError] = useState(null);
  const [showMiddle, setShowMiddle] = useState(false);
  const composerBox = useRef(null);

  const load = useCallback(async () => {
    if (!threadId) return;
    setLoading(true);
    setError(null);
    try {
      const data = await mailThreadService.get(threadId);
      setThread(data);
      const last = data.messages[data.messages.length - 1];
      setOpenIds(new Set([last?.id, focusId].filter(Boolean)));
      setShowMiddle(false);
    } catch (err) {
      setError(err.message || 'Could not load the conversation.');
    } finally {
      setLoading(false);
    }
  }, [threadId, focusId]);

  useEffect(() => {
    load();
  }, [load]);

  const startReply = useCallback(async (message, mode) => {
    setComposerError(null);
    try {
      const context = await mailThreadService.compose(message.id, mode);
      setReply(context);
      setReplyFor({ ...message, mode });
      setTimeout(() => composerBox.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 50);
    } catch (err) {
      setComposerError(err.message || 'Could not prepare the answer.');
    }
  }, []);

  useEffect(() => {
    if (replyRequest?.messageId) startReply({ id: replyRequest.messageId }, replyRequest.mode || 'reply');
  }, [replyRequest, startReply]);

  const toggle = (id) => setOpenIds((prev) => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const handleSent = async (mail) => {
    setReply(null);
    setReplyFor(null);
    await load();
    onSent?.(mail);
  };

  if (loading && !thread) return <Box sx={{ display: 'flex', justifyContent: 'center', py: 3 }}><CircularProgress size={20} /></Box>;
  if (error) return <Alert severity="error" sx={{ fontSize: 'var(--font-base)' }}>{error}</Alert>;
  if (!thread) return null;
  const allOpen = openIds.size >= thread.messages.length;
  const messages = thread.messages;
  const lastMessage = messages[messages.length - 1];
  // Folded middle: never an email that is open (the focused one) or being answered.
  const folded = (!showMiddle && messages.length > FOLD_ABOVE)
    ? messages.slice(1, messages.length - KEEP_LATEST).filter((m) => !openIds.has(m.id) && m.id !== reply?.reply_to_id)
    : [];
  const foldedIds = new Set(folded.map((m) => m.id));
  const firstFolded = folded[0]?.id;

  return (
    <Box>
      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1, flexWrap: 'wrap' }}>
        <Typography sx={{ fontSize: 'var(--font-md)', fontWeight: 700, color: 'var(--color-primary)' }}>{thread.subject}</Typography>
        <Chip size="small" label={`${thread.message_count} email${thread.message_count === 1 ? '' : 's'}`} sx={{ height: 22, fontSize: 'var(--font-2xs)' }} />
        <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)', flex: 1, minWidth: 160 }} noWrap title={thread.participants.join(', ')}>
          {thread.participants.join(', ')}
        </Typography>
        <Button size="small" onClick={() => { if (!allOpen) setShowMiddle(true); setOpenIds(allOpen ? new Set([thread.messages[thread.messages.length - 1].id]) : new Set(thread.messages.map((m) => m.id))); }}
          startIcon={allOpen ? <UnfoldLessOutlined sx={{ fontSize: 18 }} /> : <UnfoldMoreOutlined sx={{ fontSize: 18 }} />}
          sx={{ ...smallButton, color: 'var(--text-body)' }}>{allOpen ? 'Collapse all' : 'Expand all'}</Button>
        {canReply && composer && (
          <Tooltip title={`Forward all ${thread.message_count} emails of this conversation, with their attachments`}>
            <span>
              <Button size="small" variant="outlined" disabled={Boolean(reply)} onClick={() => startReply(lastMessage, 'forward_all')}
                startIcon={<ForwardToInboxOutlined sx={{ fontSize: 18 }} />} sx={smallButton}>Forward conversation</Button>
            </span>
          </Tooltip>
        )}
      </Box>
      <Card variant="outlined" sx={{ borderColor: 'var(--border-color)' }}>
        {messages.map((message) => {
          if (foldedIds.has(message.id)) {
            return message.id !== firstFolded ? null : (
              <Box key="folded" onClick={() => setShowMiddle(true)} role="button" tabIndex={0}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setShowMiddle(true); }}
                sx={{ py: 0.75, textAlign: 'center', cursor: 'pointer', borderBottom: '1px solid var(--bg-subtle)', bgcolor: 'var(--bg-app)',
                  fontSize: 'var(--font-sm)', fontWeight: 600, color: '#4338CA', '&:hover': { bgcolor: 'var(--color-primary-soft)' } }}>
                {folded.length} older email{folded.length === 1 ? '' : 's'}
              </Box>
            );
          }
          return (
            <MessageCard key={message.id} message={message} open={openIds.has(message.id)} onToggle={() => toggle(message.id)}
              threadSubject={thread.subject} onDownload={onDownload} replyDisabled={Boolean(reply)}
              onReply={canReply && composer ? startReply : null} />
          );
        })}
      </Card>
      {composerError && <Alert severity="error" sx={{ mt: 1, py: 0.75, fontSize: 'var(--font-sm)' }} onClose={() => setComposerError(null)}>{composerError}</Alert>}
      {reply && composer && (
        <Card ref={composerBox} variant="outlined" sx={{ mt: 1.5, p: 2, borderColor: 'var(--info-border)' }}>
          <Typography sx={{ fontSize: 'var(--font-base)', fontWeight: 700, color: 'var(--color-primary)', mb: 1 }}>
            {MODE_LABELS[reply.mode]}{replyFor?.sender_name ? ` · ${replyFor.sender_name}` : ''}
          </Typography>
          <EmailComposer key={`${reply.reply_to_id}-${reply.mode}`} {...composer} reply={reply}
            onSent={handleSent} onError={setComposerError} onCancel={() => { setReply(null); setReplyFor(null); }} />
        </Card>
      )}
    </Box>
  );
}

/** The conversation in a dialog (from a record's chatter). */
export function ConversationDialog({ open, onClose, ...props }) {
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700, display: 'flex', alignItems: 'center' }}>
        Email conversation
        <IconButton size="small" onClick={onClose} sx={{ ml: 'auto' }} aria-label="Close"><CloseOutlined sx={{ fontSize: 20 }} /></IconButton>
      </DialogTitle>
      <DialogContent dividers>{open && <ConversationView {...props} />}</DialogContent>
    </Dialog>
  );
}
