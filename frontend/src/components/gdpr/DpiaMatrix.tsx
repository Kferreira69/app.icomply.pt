'use client';

// 5×5 matrix with the number of risks in each cell (severity upwards, likelihood to the right).
import { useTranslations } from 'next-intl';
import { LEVEL_STYLES, SCALE, levelOf } from './dpia-shared';

export function DpiaMatrix({ title, pairs }: { title: string; pairs: Array<[number, number]> }) {
  const t = useTranslations('dpia');
  const count = (l: number, s: number) => pairs.filter(([a, b]) => a === l && b === s).length;

  return (
    <figure className="break-inside-avoid">
      <figcaption className="text-sm font-semibold text-gray-900 mb-1">{title}</figcaption>
      <table aria-label={title} className="border-separate border-spacing-0.5 text-xs">
        <tbody>
          {[...SCALE].reverse().map((s) => (
            <tr key={s}>
              <th scope="row" className="pr-1 font-normal text-gray-500 text-right">{s}</th>
              {SCALE.map((l) => (
                <td key={l} title={`${t('likelihood')} ${l} · ${t('severity')} ${s}`}
                  className={`w-9 h-8 text-center rounded font-semibold ${LEVEL_STYLES[levelOf(l, s)]}`}>
                  {count(l, s) || ''}
                </td>
              ))}
            </tr>
          ))}
          <tr>
            <td />
            {SCALE.map((l) => <td key={l} className="text-center text-gray-500">{l}</td>)}
          </tr>
        </tbody>
      </table>
      <p className="text-xs text-gray-500">{t('matrixAxes')}</p>
    </figure>
  );
}
