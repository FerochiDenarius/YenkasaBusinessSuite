import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, CloudUpload, Copy, CreditCard, Info, Landmark, Send, Smartphone, Tag } from 'lucide-react';
import { DonationHistory } from '../../renderer/DonationCheckout';
import { schoolBillingApi, schoolDonationApi, type BillingMethod, type BillingPayment, type BillingQuote } from '../../renderer/api';
import type { SchoolPlan } from './SchoolSubscriptionPage';
import './school-subscription.css';

const methods = [
  { id: 'bank_transfer', label: 'Bank Transfer', icon: Landmark },
  { id: 'mobile_money', label: 'Mobile Money', icon: Smartphone },
] as const;

const statuses = {
  awaiting_payment: 'Awaiting Payment',
  pending_verification: 'Pending Verification',
  approved: 'Approved',
  rejected: 'Rejected',
};

const money = { format: (amount: number) => 'GH\u20B5' + amount.toLocaleString('en-GH', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
}) };
const descriptions = {
  Starter: 'Essential school management features',
  Pro: 'Advanced school management features',
  Business: 'Multi-branch school management features',
};
const errorMessage = (error: unknown) => error instanceof Error ? error.message : 'Billing is unavailable.';

function readEvidence(file: File) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read the attachment.'));
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.readAsDataURL(file);
  });
}

