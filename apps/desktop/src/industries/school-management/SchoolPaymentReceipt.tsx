import type { CSSProperties } from 'react';
import type { SchoolPayment, SchoolReceiptTemplate } from '../../renderer/api';
import './school-payment-receipt.css';

const money = (pesewas: number) => new Intl.NumberFormat('en-GH', {
  style: 'currency', currency: 'GHS', minimumFractionDigits: 2,
}).format(pesewas / 100);

export function SchoolPaymentReceipt({ payment, template, sample = false }: {
  payment: SchoolPayment;
  template: SchoolReceiptTemplate;
  sample?: boolean;
}) {
  const { snapshot } = payment;
  const thermal = template.paperSize === '80 mm' || template.paperSize === '58 mm';
  return <article
    className={`school-payment-receipt school-payment-receipt-${template.paperSize.replace(/\W/g, '')}`}
    data-paper-size={template.paperSize}
    style={{
      '--receipt-accent': template.accentColor,
      '--receipt-margin': `${thermal ? Math.min(template.marginMm, 3) : template.marginMm}mm`,
      '--receipt-spacing': `${template.spacingMm}mm`,
      '--receipt-font': `${template.fontSize}px`,
      '--receipt-logo': `${template.logoSize}px`,
      '--receipt-header-align': template.headerAlignment,
    } as CSSProperties}
  >
    {sample && <p className="school-payment-receipt-sample">SAMPLE TRANSACTION · TEMPLATE PREVIEW</p>}
    <header className="school-payment-receipt-school">
      {template.showSchoolLogo && snapshot.schoolLogoRef && <img src={snapshot.schoolLogoRef} alt="School logo" />}
      <div>
        <h3>{snapshot.schoolName || 'School'}</h3>
        {template.showSchoolContact && <>
          {snapshot.schoolAddress && <p>{snapshot.schoolAddress}</p>}
          {(snapshot.schoolTelephone || snapshot.schoolEmail) && <p>{[snapshot.schoolTelephone, snapshot.schoolEmail].filter(Boolean).join(' · ')}</p>}
        </>}
      </div>
    </header>
    <div className="school-payment-receipt-heading">
      <strong>{template.title || 'OFFICIAL PAYMENT RECEIPT'}</strong>
      <span>Receipt No. {payment.receiptReference || payment.receiptNumber}</span>
    </div>
    {payment.status === 'reversed' && <p className="school-payment-receipt-reversed">REVERSED</p>}
    {template.showStudentInfo && <div className="school-payment-receipt-student">
      <div><small>Student</small><strong>{snapshot.studentName}</strong></div>
      <div><small>Student ID</small><strong>{snapshot.studentNumber}</strong></div>
      <div><small>Class / Stream</small><strong>{[snapshot.className, snapshot.stream].filter(Boolean).join(' / ') || '—'}</strong></div>
    </div>}
    <div className="school-payment-receipt-period"><span>Academic year</span><strong>{snapshot.academicYear}</strong><span>Term</span><strong>{snapshot.term}</strong></div>
    <table>
      <thead><tr><th>Fee description</th><th>Amount payable</th><th>Amount paid</th><th>Item balance</th></tr></thead>
      <tbody>{snapshot.fees.map((fee) => <tr key={fee.id}>
        <td>{fee.description}</td>
        <td>{money(fee.billedPesewas)}</td>
        <td>{money(fee.allocatedPesewas)}</td>
        <td>{money(fee.remainingPesewas)}</td>
      </tr>)}</tbody>
    </table>
    <div className="school-payment-receipt-totals">
      <div><span>Total amount received</span><strong>{money(payment.amountPesewas)}</strong></div>
      <div><span>Total outstanding term balance</span><strong>{money(snapshot.remainingBalancePesewas)}</strong></div>
    </div>
    <div className="school-payment-receipt-meta">
      <div><span>Payment method</span><strong>{payment.method.replaceAll('_', ' ')}</strong></div>
      {payment.transactionReference && <div><span>Transaction reference</span><strong>{payment.transactionReference}</strong></div>}
      <div><span>Cashier</span><strong>{payment.cashierName}</strong></div>
      <div><span>Payment date</span><strong>{new Date(payment.createdAt).toLocaleString('en-GH')}</strong></div>
    </div>
    {template.showSignatureLine && <div className="school-payment-receipt-signature">Cashier signature</div>}
    {template.footerMessage && <footer>{template.footerMessage}</footer>}
    {thermal && <div className="school-payment-receipt-cut" />}
  </article>;
}
