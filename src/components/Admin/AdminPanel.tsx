import React, { useEffect, useMemo, useState } from 'react';
import { useApp } from '../../contexts/AppContext';
import { supabase } from '../../lib/supabase';
import { uploadLessonMedia } from '../../lib/lesson-media';
import PremiumActivationManager from './PremiumActivationManager';
import {
  AlertTriangle, BookOpen, Check, ChevronRight, Edit3, Megaphone, Plus,
  Save, Search, Send, Shield, ShoppingBag, Trash2, Users, X, MessageSquare, Crown,
} from 'lucide-react';
import { CommunityPost, Lesson, MarketplaceListing, MarketPrice, User as UserType } from '../../types';

const LESSON_CATEGORIES = ['Crop Production', 'Livestock', 'Irrigation', 'Agribusiness', 'Climate Smart Agriculture', 'Farm Technology'];

type Section = 'overview' | 'farmers' | 'marketplace' | 'lessons' | 'community' | 'announcements' | 'premium';
type Editor = { type: 'marketplace' | 'lesson'; id?: string } | null;

export default function AdminPanel() {
  const { user, t } = useApp();
  const [section, setSection] = useState<Section>('overview');
  const [loading, setLoading] = useState(true);
  const [pendingFarmers, setPendingFarmers] = useState<UserType[]>([]);
  const [allFarmers, setAllFarmers] = useState<UserType[]>([]);
  const [farmersError, setFarmersError] = useState('');
  const [marketPrices, setMarketPrices] = useState<MarketPrice[]>([]);
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [listingsError, setListingsError] = useState('');
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [search, setSearch] = useState('');
  const [editor, setEditor] = useState<Editor>(null);
  const [saving, setSaving] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [editorError, setEditorError] = useState('');
  const [announcement, setAnnouncement] = useState({ title: '', message: '' });

  const emptyMarket = { crop_name: '', market_name: '', buying_price: '', selling_price: '', unit: '50 kg bag' };
  const emptyLesson = { title: '', category: LESSON_CATEGORIES[0], content: '', image_url: '', video_url: '', is_free: true };
  const [marketForm, setMarketForm] = useState(emptyMarket);
  const [lessonForm, setLessonForm] = useState(emptyLesson);

  const fetchData = async () => {
    setLoading(true);
    setFarmersError('');
    try {
      const [farmerResponse, marketsResponse, listingData, lessonResponse, postData] = await Promise.all([
        fetch('/api/admin/farmers'),
        fetch('/api/market-prices'),
        supabase.from('marketplace_listings').select('*').order('created_at', { ascending: false }),
        fetch('/api/lessons'),
        supabase.from('community_posts').select('*, user:users(id,full_name)').order('created_at', { ascending: false }),
      ]);
      const [farmerResult, marketResult, lessonResult] = await Promise.all([
        farmerResponse.json() as Promise<{ farmers?: UserType[]; error?: string }>,
        marketsResponse.json() as Promise<{ prices?: MarketPrice[]; error?: string }>,
        lessonResponse.json() as Promise<{ lessons?: Lesson[]; error?: string }>,
      ]);
      if (!farmerResponse.ok || !farmerResult.farmers) {
        throw new Error(farmerResult.error || 'Farmer accounts could not be loaded.');
      }
      if (!marketsResponse.ok || !marketResult.prices) throw new Error(marketResult.error || 'Market prices could not be loaded.');
      if (!lessonResponse.ok || !lessonResult.lessons) throw new Error(lessonResult.error || 'Lessons could not be loaded.');
      setAllFarmers(farmerResult.farmers);
      setPendingFarmers(farmerResult.farmers.filter((farmer) => farmer.status === 'pending'));
      setMarketPrices(marketResult.prices);
      setListings((listingData.data || []) as MarketplaceListing[]);
      setListingsError(listingData.error?.message || '');
      setLessons(lessonResult.lessons);
      setPosts((postData.data || []) as CommunityPost[]);
    } catch (error) {
      console.error('[admin-panel] Failed to load management data:', error);
      setFarmersError(error instanceof Error ? error.message : 'Farmer accounts could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { fetchData(); }, []);

  const stats = useMemo(() => ({
    pending: pendingFarmers.length,
    farmers: allFarmers.length,
    markets: listings.length,
    lessons: lessons.length,
    posts: posts.length,
  }), [pendingFarmers, allFarmers, listings, lessons, posts]);

  const notify = (message: string) => window.alert(message);

  const updateFarmer = async (id: string, status: 'approved' | 'rejected' | 'suspended') => {
    try {
      const response = await fetch('/api/admin/farmers', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, status }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Farmer account could not be updated.');
      await fetchData();
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Farmer account could not be updated.');
    }
  };

  const deleteRecord = async (table: string, id: string) => {
    if (!window.confirm(t('Delete this item permanently?', 'Muchotse chinthu ichi kwamuyaya?'))) return;
    if (table === 'users' || table === 'market_prices' || table === 'lessons') {
      try {
        const endpoint = table === 'users' ? '/api/admin/farmers' : table === 'market_prices' ? '/api/admin/market-prices' : '/api/lessons';
        const response = await fetch(endpoint, {
          method: 'DELETE',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id }),
        });
        const result = (await response.json()) as { error?: string };
        if (!response.ok) throw new Error(result.error || 'The selected item could not be deleted.');
        await fetchData();
      } catch (error) {
        notify(error instanceof Error ? error.message : 'The selected item could not be deleted.');
      }
      return;
    }
    const { error } = await supabase.from(table).delete().eq('id', id);
    if (error) notify(error.message); else fetchData();
  };

  const openEditor = (type: 'marketplace' | 'lesson', id?: string) => {
    setEditor({ type, id });
    setImageFile(null);
    setVideoFile(null);
    setEditorError('');
    if (type === 'marketplace') {
      const row = marketPrices.find((item) => item.id === id);
      setMarketForm(row ? { crop_name: row.crop_name, market_name: row.market_name, buying_price: String(row.buying_price ?? ''), selling_price: String(row.selling_price ?? ''), unit: row.unit } : emptyMarket);
    } else {
      const row = lessons.find((item) => item.id === id);
      setLessonForm(row ? { title: row.title, category: row.category, content: row.content || '', image_url: row.image_url || '', video_url: row.video_url || '', is_free: row.is_free } : emptyLesson);
    }
  };

  const saveEditor = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!editor || saving) return;
    setSaving(true);
    setEditorError('');
    try {
      let payload;
      if (editor.type === 'marketplace') {
        payload = { crop_name: marketForm.crop_name, market_name: marketForm.market_name, buying_price: Number(marketForm.buying_price), selling_price: Number(marketForm.selling_price), unit: marketForm.unit, updated_at: new Date().toISOString() };
      } else {
        if (!user) throw new Error('Please sign in before saving a lesson.');
        const image_url = imageFile ? await uploadLessonMedia(imageFile, user.id, 'image') : lessonForm.image_url || null;
        const video_url = videoFile ? await uploadLessonMedia(videoFile, user.id, 'video') : lessonForm.video_url || null;
        payload = { title: lessonForm.title, category: lessonForm.category, content: lessonForm.content, image_url, video_url, is_free: lessonForm.is_free };
      }
      const endpoint = editor.type === 'marketplace' ? '/api/admin/market-prices' : '/api/lessons';
      const response = await fetch(endpoint, {
        method: editor.id ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editor.id ? { ...payload, id: editor.id } : payload),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Could not save. Please try again.');
      setEditor(null);
      fetchData();
    } catch (error) {
      setEditorError(error instanceof Error ? error.message : 'Could not save. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const sendAnnouncement = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!user) return;

    const { error: announcementError } = await supabase
      .from('admin_announcements')
      .insert({ ...announcement, created_by: user.id });
    if (announcementError) {
      notify(announcementError.message);
      return;
    }

    const recipients = allFarmers.map((farmer) => ({
      user_id: farmer.id,
      type: 'announcement',
      title: announcement.title,
      title_chichewa: null,
      message: announcement.message,
      message_chichewa: null,
      is_read: false,
    }));

    if (recipients.length > 0) {
      const { error: notificationError } = await supabase
        .from('notifications')
        .insert(recipients);
      if (notificationError) {
        notify(`Announcement saved, but notifications could not be delivered: ${notificationError.message}`);
        return;
      }
    }

    setAnnouncement({ title: '', message: '' });
    notify(t('Announcement sent to all farmers.', 'Uthenge watumizidwa kwa alimi onse.'));
  };

  if (user?.role !== 'admin') return <div className="p-8 text-center"><Shield className="mx-auto mb-3 h-12 w-12 text-gray-300" /><p className="text-gray-500">{t('Access denied', 'Mwayenera kutalikani')}</p></div>;

  const nav = [
    { id: 'overview' as Section, label: t('Overview', 'Chidule'), icon: Shield },
    { id: 'farmers' as Section, label: t('Farmers', 'Olima'), icon: Users },
    { id: 'marketplace' as Section, label: t('Marketplace', 'Msika'), icon: ShoppingBag },
    { id: 'lessons' as Section, label: t('Lessons', 'Maphunziro'), icon: BookOpen },
    { id: 'community' as Section, label: t('Community', 'Gulu'), icon: MessageSquare },
    { id: 'announcements' as Section, label: t('Announcements', 'Uthenga'), icon: Megaphone },
    { id: 'premium' as Section, label: t('Premium Accounts Activation', 'Kuyambitsa Akaunti za Premium'), icon: Crown },
  ];
  const filteredMarkets = marketPrices.filter((item) => `${item.crop_name} ${item.market_name}`.toLowerCase().includes(search.toLowerCase()));
  const filteredListings = listings.filter((item) => `${item.title} ${item.category} ${item.location || ''}`.toLowerCase().includes(search.toLowerCase()));
  const filteredLessons = lessons.filter((item) => item.title.toLowerCase().includes(search.toLowerCase()));
  const overviewCards = [
    { label: 'Pending approvals', value: stats.pending, Icon: AlertTriangle, color: 'text-amber-600' },
    { label: 'Farmers', value: stats.farmers, Icon: Users, color: 'text-green-600' },
    { label: 'Marketplace items', value: stats.markets, Icon: ShoppingBag, color: 'text-blue-600' },
    { label: 'Lessons', value: stats.lessons, Icon: BookOpen, color: 'text-purple-600' },
    { label: 'Community posts', value: stats.posts, Icon: MessageSquare, color: 'text-pink-600' },
  ];

  return <div className="p-4 md:p-6 space-y-6">
    <header className="flex flex-col gap-1"><div className="flex items-center gap-3"><div className="rounded-xl bg-earth-100 p-3"><Shield className="h-6 w-6 text-earth-600" /></div><div><h1 className="text-2xl font-bold text-gray-900">{t('Admin Panel', 'Malo a Admin')}</h1><p className="text-gray-500">{t('Manage every feature from one place', 'Yendetsani mbali zonse pamalo amodzi')}</p></div></div></header>
    <nav className="flex gap-2 overflow-x-auto border-b border-gray-200 pb-3">{nav.map((item) => <button key={item.id} onClick={() => { setSection(item.id); setSearch(''); }} className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium ${section === item.id ? 'bg-primary-600 text-white' : 'bg-white text-gray-600 hover:bg-gray-100'}`}><item.icon className="h-4 w-4" />{item.label}</button>)}</nav>

    {section === 'overview' && <><div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">{overviewCards.map(({ label, value, Icon, color }) => <div className="card p-4" key={label}><div className="flex items-center justify-between"><div><p className="text-sm text-gray-500">{label}</p><p className={`mt-1 text-2xl font-bold ${color}`}>{value}</p></div><Icon className={`h-6 w-6 ${color}`} /></div></div>)}</div><div className="card p-5"><h2 className="mb-4 font-semibold text-gray-900">{t('Quick management', 'Kuwongolera mwachangu')}</h2><div className="grid gap-3 sm:grid-cols-3"><button onClick={() => openEditor('marketplace')} className="btn-primary"><Plus className="h-4 w-4" />Add marketplace item</button><button onClick={() => openEditor('lesson')} className="btn-secondary"><Plus className="h-4 w-4" />Create lesson</button><button onClick={() => setSection('community')} className="btn-secondary"><MessageSquare className="h-4 w-4" />Moderate community</button></div></div></>}

    {section === 'farmers' && (
      <div className="space-y-4">
        <h2 className="font-semibold">{t('User and farmer management', 'Kuwongolera ogwiritsa ntchito')}</h2>
        {farmersError && <p role="alert" className="text-sm text-red-600">{farmersError}</p>}
        {allFarmers.map((farmer) => (
          <div
            className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between"
            key={farmer.id}
          >
            <div>
              <p className="font-medium">{farmer.full_name}</p>
              <p className="text-sm text-gray-500">
                {farmer.phone || farmer.email} · {farmer.district || '—'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="badge">{farmer.status}</span>
              {farmer.status === 'pending' && (
                <>
                  <button
                    onClick={() => updateFarmer(farmer.id, 'approved')}
                    className="btn-primary text-sm"
                  >
                    <Check className="h-4 w-4" />
                    Approve
                  </button>
                  <button
                    onClick={() => updateFarmer(farmer.id, 'rejected')}
                    className="btn-danger text-sm"
                  >
                    <X className="h-4 w-4" />
                    Reject
                  </button>
                </>
              )}

              {farmer.status === 'approved' && (
                <button
                  onClick={() => updateFarmer(farmer.id, 'suspended')}
                  className="btn-danger text-sm"
                >
                  Suspend
                </button>
              )}
              {farmer.status === 'suspended' && (
                <button
                  onClick={() => updateFarmer(farmer.id, 'approved')}
                  className="btn-primary text-sm"
                >
                  <Check className="h-4 w-4" />
                  {t('Resume account', 'Yambitsaninso akaunti')}
                </button>
              )}
              <button
                onClick={() => deleteRecord('users', farmer.id)}
                className="btn-danger text-sm"
                aria-label={`Delete account ${farmer.full_name}`}
              >
                <Trash2 className="h-4 w-4" />
                {t('Delete', 'Chotsani')}
              </button>
            </div>
          </div>
        ))}
        {!loading && allFarmers.length === 0 && (
          <div className="card p-8 text-center text-gray-500">
            {t('No farmer accounts found.', 'Palibe akaunti a alimi.')}
          </div>
        )}
      </div>
    )}

    {section === 'premium' && <PremiumActivationManager />}

    {(section === 'marketplace' || section === 'lessons') && <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="font-semibold">{section === 'marketplace' ? 'Marketplace management' : 'Lesson management'}</h2></div><button onClick={() => openEditor(section === 'marketplace' ? 'marketplace' : 'lesson')} className="btn-primary"><Plus className="h-4 w-4" />{section === 'marketplace' ? 'Add market price' : 'Add new'}</button></div>
      <div className="relative"><Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400" /><input className="input pl-9" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search content..." /></div>
      {section === 'marketplace' && <section className="space-y-3" aria-label="Produce listings">
        <h3 className="font-semibold">Produce listings ({listings.length})</h3>
        {listingsError && <p role="alert" className="text-sm text-red-600">Could not load listings: {listingsError}</p>}
        {filteredListings.map((item) => <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" key={item.id}>
          <div className="flex min-w-0 items-center gap-3">
            {item.image_url && <img src={item.image_url} alt="" className="h-16 w-16 shrink-0 rounded object-cover" />}
            <div className="min-w-0"><p className="font-semibold break-words">{item.title}</p><p className="text-sm text-gray-500">{item.category} · {item.location || 'No location'} · {item.price == null ? 'Price on request' : `MK ${item.price.toLocaleString()}`} · {item.is_active ? 'Active' : 'Inactive'}</p></div>
          </div>
          <button onClick={() => deleteRecord('marketplace_listings', item.id)} className="btn-danger shrink-0 text-sm" aria-label={`Delete listing ${item.title}`}><Trash2 className="h-4 w-4" />Delete</button>
        </div>)}
        {!loading && !listingsError && filteredListings.length === 0 && <div className="card p-8 text-center text-gray-500">No listings found.</div>}
      </section>}
      <section className="space-y-3" aria-label={section === 'marketplace' ? 'Market prices' : 'Lessons'}>
        {section === 'marketplace' && <h3 className="font-semibold">Market prices ({marketPrices.length})</h3>}
        {(section === 'marketplace' ? filteredMarkets : filteredLessons).map((item) => <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between" key={item.id}><div className="min-w-0">{section === 'marketplace' ? <><p className="font-semibold">{(item as MarketPrice).crop_name}</p><p className="text-sm text-gray-500">{(item as MarketPrice).market_name} · Buy {(item as MarketPrice).buying_price ?? '—'} · Sell {(item as MarketPrice).selling_price ?? '—'} per {(item as MarketPrice).unit}</p></> : <><p className="font-semibold">{(item as Lesson).title}</p><p className="text-sm text-gray-500">{(item as Lesson).category}</p></>}</div><div className="flex shrink-0 gap-2"><button onClick={() => openEditor(section === 'marketplace' ? 'marketplace' : 'lesson', item.id)} className="btn-secondary text-sm"><Edit3 className="h-4 w-4" />Edit</button><button onClick={() => deleteRecord(section === 'marketplace' ? 'market_prices' : 'lessons', item.id)} className="btn-danger text-sm"><Trash2 className="h-4 w-4" />Delete</button></div></div>)}
        {!loading && (section === 'marketplace' ? filteredMarkets : filteredLessons).length === 0 && <div className="card p-8 text-center text-gray-500">No content found.</div>}
      </section>
    </div>}

    {section === 'community' && <div className="space-y-4"><div><h2 className="font-semibold">Community moderation</h2><p className="text-sm text-gray-500">Review and remove posts that do not belong in the community.</p></div>{posts.map((post) => <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between" key={post.id}><div><p className="text-sm text-gray-500">{post.user?.full_name || 'Community member'} · {new Date(post.created_at).toLocaleDateString()}</p><p className="mt-1 text-gray-800">{post.content}</p><p className="mt-2 text-xs text-gray-400">{post.likes_count} likes</p></div><button onClick={() => deleteRecord('community_posts', post.id)} className="btn-danger shrink-0 text-sm"><Trash2 className="h-4 w-4" />Delete</button></div>)}{!posts.length && <div className="card p-8 text-center text-gray-500">No community posts found.</div>}</div>}

    {section === 'announcements' && <form onSubmit={sendAnnouncement} className="card max-w-2xl space-y-4 p-5"><h2 className="font-semibold">Send announcement to all farmers</h2><input className="input" required placeholder="Title" value={announcement.title} onChange={(event) => setAnnouncement({ ...announcement, title: event.target.value })} /><textarea className="input min-h-32" required placeholder="Message" value={announcement.message} onChange={(event) => setAnnouncement({ ...announcement, message: event.target.value })} /><button className="btn-primary w-full"><Send className="h-4 w-4" />Send announcement</button></form>}

    {editor && <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"><form onSubmit={saveEditor} className="card max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto p-6"><div className="flex items-center justify-between"><h2 className="text-lg font-semibold">{editor.id ? 'Edit' : 'Add'} {editor.type === 'marketplace' ? 'marketplace item' : 'lesson'}</h2><button type="button" onClick={() => setEditor(null)}><X className="h-5 w-5" /></button></div>{editor.type === 'marketplace' ? <><input className="input" required placeholder="Crop name" value={marketForm.crop_name} onChange={(event) => setMarketForm({ ...marketForm, crop_name: event.target.value })} /><input className="input" required placeholder="Market name" value={marketForm.market_name} onChange={(event) => setMarketForm({ ...marketForm, market_name: event.target.value })} /><div className="grid grid-cols-2 gap-3"><input className="input" type="number" required placeholder="Buying price" value={marketForm.buying_price} onChange={(event) => setMarketForm({ ...marketForm, buying_price: event.target.value })} /><input className="input" type="number" required placeholder="Selling price" value={marketForm.selling_price} onChange={(event) => setMarketForm({ ...marketForm, selling_price: event.target.value })} /></div><input className="input" required placeholder="Unit" value={marketForm.unit} onChange={(event) => setMarketForm({ ...marketForm, unit: event.target.value })} /></> : <><input className="input" required placeholder="Lesson title" value={lessonForm.title} onChange={(event) => setLessonForm({ ...lessonForm, title: event.target.value })} /><select className="input" value={lessonForm.category} onChange={(event) => setLessonForm({ ...lessonForm, category: event.target.value })}>{LESSON_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select><textarea className="input min-h-40" required placeholder="Lesson content" value={lessonForm.content} onChange={(event) => setLessonForm({ ...lessonForm, content: event.target.value })} />
              <div className="space-y-2">
                <label htmlFor="admin-lesson-image" className="text-sm font-medium text-gray-700">Lesson image (optional)</label>
                <input
                  className="input"
                  id="admin-lesson-image"
                  type="file"
                  accept="image/*"
                  onChange={(event) => setImageFile(event.target.files?.[0] ?? null)}
                />
                {imageFile && <p className="text-sm text-gray-600">Selected: {imageFile.name}</p>}
                {!imageFile && lessonForm.image_url && (
                  <div className="flex items-center gap-3">
                    <img src={lessonForm.image_url} alt="Lesson preview" className="h-16 w-24 rounded object-cover" />
                    <button type="button" className="text-sm text-red-600" onClick={() => setLessonForm({ ...lessonForm, image_url: '' })}>Remove image</button>
                  </div>
                )}
              </div>
              <div className="space-y-2">
                <label htmlFor="admin-lesson-video" className="text-sm font-medium text-gray-700">Lesson video (optional)</label>
                <input
                  className="input"
                  id="admin-lesson-video"
                  type="file"
                  accept="video/*"
                  onChange={(event) => setVideoFile(event.target.files?.[0] ?? null)}
                />
                {videoFile && <p className="text-sm text-gray-600">Selected: {videoFile.name}</p>}
                 {!videoFile && lessonForm.video_url && (
                  <div className="space-y-1">
                     <video src={lessonForm.video_url} controls playsInline className="w-full max-h-48 rounded" />
                    <button type="button" className="text-sm text-red-600" onClick={() => setLessonForm({ ...lessonForm, video_url: '' })}>Remove video</button>
                  </div>
                )}
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={lessonForm.is_free} onChange={(event) => setLessonForm({ ...lessonForm, is_free: event.target.checked })} />Available to Free farmers</label>
              </>}{editorError && <p role="alert" className="text-sm text-red-600">{editorError}</p>}<div className="flex gap-3"><button type="button" className="btn-secondary flex-1" onClick={() => setEditor(null)}>Cancel</button><button className="btn-primary flex-1" disabled={saving}><Save className="h-4 w-4" />{saving ? 'Saving...' : 'Save changes'}</button></div></form></div>}
  </div>;
}