export function SchoolSubscriptionPaymentPage({ plan, onBack }: { plan: SchoolPlan; onBack: () => void }) {
  const [months, setMonths] = useState(1);
  const [method, setMethod] = useState<BillingMethod>('bank_transfer');
  const [quote, setQuote] = useState<BillingQuote>();
  const [history, setHistory] = useState<BillingPayment[]>([]);
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [transactionReference, setTransactionReference] = useState('');
  const [senderPhone, setSenderPhone] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [historyError, setHistoryError] = useState('');

  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function refreshHistory() {
    try {
      setHistory(await schoolBillingApi.history());
      setHistoryError('');
    } catch (error) {
      setHistoryError(errorMessage(error));
    }
  }

  useEffect(() => { void refreshHistory(); }, []);

  async function getQuote() {
    setBusy(true);
    setMessage('');
    try {
      setQuote(await schoolBillingApi.quote(plan, months, method));
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (quote?.status !== 'awaiting_payment' || !file || busy) return;
    setBusy(true);
    setMessage('');
    try {
      const payment = await schoolBillingApi.submit({
        reference: quote.reference,
        transactionReference: transactionReference.trim(),
        senderPhone: method === 'mobile_money' ? senderPhone.trim() : undefined,
        evidence: { type: file.type, content: await readEvidence(file) },
      });
      setQuote({ ...quote, ...payment });
      setFile(undefined);
      await refreshHistory();
    } catch (error) {
      setMessage(errorMessage(error));
    } finally {
      setBusy(false);
    }
  }

  function addFile(attachment?: File) {
    if (!attachment) return;
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(attachment.type) ||
      attachment.size === 0 || attachment.size > 5 * 1024 * 1024) {
      setMessage('Select a JPG, PNG or PDF up to 5 MB.');
      return;
    }
    setFile(attachment);
    setMessage('');
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setMessage('Copied.');
    } catch {
      setMessage('Could not copy. Select the text to copy it manually.');
    }
  }

  const awaitingPayment = quote?.status === 'awaiting_payment';
  const fieldsDisabled = busy || !awaitingPayment;

  function resetPayment() {
    setQuote(undefined);
    setTransactionReference('');
    setSenderPhone('');
    setFile(undefined);
    setMessage('');
  }

  return (
    <section className="school-subscription school-billing" aria-labelledby="billing-title">
      <header>
        <button className="school-billing-back" type="button" aria-label="Back to Subscription" onClick={onBack}>
          <ArrowLeft size={24} />
        </button>
        <div>
          <h1 id="billing-title">Subscription Payment</h1>
          <p>Complete your subscription payment to activate or renew your plan.</p>
        </div>
      </header>

      <div className="school-billing-summary">
        <div>
          <span>Selected Plan</span>
          <div className="school-billing-plan"><strong>{plan}</strong>{plan === 'Pro' && <small>Recommended</small>}</div>
          <p>{descriptions[plan]}</p>
        </div>
        <label>Billing Period
          <select value={months} disabled={busy} onChange={(event) => {
            resetPayment();
            setMonths(Number(event.target.value));
          }}>
            {[1, 3, 6, 12].map((period) => <option key={period} value={period}>{period} {period === 1 ? 'Month' : 'Months'}</option>)}
          </select>
        </label>
        <div>
          <span>Amount to Pay</span>
          <strong className="school-billing-amount">{quote ? money.format(quote.amountPesewas / 100) : '\u2014'}</strong>
        </div>
      </div>

      <h2>Choose Payment Method</h2>
      <div className="school-billing-methods">
        {methods.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" disabled={busy} aria-pressed={method === id} onClick={() => {
            if (id !== method) {
              resetPayment();
              setMethod(id);
            }
          }}><Icon size={23} /> {label}</button>
        ))}
        <button type="button" disabled><CreditCard size={23} /> Paystack <small>Coming Soon</small></button>
      </div>

      <div className="school-billing-destinations">
        {methods.map(({ id, icon: Icon }) => {
          const bank = id === 'bank_transfer';
          const selected = method === id;
          const destination = selected ? quote?.recipient : undefined;
          return (
            <article key={id} className="school-billing-card">
              <h3><span className={bank ? 'bank-icon' : 'mobile-icon'}><Icon size={28} /></span>
                {bank ? destination?.institution || 'Fidelity Bank Ghana' : 'Mobile Money Transfer'}
              </h3>
              <dl>
                <div><dt>{bank ? 'Account Holder' : 'Registered Name'}</dt><dd>{destination?.name || '\u2014'}</dd></div>
                <div><dt>{bank ? 'Account Number' : 'Mobile Money Number'}</dt><dd>
                  <strong>{destination?.number || '\u2014'}</strong>
                  {destination && <button type="button" onClick={() => void copy(destination.number)}><Copy size={16} /> Copy</button>}
                </dd></div>
              </dl>
              {selected && (quote ? (
                <div className="school-billing-reference">
                  <div>
                    <span>Payment Reference {bank && '(use as a transfer description)'}</span>
                    <strong>{quote.reference}</strong>
                  </div>
                  <button type="button" onClick={() => void copy(quote.reference)}><Copy size={16} /> Copy</button>
                </div>
              ) : (
                <button type="button" disabled={busy} onClick={() => void getQuote()}>
                  {busy ? 'Loading payment instructions' : 'Get payment instructions'}
                </button>
              ))}
            </article>
          );
        })}
      </div>

      <form onSubmit={(event) => void submit(event)}>
        <div className="school-billing-details">
          <div className="school-billing-fields">
            <label>Transaction Reference / ID <span aria-hidden="true">*</span>
              <div className="school-billing-input"><Tag size={18} /><input required disabled={fieldsDisabled}
                maxLength={120} value={transactionReference} placeholder="Enter bank transfer reference, MoMo transaction ID, or ATM reference"
                onChange={(event) => setTransactionReference(event.target.value)} /></div>
            </label>
            {method === 'mobile_money' && <label>Sender's phone number <span aria-hidden="true">*</span>
              <input type="tel" required disabled={fieldsDisabled} value={senderPhone} onChange={(event) => setSenderPhone(event.target.value)} />
            </label>}
          </div>
          <div>
            <label>Upload Proof of Payment <span aria-hidden="true">*</span>
              <div className="school-billing-upload" onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
                event.preventDefault();
                if (!fieldsDisabled) addFile(event.dataTransfer.files[0]);
              }}>
                <input type="file" disabled={fieldsDisabled} accept=".jpg,.jpeg,.png,.pdf" onChange={(event) => {
                  addFile(event.target.files?.[0]);
                  event.target.value = '';
                }} />
                <CloudUpload size={36} />
                <div><strong>Click to upload</strong> or drag and drop<small>JPG, PNG or PDF (Max 5 MB)</small></div>
              </div>
            </label>
            {file && <div className="school-billing-attachment">
              <span>{file.name}</span> <button type="button" disabled={busy} onClick={() => setFile(undefined)}>Remove</button>
              {preview && (file.type === 'application/pdf'
                ? <a href={preview} target="_blank" rel="noreferrer">Preview PDF</a>
                : <img src={preview} alt="Payment proof preview" />)}
            </div>}
          </div>
        </div>
        <div className="school-billing-actions">
          <p><Info size={24} /> {quote && !awaitingPayment
            ? statuses[quote.status]
            : 'Your subscription will be activated after payment verification by the Yenkasa team.'}</p>
          <button className="school-billing-button" disabled={fieldsDisabled || !file}>
            <Send size={23} /> Submit Payment for Verification
          </button>
        </div>
      </form>

      {message && <p className="school-billing-message" role="status">{message}</p>}
      <details className="school-billing-history">
        <summary>Payment History</summary>
        <button type="button" onClick={() => void refreshHistory()}>Refresh</button>
        {historyError && <p role="status">{historyError}</p>}
        {!historyError && history.length === 0 && <p>No payments yet.</p>}
        <ul>{history.map((payment) => <li key={payment.reference}>
          {payment.reference} &middot; {money.format(payment.amountPesewas / 100)} &middot; {statuses[payment.status]}
          {payment.rejectionReason && <p>{payment.rejectionReason}</p>}
          {payment.receiptNumber && <p>Receipt {payment.receiptNumber}</p>}
        </li>)}</ul>
      </details>
      <DonationHistory api={schoolDonationApi} />
    </section>
  );
}
