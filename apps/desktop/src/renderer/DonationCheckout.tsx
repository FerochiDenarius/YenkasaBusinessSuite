import { useEffect, useState, type FormEvent } from 'react';
import type { BillingMethod, Donation, DonationApi, DonationQuote, DonationReceipt } from './api';
import './DonationCheckout.css';

const presets = [10, 20, 50, 100, 200];
const money = (pesewas: number) => new Intl.NumberFormat('en-GH', {
  style: 'currency', currency: 'GHS',
}).format(pesewas / 100);

const statusLabels = {
  awaiting_payment: 'Awaiting payment',
  pending_verification: 'Pending verification',
  approved: 'Verified',
  rejected: 'Rejected',
};

export function DonationCheckout({ api, onBack }: { api: DonationApi; onBack: () => void }) {
  const [amount, setAmount] = useState('20');
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [method, setMethod] = useState<BillingMethod>('bank_transfer');
  const [limits, setLimits] = useState<{ minPesewas: number; maxPesewas: number }>();
  const [quote, setQuote] = useState<DonationQuote>();
  const [reference, setReference] = useState('');
  const [phone, setPhone] = useState('');
  const [proof, setProof] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void api.settings().then((settings) => {
      if (active) setLimits(settings);
    }, (error: Error) => {
      if (active) setNotice(error.message);
    });
    return () => { active = false; };
  }, [api]);

  async function getQuote(event: FormEvent) {
    event.preventDefault();
    if (busy || !limits) return;
    const value = amount.trim();
    const [whole, fraction = ''] = value.split('.');
    const pesewas = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
    if (!/^(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(value) || !Number.isSafeInteger(pesewas) ||
      pesewas < limits.minPesewas || pesewas > limits.maxPesewas) {
      setNotice(`Enter an amount between ${money(limits.minPesewas)} and ${money(limits.maxPesewas)}.`);
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      setQuote(await api.quote({ donorName: name.trim(), amountPesewas: pesewas, method, message: message.trim() || undefined }));
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!quote || quote.status !== 'awaiting_payment' || !proof || busy) return;
    if (!['image/jpeg', 'image/png', 'application/pdf'].includes(proof.type) || !proof.size || proof.size > 5 * 1024 * 1024) {
      setNotice('Choose a JPG, PNG or PDF up to 5 MB.');
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onerror = () => reject(new Error('Could not read payment evidence.'));
        reader.onload = () => resolve(String(reader.result).split(',')[1]);
        reader.readAsDataURL(proof);
      });
      const donation = await api.submit({
        reference: quote.reference, transactionReference: reference.trim(),
        senderPhone: method === 'mobile_money' ? phone.trim() : undefined,
        evidence: { type: proof.type, content },
      });
      setQuote({ ...quote, ...donation });
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setNotice('Copied.');
    } catch {
      setNotice('Select the text to copy it manually.');
    }
  }

  return (
    <section className="donation-checkout" aria-labelledby="donation-title">
      <button type="button" onClick={onBack}>Back to Subscription</button>
      <h1 id="donation-title">Support Yenkasa Development</h1>
      <p>Donations are voluntary and independent of your subscription.</p>
      {!quote ? (
        <form onSubmit={(event) => void getQuote(event)}>
          <fieldset disabled={busy}>
            <legend>Donation amount</legend>
            <div className="donation-presets">
              {presets.map((preset) => <button type="button" key={preset} aria-pressed={amount === String(preset)}
                disabled={!!limits && (preset * 100 < limits.minPesewas || preset * 100 > limits.maxPesewas)}
                onClick={() => setAmount(String(preset))}>{money(preset * 100)}</button>)}
            </div>
            <label>Amount (GHS)<input required inputMode="decimal" maxLength={18} value={amount} onChange={(event) => setAmount(event.target.value)} /></label>
            {limits && <small>{money(limits.minPesewas)} to {money(limits.maxPesewas)}</small>}
            <label>Donor name<input required maxLength={120} value={name} onChange={(event) => setName(event.target.value)} /></label>
            <label>Message to the development team (optional)<textarea maxLength={500} value={message} onChange={(event) => setMessage(event.target.value)} /></label>
            <label>Payment method<select value={method} onChange={(event) => setMethod(event.target.value === 'mobile_money' ? 'mobile_money' : 'bank_transfer')}>
              <option value="bank_transfer">Fidelity Bank Transfer</option>
              <option value="mobile_money">Mobile Money</option>
              <option disabled>Paystack — Coming Soon</option>
            </select></label>
            <button className="donation-primary" disabled={busy || !limits}>Get donation payment instructions</button>
          </fieldset>
        </form>
      ) : (
        <section className="donation-transfer" aria-label="Donation payment instructions">
          <h2>{money(quote.amountPesewas)}</h2>
          <p>{statusLabels[quote.status]}</p>
          {quote.status === 'awaiting_payment' && (
            <>
              <p>{quote.recipient.institution} {quote.recipient.name}</p>
              <p>{quote.recipient.number} <button type="button" onClick={() => void copy(quote.recipient.number)}>Copy account</button></p>
              <p>{quote.reference} <button type="button" onClick={() => void copy(quote.reference)}>Copy reference</button></p>
              <form onSubmit={(event) => void submit(event)}>
                <fieldset disabled={busy}>
                  <label>Transaction reference<input required maxLength={120} value={reference} onChange={(event) => setReference(event.target.value)} /></label>
                  {method === 'mobile_money' && <label>Sender’s phone<input required type="tel" maxLength={22} value={phone} onChange={(event) => setPhone(event.target.value)} /></label>}
                  <label>Payment evidence<input required type="file" accept=".jpg,.jpeg,.png,.pdf" onChange={(event) => setProof(event.target.files?.[0])} /></label>
                  <button className="donation-primary" disabled={!proof || busy}>Submit for verification</button>
                </fieldset>
              </form>
            </>
          )}
          {quote.receiptNumber && <p>Acknowledgement receipt {quote.receiptNumber}</p>}
        </section>
      )}
      {notice && <p role="status">{notice}</p>}
      <DonationHistory api={api} refreshKey={quote?.status} />
    </section>
  );
}

