'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useLocale } from 'next-intl';
import { ArrowLeft, Clock, GraduationCap } from 'lucide-react';
import { cn } from '@/lib/utils';
import { getAiLabellingCourse } from '@/lib/content/courses/ai-labelling';

export default function AiLabellingCoursePage() {
  const course = getAiLabellingCourse(useLocale());
  const { ui } = course;
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [checked, setChecked] = useState(false);
  const score = course.questions.filter((q, i) => answers[i] === q.answer).length;
  const complete = Object.keys(answers).length === course.questions.length;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <Link href="/academy" className="inline-flex items-center gap-1.5 text-sm text-indigo-600 hover:underline">
        <ArrowLeft className="w-4 h-4" />
        {ui.back}
      </Link>

      <header className="space-y-2">
        <div className="flex items-center gap-3">
          <GraduationCap className="w-7 h-7 text-indigo-600 shrink-0" />
          <h1 className="text-2xl font-bold text-gray-900 dark:text-white">{course.title}</h1>
        </div>
        <p className="text-sm text-gray-600 dark:text-gray-400">{course.subtitle}</p>
        <p className="flex items-center gap-1.5 text-xs text-gray-500">
          <Clock className="w-3.5 h-3.5" />
          {course.duration} · {course.level}
        </p>
      </header>

      {course.lessons.map((lesson, i) => (
        <section
          key={lesson.title}
          className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 space-y-3"
        >
          <p className="text-xs font-medium text-indigo-600 dark:text-indigo-400">
            {/* i18n-ignore: "min" is the same in the four languages */}
            {ui.lesson} {i + 1} · {lesson.minutes} min
          </p>
          <h2 className="font-semibold text-gray-900 dark:text-white">{lesson.title}</h2>
          {lesson.paragraphs.map(p => (
            <p key={p} className="text-sm leading-relaxed text-gray-700 dark:text-gray-300">{p}</p>
          ))}
          {lesson.points && (
            <ul className="list-disc pl-5 space-y-1.5 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
              {lesson.points.map(p => <li key={p}>{p}</li>)}
            </ul>
          )}
        </section>
      ))}

      <section className="bg-white dark:bg-gray-900 rounded-2xl border border-gray-200 dark:border-gray-800 p-5 space-y-5">
        <div>
          <h2 className="font-semibold text-gray-900 dark:text-white">{ui.quiz}</h2>
          <p className="text-sm text-gray-500">{ui.quizIntro}</p>
        </div>

        {course.questions.map((q, i) => (
          <fieldset key={q.question} className="space-y-2">
            <legend className="text-sm font-medium text-gray-900 dark:text-white">{i + 1}. {q.question}</legend>
            {q.options.map((option, j) => (
              <label key={option} className="flex items-start gap-2 text-sm text-gray-700 dark:text-gray-300 cursor-pointer">
                <input
                  type="radio"
                  name={`q${i}`}
                  className="mt-0.5"
                  checked={answers[i] === j}
                  disabled={checked}
                  onChange={() => setAnswers(a => ({ ...a, [i]: j }))}
                />
                <span>{option}</span>
              </label>
            ))}
            {checked && (
              <p className={cn('text-xs', answers[i] === q.answer ? 'text-green-700' : 'text-red-700')}>
                {answers[i] === q.answer ? ui.right : `${ui.wrong} ${q.options[q.answer]}.`} {q.why}
              </p>
            )}
          </fieldset>
        ))}

        {checked ? (
          <div className="flex flex-wrap items-center gap-3" role="status">
            <p className="text-sm font-semibold text-gray-900 dark:text-white">
              {ui.score}: {score}/{course.questions.length}
            </p>
            <button
              type="button"
              onClick={() => { setAnswers({}); setChecked(false); }}
              className="px-3 py-1.5 rounded-lg border border-gray-200 dark:border-gray-700 text-xs font-medium text-gray-700 dark:text-gray-300"
            >
              {ui.retry}
            </button>
          </div>
        ) : (
          <button
            type="button"
            disabled={!complete}
            onClick={() => setChecked(true)}
            className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium disabled:opacity-50"
          >
            {ui.check}
          </button>
        )}

        <p className="text-xs text-gray-500">{ui.note}</p>
      </section>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link href="/ai-labelling" className="px-4 py-2 rounded-lg bg-indigo-600 text-white text-sm font-medium">
          {ui.openModule}
        </Link>
        <p className="text-xs text-gray-500">{ui.disclaimer}</p>
      </div>
    </div>
  );
}
