import React, { useState } from 'react';
import { useApp } from '../../contexts/AppContext';
import logoAsset from '@/assets/tchuki-farms-logo.png';
import { Eye, EyeOff, Phone, Lock, User, MapPin, Leaf, ArrowRight, Check, Crown } from 'lucide-react';

const LOGO_URL = logoAsset;

interface RegisterProps {
  onSwitchToLogin: () => void;
}

const DISTRICTS = [
  'Balaka', 'Blantyre', 'Chikwawa', 'Chiradzulu', 'Chitipa', 'Dedza',
  'Dowa', 'Karonga', 'Kasungu', 'Likoma', 'Lilongwe', 'Machinga',
  'Mangochi', 'Mchinji', 'Mulanje', 'Mwanza', 'Mzimba', 'Neno',
  'Nkhata Bay', 'Nkhotakota', 'Nsanje', 'Ntchisi', 'Phalombe',
  'Rumphi', 'Salima', 'Thyolo', 'Zomba'
];

export default function Register({ onSwitchToLogin }: RegisterProps) {
  const { t } = useApp();
  const [step, setStep] = useState(1);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedPlan, setSelectedPlan] = useState<'free' | 'lifetime_premium'>('free');
  const [activationCode, setActivationCode] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const [showPaymentInstructions, setShowPaymentInstructions] = useState(false);
  const [premiumActivated, setPremiumActivated] = useState(false);
  const [premiumActivationError, setPremiumActivationError] = useState('');

  React.useEffect(() => {
    fetch('/api/subscription')
      .then(async (response) => {
        if (!response.ok) throw new Error('Subscription information is unavailable.');
        return (await response.json()) as { paymentInstructions?: string };
      })
      .then((result) => setPaymentInstructions(result.paymentInstructions || ''))
      .catch((fetchError: unknown) => {
        console.error('[register] Could not load payment instructions:', fetchError);
      });
  }, []);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    if (password !== confirmPassword) {
      setError(t('Passwords do not match', 'Pasiwedi sizifanana'));
      setLoading(false);
      return;
    }

    try {
      const response = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'register',
          full_name: fullName,
          phone,
          district,
          password,
          plan: selectedPlan,
          ...(selectedPlan === 'lifetime_premium' ? { activation_code: activationCode } : {}),
        }),
      });
      const result = (await response.json()) as { error?: string; premiumActivated?: boolean; activationMessage?: string };
      if (!response.ok) {
        if (result.error === 'phone_registered') {
          setError(t('Phone number already registered', 'Nambala iyi yachita kulembedwa kale'));
          return;
        }
        throw new Error(result.error || 'Registration failed. Please try again.');
      }
      setPremiumActivated(result.premiumActivated === true);
      if (selectedPlan === 'lifetime_premium' && !result.premiumActivated) {
        setPremiumActivationError(
          result.activationMessage === 'activation_unavailable'
            ? t('Premium verification is temporarily unavailable. Your account was registered on the Free plan.', 'Kutsimikizira Premium sikukupezeka pano. Akaunti yanu yalembetsedwa pa Free.')
            : t('That code could not be verified. Your account was registered on the Free plan; you can activate Premium later.', 'Khodi sinatsimikizidwe. Akaunti yanu yalembetsedwa pa Free; mutha kuyambitsa Premium pambuyo pake.'),
        );
      }
      setStep(2);
    } catch (registrationError) {
      console.error('[register] Registration failed:', registrationError);
      setError(registrationError instanceof Error ? registrationError.message : t('An error occurred. Please try again.', 'Kulibe kwenikapo. Yesaninso.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-primary-50 via-white to-accent-50 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="card p-8">
          <div className="text-center mb-8">
<div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-white border border-gray-100 overflow-hidden mb-4">
          <img
            src={LOGO_URL}
            alt="Tchuki Farms logo"
            className="w-full h-full object-cover"
          />
        </div>
            <h1 className="text-2xl font-bold text-gray-900">{t('Farmer Registration', 'Kulembedwa ka Mlimi')}</h1>
            <p className="text-gray-500 mt-1">{t('Join Tchuki Farms today', 'Lowani ku Tchuki Farms lero')}</p>
          </div>

          {step === 1 && (
            <form onSubmit={handleRegister}>
              {error && (
                <div className="bg-error-50 border border-error-200 text-error-700 px-4 py-3 rounded-lg text-sm mb-5">
                  {error}
                </div>
              )}

              <div className="space-y-5">
                <section aria-labelledby="registration-plan-heading">
                  <h2 id="registration-plan-heading" className="mb-3 font-semibold text-gray-900">
                    {t('Choose your farmer plan', 'Sankhani dongosolo lanu')}
                  </h2>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setSelectedPlan('free')}
                      aria-pressed={selectedPlan === 'free'}
                      className={`rounded-xl border p-4 text-left ${selectedPlan === 'free' ? 'border-primary-600 bg-primary-50 ring-2 ring-primary-100' : 'border-gray-200 hover:border-primary-300'}`}
                    >
                      <span className="block font-bold text-gray-900">FREE FARMER</span>
                      <span className="text-xl font-bold text-primary-700">MK0</span>
                      <span className="mt-2 block text-xs text-gray-600">Dashboard, basic weather and farming tips, basic market prices, selected lessons, community, 5 AI questions and 2 diagnoses each month.</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSelectedPlan('lifetime_premium')}
                      aria-pressed={selectedPlan === 'lifetime_premium'}
                      className={`rounded-xl border p-4 text-left ${selectedPlan === 'lifetime_premium' ? 'border-amber-500 bg-amber-50 ring-2 ring-amber-100' : 'border-gray-200 hover:border-amber-300'}`}
                    >
                      <span className="flex items-center gap-1 font-bold text-gray-900"><Crown className="h-4 w-4 text-amber-500" /> PREMIUM LIFETIME</span>
                      <span className="text-xl font-bold text-amber-700">MK25,000</span>
                      <span className="mt-2 block text-xs text-gray-600">Full 7-day forecast, all lessons and market prices, 100 AI questions and 30 diagnoses monthly, advanced crop advice, personalized recommendations, full community access, priority support, future standard Premium updates and lifetime access.</span>
                    </button>
                  </div>
                </section>

                {selectedPlan === 'lifetime_premium' && (
                  <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4">
                    <p className="text-sm text-amber-900">Premium is a one-time MK25,000 payment. Activation requires a valid 8-digit administrator-generated code.</p>
                    <button
                      type="button"
                      onClick={() => setShowPaymentInstructions((shown) => !shown)}
                      className="btn-secondary w-full"
                    >
                      {showPaymentInstructions ? t('Hide payment instructions', 'Bisani malangizo olipira') : t('Purchase Premium / View payment instructions', 'Gulani Premium / Onani malangizo')}
                    </button>
                    {showPaymentInstructions && (
                      <div className="rounded-lg bg-white p-3 text-sm text-gray-700">
                        {paymentInstructions || t('Contact the administrator for confirmed payment instructions.', 'Lumikizanani ndi woyang’anira kuti mupeze malangizo olipira.')}
                      </div>
                    )}
                    <label className="block">
                      <span className="label">8-digit activation code</span>
                      <input
                        type="text"
                        inputMode="numeric"
                        autoComplete="one-time-code"
                        maxLength={8}
                        pattern="[0-9]{8}"
                        value={activationCode}
                        onChange={(event) => setActivationCode(event.target.value.replace(/\D/g, '').slice(0, 8))}
                        className="input w-full"
                        placeholder="00000000"
                        required={selectedPlan === 'lifetime_premium'}
                      />
                    </label>
                  </div>
                )}

                <div>
                  <label className="label">{t('Full Name', 'Dzina Lonse')}</label>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      className="input pl-10"
                      placeholder={t('Enter your full name', 'Lowani dzina lanu lonse')}
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="label">{t('Phone Number', 'Nambala ya Foni')}</label>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="input pl-10"
                      placeholder="+265..."
                      required
                    />
                  </div>
                </div>

                <div>
                  <label className="label">{t('District', 'Dera')}</label>
                  <div className="relative">
                    <MapPin className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <select
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="input pl-10"
                      required
                    >
                      <option value="">{t('Select your district', 'Sankhani dera lanu')}</option>
                      {DISTRICTS.map((d) => (
                        <option key={d} value={d}>{d}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div>
                  <label className="label">{t('Password', 'Pasiwedi')}</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="input pl-10 pr-10"
                      placeholder={t('Create password', 'Pangani pasiwedi')}
                      required
                      minLength={6}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                    >
                      {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                    </button>
                  </div>
                </div>

                <div>
                  <label className="label">{t('Confirm Password', 'Tsimikizani Pasiwedi')}</label>
                  <div className="relative">
                    <Lock className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
                    <input
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="input pl-10"
                      placeholder={t('Confirm password', 'Tsimikizani pasiwedi')}
                      required
                    />
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={loading || !fullName || !phone || !district || !password || password !== confirmPassword || (selectedPlan === 'lifetime_premium' && activationCode.length !== 8)}
                  className="btn-primary w-full"
                >
                  {loading ? (
                    <span className="animate-spin w-5 h-5 border-2 border-white border-t-transparent rounded-full" />
                  ) : (
                    <>
                      {t('Register', 'Lembani')}
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {step === 2 && (
            <div className="text-center py-8">
              <div className="inline-flex items-center justify-center w-20 h-20 rounded-full bg-primary-100 mb-4">
                <Check className="w-10 h-10 text-primary-600" />
              </div>
              <h2 className="text-xl font-bold text-gray-900 mb-2">
                {t('Registration Successful!', 'Kulembedwa Kwapambana!')}
              </h2>
              {premiumActivated && <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-amber-100 px-3 py-1 text-sm font-semibold text-amber-800"><Crown className="h-4 w-4" /> Lifetime Premium</p>}
              {premiumActivationError && <p role="status" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{premiumActivationError}</p>}
              <p className="text-gray-600 mb-6">
                {t('Your account is pending approval. Once approved, you can sign in with your phone number and password.', 'Akaunti yanu ikudikira kuti atsimikizire. Ataimize, mungalowe ndi nambala ya foni ndi pasiwedi yanu.')}
              </p>
              <button onClick={onSwitchToLogin} className="btn-primary">
                {t('Back to Login', 'Bwelani Ku Login')}
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {step === 1 && (
            <div className="mt-6 pt-6 border-t border-gray-100 text-center">
              <p className="text-sm text-gray-600">
                {t('Already have an account?', 'Muli ndi akaunti?')}{' '}
                <button
                  onClick={onSwitchToLogin}
                  className="text-primary-600 hover:text-primary-700 font-medium"
                >
                  {t('Sign In', 'Lowani')}
                </button>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

