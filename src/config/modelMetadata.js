import { TIME_ZONES } from '../utils/dateTime';

/**
 * Master Metadata Registry
 * 
 * Provides dynamic schema metadata for each SQLAlchemy/FastAPI model.
 * 
 * For every model, metadata describes:
 * - name: Field key
 * - label: Field title
 * - type: 'text' | 'number' | 'boolean' | 'date' | 'textarea' | 'many2one' | 'selection'
 * - required: boolean
 * - relation: { endpoint, value_field, label_field } (for many2one / many2many fields)
 * - depends_on: { field, filter_field } (for cascading / dependent dropdowns e.g. State depends on Country)
 * - options: [ { label, value } ] (for Enum / selection fields)
 * - cols: Grid span width (1, 2, or 3 per row)
 */

export const MODEL_METADATA = {
  company: {
    model: 'company',
    title: 'Company',
    endpoint: '/company',
    fields: [
      { name: 'name', label: 'Company Legal Name', type: 'text', required: true, cols: 2 },
      { name: 'tax_number', label: 'Tax Identification Number / VAT', type: 'text', cols: 2 },
      { name: 'email', label: 'Corporate Email', type: 'text', cols: 3 },
      { name: 'mobile', label: 'Official Mobile / Phone', type: 'text', cols: 3 },
      { name: 'website', label: 'Website URL', type: 'text', cols: 3 },
      { name: 'street', label: 'Street Address', type: 'text', cols: 3 },
      { name: 'street2', label: 'Street Address 2', type: 'text', cols: 3 },
      { name: 'city', label: 'City', type: 'text', cols: 3 },
      { name: 'postal_code', label: 'Postal Code', type: 'text', cols: 3 },
      {
        name: 'country_id',
        label: 'Country',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/country/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'state_id',
        label: 'State',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/state/view/all',
          value_field: 'id',
          label_field: 'name',
        },
        depends_on: {
          field: 'country_id',
          filter_field: 'country_id',
        },
      },
      {
        name: 'currency_id',
        label: 'Currency',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/currency/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
    ],
  },

  partner: {
    model: 'partner',
    title: 'Contact',
    endpoint: '/partner',
    fields: [
      { name: 'name', label: 'Contact Full Name', type: 'text', required: true, cols: 2 },
      { name: 'email', label: 'Email Address', type: 'text', cols: 2 },
      { name: 'mobile', label: 'Mobile / Direct Phone', type: 'text', cols: 3 },
      { name: 'street', label: 'Street Address', type: 'text', cols: 3 },
      { name: 'street2', label: 'Street Address 2', type: 'text', cols: 3 },
      { name: 'city', label: 'City', type: 'text', cols: 3 },
      { name: 'postal_code', label: 'Postal Code', type: 'text', cols: 3 },
      {
        name: 'country_id',
        label: 'Country',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/country/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'state_id',
        label: 'State',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/state/view/all',
          value_field: 'id',
          label_field: 'name',
        },
        depends_on: {
          field: 'country_id',
          filter_field: 'country_id',
        },
      },
      {
        name: 'is_customer',
        label: 'Is Customer',
        type: 'boolean',
        default: true,
        cols: 3,
      },
      {
        name: 'is_vendor',
        label: 'Is Vendor',
        type: 'boolean',
        default: false,
        cols: 3,
      },
    ],
  },

  product: {
    model: 'product',
    title: 'Product',
    endpoint: '/product',
    fields: [
      { name: 'name', label: 'Product Name', type: 'text', required: true, cols: 2 },
      { name: 'code', label: 'Product Code / SKU', type: 'text', required: true, cols: 2 },
      {
        name: 'product_type',
        label: 'Product Type',
        type: 'selection',
        required: true,
        default: 'stockable',
        cols: 3,
        options: [
          { label: 'Stockable', value: 'stockable' },
          { label: 'Consumable', value: 'consumable' },
          { label: 'Service', value: 'service' },
        ],
      },
      { name: 'sales_price', label: 'Sales Price', type: 'number', cols: 3 },
      {
        name: 'categ_id',
        label: 'Product Category',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/product-category/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'uom_id',
        label: 'Unit of Measure (UOM)',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/uom/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'is_sellable',
        label: 'Is Sellable',
        type: 'boolean',
        default: true,
        cols: 3,
      },
      {
        name: 'is_purchasable',
        label: 'Is Purchasable',
        type: 'boolean',
        default: true,
        cols: 3,
      },
      {
        name: 'uom_po_id',
        label: 'Purchase Unit (same category)',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/uom/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'tracking',
        label: 'Tracking',
        type: 'selection',
        default: 'none',
        cols: 3,
        options: [
          { label: 'No tracking', value: 'none' },
          { label: 'By lots', value: 'lot' },
          { label: 'By unique serial number', value: 'serial' },
        ],
      },
      { name: 'barcode', label: 'Barcode', type: 'text', cols: 3 },
      { name: 'weight', label: 'Weight (kg)', type: 'number', cols: 3 },
      { name: 'volume', label: 'Volume (m3)', type: 'number', cols: 3 },
      // Manufacturing (shown with the Manufacturing application; MANUFACTURING.md)
      { name: 'mrp_section', label: 'Manufacturing', type: 'section', cols: 1, application: 'manufacturing' },
      {
        name: 'mrp_product_role', label: 'Manufacturing Type', type: 'selection', default: 'none', cols: 3, application: 'manufacturing',
        options: [
          { label: 'Not classified', value: 'none' }, { label: 'Raw Material', value: 'raw' },
          { label: 'Semi-Finished Product', value: 'semi_finished' }, { label: 'Finished Product', value: 'finished' },
          { label: 'Consumable', value: 'consumable' },
        ],
      },
      { name: 'can_manufacture', label: 'Can be Manufactured', type: 'boolean', cols: 3, application: 'manufacturing' },
      { name: 'can_subcontract', label: 'Can be Subcontracted', type: 'boolean', cols: 3, application: 'manufacturing' },
      { name: 'produce_delay_days', label: 'Manufacturing Lead Time (days)', type: 'number', default: 0, cols: 3, application: 'manufacturing' },
      {
        name: 'production_uom_id', label: 'Production UOM (empty: the product unit)', type: 'many2one', cols: 3,
        application: 'manufacturing', relation: { model: 'uom' },
      },
      { name: 'sales_section', label: 'Sales', type: 'section', cols: 1 },
      {
        name: 'invoice_policy',
        label: 'Invoicing Policy',
        type: 'selection',
        cols: 2,
        helperText: 'What a customer invoice of a sales order is for. New product: empty takes the company setting.',
        options: [
          { label: 'Ordered quantities', value: 'order' },
          { label: 'Delivered quantities', value: 'delivery' },
        ],
      },
      {
        name: 'sales_tax_ids',
        label: 'Sales Taxes',
        type: 'many2many',
        cols: 2,
        application: 'accounting',
        relation: { model: 'account_tax', domain: [['type_tax_use', '=', 'sale'], ['active', '=', true]] },
      },
      { name: 'sales_description', label: 'Sales Description', type: 'textarea', rows: 2, cols: 1 },
      { name: 'purchase_section', label: 'Purchase', type: 'section', cols: 1 },
      {
        name: 'bill_policy',
        label: 'Bill Control Policy',
        type: 'selection',
        cols: 2,
        helperText: 'What a vendor bill of a purchase order is for. New product: empty takes the company setting.',
        options: [
          { label: 'Ordered quantities', value: 'order' },
          { label: 'Received quantities', value: 'receipt' },
        ],
      },
      {
        name: 'purchase_tax_ids',
        label: 'Purchase Taxes',
        type: 'many2many',
        cols: 2,
        application: 'accounting',
        relation: { model: 'account_tax', domain: [['type_tax_use', '=', 'purchase'], ['active', '=', true]] },
      },
      { name: 'purchase_description', label: 'Purchase Description', type: 'textarea', rows: 2, cols: 1 },
      // Landed costs (LANDED_COSTS.md): a purchasable service such as freight, customs or insurance, billed by a
      // vendor and added to the cost of received goods; its vendor bill lines post on Landed Costs to Invoice.
      {
        name: 'is_landed_cost',
        label: 'Is Landed Cost',
        type: 'boolean',
        default: false,
        cols: 3,
        helperText: 'Purchasable service products only.',
        invisible: (data) => data.product_type !== 'service',
      },
      {
        name: 'landed_cost_split_method',
        label: 'Landed Cost Distribution Method',
        type: 'selection',
        cols: 3,
        required: true,
        helperText: 'How this cost is split over the received products (each landed cost line can change it).',
        invisible: (data) => data.product_type !== 'service' || !data.is_landed_cost,
        options: [
          { label: 'Equal', value: 'equal' },
          { label: 'By Quantity', value: 'by_quantity' },
          { label: 'By Current Cost', value: 'by_current_cost' },
          { label: 'By Weight', value: 'by_weight' },
          { label: 'By Volume', value: 'by_volume' },
        ],
      },
      {
        name: 'landed_cost_type',
        label: 'Landed Cost Type',
        type: 'selection',
        cols: 3,
        invisible: (data) => data.product_type !== 'service' || !data.is_landed_cost,
        options: [
          { label: 'Freight', value: 'freight' },
          { label: 'Customs', value: 'customs' },
          { label: 'Insurance', value: 'insurance' },
          { label: 'Transportation', value: 'transport' },
          { label: 'Handling', value: 'handling' },
          { label: 'Other', value: 'other' },
        ],
      },
    ],
  },

  country: {
    model: 'country',
    title: 'Country',
    endpoint: '/country',
    fields: [
      { name: 'name', label: 'Country Name', type: 'text', required: true, cols: 2 },
      { name: 'code', label: 'ISO Code (2 Letters)', type: 'text', required: true, cols: 2 },
      { name: 'phone_code', label: 'Calling Code', type: 'text', required: true, cols: 2 },
      {
        name: 'currency_id',
        label: 'National Currency',
        type: 'many2one',
        required: true,
        cols: 2,
        relation: {
          endpoint: '/currency/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
    ],
  },

  state: {
    model: 'state',
    title: 'State',
    endpoint: '/state',
    fields: [
      { name: 'name', label: 'State / Province Name', type: 'text', required: true, cols: 2 },
      { name: 'code', label: 'State Code', type: 'text', required: true, cols: 2 },
      {
        name: 'country_id',
        label: 'Country',
        type: 'many2one',
        required: true,
        cols: 1,
        relation: {
          endpoint: '/country/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
    ],
  },

  currency: {
    model: 'currency',
    title: 'Currency',
    endpoint: '/currency',
    fields: [
      { name: 'name', label: 'Currency Code (e.g. USD)', type: 'text', required: true, cols: 3 },
      { name: 'full_name', label: 'Currency Full Name', type: 'text', required: true, cols: 3 },
      { name: 'symbol', label: 'Currency Symbol ($)', type: 'text', required: true, cols: 3 },
      { name: 'currency_unit_label', label: 'Unit Label', type: 'text', required: true, cols: 2 },
      { name: 'currency_subunit_label', label: 'Subunit Label', type: 'text', required: true, cols: 2 },
    ],
  },

  warehouse: {
    model: 'warehouse',
    title: 'Warehouse',
    endpoint: '/warehouse',
    fields: [
      { name: 'name', label: 'Warehouse Name', type: 'text', required: true, cols: 2 },
      { name: 'code', label: 'Warehouse Code (2-5 Chars)', type: 'text', required: true, cols: 2 },
      {
        name: 'company_id',
        label: 'Company',
        type: 'many2one',
        required: true,
        cols: 1,
        relation: {
          endpoint: '/company/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'reception_steps',
        label: 'Incoming Shipments',
        type: 'selection',
        default: 'one_step',
        cols: 2,
        options: [
          { label: 'Receive goods directly (1 step)', value: 'one_step' },
          { label: 'Receive in input, then stock (2 steps)', value: 'two_steps' },
          { label: 'Input, quality control, then stock (3 steps)', value: 'three_steps' },
        ],
      },
      {
        name: 'delivery_steps',
        label: 'Outgoing Shipments',
        type: 'selection',
        default: 'ship_only',
        cols: 2,
        options: [
          { label: 'Deliver goods directly (1 step)', value: 'ship_only' },
          { label: 'Send to output, then deliver (2 steps)', value: 'pick_ship' },
          { label: 'Pack, send to output, then deliver (3 steps)', value: 'pick_pack_ship' },
        ],
      },
      {
        // Manufacturing application (MANUFACTURING.md "Multi-step manufacturing")
        name: 'manufacture_steps',
        label: 'Manufacture',
        type: 'selection',
        default: 'mrp_one_step',
        cols: 2,
        application: 'manufacturing',
        options: [
          { label: 'Manufacture (1 step)', value: 'mrp_one_step' },
          { label: 'Pick components, then manufacture (2 steps)', value: 'pbm' },
          { label: 'Pick components, manufacture, then store products (3 steps)', value: 'pbm_sam' },
        ],
      },
    ],
  },

  productCategory: {
    model: 'productCategory',
    title: 'Product Category',
    endpoint: '/product-category',
    fields: [
      { name: 'name', label: 'Category Name', type: 'text', required: true, cols: 2 },
      {
        name: 'parent_id',
        label: 'Parent Category',
        type: 'many2one',
        cols: 2,
        relation: {
          endpoint: '/product-category/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      // Inventory valuation of the category, for the active company (as Odoo's category form). Products take their
      // category's; a sub-category without its own value takes its parent's (services/valuation/category_valuation.py).
      {
        name: 'property_valuation',
        label: 'Inventory Valuation',
        type: 'selection',
        cols: 2,
        helperText: 'Automated: stock moves post journal entries (perpetual). Manual: stock is not posted; bills go to expense.',
        options: [
          { label: 'Automated', value: 'perpetual' },
          { label: 'Manual', value: 'periodic' },
        ],
      },
      {
        name: 'property_cost_method',
        label: 'Costing Method',
        type: 'selection',
        cols: 2,
        helperText: 'Standard Price: a fixed cost. Average Cost (AVCO): the weighted average of receipts. FIFO: first in, first out.',
        options: [
          { label: 'Standard Price', value: 'standard' },
          { label: 'Average Cost (AVCO)', value: 'average' },
          { label: 'First In First Out (FIFO)', value: 'fifo' },
        ],
      },
      {
        name: 'valuation_reason',
        label: 'Reason of the change',
        type: 'text',
        cols: 4,
        helperText: 'Required when products of the category hold stock: their stock is revalued with the new costing method.',
        // shown once a valuation field differs from the loaded record (ProductCategory.jsx sets it)
        invisible: (data) => !data.id,
      },
    ],
  },

  uom: {
    model: 'uom',
    title: 'Unit of Measure',
    endpoint: '/uom',
    fields: [
      { name: 'name', label: 'UOM Name (e.g. Unit, Kg, Hour)', type: 'text', required: true, cols: 2 },
      { name: 'quantity', label: 'Reference units in one of this unit', type: 'number', default: 1, cols: 2 },
      {
        name: 'category_id',
        label: 'Category (empty: from the reference unit)',
        type: 'many2one',
        cols: 2,
        relation: {
          endpoint: '/uom-category/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      { name: 'rounding', label: 'Rounding Precision', type: 'number', default: 0.01, cols: 2 },
      {
        name: 'reference_unit_id',
        label: 'Reference Unit',
        type: 'many2one',
        cols: 1,
        relation: {
          endpoint: '/uom/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
    ],
  },

  department: {
    model: 'department',
    title: 'Department',
    endpoint: '/department',
    fields: [
      { name: 'name', label: 'Department Name', type: 'text', required: true, cols: 2 },
      {
        name: 'company_id',
        label: 'Company',
        type: 'many2one',
        required: true,
        cols: 2,
        relation: {
          endpoint: '/company/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
    ],
  },

  jobPosition: {
    model: 'jobPosition',
    title: 'Job Position',
    endpoint: '/job_position',
    fields: [
      { name: 'name', label: 'Job Title / Position', type: 'text', required: true, cols: 2 },
      {
        name: 'company_id',
        label: 'Company',
        type: 'many2one',
        required: true,
        cols: 2,
        relation: {
          endpoint: '/company/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'department_id',
        label: 'Department',
        type: 'many2one',
        required: true,
        cols: 1,
        relation: {
          endpoint: '/department/view/all',
          value_field: 'id',
          label_field: 'name',
        },
        depends_on: {
          field: 'company_id',
          filter_field: 'company_id',
        },
      },
    ],
  },

  employee: {
    model: 'employee',
    title: 'Employee',
    endpoint: '/employee',
    fields: [
      { name: 'name', label: 'Full Legal Name', type: 'text', required: true, cols: 2 },
      {
        name: 'company_id',
        label: 'Company',
        type: 'many2one',
        cols: 2,
        relation: {
          endpoint: '/company/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'department_id',
        label: 'Department',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/department/view/all',
          value_field: 'id',
          label_field: 'name',
        },
        depends_on: {
          field: 'company_id',
          filter_field: 'company_id',
        },
      },
      {
        name: 'job_position_id',
        label: 'Job Position',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/job_position/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'manager_id',
        label: 'Manager (Reporting Head)',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/employee/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      { name: 'work_email', label: 'Work Email Address', type: 'text', cols: 2 },
      { name: 'work_phone', label: 'Work Phone Number', type: 'text', cols: 2 },
      { name: 'personal_email', label: 'Personal Email', type: 'text', cols: 2 },
      { name: 'personal_phone', label: 'Personal Phone', type: 'text', cols: 2 },
      { name: 'date_of_joining', label: 'Date of Joining', type: 'date', cols: 3 },
      { name: 'date_of_birth', label: 'Date of Birth', type: 'date', cols: 3 },
      {
        name: 'gender',
        label: 'Gender',
        type: 'selection',
        cols: 3,
        options: [
          { label: 'Male', value: 'Male' },
          { label: 'Female', value: 'Female' },
          { label: 'Other', value: 'Other' },
        ],
      },
      {
        name: 'marital_status',
        label: 'Marital Status',
        type: 'selection',
        cols: 3,
        options: [
          { label: 'Single', value: 'Single' },
          { label: 'Married', value: 'Married' },
          { label: 'Divorced', value: 'Divorced' },
          { label: 'Widowed', value: 'Widowed' },
        ],
      },
      { name: 'nationality', label: 'Nationality', type: 'text', cols: 3 },
      { name: 'aadhar_no', label: 'Aadhar Number', type: 'text', cols: 3 },
      { name: 'pan_no', label: 'PAN Card Number', type: 'text', cols: 3 },
      { name: 'passport_number', label: 'Passport Number', type: 'text', cols: 3 },
      { name: 'bank_account_number', label: 'Bank Account Number', type: 'text', cols: 3 },
      { name: 'uan', label: 'UAN / PF Number', type: 'text', cols: 3 },
      { name: 'esic_number', label: 'ESIC Number', type: 'text', cols: 3 },
      { name: 'emergency_contact', label: 'Emergency Contact Phone', type: 'text', cols: 3 },
      { name: 'contact_person_name', label: 'Emergency Contact Person', type: 'text', cols: 3 },
      { name: 'contact_relation', label: 'Emergency Contact Relation', type: 'text', cols: 3 },
    ],
  },

  users: {
    model: 'users',
    title: 'User',
    endpoint: '/users',
    fields: [
      { name: 'name', label: 'User Full Name', type: 'text', required: true, cols: 2 },
      { name: 'login', label: 'Login Username / Identifier', type: 'text', required: true, cols: 2 },
      {
        name: 'tz',
        label: 'Time Zone',
        type: 'selection',
        searchable: true,
        cols: 2,
        options: TIME_ZONES.map((zone) => ({ value: zone, label: zone.replace(/_/g, ' ') })),
        helperText: "Dates and times are shown in this time zone. Empty: the browser's time zone.",
      },
      // Odoo's "Access Rights" tab: one level per privilege, other groups, groups added automatically
      { name: 'group_ids', label: 'Access Rights', type: 'access_groups', cols: 1 },
    ],
  },

  crm: {
    model: 'crm_lead',
    title: 'CRM Lead / Opportunity',
    endpoint: '/crm',
    fields: [
      { name: 'name', label: 'Lead / Opportunity Name', type: 'text', required: true, cols: 2 },
      {
        name: 'type',
        label: 'Type',
        type: 'selection',
        required: true,
        default: 'lead',
        cols: 2,
        options: [
          { label: 'Lead', value: 'lead' },
          { label: 'Opportunity', value: 'opportunity' },
        ],
      },
      { name: 'expected_revenue', label: 'Expected Revenue', type: 'number', cols: 2 },
      {
        name: 'company_id',
        label: 'Company',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/company/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'currency_id',
        label: 'Currency',
        type: 'many2one',
        required: true,
        cols: 3,
        relation: {
          endpoint: '/currency/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'partner_id',
        label: 'Customer / Partner',
        type: 'many2one',
        cols: 3,
        relation: {
          model: 'partner', // searched as you type: contacts can be many
          endpoint: '/partner/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'lead_status',
        label: 'Lead Status',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/lead_status/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      {
        name: 'opportunity_status',
        label: 'Opportunity Status',
        type: 'many2one',
        cols: 3,
        relation: {
          endpoint: '/opportunity_status/view/all',
          value_field: 'id',
          label_field: 'name',
        },
      },
      { name: 'email', label: 'Email', type: 'text', cols: 3 },
      { name: 'phone', label: 'Phone', type: 'text', cols: 3 },
      { name: 'pan', label: 'PAN Number', type: 'text', cols: 3 },
      { name: 'reference', label: 'Reference Code', type: 'text', cols: 3 },
      { name: 'expected_closing_date', label: 'Expected Closing Date', type: 'date', cols: 3 },
      { name: 'notes', label: 'Internal Notes', type: 'textarea', rows: 4, cols: 1 },
    ],
  },

  leadStatus: {
    model: 'lead_status',
    title: 'Lead Status',
    endpoint: '/lead_status',
    fields: [
      { name: 'name', label: 'Stage Name', type: 'text', required: true, cols: 2 },
      { name: 'sequence', label: 'Sequence / Order', type: 'number', cols: 2 },
      { name: 'fold', label: 'Folded in Kanban', type: 'boolean', cols: 2 },
      { name: 'is_won', label: 'Won Stage', type: 'boolean', cols: 2 },
      { name: 'probability', label: 'Probability (%)', type: 'number', default: 10, cols: 2 },
      {
        name: 'team_ids',
        label: 'Sales Teams',
        type: 'many2many',
        cols: 1,
        relation: { endpoint: '/sales_team/view/all', value_field: 'id', label_field: 'name' },
      },
    ],
  },

  opportunityStatus: {
    model: 'opportunity_status',
    title: 'Opportunity Status',
    endpoint: '/opportunity_status',
    fields: [
      { name: 'name', label: 'Stage Name', type: 'text', required: true, cols: 2 },
      { name: 'sequence', label: 'Sequence / Order', type: 'number', cols: 2 },
      { name: 'fold', label: 'Folded in Kanban', type: 'boolean', cols: 2 },
      { name: 'is_won', label: 'Won Stage', type: 'boolean', cols: 2 },
      { name: 'probability', label: 'Probability (%)', type: 'number', default: 10, cols: 2 },
      {
        name: 'team_ids',
        label: 'Sales Teams',
        type: 'many2many',
        cols: 1,
        relation: { endpoint: '/sales_team/view/all', value_field: 'id', label_field: 'name' },
      },
    ],
  },

  activityType: {
    model: 'mail_activity_type',
    title: 'Activity Types',
    endpoint: '/activity_type',
    fields: [
      { name: 'name', label: 'Name', type: 'text', required: true, cols: 2 },
      {
        name: 'category',
        label: 'Kind',
        type: 'selection',
        required: true,
        default: 'todo',
        cols: 3,
        options: [
          { label: 'Phone Call', value: 'call' },
          { label: 'Meeting', value: 'meeting' },
          { label: 'Email', value: 'email' },
          { label: 'To-Do', value: 'todo' },
        ],
      },
      { name: 'default_days', label: 'Due After (days)', type: 'number', default: 0, cols: 3 },
      { name: 'sequence', label: 'Sequence', type: 'number', default: 10, cols: 3 },
      { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 3 },
      { name: 'default_summary', label: 'Default Summary', type: 'text', cols: 2 },
      { name: 'default_note', label: 'Default Note', type: 'textarea', rows: 2, cols: 1 },
    ],
  },

  lostReason: {
    model: 'crm_lost_reason',
    title: 'Lost Reasons',
    endpoint: '/crm_lost_reason',
    fields: [
      { name: 'name', label: 'Reason', type: 'text', required: true, cols: 2 },
      { name: 'active', label: 'Active', type: 'boolean', default: true, cols: 2 },
    ],
  },

  crmTag: {
    model: 'crm_tag',
    title: 'Tags',
    endpoint: '/crm_tag',
    fields: [{ name: 'name', label: 'Tag Name', type: 'text', required: true, cols: 2 }],
  },

  salesTeam: {
    model: 'sales_team',
    title: 'Sales Team',
    endpoint: '/sales_team',
    fields: [
      { name: 'name', label: 'Team Name', type: 'text', required: true, cols: 2 },
      {
        name: 'team_member_id',
        label: 'Team Member',
        type: 'many2one',
        cols: 2,
        relation: {
          endpoint: '/view/users',
          value_field: 'id',
          label_field: 'name',
        },
      },
    ],
  },
};
