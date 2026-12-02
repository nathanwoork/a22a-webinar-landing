// Default letter templates. Placeholders in {{double_braces}} are filled from the staff
// profile and company settings; any placeholder the system can't fill becomes an input box
// on the "Issue letter" page. Use **text** for bold. Edit these in Settings → Letter templates.

export const LETTER_TYPES: { key: string; label: string }[] = [
  { key: 'offer', label: 'Offer letter' },
  { key: 'confirmation', label: 'Confirmation letter' },
  { key: 'probation_extension', label: 'Probation extension letter' },
  { key: 'show_cause', label: 'Show cause letter' },
  { key: 'warning', label: 'Warning letter' },
  { key: 'increment', label: 'Salary increment letter' },
  { key: 'promotion', label: 'Promotion letter' },
  { key: 'resignation_acceptance', label: 'Resignation acceptance letter' },
  { key: 'service', label: 'Certificate of service' },
]

const header = `Ref: {{ref_no}}
Date: {{date}}

**PRIVATE & CONFIDENTIAL**

{{staff_name}}
NRIC No.: {{ic_no}}
{{address}}

Dear {{salutation}},`

const footer = `Yours sincerely,
For and on behalf of **{{company_name}}**



______________________
**{{signatory_name}}**
{{signatory_title}}`

const ack = `

---
**ACKNOWLEDGEMENT**

I, {{staff_name}} (NRIC No.: {{ic_no}}), acknowledge receipt of this letter and accept its contents.


Signature: ______________________          Date: ______________`

export const DEFAULT_TEMPLATES: { letter_type: string; name: string; body: string }[] = [
  {
    letter_type: 'offer',
    name: 'Offer of Employment',
    body: `${header}

**OFFER OF EMPLOYMENT — {{position}}**

We are pleased to offer you employment with **{{company_name}}** on the following terms and conditions:

**1. Position:** {{position}}, {{department}} Department.

**2. Commencement date:** {{join_date}}.

**3. Probation:** You will serve a probation period of {{probation_months}} months from your commencement date. Upon satisfactory completion, you will be confirmed in writing. The Company may extend your probation at its discretion.

**4. Salary:** Your basic salary will be **{{salary}}** per month, payable on or before the 7th day of the following month.

**5. Working hours:** {{working_hours}}.

**6. Annual leave & sick leave:** You are entitled to annual leave and paid sick leave in accordance with the Employment Act 1955 and the Company's Employee Handbook.

**7. Statutory contributions:** The Company will contribute to EPF, SOCSO and EIS in accordance with the prevailing laws.

**8. Notice period:** During probation, either party may terminate this employment by giving {{notice_probation}} written notice or salary in lieu. Upon confirmation, the notice period is {{notice_confirmed}}.

**9. Company policies:** You shall abide by the rules and policies set out in the Employee Handbook, as amended from time to time.

Kindly sign and return the duplicate copy of this letter as acceptance of this offer on or before {{accept_by}}.

We look forward to having you on board.

${footer}${ack}`,
  },
  {
    letter_type: 'confirmation',
    name: 'Confirmation of Employment',
    body: `${header}

**CONFIRMATION OF EMPLOYMENT**

We are pleased to inform you that, following a review of your performance during your probation period, you are confirmed as **{{position}}** with effect from **{{confirmation_date}}**.

All other terms and conditions of your employment remain unchanged.

We thank you for your contribution and look forward to your continued commitment to the Company.

${footer}${ack}`,
  },
  {
    letter_type: 'probation_extension',
    name: 'Extension of Probation',
    body: `${header}

**EXTENSION OF PROBATION PERIOD**

Your probation period, which was due to end on {{probation_end}}, has been reviewed. The Company has decided to extend your probation by **{{extension_months}} month(s)**, until **{{new_probation_end}}**.

The reason for this extension is: {{reason}}.

During this period, you are expected to show improvement in the areas discussed with you. Your performance will be reviewed again before the end of the extended period.

${footer}${ack}`,
  },
  {
    letter_type: 'show_cause',
    name: 'Show Cause Letter',
    body: `${header}

**SHOW CAUSE LETTER**

It has come to the Company's attention that on **{{incident_date}}**, you allegedly committed the following misconduct:

{{incident_details}}

The above, if proven, constitutes misconduct and a breach of the Company's rules and regulations.

You are hereby required to **show cause in writing** why disciplinary action should not be taken against you. Your written explanation must reach the undersigned within **{{reply_days}} days** from the date of this letter.

Should you fail to reply within the stipulated time, the Company will assume that you have no explanation to offer and will proceed with the appropriate action.

${footer}${ack}`,
  },
  {
    letter_type: 'warning',
    name: 'Warning Letter',
    body: `${header}

**{{warning_level}} WARNING LETTER**

This letter serves as a formal warning regarding the following:

{{incident_details}}

Date(s) of incident: {{incident_date}}

Such conduct is unacceptable and is in breach of the Company's rules and regulations. You are hereby warned that any repetition of this or any other misconduct may result in further disciplinary action, up to and including dismissal.

A copy of this letter will be placed in your personal file.

${footer}${ack}`,
  },
  {
    letter_type: 'increment',
    name: 'Salary Increment Letter',
    body: `${header}

**SALARY INCREMENT**

In recognition of your contribution and performance, the Company is pleased to inform you that your monthly basic salary will be revised as follows:

Current basic salary: {{old_salary}}
New basic salary: **{{new_salary}}**
Effective date: **{{effective_date}}**

All other terms and conditions of your employment remain unchanged.

Thank you for your hard work and dedication. We look forward to your continued contribution.

${footer}${ack}`,
  },
  {
    letter_type: 'promotion',
    name: 'Promotion Letter',
    body: `${header}

**PROMOTION TO {{new_position}}**

We are pleased to inform you that you have been promoted from **{{position}}** to **{{new_position}}** with effect from **{{effective_date}}**.

In conjunction with your promotion, your monthly basic salary will be revised from {{old_salary}} to **{{new_salary}}**.

Your new responsibilities will be communicated to you by your reporting manager. All other terms and conditions of your employment remain unchanged.

Congratulations on your promotion.

${footer}${ack}`,
  },
  {
    letter_type: 'resignation_acceptance',
    name: 'Acceptance of Resignation',
    body: `${header}

**ACCEPTANCE OF RESIGNATION**

We acknowledge receipt of your resignation letter dated {{resignation_date}}.

The Company accepts your resignation, and your last working day will be **{{last_working_date}}**.

Please ensure that all Company property is returned and that a proper handover of your duties is completed before your last working day. Your final salary, including any leave balance, will be processed in the next payroll.

We thank you for your service and wish you every success in your future endeavours.

${footer}`,
  },
  {
    letter_type: 'service',
    name: 'Certificate of Service',
    body: `Ref: {{ref_no}}
Date: {{date}}

**TO WHOM IT MAY CONCERN**

**CERTIFICATE OF SERVICE**

This is to certify that **{{staff_name}}** (NRIC No.: {{ic_no}}) was employed by **{{company_name}}** from **{{join_date}}** to **{{last_working_date}}**.

At the time of leaving, {{salutation}} held the position of **{{position}}**.

We wish {{salutation}} every success in future endeavours.

${footer}`,
  },
]

