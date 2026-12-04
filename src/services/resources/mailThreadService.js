import { apiClient } from '../apiClient';

// Email conversations (backend: api/mail_thread.py, services/mail/threads.py).
export const mailThreadService = {
  /** Earlier conversations with these addresses the user may see (each separately; [] for a new person). */
  suggest: (addresses, model, recordId) => {
    const query = new URLSearchParams();
    addresses.forEach((address) => query.append('address', address));
    if (model && recordId) {
      query.append('model_name', model);
      query.append('record_id', recordId);
    }
    return apiClient.get(`/mail_thread/suggest?${query.toString()}`);
  },
  /** The conversation, oldest first: { id, subject, participants, messages: [...] }. */
  get: (threadId) => apiClient.get(`/mail_thread/view/${threadId}`),
  /** Reply / reply_all / forward: { reply_to_id, mode, to, cc, subject, quote_html, attachments, thread_id }. */
  compose: (mailId, mode = 'reply') => apiClient.get(`/mail_thread/compose/${mailId}?mode=${mode}`),
};
