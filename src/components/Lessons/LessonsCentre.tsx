import React, { useState, useEffect } from 'react';
import { useApp } from '../../contexts/AppContext';
import { uploadLessonMedia } from '../../lib/lesson-media';
import {
  BookOpen, Video, FileText, ChevronRight, Search, Image as ImageIcon,
  Plus, X, Upload
} from 'lucide-react';
import { Lesson } from '../../types';

const CATEGORIES = [
  'Crop Production',
  'Livestock',
  'Irrigation',
  'Agribusiness',
  'Climate Smart Agriculture',
  'Farm Technology',
];

export default function LessonCentre() {
  const { user, t, language } = useApp();
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);
  const [selectedLesson, setSelectedLesson] = useState<Lesson | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [videoFile, setVideoFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [newLesson, setNewLesson] = useState({
    title: '',
    category: 'Crop Production',
    content: '',
    is_free: true,
  });

  useEffect(() => {
    fetchLessons();
  }, []);

  const fetchLessons = async () => {
    setLoading(true);
    try {
      const response = await fetch('/api/lessons');
      const result = (await response.json()) as { lessons?: Lesson[]; error?: string };
      if (!response.ok || !result.lessons) throw new Error(result.error || 'Lessons could not be loaded.');
      setLessons(result.lessons);
    } catch (error) {
      console.error('[lessons] Could not load lessons:', error);
      setError(error instanceof Error ? error.message : 'Lessons could not be loaded.');
    } finally {
      setLoading(false);
    }
  };

  const filteredLessons = lessons.filter(lesson => {
    const matchesCategory = !selectedCategory || lesson.category === selectedCategory;
    const matchesSearch = !search ||
      lesson.title.toLowerCase().includes(search.toLowerCase()) ||
      lesson.content?.toLowerCase().includes(search.toLowerCase());
    return matchesCategory && matchesSearch;
  });

  const handleAddLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLesson.title || !newLesson.content || !user) return;
    setSaving(true);
    setError('');
    try {
      const image_url = imageFile ? await uploadLessonMedia(imageFile, user.id, 'image') : null;
      const video_url = videoFile ? await uploadLessonMedia(videoFile, user.id, 'video') : null;
      const response = await fetch('/api/lessons', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: newLesson.title,
          category: newLesson.category,
          content: newLesson.content,
          image_url,
          video_url,
          is_free: newLesson.is_free,
        }),
      });
      const result = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(result.error || 'Lesson could not be saved.');
      setNewLesson({ title: '', category: 'Crop Production', content: '', is_free: true });
      setImageFile(null);
      setVideoFile(null);
      setShowAddModal(false);
      await fetchLessons();
    } catch (err) {
      setError(err instanceof Error ? err.message : t('Could not save lesson.', 'Phunziro lalephera kusungidwa.'));
    } finally {
      setSaving(false);
    }
  };

  const getCategoryIcon = (category: string) => {
    switch (category) {
      case 'Crop Production': return '🌱';
      case 'Livestock': return '🐄';
      case 'Irrigation': return '💧';
      case 'Agribusiness': return '📈';
      case 'Climate Smart Agriculture': return '🌍';
      case 'Farm Technology': return '🚜';
      default: return '📚';
    }
  };

  return (
    <div className="p-4 md:p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">{t('Lesson Centre', 'Malo a Phunziro')}</h1>
          <p className="text-gray-500 mt-1">{t('Learn farming tips and techniques', 'Phunzirani malangizo olimira')}</p>
        </div>
        {error && !showAddModal && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</p>}
        {user?.role === 'admin' && (
          <button onClick={() => setShowAddModal(true)} className="btn-primary">
            <Plus className="w-4 h-4" />
            {t('Add Lesson', 'Onjezani Phunziro')}
          </button>
        )}
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={t('Search lessons...', 'Fufuzani mapunziro...')}
            className="input pl-10"
          />
        </div>
      </div>

      <div className="flex gap-2 overflow-x-auto pb-2">
        <button
          onClick={() => setSelectedCategory(null)}
          className={`btn flex-shrink-0 ${!selectedCategory ? 'btn-primary' : 'btn-secondary'}`}
        >
          {t('All', 'Onse')}
        </button>
        {CATEGORIES.map(cat => (
          <button
            key={cat}
            onClick={() => setSelectedCategory(cat)}
            className={`btn flex-shrink-0 ${selectedCategory === cat ? 'btn-primary' : 'btn-secondary'}`}
          >
            {getCategoryIcon(cat)} {t(cat, cat)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="text-center py-12">
          <BookOpen className="w-12 h-12 mx-auto text-gray-300 animate-pulse" />
        </div>
      ) : filteredLessons.length > 0 ? (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {filteredLessons.map(lesson => (
            <div key={lesson.id} className="card-hover p-5">
              {lesson.image_url && <img src={lesson.image_url} alt={lesson.title} className="mb-4 h-40 w-full rounded object-cover" />}
              <div className="flex items-start gap-3 mb-3">
                <span className="text-2xl">{getCategoryIcon(lesson.category)}</span>
                <div className="flex-1 min-w-0">
                  <h3 className="font-semibold text-gray-900 truncate">
                    {language === 'ny' && lesson.title_chichewa ? lesson.title_chichewa : lesson.title}
                  </h3>
                  <p className="text-xs text-gray-500">{lesson.category}</p>
                </div>
              </div>

              <p className="text-sm text-gray-600 line-clamp-2 mb-3">
                {language === 'ny' && lesson.content_chichewa ? lesson.content_chichewa : lesson.content}
              </p>

              <div className="flex items-center gap-3 text-xs text-gray-500">
                {lesson.video_url && (
                  <span className="flex items-center gap-1">
                    <Video className="w-3 h-3" />
                    {t('Video', 'Videwo')}
                  </span>
                )}
                {lesson.document_url && (
                  <span className="flex items-center gap-1">
                    <FileText className="w-3 h-3" />
                    {t('Document', 'Chikalata')}
                  </span>
                )}
              </div>

              <button onClick={() => setSelectedLesson(lesson)} className="w-full mt-3 btn-secondary text-sm">
                {t('Read More', 'Werengani')} <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          ))}
        </div>
      ) : (
        <div className="text-center py-12">
          <BookOpen className="w-12 h-12 mx-auto text-gray-300 mb-3" />
          <p className="text-gray-500">{t('No lessons found', 'Palibe mapunziro')}</p>
        </div>
      )}

      {showAddModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="card w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="p-6 space-y-5">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{t('Add New Lesson', 'Onjezani Phunziro')}</h2>
                <button type="button" aria-label={t('Close', 'Tsekani')} onClick={() => setShowAddModal(false)} className="p-1 hover:bg-gray-100 rounded">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <form onSubmit={handleAddLesson} className="space-y-4">
                <div>
                  <label className="label">{t('Title', 'Mutu')}</label>
                  <input
                    type="text"
                    value={newLesson.title}
                    onChange={(e) => setNewLesson({ ...newLesson, title: e.target.value })}
                    className="input"
                    required
                  />
                </div>

                <div>
                  <label className="label">{t('Category', 'Gulu')}</label>
                  <select
                    value={newLesson.category}
                    onChange={(e) => setNewLesson({ ...newLesson, category: e.target.value })}
                    className="input"
                  >
                    {CATEGORIES.map(cat => (
                      <option key={cat} value={cat}>{cat}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="label">{t('Content', 'Zaziphunziro')}</label>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={newLesson.is_free} onChange={(event) => setNewLesson({ ...newLesson, is_free: event.target.checked })} />Available to Free farmers</label>
                  <textarea
                    value={newLesson.content}
                    onChange={(e) => setNewLesson({ ...newLesson, content: e.target.value })}
                    className="input min-h-40"
                    required
                  />
                </div>

                <div>
                  <label htmlFor="lesson-image" className="label">{t('Image (optional)', 'Chithunzi (chosankha)')}</label>
                  <input id="lesson-image" type="file" accept="image/*" onChange={e => setImageFile(e.target.files?.[0] ?? null)} className="input" />
                  {imageFile && <p className="mt-1 text-sm text-gray-600"><ImageIcon className="inline h-4 w-4" /> {imageFile.name}</p>}
                </div>
                <div>
                  <label htmlFor="lesson-video" className="label">{t('Video (optional)', 'Videwo (yosankha)')}</label>
                  <input id="lesson-video" type="file" accept="video/*" onChange={e => setVideoFile(e.target.files?.[0] ?? null)} className="input" />
                  {videoFile && <p className="mt-1 text-sm text-gray-600"><Video className="inline h-4 w-4" /> {videoFile.name}</p>}
                </div>
                {error && <p role="alert" className="text-sm text-red-600">{error}</p>}

                <div className="flex gap-3">
                  <button type="button" onClick={() => setShowAddModal(false)} className="btn-secondary flex-1">
                    {t('Cancel', 'Chotsani')}
                  </button>
                  <button type="submit" disabled={saving} className="btn-primary flex-1 disabled:opacity-50">
                    <Upload className="w-4 h-4" />
                    {saving ? t('Saving...', 'Kusunga...') : t('Add Lesson', 'Onjezani')}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
      {selectedLesson && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4" onClick={() => setSelectedLesson(null)}>
          <div role="dialog" aria-modal="true" aria-label={selectedLesson.title} className="card w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4" onClick={e => e.stopPropagation()}>
            <div className="flex items-start justify-between gap-4">
              <div><h2 className="text-xl font-semibold text-gray-900">{language === 'ny' && selectedLesson.title_chichewa ? selectedLesson.title_chichewa : selectedLesson.title}</h2><p className="text-sm text-gray-500">{selectedLesson.category}</p></div>
              <button type="button" aria-label={t('Close', 'Tsekani')} onClick={() => setSelectedLesson(null)} className="p-1 hover:bg-gray-100 rounded"><X className="w-5 h-5" /></button>
            </div>
            {selectedLesson.image_url && <img src={selectedLesson.image_url} alt={selectedLesson.title} className="w-full max-h-80 rounded object-contain" />}
            <p className="whitespace-pre-wrap text-gray-700">{language === 'ny' && selectedLesson.content_chichewa ? selectedLesson.content_chichewa : selectedLesson.content}</p>
            {selectedLesson.video_url && <video src={selectedLesson.video_url} controls playsInline className="w-full rounded" />}
            {selectedLesson.document_url && <a href={selectedLesson.document_url} target="_blank" rel="noreferrer" className="btn-secondary inline-flex">{t('Open document', 'Tsegulani chikalata')}</a>}
          </div>
        </div>
      )}
    </div>
  );
}