export function DonationHistory({ api, refreshKey }: { api: DonationApi; refreshKey?: Donation['status'] }) {
  const [open, setOpen] = useState(false);
  const [history, setHistory] = useState<Donation[]>();
  const [receipt, setReceipt] = useState<DonationReceipt>();
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setError('');
    void api.history().then(
      (data) => { if (active) setHistory(data); },
      (failure: Error) => { if (active) setError(failure.message); },
    );
    return () => { active = false; };
  }, [api, open, refresh, refreshKey]);

  async function showReceipt(reference: string) {
    setError('');
    setReceipt(undefined);
    try {
      setReceipt(await api.receipt(reference));
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  return (
    <details className="donation-history" onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary>Donation History</summary>
      <button type="button" onClick={() => setRefresh((count) => count + 1)}>Refresh</button>
      {error && <p role="status">{error}</p>}
      {history?.length === 0 && <p>No donations yet.</p>}
      {history?.map((donation) => (
        <article key={donation.donationId}>
          <strong>{money(donation.amountPesewas)}</strong> &middot; {donation.reference} &middot; <time dateTime={donation.date}>{new Date(donation.date).toLocaleDateString()}</time>
          <p>{statusLabels[donation.status]}</p>
          {donation.receiptNumber && <button type="button" onClick={() => void showReceipt(donation.reference)}>View acknowledgement receipt</button>}
          {donation.rejectionReason && <p>{donation.rejectionReason}</p>}
        </article>
      ))}
      {receipt && (
        <article aria-label="Donation acknowledgement receipt">
          <strong>{receipt.receiptNumber}</strong>
          <p>{receipt.issuer} acknowledges receiving {money(receipt.amountPesewas)} from {receipt.donorName}.</p>
          <p>{receipt.reference} &middot; {new Date(receipt.issuedAt).toLocaleDateString()}</p>
        </article>
      )}
    </details>
  );
}
