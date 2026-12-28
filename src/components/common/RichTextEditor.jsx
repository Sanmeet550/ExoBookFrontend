import { useEffect, useRef } from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import {
  FormatBold, FormatItalic, FormatUnderlined, FormatListBulleted, FormatListNumbered, InsertLink, FormatClear,
} from '@mui/icons-material';

/**
 * RichTextEditor: a small HTML editor (bold, italic, underline, lists, links) without extra libraries.
 *
 * Uncontrolled on purpose: the HTML lives in the editable box and is reported with onChange(html).
 * To clear or replace it, change `resetKey` (the box is then filled with `initialHtml`).
 * The HTML is cleaned again on the server before it is stored or sent (services/mail/compose.py).
 */
const TOOLS = [
  { command: 'bold', icon: FormatBold, title: 'Bold (Ctrl+B)' },
  { command: 'italic', icon: FormatItalic, title: 'Italic (Ctrl+I)' },
  { command: 'underline', icon: FormatUnderlined, title: 'Underline (Ctrl+U)' },
  { command: 'insertUnorderedList', icon: FormatListBulleted, title: 'Bulleted list' },
  { command: 'insertOrderedList', icon: FormatListNumbered, title: 'Numbered list' },
  { command: 'createLink', icon: InsertLink, title: 'Link' },
  { command: 'removeFormat', icon: FormatClear, title: 'Clear formatting' },
];

export default function RichTextEditor({ initialHtml = '', resetKey, onChange, placeholder = '', disabled = false, minHeight = 120 }) {
  const box = useRef(null);

  useEffect(() => {
    if (box.current) box.current.innerHTML = initialHtml || '';
  }, [resetKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const run = (command) => {
    box.current?.focus();
    if (command === 'createLink') {
      const url = window.prompt('Link address (https://...)');
      if (!url || !/^(https?:|mailto:)/i.test(url.trim())) return; // only web and mail links
      document.execCommand('createLink', false, url.trim());
    } else {
      document.execCommand(command, false, null);
    }
    onChange?.(box.current.innerHTML);
  };

  return (
    <Box sx={{ border: '1px solid var(--border-strong)', borderRadius: 'var(--radius-md)', bgcolor: disabled ? 'var(--bg-app)' : 'var(--bg-card)' }}>
      <Box sx={{ display: 'flex', gap: 0.25, px: 0.5, py: 0.25, borderBottom: '1px solid var(--border-color)' }}>
        {TOOLS.map(({ command, icon: Icon, title }) => (
          <Tooltip key={command} title={title}>
            <span>
              {/* onMouseDown keeps the text selection in the editor */}
              <IconButton size="small" disabled={disabled} onMouseDown={(e) => { e.preventDefault(); run(command); }} sx={{ p: 0.5 }}>
                <Icon sx={{ fontSize: 18 }} />
              </IconButton>
            </span>
          </Tooltip>
        ))}
      </Box>
      <Box
        ref={box}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-multiline="true"
        aria-label={placeholder || 'Message'}
        data-placeholder={placeholder}
        onInput={() => onChange?.(box.current.innerHTML)}
        onPaste={(e) => {
          // Paste as plain text: no foreign styles or scripts from other pages.
          e.preventDefault();
          document.execCommand('insertText', false, e.clipboardData.getData('text/plain'));
        }}
        sx={{
          minHeight, maxHeight: 360, overflowY: 'auto', p: 2, fontSize: 'var(--font-base)', outline: 'none', lineHeight: 1.5,
          '& p': { m: 0 }, '& ul, & ol': { my: 0.5, pl: 3 },
          '&:empty:before': { content: 'attr(data-placeholder)', color: 'var(--text-muted)' },
        }}
      />
    </Box>
  );
}
