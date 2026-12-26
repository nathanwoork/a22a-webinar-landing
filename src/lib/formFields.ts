// Fields on the employment form that new staff fill in through their private link.
// Add, remove or reorder fields here; answers are stored in staff.profile.

export interface FormField {
  key: string
  label: string
  type?: 'text' | 'date' | 'email' | 'tel' | 'select' | 'textarea' | 'number'
  options?: string[]
  required?: boolean
  placeholder?: string
}

export const FORM_SECTIONS: { title: string; fields: FormField[] }[] = [
  {
    title: 'Personal details',
    fields: [
      { key: 'full_name', label: 'Full name (as per IC)', required: true },
      { key: 'preferred_name', label: 'Preferred name' },
      { key: 'ic_no', label: 'IC / passport number', required: true, placeholder: '900101-14-5678' },
      { key: 'dob', label: 'Date of birth', type: 'date', required: true },
      { key: 'gender', label: 'Gender', type: 'select', options: ['Male', 'Female'], required: true },
      { key: 'nationality', label: 'Nationality', placeholder: 'Malaysian' },
      { key: 'race', label: 'Race' },
      { key: 'religion', label: 'Religion' },
      { key: 'marital_status', label: 'Marital status', type: 'select', options: ['Single', 'Married', 'Divorced', 'Widowed'] },
      { key: 'children', label: 'Number of children', type: 'number' },
    ],
  },
  {
    title: 'Contact',
    fields: [
      { key: 'phone', label: 'Mobile number', type: 'tel', required: true },
      { key: 'email', label: 'Personal email', type: 'email', required: true },
      { key: 'address', label: 'Home address', type: 'textarea', required: true },
    ],
  },
  {
    title: 'Emergency contact',
    fields: [
      { key: 'emergency_name', label: 'Name', required: true },
      { key: 'emergency_relationship', label: 'Relationship', required: true },
      { key: 'emergency_phone', label: 'Phone', type: 'tel', required: true },
    ],
  },
  {
    title: 'Bank & statutory',
    fields: [
      { key: 'bank_name', label: 'Bank name', required: true },
      { key: 'bank_account', label: 'Bank account number', required: true },
      { key: 'epf_no', label: 'EPF (KWSP) number' },
      { key: 'socso_no', label: 'SOCSO (PERKESO) number' },
      { key: 'tax_no', label: 'Income tax number (LHDN)', placeholder: 'IG12345678090' },
      { key: 'spouse_name', label: 'Spouse name (if married)' },
      { key: 'spouse_working', label: 'Is your spouse working?', type: 'select', options: ['Not applicable', 'Yes', 'No'] },
    ],
  },
  {
    title: 'Education & experience',
    fields: [
      { key: 'education', label: 'Highest qualification', placeholder: 'e.g. Bachelor of Accounting, UiTM (2018)' },
      { key: 'previous_employer', label: 'Previous employer & position' },
      { key: 'worked_this_year', label: 'Did you work for another employer earlier this year?', type: 'select', options: ['No', 'Yes'], required: true },
    ],
  },
]

export const FORM_UPLOADS: { doc_type: string; label: string; required?: boolean; hint?: string }[] = [
  { doc_type: 'ic', label: 'IC (front & back)', required: true },
  { doc_type: 'resume', label: 'Resume / CV', required: true },
  { doc_type: 'certificate', label: 'Certificates (highest qualification)', required: true, hint: 'You can select several files' },
  { doc_type: 'tp3', label: 'Form TP3', hint: 'Only if you worked for another employer earlier this year' },
]

export const ALL_FORM_FIELDS = FORM_SECTIONS.flatMap((s) => s.fields)
