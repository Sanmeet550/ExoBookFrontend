// Shared by the Incoming and Outgoing Mail Servers screens.

export const ENCRYPTIONS = [
  { value: 'ssl', label: 'SSL/TLS' },
  { value: 'starttls', label: 'STARTTLS' },
  { value: 'none', label: 'None (not encrypted)' },
];

export const labelOf = (options, value) => options.find((o) => o.value === value)?.label || value;

export const toNumber = (value) => (value === '' || value === null || value === undefined ? null : Number(value));

// Style of the action buttons next to the record navigation (Test Connection, Fetch Now, ...).
export const actionButtonSx = {
  height: 36, fontSize: 'var(--font-sm)', textTransform: 'none', color: 'var(--color-primary)', borderColor: 'var(--border-strong)',
};

/**
 * The same form config with a hint in the (always empty) password field when a password is saved.
 * Built once per config, not per render: DynamicFormView resets its fields whenever the config changes.
 */
export const withSavedPasswordHint = (config) => ({
  ...config,
  formFields: config.formFields.map((field) => (
    field.name === 'password' ? { ...field, placeholder: 'Saved. Leave blank to keep it.' } : field
  )),
});
