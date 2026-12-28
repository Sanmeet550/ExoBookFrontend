import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  Alert, Box, Button, Chip, CircularProgress, Dialog, DialogActions, DialogContent, DialogContentText,
  DialogTitle, Grid, Link, Tab, Table, TableBody, TableCell, TableHead, TableRow, Tabs, ToggleButton,
  ToggleButtonGroup, Typography,
} from '@mui/material';
import {
  ReplayOutlined, ForwardToInboxOutlined, CancelScheduleSendOutlined, OpenInNewOutlined, CodeOutlined,
  FileDownloadOutlined, AttachFileOutlined, BlockOutlined, SendOutlined, ReplyOutlined, ReplyAllOutlined,
  ForwardOutlined,
} from '@mui/icons-material';
import useRecordRoute from '../../../navigation/useRecordRoute';
import { navigate } from '../../../navigation/router';
import { useNotify } from '../../../context/NotificationContext';
import { useCompany } from '../../../context/CompanyContext';
import { DynamicListView } from '../../common';
import { EmailComposer } from '../../common/Chatter';
import { ConversationView } from '../../common/EmailConversation';
import FormView from '../../common/FormView';
import { mailLogService } from '../../../services/resources/mailLogService';
import { formatDateTime } from '../../../utils/dateTime';
import { actionButtonSx } from './mailServerShared';
import { STEP_LABELS } from './EmailProcessingLogs';

/**
 * Settings > Technical > Email > Email Logs: every email ExoBook sent or received (backend: api/mail_log.py).
 *
 * Read-only list (newest first; one page at a time from the generic search, POST /records/mail_message/search,
 * with search / filters / sorting / group by on the server), and a detail screen (loaded by id):
 * the email (HTML sanitised by the backend AND shown in a sandboxed iframe, or plain text), attachments,
 * delivery attempts and technical information. Actions: Send Now (queued / failed / bounced: delivered at
 * once, without waiting for the mail worker), Retry (failed / bounced), Resend (sent, after a
 * duplicate warning: it creates a new email), Cancel (still queued), View Related Record, Original
 * Headers and the original .eml.
 * New: a standalone email (linked to no record), sent at once with the chatter's composer.
 * Conversation: the whole email conversation (sent and received, oldest first) with Reply / Reply all /
 * Forward, Gmail style (EMAIL_THREADING.md).
 */
const STANDALONE_COMPOSER = { standalone: true, loadDefaults: mailLogService.composeDefaults, sendEmail: mailLogService.send };
const STATUS = {
  draft: { label: 'Draft', color: 'default' },
  queued: { label: 'Queued', color: 'info' },
  sending: { label: 'Sending', color: 'info' },
  sent: { label: 'Sent', color: 'success' },
  delivered: { label: 'Delivered', color: 'success' },
  received: { label: 'Received', color: 'secondary' },
  failed: { label: 'Failed', color: 'error' },
  bounced: { label: 'Bounced', color: 'error' },
  cancelled: { label: 'Cancelled', color: 'default' },
};
const ATTEMPT_LABELS = {
  sent: 'Accepted by the server', temporary_failure: 'Temporary failure', permanent_failure: 'Permanent failure',
};
// Screens that can show a related record (model -> URL of its form). Others are shown as text.
// kind: the record's kind within its model (the backend's related_kind), e.g. a CRM opportunity.
const RECORD_PATHS = {
  crm_lead: (id, kind) => ['crm', kind === 'opportunity' ? 'opportunities' : 'leads', String(id)],
  sales_order: (id) => ['sales', 'orders', String(id)],
  purchase_order: (id) => ['purchase', 'orders', String(id)],
  partner: (id) => ['contacts', String(id)],
  helpdesk_ticket: (id) => ['helpdesk', 'tickets', String(id)],
};
// Display columns sorted on the server by a model field ("Sent / Received": when the email was created).
const SORT_FIELDS = {
  date: 'created_at', direction_label: 'activity_type', status_label: 'email_status', company_name: 'company_id',
};

