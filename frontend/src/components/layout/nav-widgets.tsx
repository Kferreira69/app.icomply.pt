'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import {
  AlertTriangle, FileText, CheckSquare, Shield, BookOpen, AlertOctagon, X, GripVertical, RotateCcw,
} from 'lucide-react';
import {
  DndContext, closestCenter, KeyboardSensor, PointerSensor,
  useSensor, useSensors, type DragEndEvent,
} from '@dnd-kit/core';
import {
  arrayMove, SortableContext, sortableKeyboardCoordinates,
  useSortable, verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { cn } from '@/lib/utils';
import { usePermissions } from '@/hooks/use-permissions';
import { PLAN_BADGE, PLAN_LABEL } from './nav-model';

/* ── Plan toast ──────────────────────────────────────────────── */
export function ProToast({ plan, onDismiss }: { plan: string; onDismiss: () => void }) {
  useEffect(() => {
    const t = setTimeout(onDismiss, 4000);
    return () => clearTimeout(t);
  }, [onDismiss]);
  const planLabel = PLAN_LABEL[plan] ?? plan;
  const t = useTranslations('nav');
  return (
    <div role="status" className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[9999] animate-in slide-in-from-bottom-2 fade-in">
      <div className="flex items-start gap-3 bg-gray-900 border border-amber-500/40 text-white rounded-2xl shadow-2xl px-4 py-3 max-w-xs">
        <span className="text-xs bg-amber-500 text-white font-bold px-1.5 py-0.5 rounded-md flex-shrink-0 mt-0.5">{PLAN_BADGE[plan] ?? 'PRO'}</span>
        <div>
          <p className="text-sm font-semibold">{t('ui.planRequiredTitle', { plan: planLabel })}</p>
          <p className="text-xs text-gray-300 mt-0.5 leading-relaxed">
            {t('ui.planRequiredBody', { plan: planLabel })}{' '}
            <a href="mailto:info@icomply.pt" className="text-amber-400 hover:underline">
              {t('ui.contactSales', { email: 'info@icomply.pt' })}
            </a>
          </p>
        </div>
        <button onClick={onDismiss} aria-label={t('ui.close')} className="p-0.5 text-gray-400 hover:text-gray-200 flex-shrink-0">
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}

/* ── Quick add ───────────────────────────────────────────────── */
const QUICK_CREATE = [
  { key: 'risk',     module: 'risks',    href: '/risks',    icon: AlertTriangle,  color: 'bg-yellow-100 text-yellow-700' },
  { key: 'evidence', module: 'evidence', href: '/evidence', icon: FileText,       color: 'bg-blue-100 text-blue-700' },
  { key: 'task',     module: 'tasks',    href: '/tasks',    icon: CheckSquare,    color: 'bg-green-100 text-green-700' },
  { key: 'audit',    module: 'audits',   href: '/audits',   icon: Shield,         color: 'bg-indigo-100 text-indigo-700' },
  { key: 'capa',     module: 'capa',     href: '/capa',     icon: AlertOctagon,   color: 'bg-red-100 text-red-700' },
  { key: 'policy',   module: 'policies', href: '/policies', icon: BookOpen,       color: 'bg-purple-100 text-purple-700' },
];

/** What the person may create: only who can write in the module. Unknown permissions hide nothing. */
export function useQuickCreate() {
  const { permissions } = usePermissions();
  return QUICK_CREATE.filter(item => (permissions?.[item.module] ?? 2) >= 2);
}

export function QuickAddModal({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const t = useTranslations('nav');
  const options = useQuickCreate();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center p-4" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div role="dialog" aria-modal="true" aria-label={t('quick.title')}
        className="relative bg-white rounded-2xl shadow-2xl w-full max-w-xs p-4 z-10" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-3">
          <h3 className="text-sm font-bold text-gray-900">{t('quick.title')}</h3>
          <button onClick={onClose} aria-label={t('ui.close')} className="p-1 hover:bg-gray-100 rounded-lg"><X className="w-4 h-4 text-gray-500" /></button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {options.map(item => {
            const Icon = item.icon;
            return (
              <button key={item.href} onClick={() => { router.push(item.href); onClose(); }}
                className="flex flex-col items-center gap-2 p-3 rounded-xl border border-gray-100 hover:border-gray-200 hover:bg-gray-50 transition-colors text-center">
                <div className={cn('w-9 h-9 rounded-xl flex items-center justify-center', item.color)}>
                  <Icon className="w-[18px] h-[18px]" />
                </div>
                <span className="text-xs font-medium text-gray-700 leading-tight">{t(`quick.${item.key}`)}</span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/* ── Customise: hide and reorder the areas ───────────────────── */
export interface AreaMeta { key: string; label: string; }

function SortableAreaItem({ id, label, isVisible, onToggle }: {
  id: string; label: string; isVisible: boolean; onToggle: () => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const t = useTranslations('nav');
  const style = { transform: CSS.Transform.toString(transform), transition };
  return (
    <div ref={setNodeRef} style={style}
      className={cn('flex items-center gap-2 px-2 py-2.5 rounded-xl transition-colors select-none',
        isDragging ? 'bg-gray-700 shadow-lg z-50 ring-1 ring-blue-500/40' : 'hover:bg-gray-700/60')}>
      <button {...attributes} {...listeners} title={t('ui.dragReorder')} aria-label={`${t('ui.dragReorder')}: ${label}`}
        className="p-0.5 text-gray-400 hover:text-gray-200 cursor-grab active:cursor-grabbing touch-none flex-shrink-0">
        <GripVertical className="w-3.5 h-3.5" />
      </button>
      <span className="text-sm text-gray-200 flex-1 truncate">{label}</span>
      <Switch label={label} on={isVisible} onToggle={onToggle} />
    </div>
  );
}

function Switch({ label, on, onToggle, disabled }: { label: string; on: boolean; onToggle: () => void; disabled?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={onToggle}
      className={cn('w-9 h-5 rounded-full transition-colors relative flex-shrink-0 disabled:opacity-60',
        on ? 'bg-blue-600' : 'bg-gray-600', !disabled && 'cursor-pointer')}>
      <span className={cn('absolute top-0.5 w-4 h-4 bg-white rounded-full shadow transition-transform',
        on ? 'translate-x-4' : 'translate-x-0.5')} />
    </button>
  );
}

/**
 * The person chooses which areas the rail shows and in what order. `fixedFirst` and `fixedLast` cannot be
 * hidden or moved (Home, and "Other" which catches whatever is in no area): nothing may become unreachable.
 */
export function CustomizePanel({ fixedFirst, movable, fixedLast, hidden, onToggle, onReorder, onReset, onClose }: {
  fixedFirst: AreaMeta[]; movable: AreaMeta[]; fixedLast: AreaMeta[];
  hidden: string[];
  onToggle: (key: string) => void;
  onReorder: (keys: string[]) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const t = useTranslations('nav');
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const keys = movable.map(a => a.key);
    const from = keys.indexOf(String(active.id));
    const to = keys.indexOf(String(over.id));
    if (from !== -1 && to !== -1) onReorder(arrayMove(keys, from, to));
  }

  const fixedRow = (a: AreaMeta) => (
    <div key={a.key} className="flex items-center gap-2 px-2 py-2.5 rounded-xl opacity-60 select-none">
      <div className="w-5 flex-shrink-0" />
      <span className="text-sm text-gray-200 flex-1 truncate">{a.label}</span>
      <Switch label={a.label} on disabled onToggle={() => {}} />
    </div>
  );

  return (
    <div className="fixed inset-0 z-[9998] flex" onClick={onClose}>
      <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" />
      <div role="dialog" aria-modal="true" aria-label={t('ui.customize')}
        className="relative ml-14 mt-auto mb-16 z-10 bg-gray-800 rounded-2xl shadow-2xl w-80 p-4"
        onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-4">
          <div>
            <h3 className="text-sm font-bold text-white">{t('ui.customize')}</h3>
            <p className="text-xs text-gray-300 mt-0.5">{t('ui.customizeHint')}</p>
          </div>
          <button onClick={onClose} aria-label={t('ui.close')} className="p-1.5 hover:bg-gray-700 rounded-lg">
            <X className="w-4 h-4 text-gray-300" />
          </button>
        </div>

        <div className="max-h-[calc(100vh-14rem)] space-y-0.5 overflow-y-auto pr-1">
          {fixedFirst.map(fixedRow)}
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={movable.map(a => a.key)} strategy={verticalListSortingStrategy}>
              {movable.map(a => (
                <SortableAreaItem key={a.key} id={a.key} label={a.label} isVisible={!hidden.includes(a.key)} onToggle={() => onToggle(a.key)} />
              ))}
            </SortableContext>
          </DndContext>
          {fixedLast.map(fixedRow)}
        </div>

        <div className="mt-3 flex items-start justify-between gap-3">
          <p className="text-xs text-gray-400">{t('ui.fixedNote')}</p>
          <button onClick={onReset}
            className="flex flex-shrink-0 items-center gap-1 rounded-lg px-2 py-1 text-xs text-gray-300 hover:bg-gray-700 hover:text-white">
            <RotateCcw className="h-3 w-3" /> {t('ui.customizeReset')}
          </button>
        </div>
      </div>
    </div>
  );
}
