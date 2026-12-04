import { useState } from 'react';
import { DonationCheckout } from '../../renderer/DonationCheckout';
import { schoolDonationApi } from '../../renderer/api';
import { Check, Heart } from 'lucide-react';
import './school-subscription.css';

const plans = [
  {
    name: 'Starter' as const,
    monthlyPrice: 100,
    description: 'For one school location',
    features: [
      'Student admissions & records',
      'School fees & payments',
      'Printable payment receipts',
      'Student attendance',
    ],
  },
  {
    name: 'Pro' as const,
    monthlyPrice: 350,
    description: 'Everything in Starter, plus',
    features: [
      'Examinations & results',
      'Timetable management',
      'Staff user management',
      'Roles & permissions',
    ],
  },
  {
    name: 'Business' as const,
    monthlyPrice: 750,
    description: 'Everything in Pro, plus',
    features: [
      'Multiple school branches',
      'Branch-level access',
      'Reports across branches',
      'School inventory',
    ],
  },
];

export type SchoolPlan = (typeof plans)[number]['name'];

export function SchoolSubscriptionPage({ onChoose }: { onChoose: (plan: SchoolPlan) => void }) {
  const [donating, setDonating] = useState(false);
  if (donating) return <DonationCheckout api={schoolDonationApi} onBack={() => setDonating(false)} />;
  return (
    <section className="school-subscription" aria-labelledby="subscription-title">
      <header>
        <h1 id="subscription-title">Subscription</h1>
        <p>Compare plans for your school after the free trial.</p>
      </header>
      <div className="school-subscription-trial">
        <strong>6-month free trial</strong>
        <span>Choose a paid plan when your trial ends.</span>
      </div>
      <h2>Compare plans</h2>
      <div className="school-subscription-plans">
        {plans.map(({ name, monthlyPrice, description, features }) => (
          <article key={name} className={name === 'Business' ? 'business-plan' : undefined}>
            <h3>{name}</h3>
            <p className="school-subscription-price">GH₵{monthlyPrice} / month</p>
            <p>{description}</p>
            <ul>
              {features.map((feature) => (
                <li key={feature}>
                  <Check size={20} strokeWidth={3} aria-hidden="true" />
                  <span>{feature}</span>
                </li>
              ))}
            </ul>
            <button className="school-billing-button" onClick={() => onChoose(name)}>Choose Plan</button>
          </article>
        ))}
      </div>
      <aside className="school-donation-support" aria-labelledby="support-title">
        <Heart size={22} aria-hidden="true" />
        <div>
          <h3 id="support-title">Support Yenkasa Development</h3>
          <p>Help us continue improving Yenkasa Business Suite, developing new features and providing reliable software for businesses and schools.</p>
        </div>
        <button type="button" onClick={() => setDonating(true)}>Donate / Support Development</button>
      </aside>
    </section>
  );
}
