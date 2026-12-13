import { useCallback, useEffect, useState } from 'react';
import { Check, Copy, Crown, Loader2, Plus, Search, Shield, X } from 'lucide-react';

type ActivationCode = {
  id: string;
  activation_reference: string;
  payment_amount: number;
  payment_reference: string;
  intended_farmer_name: string | null;
  intended_farmer_phone: string | null;
  administrator_notes: string | null;
  status: 'unused' | 'redeemed' | 'revoked';
  created_at: string;
  redeemed_at: string | null;
  redeemed_user: { id: string; full_name: string; phone: string | null } | null;
};

type DashboardData = {
  statistics: {
    premiumAccounts: number;
    freeAccounts: number;
    totalCodes: number;
    unusedCodes: number;
    redeemedCodes: number;
    revokedCodes: number;
  };
  codes: ActivationCode[];
  paymentInstructions: string;
  truncated: boolean;
};

const emptyStats = { premiumAccounts: 0, freeAccounts: 0, totalCodes: 0, unusedCodes: 0, redeemedCodes: 0, revokedCodes: 0 };

export default function PremiumActivationManager() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [statusFilter, setStatusFilter] = useState('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [message, setMessage] = useState('');
  const [generatedCode, setGeneratedCode] = useState('');
  const [copied, setCopied] = useState(false);
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const [form, setForm] = useState({ farmer_name: '', farmer_phone: '', payment_amount: '25000', payment_reference: '', administrator_notes: '' });

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'all') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const response = await fetch(`/api/admin/premium-codes?${params.toString()}`);
      const result = (await response.json()) as DashboardData & { error?: string };
      if (!response.ok) throw new Error(result.error || 'Activation records could not be loaded.');
      setData(result);
      setPaymentInstructions(result.paymentInstructions);
      setMessage('');
    } catch (error) {
      console.error('[premium-admin-ui] Could not load activation records:', error);
      setMessage(error instanceof Error ? error.message : 'Activation records could not be loaded.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search]);

  useEffect(() => { void loadData(); }, [loadData]);

  const submitGeneration = async (event: React.FormEvent) => {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setMessage('');
    setGeneratedCode('');
    try {
      const response = await fetch('/api/admin/premium-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'generate', ...form, payment_amount: Number(form.payment_amount) }),
      });
      const result = (await response.json()) as { code?: string; error?: string };
      if (!response.ok || !result.code) throw new Error(result.error || 'Activation code could not be generated.');
      setGeneratedCode(result.code);
      setForm({ farmer_name: '', farmer_phone: '', payment_amount: '25000', payment_reference: '', administrator_notes: '' });
      await loadData();
    } catch (error) {
      console.error('[premium-admin-ui] Code generation failed:', error);
      setMessage(error instanceof Error ? error.message : 'Activation code could not be generated.');
    } finally {
      setSaving(false);
    }
  };

  const revokeCode = async (code: ActivationCode) => {
    if (!window.confirm(`Revoke unused code ${code.activation_reference}? This cannot be undone.`)) return;
    setSaving(true);
    try {
      const response = await fetch('/api/admin/premium-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'revoke', code_id: code.id }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Activation code could not be revoked.');
      await loadData();
    } catch (error) {
      console.error('[premium-admin-ui] Code revocation failed:', error);
      setMessage(error instanceof Error ? error.message : 'Activation code could not be revoked.');
    } finally {
      setSaving(false);
    }
  };

  const savePaymentInstructions = async (event: React.FormEvent) => {
    event.preventDefault();
    setSaving(true);
    try {
      const response = await fetch('/api/admin/premium-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'update-payment-instructions', payment_instructions: paymentInstructions }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Payment instructions could not be saved.');
      setMessage('Payment instructions saved.');
    } catch (error) {
      console.error('[premium-admin-ui] Payment instruction update failed:', error);
      setMessage(error instanceof Error ? error.message : 'Payment instructions could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(generatedCode);
      setCopied(true);
    } catch (error) {
      console.error('[premium-admin-ui] Could not copy activation code:', error);
      setMessage('Could not access the clipboard. Select and copy the code manually.');
    }
  };

  const stats = data?.statistics || emptyStats;
  const cards = [
    ['Premium accounts', stats.premiumAccounts, Crown],
    ['Free accounts', stats.freeAccounts, Shield],
    ['Generated codes', stats.totalCodes, Plus],
    ['Unused codes', stats.unusedCodes, Check],
    ['Redeemed codes', stats.redeemedCodes, Check],
    ['Revoked codes', stats.revokedCodes, X],
  ] as const;

  return (
    <section className="space-y-5">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div><h2 className="text-xl font-semibold text-gray-900">Premium Accounts Activation</h2><p className="text-sm text-gray-500">Confirm manual payments, create one-time codes, and track redemptions.</p></div>
        <button type="button" className="btn-primary" onClick={() => { setFormOpen((open) => !open); setGeneratedCode(''); }}>
          {formOpen ? <X className="h-4 w-4" /> : <Plus className="h-4 w-4" />} GENERATE PREMIUM CODE
        </button>
      </header>

      {message && <p role="status" className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{message}</p>}

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {cards.map(([label, value, Icon]) => <article key={label} className="card flex items-center justify-between p-4"><div><p className="text-xs text-gray-500">{label}</p><p className="mt-1 text-2xl font-bold text-gray-900">{value}</p></div><Icon className="h-6 w-6 text-primary-600" /></article>)}
      </div>

      {formOpen && (
        <form onSubmit={submitGeneration} className="card space-y-4 p-5">
          <h3 className="font-semibold text-gray-900">Generate code after payment confirmation</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">Farmer name (optional)<input className="input mt-1 w-full" value={form.farmer_name} onChange={(event) => setForm({ ...form, farmer_name: event.target.value })} /></label>
            <label className="text-sm">Farmer phone (optional)<input className="input mt-1 w-full" value={form.farmer_phone} onChange={(event) => setForm({ ...form, farmer_phone: event.target.value })} /></label>
            <label className="text-sm">Payment amount (MK)<input className="input mt-1 w-full" type="number" min="25000" step="1" required value={form.payment_amount} onChange={(event) => setForm({ ...form, payment_amount: event.target.value })} /></label>
            <label className="text-sm">Payment reference / receipt number<input className="input mt-1 w-full" required value={form.payment_reference} onChange={(event) => setForm({ ...form, payment_reference: event.target.value })} /></label>
          </div>
          <label className="block text-sm">Administrator notes (optional)<textarea className="input mt-1 w-full" rows={2} value={form.administrator_notes} onChange={(event) => setForm({ ...form, administrator_notes: event.target.value })} /></label>
          <button className="btn-primary" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Crown className="h-4 w-4" />} Confirm and generate</button>
          {generatedCode && <div className="flex flex-col gap-3 rounded-xl border border-green-200 bg-green-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div><p className="text-sm font-semibold text-green-900">New activation code — share with the farmer</p><p className="font-mono text-2xl tracking-[0.3em] text-green-800">{generatedCode}</p></div>
            <button type="button" className="btn-secondary" onClick={copyCode}><Copy className="h-4 w-4" />{copied ? 'Copied' : 'Copy code'}</button>
          </div>}
        </form>
      )}

      <form onSubmit={savePaymentInstructions} className="card space-y-3 p-5">
        <h3 className="font-semibold text-gray-900">Payment instructions shown to farmers</h3>
        <textarea className="input w-full" rows={3} maxLength={5000} value={paymentInstructions} onChange={(event) => setPaymentInstructions(event.target.value)} placeholder="Enter confirmed payment instructions. Do not promise automatic payment verification." />
        <button className="btn-secondary" disabled={saving}>{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Save instructions</button>
      </form>

      <div className="card space-y-4 p-4">
        <div className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1"><Search className="absolute left-3 top-3 h-4 w-4 text-gray-400" /><input className="input w-full pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search farmer, reference or activation ID" /></label>
          <select className="input sm:w-48" value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)} aria-label="Filter activation code status">
            <option value="all">All statuses</option><option value="unused">Unused</option><option value="redeemed">Redeemed</option><option value="revoked">Revoked</option>
          </select>
        </div>
        {data?.truncated && <p className="text-sm text-amber-800">Showing the most recent 500 matching records.</p>}
        <div className="overflow-x-auto">
          <table className="min-w-[900px] w-full text-left text-sm">
            <thead className="border-b text-xs uppercase text-gray-500"><tr><th className="p-2">Activation reference</th><th className="p-2">Farmer</th><th className="p-2">Payment</th><th className="p-2">Status</th><th className="p-2">Created</th><th className="p-2">Redeemed by / date</th><th className="p-2">Action</th></tr></thead>
            <tbody>
              {data?.codes.map((code) => <tr key={code.id} className="border-b last:border-0">
                <td className="p-2"><details><summary className="cursor-pointer font-medium text-primary-700">{code.activation_reference}</summary><p className="mt-2 text-xs text-gray-600">Payment ref: {code.payment_reference}<br />Phone: {code.intended_farmer_phone || '—'}<br />Notes: {code.administrator_notes || '—'}</p></details></td>
                <td className="p-2">{code.intended_farmer_name || 'Any eligible farmer'}</td>
                <td className="p-2">MK {code.payment_amount.toLocaleString()}<br /><span className="text-xs text-gray-500">{code.payment_reference}</span></td>
                <td className="p-2"><span className="rounded-full bg-gray-100 px-2 py-1 text-xs capitalize">{code.status}</span></td>
                <td className="p-2">{new Date(code.created_at).toLocaleString()}</td>
                <td className="p-2">{code.redeemed_user ? <>{code.redeemed_user.full_name}<br /><span className="text-xs text-gray-500">{code.redeemed_user.phone || code.redeemed_user.id} · {code.redeemed_at ? new Date(code.redeemed_at).toLocaleString() : ''}</span></> : '—'}</td>
                <td className="p-2">{code.status === 'unused' && <button className="btn-danger text-xs" disabled={saving} onClick={() => void revokeCode(code)}>Revoke</button>}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
        {!loading && !data?.codes.length && <p className="p-6 text-center text-sm text-gray-500">No activation records found.</p>}
        {loading && <div className="flex justify-center p-5"><Loader2 className="h-6 w-6 animate-spin text-primary-600" /></div>}
      </div>
    </section>
  );
}