/** Fills {{placeholders}}. Unknown ones are left in place so the user can see what's missing. */
export function fillTemplate(body: string, values: Record<string, string>) {
  return body.replace(/\{\{\s*(\w+)\s*\}\}/g, (m, k) => (values[k] !== undefined && values[k] !== '' ? values[k] : m))
}

export function placeholders(body: string) {
  return Array.from(new Set(Array.from(body.matchAll(/\{\{\s*(\w+)\s*\}\}/g), (m) => m[1])))
}

/** Minimal formatting: **bold**, "---" rule, blank line = new paragraph. Escapes HTML first. */
export function letterToHTML(text: string) {
  const esc = text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return esc
    .split(/\n{2,}/)
    .map((p) => (p.trim() === '---' ? '<hr/>' : `<p>${p.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br/>')}</p>`))
    .join('')
}

export const PLACEHOLDER_LABELS: Record<string, string> = {
  ref_no: 'Reference no.',
  address: 'Staff address',
  salutation: 'Salutation (e.g. Ms. Tan)',
  working_hours: 'Working hours',
  notice_probation: 'Notice period during probation',
  notice_confirmed: 'Notice period after confirmation',
  accept_by: 'Accept offer by (date)',
  extension_months: 'Extension (months)',
  new_probation_end: 'New probation end date',
  reason: 'Reason',
  incident_date: 'Incident date',
  incident_details: 'Incident details',
  reply_days: 'Days to reply',
  warning_level: 'Warning level (e.g. FIRST / FINAL)',
  old_salary: 'Current salary',
  new_salary: 'New salary',
  effective_date: 'Effective date',
  new_position: 'New position',
  resignation_date: 'Resignation letter date',
  last_working_date: 'Last working day',
  confirmation_date: 'Confirmation date',
  probation_end: 'Original probation end date',
  signatory_name: 'Signed by (name)',
  signatory_title: 'Signatory title',
  ic_no: 'IC number',
  department: 'Department',
}

/** Sensible defaults for placeholders that are usually the same every time. */
export const PLACEHOLDER_DEFAULTS: Record<string, string> = {
  working_hours: 'Monday to Friday, 9.00 a.m. to 6.00 p.m., with a one-hour lunch break',
  notice_probation: 'two (2) weeks’',
  notice_confirmed: 'one (1) month',
  reply_days: '3',
  warning_level: 'FIRST',
  extension_months: '3',
}
