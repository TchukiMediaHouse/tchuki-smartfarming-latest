import { useEffect, useState } from 'react';
import { Check, Crown, Loader2, ShieldCheck } from 'lucide-react';
import { useApp } from '../../contexts/AppContext';
import type { User } from '../../types';

const premiumBenefits = [
  '100 AI Assistant questions every month',
  '30 AI Plant Doctor diagnoses every month',
  'Full 7-day weather forecast',
  'All available farming lessons and full market price information',
  'Advanced crop disease diagnosis and personalized farming recommendations',
  'Full community access and priority customer support',
  'Future standard Premium feature updates',
  'Lifetime membership with no recurring payments',
];

export default function SubscriptionCenter() {
  const { user, setUser, t } = useApp();
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [loading, setLoading] = useState(true);
  const [activating, setActivating] = useState(false);
  const [message, setMessage] = useState('');
  const isPremium = user?.subscription_plan === 'lifetime_premium';

  useEffect(() => {
    let active = true;
    fetch('/api/subscription')
      .then(async (response) => {
        const result = (await response.json()) as { paymentInstructions?: string; error?: string };
        if (!response.ok) throw new Error(result.error || 'Subscription information could not be loaded.');
        return result;
      })
      .then((result) => {
        if (active) setPaymentInstructions(result.paymentInstructions || '');
      })
      .catch((error: unknown) => {
        console.error('[subscription-center] Could not load payment instructions:', error);
        if (active) setMessage(error instanceof Error ? error.message : 'Subscription information could not be loaded.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  const activatePremium = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user || activating) return;
    setActivating(true);
    setMessage('');
    try {
      const response = await fetch('/api/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ activation_code: activationCode }),
      });
      const result = (await response.json()) as { user?: User; error?: string };
      if (!response.ok || !result.user) throw new Error(result.error || 'Premium activation failed.');
      setUser(result.user);
      setActivationCode('');
      setMessage('Congratulations! Your ChukFarm Premium Lifetime Membership has been activated successfully. Enjoy your Premium farming experience!');
    } catch (error) {
      console.error('[subscription-center] Activation failed:', error);
      setMessage(error instanceof Error ? error.message : 'Premium activation failed.');
    } finally {
      setActivating(false);
    }
  };

  return (
    <main className="mx-auto max-w-4xl space-y-6 p-4 md:p-6">
      <header>
        <h1 className="text-2xl font-bold text-gray-900">{t('Premium access', 'Mwayi wa Premium')}</h1>
        <p className="mt-1 text-gray-600">{t('Choose the farming tools that work for your farm.', 'Sankhani zida za ulimi zomwe zikuthandizani.')}</p>
      </header>

      {message && (
        <div role="status" className={`rounded-lg border p-4 text-sm ${isPremium ? 'border-green-200 bg-green-50 text-green-800' : 'border-primary-100 bg-primary-50 text-primary-800'}`}>
          {message}
        </div>
      )}

      {isPremium ? (
        <section className="rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-white p-6 shadow-sm">
          <div className="flex items-center gap-3">
            <span className="rounded-full bg-amber-100 p-3"><Crown className="h-7 w-7 text-amber-600" /></span>
            <div>
              <p className="text-sm font-semibold uppercase tracking-wide text-amber-700">Lifetime Premium Member</p>
              <h2 className="text-xl font-bold text-gray-900">{user?.full_name}</h2>
            </div>
          </div>
          <p className="mt-4 text-gray-700">Your lifetime membership is active. Monthly AI allowances renew automatically without affecting your membership.</p>
        </section>
      ) : (
        <section className="overflow-hidden rounded-2xl border border-amber-200 bg-white shadow-sm">
          <div className="bg-gradient-to-r from-green-800 to-primary-700 p-6 text-white">
            <div className="flex items-center gap-3"><Crown className="h-8 w-8 text-amber-300" /><div>
              <p className="text-sm font-medium text-green-100">CHUKFARM LIFETIME MEMBERSHIP</p>
              <h2 className="text-2xl font-bold">Premium Farmer</h2>
            </div></div>
            <p className="mt-4 text-3xl font-bold">MK25,000 <span className="text-base font-medium text-green-100">one-time payment</span></p>
          </div>
          <div className="space-y-5 p-6">
            <ul className="grid gap-3 sm:grid-cols-2">
              {premiumBenefits.map((benefit) => <li key={benefit} className="flex gap-2 text-sm text-gray-700"><Check className="h-4 w-4 shrink-0 text-green-600" />{benefit}</li>)}
            </ul>
            <div className="rounded-xl border border-gray-200 bg-gray-50 p-4">
              <h3 className="font-semibold text-gray-900">Payment instructions</h3>
              {loading ? <Loader2 className="mt-2 h-5 w-5 animate-spin text-primary-600" /> : (
                <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{paymentInstructions || 'Contact the administrator for confirmed payment instructions.'}</p>
              )}
              <p className="mt-3 flex items-start gap-2 text-xs text-gray-500"><ShieldCheck className="h-4 w-4 shrink-0" />Premium is granted only after server verification of a valid, unused administrator-generated activation code.</p>
            </div>
            <form onSubmit={activatePremium} className="space-y-3">
              <label className="block">
                <span className="label">8-digit activation code</span>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{8}"
                  maxLength={8}
                  required
                  value={activationCode}
                  onChange={(event) => setActivationCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
                  className="input w-full"
                  placeholder="00000000"
                />
              </label>
              <button className="btn-primary w-full" type="submit" disabled={activating || activationCode.length !== 8}>
                {activating ? <><Loader2 className="h-4 w-4 animate-spin" /> Verifying code…</> : <><Crown className="h-4 w-4" /> ACTIVATE PREMIUM</>}
              </button>
            </form>
          </div>
        </section>
      )}
    </main>
  );
}
