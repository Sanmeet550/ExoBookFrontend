import { createResourceService } from '../../services/apiService';

/**
 * Settings > Groups / Privileges / Access Rules: list and form of each (SecurityMaster.jsx; groups: GroupForm.jsx).
 * Backend: /{table}/create, /view/{id}, /update/{id}, /delete/{id} (api/access.py). The lists load page by page
 * from the generic search (POST /records/{serverModel}/search; `mapRecord` shapes a row for the columns,
 * `sortFields` sorts a display column by a model field). Relations in the forms are type-ahead searches
 * (FormField server mode: the table comes from the endpoint, config/relationModels.js).
 */
export const LOOKUP_ENDPOINTS = {
  models: '/ir_model/view/all',
  groups: '/res_groups/view/all',
  privileges: '/res_groups_privilege/view/all',
};

const crud = (table) => createResourceService({
  list: `/${table}/view/all`,
  detail: (id) => `/${table}/view/${id}`,
  create: `/${table}/create`,
  update: (id) => `/${table}/update/${id}`,
  delete: (id) => `/${table}/delete/${id}`,
  updateMethod: 'PATCH',
});

export const securityServices = {
  groups: crud('res_groups'),
  privileges: crud('res_groups_privilege'),
  accessRules: crud('ir_access'),
};

const yesNo = (params) => (params.value ? 'Yes' : 'No');
const ids = (value) => (Array.isArray(value) ? value.map(Number) : []);
const idOrNull = (value) => (value ? Number(value) : null);
const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null);
const PERM_COLUMNS = [
  ['perm_create', 'Create'], ['perm_read', 'Read'], ['perm_write', 'Update'], ['perm_unlink', 'Delete'],
].map(([field, headerName]) => ({ field, headerName, width: 76, renderCell: yesNo }));
// Operations beyond CRUD (hidden columns by default; they follow Read / Create / Update unless set).
const EXTENDED_PERMS = [
  ['perm_export', 'Export'], ['perm_import', 'Import'], ['perm_approve', 'Approve'], ['perm_validate', 'Validate'],
  ['perm_cancel', 'Cancel'],
];
const EXTENDED_PERM_COLUMNS = EXTENDED_PERMS.map(([field, headerName]) => ({
  field, headerName, width: 76, renderCell: yesNo, visible: false,
}));

const MODEL = { name: 'model_id', label: 'Model', type: 'many2one', required: true, cols: 2,
  relation: { endpoint: LOOKUP_ENDPOINTS.models, value_field: 'id', label_field: 'label' } };