export const emailLogsConfig = {
  title: 'Email Logs',
  registryModel: 'mail_message', // search, filters and group by use the mail_message fields
  readOnly: true,
  allowCreate: true, // New: a standalone email (administrators; checked by the backend)
  createLabel: 'New Email',
  defaultOrderBy: 'date',
  defaultOrder: 'desc', // newest first
  subtitle: 'Every email sent and received',
  primaryKey: 'id',
  columns: [
    { field: 'subject', headerName: 'Subject', flex: 1.4, sortable: true },
    { field: 'email_from', headerName: 'From', flex: 1, sortable: true },
    { field: 'email_to', headerName: 'To', flex: 1, sortable: true },
    { field: 'email_cc', headerName: 'CC', width: 130 },
    { field: 'related_name', headerName: 'Related Document', width: 150 },
    { field: 'company_name', headerName: 'Company', width: 120, sortable: true },
    { field: 'direction_label', headerName: 'Direction', width: 95, sortable: true },
    {
      field: 'status_label', headerName: 'Status', width: 100, type: 'chip', sortable: true,
      chipColors: Object.fromEntries(Object.values(STATUS).map((s) => [s.label, s.color])),
    },
    { field: 'date', headerName: 'Sent / Received', width: 150, sortable: true },
    { field: 'thread_count', headerName: 'In Conversation', width: 110, sortable: false },
    { field: 'outgoing_server_name', headerName: 'Outgoing Server', width: 130 },
    { field: 'email_message_id', headerName: 'Message ID', width: 200 },
  ],
};

const decorate = (row) => ({
  ...row,
  direction_label: row.direction === 'incoming' ? 'Incoming' : 'Outgoing',
  status_label: STATUS[row.email_status]?.label || row.email_status || '—',
});

