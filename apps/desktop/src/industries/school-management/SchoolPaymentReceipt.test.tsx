import { describe, expect, it } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import type { SchoolPayment, SchoolReceiptTemplate } from '../../renderer/api';
import { SchoolPaymentReceipt } from './SchoolPaymentReceipt';

const defaultSchoolReceiptTemplate: SchoolReceiptTemplate = {
  accentColor: '#7146d9', footerMessage: 'Thank you for your payment.',
  showSchoolLogo: true, showSchoolContact: true, showStudentInfo: true, showSignatureLine: false,
  logoSize: 64, headerAlignment: 'center', title: 'OFFICIAL PAYMENT RECEIPT',
  fontSize: 12, paperSize: 'A5', marginMm: 8, spacingMm: 3,
};

const payment: SchoolPayment = {
  id: 'payment-1', studentId: 'student-1', studentName: 'Synthetic Student', studentNumber: 'VIS-001',
  receiptNumber: 'VIS-RCP-2026-internal-installation-000001', receiptReference: 'VIS-R26-ABC-000001',
  amountPesewas: 3500, academicYearId: 'year-1', termId: 'term-1', method: 'cash',
  transactionReference: '', cashierId: 'cashier-1', cashierName: 'Synthetic Cashier',
  status: 'completed', createdAt: '2026-12-01T10:00:00Z',
  snapshot: {
    studentName: 'Synthetic Student', studentNumber: 'VIS-001', className: 'Primary 1', stream: 'A',
    academicYear: '2026/2027', term: 'Term 1', schoolName: 'Valley International School',
    schoolAddress: 'Accra', schoolTelephone: '0200000000', schoolEmail: 'school@example.invalid',
    schoolLogoRef: 'data:image/png;base64,AAAA', remainingBalancePesewas: 5500,
    fees: [{ id: 'fee-1', description: 'Tuition', billedPesewas: 10000, paidPesewas: 4500,
      balancePesewas: 5500, dueDate: '', allocatedPesewas: 3500, remainingPesewas: 5500 }],
  },
};

describe('SchoolPaymentReceipt', () => {
  it('renders payment-time item and term balances in the printable document', () => {
    const html = renderToStaticMarkup(<SchoolPaymentReceipt payment={payment} template={defaultSchoolReceiptTemplate} />);
    expect(html).toContain('Valley International School');
    expect(html).toContain('data:image/png;base64,AAAA');
    expect(html).toContain('VIS-R26-ABC-000001');
    expect(html).toContain('Amount payable');
    expect(html).toContain('Amount paid');
    expect(html).toContain('Item balance');
    expect(html).toContain('Total outstanding term balance');
    expect(html).toMatch(/55\.00/); // The saved balance is 5,500 pesewas.
  });

  it('uses the same receipt layout with template options and sample labeling', () => {
    const template = { ...defaultSchoolReceiptTemplate, paperSize: '80 mm' as const,
      title: 'PAYMENT ACKNOWLEDGEMENT', showSignatureLine: true, accentColor: '#123456' };
    const actual = renderToStaticMarkup(<SchoolPaymentReceipt payment={payment} template={template} />);
    const sample = renderToStaticMarkup(<SchoolPaymentReceipt payment={payment} template={template} sample />);
    expect(actual).toContain('school-payment-receipt-80mm');
    expect(actual).toContain('PAYMENT ACKNOWLEDGEMENT');
    expect(actual).toContain('Cashier signature');
    expect(sample).toContain('SAMPLE TRANSACTION');
    expect(sample).toContain('school-payment-receipt-80mm');
  });
});