export const SECURITY_SCREENS = {
  groups: {
    title: 'Groups',
    primaryKey: 'id',
    createButtonText: 'New',
    model: 'resGroups',
    registryModel: 'res_groups',
    serverModel: 'res_groups',
    chatterModel: 'res_groups',
    deleteConfirm: 'Delete this group? Its users lose the rights it gives.',
    columns: [
      { field: 'privilege_name', headerName: 'Privilege', flex: 1, sortable: true },
      { field: 'name', headerName: 'Group', flex: 1.5, sortable: true },
      { field: 'key', headerName: 'Key', flex: 1, sortable: true, visible: false },
      { field: 'user_count', headerName: 'Users', width: 90, sortable: false },
    ],
    formFields: [
      { name: 'name', label: 'Group Name', type: 'text', required: true, cols: 2 },
      { name: 'privilege_id', label: 'Privilege', type: 'many2one', cols: 2,
        relation: { endpoint: LOOKUP_ENDPOINTS.privileges, value_field: 'id', label_field: 'name' },
        helperText: 'Groups of a privilege are the levels to choose from on the user form.' },
      { name: 'key', label: 'Key', type: 'text', cols: 2, helperText: 'Technical name, e.g. sales.group_manager (optional).' },
      { name: 'sequence', label: 'Sequence', type: 'number', cols: 2, default: 10 },
      { name: 'implied_ids', label: 'Inherited Groups', type: 'many2many', cols: 1,
        relation: { endpoint: LOOKUP_ENDPOINTS.groups, value_field: 'id', label_field: 'full_name' },
        helperText: 'Users of this group automatically get these groups too.' },
      { name: 'user_ids', label: 'Users', type: 'many2many', cols: 1,
        relation: { endpoint: '/view/users', value_field: 'id', label_field: 'name' } },
      { name: 'comment', label: 'Notes', type: 'textarea', rows: 3, cols: 1 },
    ],
    sortFields: { privilege_name: 'privilege_id' },
    mapRecord: (row) => ({
      ...row, privilege_name: row.privilege_id__display || '', user_count: (row.user_ids || []).length,
    }),
    toPayload: (f) => ({
      name: text(f.name), key: text(f.key), privilege_id: idOrNull(f.privilege_id), sequence: Number(f.sequence) || 10,
      comment: text(f.comment), implied_ids: ids(f.implied_ids), user_ids: ids(f.user_ids),
    }),
  },

  privileges: {
    title: 'Privileges',
    primaryKey: 'id',
    createButtonText: 'New',
    model: 'resGroupsPrivilege',
    registryModel: 'res_groups_privilege',
    serverModel: 'res_groups_privilege',
    chatterModel: 'res_groups_privilege',
    deleteConfirm: 'Delete this privilege? Its groups stay, without a privilege.',
    columns: [
      { field: 'name', headerName: 'Privilege', flex: 1, sortable: true },
      { field: 'sequence', headerName: 'Sequence', width: 100, sortable: true },
      { field: 'description', headerName: 'Description', flex: 2 },
    ],
    formFields: [
      { name: 'name', label: 'Privilege', type: 'text', required: true, cols: 2 },
      { name: 'sequence', label: 'Sequence', type: 'number', cols: 2, default: 10 },
      { name: 'description', label: 'Description', type: 'textarea', rows: 2, cols: 1 },
    ],
    toPayload: (f) => ({ name: text(f.name), sequence: Number(f.sequence) || 10, description: text(f.description) }),
  },

  // Odoo's merged access rights + record rules: with a group a Permission, without a Restriction
  accessRules: {
    title: 'Access Rules',
    primaryKey: 'id',
    createButtonText: 'New',
    model: 'irAccess',
    registryModel: 'ir_access',
    serverModel: 'ir_access',
    chatterModel: 'ir_access',
    deleteConfirm: 'Delete this access rule?',
    columns: [
      { field: 'name', headerName: 'Name', flex: 1.3, sortable: true },
      { field: 'model_label', headerName: 'Model', flex: 1, sortable: false },
      { field: 'group_name', headerName: 'Group', flex: 1.3, sortable: false },
      ...PERM_COLUMNS,
      ...EXTENDED_PERM_COLUMNS,
      { field: 'domain', headerName: 'Domain', flex: 1.8 },
      { field: 'type_label', headerName: 'Type', width: 110, sortable: true, type: 'chip',
        chipColors: { Permission: 'success', Restriction: 'error' } },
    ],
    formFields: [
      { name: 'name', label: 'Name', type: 'text', required: true, cols: 2 },
      MODEL,
      { name: 'group_id', label: 'Group', type: 'many2one', cols: 2,
        relation: { endpoint: LOOKUP_ENDPOINTS.groups, value_field: 'id', label_field: 'full_name' },
        helperText: 'With a group: a Permission for its users. Empty: a Restriction for everyone (needs a domain).' },
      { name: 'perm_create', label: 'Create', type: 'boolean', cols: 3 },
      { name: 'perm_read', label: 'Read', type: 'boolean', cols: 3, default: true },
      { name: 'perm_write', label: 'Update', type: 'boolean', cols: 3 },
      { name: 'perm_unlink', label: 'Delete', type: 'boolean', cols: 3 },
      { name: 'perm_export', label: 'Export', type: 'boolean', cols: 3, default: true },
      { name: 'perm_import', label: 'Import', type: 'boolean', cols: 3 },
      { name: 'perm_approve', label: 'Approve', type: 'boolean', cols: 3 },
      { name: 'perm_validate', label: 'Validate', type: 'boolean', cols: 3 },
      { name: 'perm_cancel', label: 'Cancel', type: 'boolean', cols: 3 },
      { name: 'domain', label: 'Domain', type: 'textarea', rows: 3, cols: 1,
        helperText: "Which records, e.g. [('user_id', '=', user.id)]. Empty: every record. "
          + 'Values: user.id, user.login, company_id, company_ids. '
          + 'Permissions are combined with OR (also across groups), restrictions with AND.' },
      { name: 'notes', label: 'Notes', type: 'textarea', rows: 2, cols: 1 },
    ],
    sortFields: { type_label: 'group_id' },
    // model_label / group_full_name: computed by the backend (models/access.py _search_computed)
    mapRecord: (row) => ({
      ...row, model_label: row.model_label || row.model_id__display || '',
      group_name: row.group_id ? (row.group_full_name || row.group_id__display || '') : '',
      type_label: row.group_id ? 'Permission' : 'Restriction',
    }),
    toPayload: (f) => ({
      name: text(f.name), model_id: idOrNull(f.model_id), group_id: idOrNull(f.group_id),
      perm_create: Boolean(f.perm_create), perm_read: Boolean(f.perm_read),
      perm_write: Boolean(f.perm_write), perm_unlink: Boolean(f.perm_unlink),
      ...Object.fromEntries(EXTENDED_PERMS.map(([field]) => [field, Boolean(f[field])])),
      domain: text(f.domain), notes: text(f.notes),
    }),
  },
};
