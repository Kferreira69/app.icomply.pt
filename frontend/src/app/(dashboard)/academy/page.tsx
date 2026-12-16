'use client';

import { useMemo, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import {
  GraduationCap, Play, Clock, Search, BookOpen,
  Shield, AlertTriangle, FileText, CheckSquare, BarChart2,
  Users, Settings, ShieldCheck, Activity, Database,
  Zap, FolderOpen, Eye, Globe, HelpCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import Link from 'next/link';
import { VIDEOS, getVideos } from '@/lib/content/academy-videos';
import { AI_LABELLING_COURSE_HREF, getAiLabellingCourse } from '@/lib/content/courses/ai-labelling';

// ── Data ─────────────────────────────────────────────────────

// Category and level values are codes; the text shown comes from getVideos(locale).
const ALL = 'Todos'; // i18n-ignore

const CATEGORIES = [
  ALL,
  ...Array.from(new Set(VIDEOS.map(v => v.category))),
];

const CATEGORY_ICONS: Record<string, React.ElementType> = {
  'Introdução':              GraduationCap, // i18n-ignore
  'Riscos':                  AlertTriangle,
  'Documentos':              FileText,
  'Auditorias':              Shield,
  'RGPD':                    Eye,
  'Tarefas':                 CheckSquare,
  'Evidências':              Database, // i18n-ignore
  'NIS2':                    ShieldCheck,
  'ISO 27001':               BookOpen,
  'Dashboard':               BarChart2,
  'Automações':              Zap, // i18n-ignore
  'Formação':                Users, // i18n-ignore
  'iGuard':                  ShieldCheck,
  'Integrações':             Globe, // i18n-ignore
  'DORA':                    FolderOpen,
  'Administração':           Settings, // i18n-ignore
  'Inteligência Regulatória': Activity, // i18n-ignore
  'Relatórios':              FileText, // i18n-ignore
};

const LEVEL_COLORS: Record<string, string> = {
  'Iniciante':    'bg-green-100 text-green-700',
  'Intermédio':   'bg-blue-100 text-blue-700', // i18n-ignore
  'Avançado':     'bg-purple-100 text-purple-700', // i18n-ignore
};

// ── Component ─────────────────────────────────────────────────

export default function AcademyPage() {
  const t = useTranslations('academyPage');
  const locale = useLocale();
  const videos = useMemo(() => getVideos(locale), [locale]);
  const course = getAiLabellingCourse(locale);
  const [search, setSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState(ALL);
  const [activeLevel, setActiveLevel] = useState<string | null>(null);

  const categoryLabel = (cat: string) =>
    cat === ALL ? t('all') : videos.find(v => v.category === cat)?.categoryLabel ?? cat;
  const levelLabel = (level: string) => videos.find(v => v.level === level)?.levelLabel ?? level;

  const filtered = videos.filter(v => {
    if (activeCategory !== ALL && v.category !== activeCategory) return false;
    if (activeLevel && v.level !== activeLevel) return false;
    if (search) {
      const q = search.toLowerCase();
      return (
        v.title.toLowerCase().includes(q) ||
        v.description.toLowerCase().includes(q) ||
        v.topics.some(topic => topic.toLowerCase().includes(q))
      );
    }
    return true;
  });

  // the header only counts what can actually be watched
  const recorded = VIDEOS.filter(v => v.url);
  const totalMinutes = recorded.reduce((acc, v) => acc + parseInt(v.duration), 0);

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-950">
      {/* ── Header ───────────────────────────────────────── */}
      <div className="bg-gradient-to-br from-indigo-600 via-indigo-700 to-purple-800 text-white">
        <div className="max-w-5xl mx-auto px-6 py-12">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-12 h-12 rounded-2xl bg-white/20 flex items-center justify-center">
              <GraduationCap className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-2xl font-bold">{t('title')}</h1>
              <p className="text-indigo-200 text-sm">{recorded.length ? t('subtitle') : t('soonSubtitle')}</p>
            </div>
          </div>

          <div className="flex flex-wrap gap-6 mt-6 text-sm">
            {recorded.length > 0 && (
              <>
                <div className="flex items-center gap-2">
                  <Play className="w-4 h-4 text-indigo-300" />
                  <span><strong className="text-white">{recorded.length}</strong> <span className="text-indigo-200">{t('videosWord', { count: recorded.length })}</span></span>
                </div>
                <div className="flex items-center gap-2">
                  <Clock className="w-4 h-4 text-indigo-300" />
                  {/* i18n-ignore: "min" is the same in the four languages */}
                  <span><strong className="text-white">~{totalMinutes} min</strong> <span className="text-indigo-200">{t('ofContent')}</span></span>
                </div>
              </>
            )}
            <div className="flex items-center gap-2">
              <BookOpen className="w-4 h-4 text-indigo-300" />
              <span><strong className="text-white">{CATEGORIES.length - 1}</strong> <span className="text-indigo-200">{t('topicAreas', { count: CATEGORIES.length - 1 })}</span></span>
            </div>
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-6 py-8 space-y-6">

        {/* ── Written course ───────────────────────────── */}
        <Link
          href={AI_LABELLING_COURSE_HREF}
          className="flex flex-wrap items-center justify-between gap-4 bg-white dark:bg-gray-900 rounded-2xl border border-indigo-200 dark:border-indigo-900 p-5 hover:shadow-md transition-shadow"
        >
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-indigo-600 dark:text-indigo-400">
              {course.ui.card} · {course.duration} · {course.level}
            </p>
            <h2 className="text-sm font-semibold text-gray-900 dark:text-white mt-1">{course.title}</h2>
            <p className="text-xs text-gray-500 dark:text-gray-400 mt-1">{course.subtitle}</p>
          </div>
          <span className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-medium">{course.ui.open}</span>
        </Link>

        {/* ── Search + filters ─────────────────────────── */}
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400" />
            <input
              type="text"
              placeholder={t('searchPlaceholder')}
              value={search}
              onChange={e => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm text-gray-900 dark:text-gray-100 placeholder-gray-400 focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>
          <div className="flex gap-2">
            {(['Iniciante', 'Intermédio', 'Avançado'] as const).map(level => ( // i18n-ignore
              <button
                key={level}
                onClick={() => setActiveLevel(activeLevel === level ? null : level)}
                className={cn(
                  'px-3 py-2 rounded-xl text-xs font-medium border transition-all',
                  activeLevel === level
                    ? LEVEL_COLORS[level] + ' border-transparent'
                    : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-gray-300'
                )}
              >
                {levelLabel(level)}
              </button>
            ))}
          </div>
        </div>

        {/* ── Category pills ───────────────────────────── */}
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map(cat => (
            <button
              key={cat}
              onClick={() => setActiveCategory(cat)}
              className={cn(
                'px-3 py-1.5 rounded-full text-xs font-medium border transition-all',
                activeCategory === cat
                  ? 'bg-indigo-600 text-white border-indigo-600'
                  : 'bg-white dark:bg-gray-900 text-gray-600 dark:text-gray-400 border-gray-200 dark:border-gray-700 hover:border-indigo-300 hover:text-indigo-600'
              )}
            >
              {categoryLabel(cat)}
            </button>
          ))}
        </div>

        {/* ── Results count ────────────────────────────── */}
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {t('found', { count: filtered.length })}
        </p>

        {/* ── Video grid ───────────────────────────────── */}
        {filtered.length === 0 ? (
          <div className="text-center py-16">
            <HelpCircle className="w-10 h-10 text-gray-300 mx-auto mb-3" />
            <p className="text-sm text-gray-500">{t('empty')}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {filtered.map(video => {
              const Icon = CATEGORY_ICONS[video.category] ?? BookOpen;
              return (
                <div
                  key={video.id}
                  className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 shadow-sm hover:shadow-md transition-shadow flex flex-col overflow-hidden group"
                >
                  {/* Thumbnail: play and duration only when there is a recording to open */}
                  <div className="aspect-video bg-gradient-to-br from-indigo-50 to-purple-50 dark:from-indigo-950/40 dark:to-purple-950/40 flex items-center justify-center relative">
                    {video.url ? (
                      <>
                        <a
                          href={video.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={video.title}
                          className="w-12 h-12 rounded-full bg-indigo-600/90 flex items-center justify-center group-hover:scale-110 transition-transform shadow-lg"
                        >
                          <Play className="w-5 h-5 text-white ml-0.5" />
                        </a>
                        <div className="absolute bottom-2 right-2 flex items-center gap-1 px-2 py-0.5 rounded-md bg-black/60 text-white text-[10px] font-mono">
                          <Clock className="w-2.5 h-2.5" />
                          {video.duration}
                        </div>
                      </>
                    ) : (
                      <span className="rounded-full bg-white/80 dark:bg-gray-900/80 px-3 py-1 text-xs font-semibold text-indigo-700 dark:text-indigo-300">
                        {t('soon')}
                      </span>
                    )}
                    <div className="absolute top-2 left-2">
                      <div className="w-7 h-7 rounded-lg bg-white/80 dark:bg-gray-900/80 flex items-center justify-center">
                        <Icon className="w-3.5 h-3.5 text-indigo-600" />
                      </div>
                    </div>
                  </div>

                  {/* Content */}
                  <div className="p-4 flex-1 flex flex-col">
                    <div className="flex items-center gap-2 mb-2">
                      <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                        {video.categoryLabel}
                      </span>
                      <span className={cn('text-[9px] font-medium px-1.5 py-0.5 rounded-full', LEVEL_COLORS[video.level])}>
                        {video.levelLabel}
                      </span>
                    </div>

                    <h3 className="text-sm font-semibold text-gray-900 dark:text-white leading-snug mb-2">
                      {video.title}
                    </h3>

                    <p className="text-xs text-gray-500 dark:text-gray-400 leading-relaxed flex-1">
                      {video.description}
                    </p>

                    {/* Topics */}
                    <div className="flex flex-wrap gap-1 mt-3">
                      {video.topics.map(topic => (
                        <span key={topic} className="text-[9px] px-1.5 py-0.5 rounded bg-gray-100 dark:bg-gray-800 text-gray-600 dark:text-gray-400">
                          {topic}
                        </span>
                      ))}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* ── Coming soon / support ────────────────────── */}
        <div className="bg-indigo-50 dark:bg-indigo-950/30 rounded-2xl border border-indigo-100 dark:border-indigo-900 p-6 flex items-start gap-4">
          <div className="w-10 h-10 rounded-xl bg-indigo-100 dark:bg-indigo-900/40 flex items-center justify-center shrink-0">
            <HelpCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-400" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-indigo-900 dark:text-indigo-200 mb-1">
              {t('moreHelpTitle')}
            </h3>
            <p className="text-xs text-indigo-700 dark:text-indigo-300 mb-3">
              {t('moreHelpText')}
            </p>
            <div className="flex flex-wrap gap-2">
              <a
                href="mailto:support@icomply.pt"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium transition-colors"
              >
                {t('contactSupport')}
              </a>
              <Link
                href="/help"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-indigo-900/40 hover:bg-indigo-50 dark:hover:bg-indigo-900/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 text-xs font-medium transition-colors"
              >
                {t('helpCentre')}
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