const formatSize = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB`
  : bytes >= 1024 ? `${Math.round(bytes / 1024)} KB` : `${bytes} B`);

/** New Email: the chatter's composer for an email linked to no record (POST /mail_log/send). */
function NewEmailDialog({ open, onClose, onSent }) {
  const [error, setError] = useState(null);
  useEffect(() => {
    if (open) setError(null);
  }, [open]);
  return (
    <Dialog open={open} onClose={onClose} maxWidth="md" fullWidth>
      <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700 }}>New Email</DialogTitle>
      <DialogContent dividers>
        {error && <Alert severity="error" sx={{ mb: 1, py: 0.75, fontSize: 'var(--font-base)' }} onClose={() => setError(null)}>{error}</Alert>}
        {open && (
          <EmailComposer standalone loadDefaults={mailLogService.composeDefaults} sendEmail={mailLogService.send}
            onSent={onSent} onError={setError} />
        )}
      </DialogContent>
      <DialogActions><Button onClick={onClose} sx={{ textTransform: 'none' }}>Discard</Button></DialogActions>
    </Dialog>
  );
}

function Info({ label, children, cols = 4 }) {
  return (
    <Grid item xs={12} sm={6} md={cols}>
      <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)', fontWeight: 600, textTransform: 'none', letterSpacing: 'normal' }}>
        {label}
      </Typography>
      <Typography component="div" sx={{ fontSize: 'var(--font-base)', color: 'var(--text-primary)', wordBreak: 'break-word', mt: 0.25 }}>
        {children ?? children === 0 ? children : '—'}
      </Typography>
    </Grid>
  );
}

const cellSx = { fontSize: 'var(--font-sm)', verticalAlign: 'top' };
const headSx = { fontSize: 'var(--font-sm)', fontWeight: 700 };

/** The sanitised HTML in a sandboxed iframe: no scripts, no same-origin access, links open outside. */
function HtmlBody({ html }) {
  const doc = `<!doctype html><html><head><meta charset="utf-8"><base target="_blank">
    <style>body{font-family:system-ui,Segoe UI,Arial,sans-serif;font-size:13px;color:#0f172a;margin:12px;word-wrap:break-word}
    img{max-width:100%}table{max-width:100%}</style></head><body>${html}</body></html>`;
  return (
    <Box component="iframe" title="Email content" sandbox="allow-popups allow-popups-to-escape-sandbox"
      srcDoc={doc} sx={{ width: '100%', minHeight: 320, border: '1px solid var(--border-color)', borderRadius: 1, bgcolor: 'var(--bg-card)' }} />
  );
}

function EmailDetail({ row, rows, onOpen, onBack, onChanged }) {
  const notify = useNotify();
  const [detail, setDetail] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState('auto'); // 'auto': the conversation when there is one, else the content
  const [bodyMode, setBodyMode] = useState('html');
  const [busy, setBusy] = useState(null);
  const [headers, setHeaders] = useState(null);
  const [resendOpen, setResendOpen] = useState(false);
  const [replyRequest, setReplyRequest] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await mailLogService.getById(row.id);
      setDetail(data);
      setBodyMode(data.body_html_safe ? 'html' : 'text');
      setTab((current) => (current === 'auto' ? (data.thread_id && data.thread_count > 1 ? 'conversation' : 'content') : current));
    } catch (err) {
      setError(err.message || 'Failed to load the email.');
    } finally {
      setLoading(false);
    }
  }, [row.id]);

  useEffect(() => {
    setTab('auto');
    setReplyRequest(null);
    load();
  }, [load]);

  const answer = (mode) => {
    setTab('conversation');
    setReplyRequest({ messageId: row.id, mode, at: Date.now() });
  };
  // An answer sent from the conversation: it has its own log entry.
  const handleAnswerSent = (mail) => {
    if (!mail?.id) return;
    if (mail.email_status === 'sent' || mail.email_status === 'delivered') notify.success('Email sent.');
    else if (mail.email_status === 'queued') notify.info(`Email queued. ${mail.email_error || 'The mail server asked to try again later.'}`);
    else notify.error(`The email was not sent: ${mail.email_error || 'the mail server refused it.'}`);
    onChanged?.(mail);
    load();
  };

  const act = async (name, action, successMessage) => {
    setBusy(name);
    try {
      const result = await action();
      notify.success(successMessage);
      onChanged?.(result);
      return result;
    } catch (err) {
      notify.error(err.message || 'The action failed.');
      return null;
    } finally {
      setBusy(null);
    }
  };

  const handleRetry = async () => {
    const result = await act('retry', () => mailLogService.retry(row.id), 'Email queued again. The mail worker sends it shortly.');
    if (result) setDetail(result);
  };
  const handleSendNow = async () => {
    setBusy('send');
    try {
      const result = await mailLogService.sendNow(row.id);
      setDetail(result);
      onChanged?.(result);
      if (result.email_status === 'sent' || result.email_status === 'delivered') notify.success('Email sent.');
      else if (result.email_status === 'queued') notify.error(result.email_error || 'Not sent yet: the server asked to try again later.');
      else notify.error(result.email_error || 'The email could not be sent.');
    } catch (err) {
      notify.error(err.message || 'The email could not be sent.');
    } finally {
      setBusy(null);
    }
  };
  const handleCancel = async () => {
    const result = await act('cancel', () => mailLogService.cancel(row.id), 'Email cancelled. It will not be sent.');
    if (result) setDetail(result);
  };
  const handleResend = async () => {
    setResendOpen(false);
    const copy = await act('resend', () => mailLogService.resend(row.id, true), 'A new copy was queued.');
    if (copy) onOpen(decorate(copy)); // the new email has its own log entry
  };
  const showHeaders = async () => {
    try {
      setHeaders(await mailLogService.headers(row.id));
    } catch (err) {
      notify.error(err.message);
    }
  };
  const download = async (fn) => {
    try {
      await fn();
    } catch (err) {
      notify.error(err.message || 'Download failed.');
    }
  };

  const status = STATUS[detail?.email_status] || { label: detail?.email_status, color: 'default' };
  const recordPath = detail?.model_name && detail?.record_id && RECORD_PATHS[detail.model_name];
  const spinner = (name) => (busy === name ? <CircularProgress size={12} /> : null);

  const actions = detail && (
    <Box sx={{ display: 'flex', gap: 0.75, flexWrap: 'wrap' }}>
      {detail.can_send_now && (
        <Button size="small" variant="contained" disabled={Boolean(busy)} onClick={handleSendNow}
          sx={{ ...actionButtonSx, backgroundColor: 'var(--color-primary)', color: 'var(--text-inverse)', '&:hover': { backgroundColor: 'var(--color-primary-dark)' } }}
          startIcon={spinner('send') || <SendOutlined sx={{ fontSize: 18 }} />}>Send Now</Button>
      )}
      {detail.can_retry && (
        <Button size="small" variant="outlined" sx={actionButtonSx} disabled={Boolean(busy)} onClick={handleRetry}
          startIcon={spinner('retry') || <ReplayOutlined sx={{ fontSize: 18 }} />}>Retry</Button>
      )}
      {detail.can_resend && (
        <Button size="small" variant="outlined" sx={actionButtonSx} disabled={Boolean(busy)} onClick={() => setResendOpen(true)}
          startIcon={spinner('resend') || <ForwardToInboxOutlined sx={{ fontSize: 18 }} />}>Resend</Button>
      )}
      {detail.can_cancel && (
        <Button size="small" variant="outlined" sx={actionButtonSx} disabled={Boolean(busy)} onClick={handleCancel}
          startIcon={spinner('cancel') || <CancelScheduleSendOutlined sx={{ fontSize: 18 }} />}>Cancel Sending</Button>
      )}
      {detail.thread_id && detail.email_message_id && (
        <>
          <Button size="small" variant="outlined" sx={actionButtonSx} onClick={() => answer('reply')}
            startIcon={<ReplyOutlined sx={{ fontSize: 18 }} />}>Reply</Button>
          <Button size="small" variant="outlined" sx={actionButtonSx} onClick={() => answer('reply_all')}
            startIcon={<ReplyAllOutlined sx={{ fontSize: 18 }} />}>Reply All</Button>
          <Button size="small" variant="outlined" sx={actionButtonSx} onClick={() => answer('forward')}
            startIcon={<ForwardOutlined sx={{ fontSize: 18 }} />}>Forward This Email</Button>
          {detail.thread_count > 1 && (
            <Button size="small" variant="outlined" sx={actionButtonSx} onClick={() => answer('forward_all')}
              startIcon={<ForwardToInboxOutlined sx={{ fontSize: 18 }} />}>Forward Conversation ({detail.thread_count})</Button>
          )}
        </>
      )}
      {recordPath && (
        <Button size="small" variant="outlined" sx={actionButtonSx} onClick={() => navigate(recordPath(detail.record_id, detail.related_kind))}
          startIcon={<OpenInNewOutlined sx={{ fontSize: 18 }} />}>View Related Record</Button>
      )}
    </Box>
  );

  const currentIndex = rows.findIndex((r) => r.id === row.id);
  return (
    <FormView
      parentLabel="Email Logs"
      onBack={onBack}
      recordName={detail?.subject || row.subject || `Email #${row.id}`}
      records={rows}
      currentIndex={currentIndex}
      onNavigateRecord={onOpen}
      extraRightSlot={actions}
      error={error}
      chatter={null}
    >
      {loading && !detail ? (
        <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}><CircularProgress size={24} /></Box>
      ) : detail && (
        <Box>
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 2, flexWrap: 'wrap' }}>
            <Typography sx={{ fontSize: 'var(--font-lg)', fontWeight: 700, color: 'var(--color-primary)' }}>{detail.subject || '(no subject)'}</Typography>
            <Chip size="small" label={status.label} color={status.color} sx={{ height: 24, fontSize: 'var(--font-xs)', fontWeight: 700 }} />
            <Chip size="small" variant="outlined" label={detail.direction === 'incoming' ? 'Incoming' : 'Outgoing'}
              sx={{ height: 24, fontSize: 'var(--font-xs)' }} />
          </Box>

          {detail.email_error && (
            <Alert severity={['failed', 'bounced'].includes(detail.email_status) ? 'error' : 'warning'} sx={{ mb: 2, fontSize: 'var(--font-base)' }}>
              {detail.email_error}
            </Alert>
          )}
          {detail.queue_state && (
            <Alert severity="info" sx={{ mb: 2, fontSize: 'var(--font-base)' }}>
              Waiting in the queue{detail.next_try_at ? ` (next try ${formatDateTime(detail.next_try_at)})` : ''}. The mail worker sends it.
            </Alert>
          )}
          {detail.email_status === 'sent' && (
            <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--text-secondary)', mb: 2 }}>
              Sent means the mail server accepted the email; it is not proof that it reached the inbox.
            </Typography>
          )}

          <Grid container spacing={2} sx={{ mb: 2 }}>
            <Info label="From">{detail.email_from}</Info>
            <Info label="To">{detail.email_to}</Info>
            <Info label="CC">{detail.email_cc}</Info>
            <Info label="BCC">{detail.email_bcc}</Info>
            <Info label="Company">{detail.company_name}</Info>
            <Info label="Related Document">
              {recordPath ? (
                <Link component="button" sx={{ fontSize: 'var(--font-base)' }} onClick={() => navigate(recordPath(detail.record_id, detail.related_kind))}>
                  {detail.related_name}
                </Link>
              ) : detail.related_name}
            </Info>
            <Info label="Sent / Received">{formatDateTime(detail.sent_at || detail.received_at, '—')}</Info>
            <Info label="Author">{detail.author_name}</Info>
            <Info label="Message ID" cols={8}>{detail.email_message_id}</Info>
          </Grid>

          <Tabs value={tab === 'auto' ? 'content' : tab} onChange={(_, value) => setTab(value)} sx={{ minHeight: 44, borderBottom: '1px solid var(--border-color)', mb: 2,
            '& .MuiTab-root': { minHeight: 44, fontSize: 'var(--font-sm)', textTransform: 'none', py: 0.5 } }}>
            {detail.thread_id && <Tab value="conversation" label={`Conversation (${detail.thread_count})`} />}
            <Tab value="content" label="Email Content" />
            <Tab value="attachments" label={`Attachments (${detail.attachments.length})`} />
            {detail.direction === 'incoming'
              ? <Tab value="routing" label={`Routing (${detail.processing?.length || 0})`} />
              : <Tab value="attempts" label={`Delivery Attempts (${detail.attempts.length})`} />}
            <Tab value="technical" label="Technical Information" />
          </Tabs>

          {tab === 'conversation' && detail.thread_id && (
            <ConversationView threadId={detail.thread_id} focusId={detail.id} replyRequest={replyRequest}
              composer={STANDALONE_COMPOSER} onSent={handleAnswerSent}
              onDownload={(att) => download(() => mailLogService.downloadAttachment(att))} />
          )}

          {tab === 'content' && (
            <Box>
              <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1 }}>
                <ToggleButtonGroup size="small" exclusive value={bodyMode} onChange={(_, v) => v && setBodyMode(v)}>
                  <ToggleButton value="html" disabled={!detail.body_html_safe} sx={{ fontSize: 'var(--font-xs)', py: 0.25, textTransform: 'none' }}>HTML</ToggleButton>
                  <ToggleButton value="text" sx={{ fontSize: 'var(--font-xs)', py: 0.25, textTransform: 'none' }}>Plain Text</ToggleButton>
                </ToggleButtonGroup>
                {detail.remote_images_removed && bodyMode === 'html' && (
                  <Typography sx={{ fontSize: 'var(--font-xs)', color: 'var(--text-secondary)' }}>
                    Remote images were removed (they can track when an email is opened).
                  </Typography>
                )}
              </Box>
              {bodyMode === 'html' && detail.body_html_safe ? <HtmlBody html={detail.body_html_safe} /> : (
                <Box component="pre" sx={{ m: 0, p: 2, border: '1px solid var(--border-color)', borderRadius: 1, bgcolor: 'var(--bg-app)',
                  fontSize: 'var(--font-base)', fontFamily: 'inherit', whiteSpace: 'pre-wrap', wordBreak: 'break-word', minHeight: 120 }}>
                  {detail.body || '(no text)'}
                </Box>
              )}
            </Box>
          )}

          {tab === 'attachments' && (detail.attachments.length === 0 ? (
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>No attachments.</Typography>
          ) : (
            <Table size="small">
              <TableHead><TableRow>
                {['Name', 'Type', 'Size', ''].map((h) => <TableCell key={h} sx={headSx}>{h}</TableCell>)}
              </TableRow></TableHead>
              <TableBody>
                {detail.attachments.map((att) => (
                  <TableRow key={att.id}>
                    <TableCell sx={cellSx}>
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}>
                        {att.blocked ? <BlockOutlined sx={{ fontSize: 16, color: 'var(--danger-text)' }} /> : <AttachFileOutlined sx={{ fontSize: 16, color: 'var(--text-secondary)' }} />}
                        {att.name}{att.is_inline ? ' (inline)' : ''}
                      </Box>
                    </TableCell>
                    <TableCell sx={cellSx}>{att.mimetype}</TableCell>
                    <TableCell sx={cellSx}>{formatSize(att.size)}</TableCell>
                    <TableCell sx={cellSx} align="right">
                      {att.blocked ? (
                        <Typography sx={{ fontSize: 'var(--font-sm)', color: 'var(--danger-text)' }}>Blocked: {att.blocked_reason}</Typography>
                      ) : (
                        <Button size="small" onClick={() => download(() => mailLogService.downloadAttachment(att))}
                          startIcon={<FileDownloadOutlined sx={{ fontSize: 16 }} />} sx={{ fontSize: 'var(--font-sm)', textTransform: 'none' }}>
                          Download
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ))}

          {tab === 'attempts' && (detail.attempts.length === 0 ? (
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>
              {detail.direction === 'incoming' ? 'Received emails have no delivery attempts.' : 'No delivery attempt yet.'}
            </Typography>
          ) : (
            <Table size="small">
              <TableHead><TableRow>
                {['When', 'Server', 'Result', 'SMTP Answer', 'Accepted', 'Refused', 'Error'].map((h) => <TableCell key={h} sx={headSx}>{h}</TableCell>)}
              </TableRow></TableHead>
              <TableBody>
                {detail.attempts.map((a) => (
                  <TableRow key={a.id}>
                    <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatDateTime(a.started_at)}</TableCell>
                    <TableCell sx={cellSx}>{a.server_name || '—'}</TableCell>
                    <TableCell sx={cellSx}>{ATTEMPT_LABELS[a.status] || a.status}</TableCell>
                    <TableCell sx={cellSx}>{a.smtp_code ? `${a.smtp_code} ${a.smtp_response || ''}` : '—'}</TableCell>
                    <TableCell sx={cellSx}>{a.accepted || '—'}</TableCell>
                    <TableCell sx={{ ...cellSx, whiteSpace: 'pre-wrap' }}>{a.refused || '—'}</TableCell>
                    <TableCell sx={{ ...cellSx, whiteSpace: 'pre-wrap' }}>{a.error || '—'}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ))}

          {tab === 'routing' && (!detail.processing?.length ? (
            <Typography sx={{ fontSize: 'var(--font-base)', color: 'var(--text-secondary)' }}>No routing decision recorded.</Typography>
          ) : (
            <Table size="small">
              <TableHead><TableRow>
                {['When', 'Decision', 'Details'].map((h) => <TableCell key={h} sx={headSx}>{h}</TableCell>)}
              </TableRow></TableHead>
              <TableBody>
                {detail.processing.map((p) => (
                  <TableRow key={p.id}>
                    <TableCell sx={{ ...cellSx, whiteSpace: 'nowrap' }}>{formatDateTime(p.created_at)}</TableCell>
                    <TableCell sx={{ ...cellSx, color: p.level === 'error' ? 'var(--danger-text)' : p.level === 'warning' ? 'var(--warning-text)' : undefined }}>
                      {STEP_LABELS[p.step] || p.step}
                    </TableCell>
                    <TableCell sx={{ ...cellSx, whiteSpace: 'pre-wrap' }}>{p.details}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ))}

          {tab === 'technical' && (
            <Box>
              <Grid container spacing={2} sx={{ mb: 2 }}>
                <Info label="Outgoing Server">{detail.outgoing_server_name}</Info>
                <Info label="Incoming Server">{detail.incoming_server_name}</Info>
                <Info label="Sending Attempts">{detail.attempt_count}</Info>
                <Info label="Last Attempt">{formatDateTime(detail.last_attempt_at, '—')}</Info>
                <Info label="Created">{formatDateTime(detail.created_at, '—')}</Info>
                <Info label="Sent">{formatDateTime(detail.sent_at, '—')}</Info>
                <Info label="Received">{formatDateTime(detail.received_at, '—')}</Info>
                <Info label="Date Header">{formatDateTime(detail.email_date, '—')}</Info>
                <Info label="In-Reply-To" cols={8}>{detail.email_in_reply_to}</Info>
                <Info label="References" cols={12}>{detail.email_references}</Info>
              </Grid>
              <Box sx={{ display: 'flex', gap: 0.75 }}>
                <Button size="small" variant="outlined" sx={actionButtonSx} onClick={showHeaders}
                  startIcon={<CodeOutlined sx={{ fontSize: 18 }} />}>View Original Headers</Button>
                <Button size="small" variant="outlined" sx={actionButtonSx} onClick={() => download(() => mailLogService.downloadRaw(row.id))}
                  startIcon={<FileDownloadOutlined sx={{ fontSize: 18 }} />}>Download Original (.eml)</Button>
              </Box>
            </Box>
          )}
        </Box>
      )}

      <Dialog open={Boolean(headers)} onClose={() => setHeaders(null)} maxWidth="md" fullWidth>
        <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700 }}>
          Original Headers{headers?.source === 'summary' ? ' (as built by ExoBook)' : ''}
        </DialogTitle>
        <DialogContent dividers>
          <Box component="pre" sx={{ m: 0, fontSize: 'var(--font-sm)', whiteSpace: 'pre-wrap', wordBreak: 'break-all' }}>{headers?.headers}</Box>
        </DialogContent>
        <DialogActions><Button onClick={() => setHeaders(null)} sx={{ textTransform: 'none' }}>Close</Button></DialogActions>
      </Dialog>

      <Dialog open={resendOpen} onClose={() => setResendOpen(false)} maxWidth="xs" fullWidth>
        <DialogTitle sx={{ fontSize: 'var(--font-md)', fontWeight: 700 }}>Send this email again?</DialogTitle>
        <DialogContent>
          <DialogContentText sx={{ fontSize: 'var(--font-base)' }}>
            It was already sent{detail?.sent_at ? ` on ${formatDateTime(detail.sent_at)}` : ''}. Resending delivers a second
            copy to every recipient ({[detail?.email_to, detail?.email_cc, detail?.email_bcc].filter(Boolean).join(', ')}).
            The copy gets its own entry in the Email Logs.
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setResendOpen(false)} sx={{ textTransform: 'none' }}>Keep the one already sent</Button>
          <Button variant="contained" color="warning" onClick={handleResend} sx={{ textTransform: 'none' }}>Resend</Button>
        </DialogActions>
      </Dialog>
    </FormView>
  );
}

export default function EmailLogs() {
  const [rows, setRows] = useState([]); // the emails on screen (record navigation in the detail)
  const [reloadKey, setReloadKey] = useState(0);
  const refresh = useCallback(() => setReloadKey((key) => key + 1), []);
  const [viewMode, setViewMode] = useState('list');
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [health, setHealth] = useState(null);
  const [composing, setComposing] = useState(false);
  const { activeCompanyId } = useCompany();
  const notify = useNotify();

  const server = useMemo(() => ({
    model: 'mail_message', mapRecord: decorate, sortFields: SORT_FIELDS,
    reloadKey: `${reloadKey}-${activeCompanyId}`, // the server filters by the active company: reload on a switch
  }), [reloadKey, activeCompanyId]);

  // The health check (GET /mail_log/status) with every reload of the list.
  useEffect(() => {
    let alive = true;
    mailLogService.status() // the list still works if the health check fails
      .then((status) => alive && setHealth(status))
      .catch(() => {});
    return () => { alive = false; };
  }, [reloadKey, activeCompanyId]);

  const handleOpen = (record) => {
    setSelectedRecord(record);
    setViewMode('form');
  };
  const handleBack = () => {
    setSelectedRecord(null);
    setViewMode('list');
    refresh(); // statuses may have changed (retry, cancel, the worker sending)
  };
  // An action changed the email (or created a copy): keep the record navigation in step (the list reloads
  // from the server when it is shown again).
  const handleChanged = (result) => {
    if (!result?.id) return;
    setRows((prev) => (prev.some((r) => r.id === result.id)
      ? prev.map((r) => (r.id === result.id ? decorate({ ...r, ...result }) : r))
      : [decorate(result), ...prev]));
  };

  // New Email sent (or refused by the server): it is in the log; open it so its result and attempts show.
  const handleSent = (mail) => {
    setComposing(false);
    if (!mail?.id) return;
    if (mail.email_status === 'sent' || mail.email_status === 'delivered') notify.success('Email sent.');
    else if (mail.email_status === 'queued') notify.info(`Email queued. ${mail.email_error || 'The mail server asked to try again later.'}`);
    else notify.error(`The email was not sent: ${mail.email_error || 'the mail server refused it.'}`);
    handleChanged(mail);
    handleOpen(decorate(mail));
  };

  // An email opened by its URL may not be on the page loaded: the detail loads it by id.
  useRecordRoute({
    viewMode, selectedRecord, data: rows, onOpen: handleOpen, onClose: handleBack,
    lookup: (id) => rows.find((item) => String(item.id) === String(id)) || (/^\d+$/.test(id) ? { id: Number(id) } : null),
  });

  if (viewMode === 'form' && selectedRecord) {
    return <EmailDetail row={selectedRecord} rows={rows} onOpen={handleOpen} onBack={handleBack} onChanged={handleChanged} />;
  }
  return (
    <Box>
      {/* Health warnings (GET /mail_log/status): a stopped mail worker, no server, failing servers ... */}
      {health?.warnings?.length > 0 && (
        <Box sx={{ display: 'flex', flexDirection: 'column', gap: 0.5, mb: 1 }}>
          {health.warnings.map((text) => (
            <Alert key={text} severity="warning" sx={{ py: 0.75, fontSize: 'var(--font-base)' }}>{text}</Alert>
          ))}
        </Box>
      )}
      <DynamicListView
        config={emailLogsConfig}
        data={rows}
        server={server}
        onRowsChange={setRows}
        onRowClick={handleOpen}
        onCreateClick={() => setComposing(true)}
        onRefresh={refresh}
        breadcrumbs={[{ label: 'Settings' }, { label: 'Email Logs' }]}
      />
      <NewEmailDialog open={composing} onClose={() => setComposing(false)} onSent={handleSent} />
    </Box>
  );
}
