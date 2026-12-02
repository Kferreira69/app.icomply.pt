import { cn } from '@/lib/utils';

/** iComply's own mascot: a rounded square in the brand colours with two eyes that look around and blink. */
export function AssistantMascot({ size = 'md' }: { size?: 'sm' | 'md' }) {
  const eye = cn('icomply-eye rounded-full bg-white', size === 'sm' ? 'h-2 w-1' : 'h-2.5 w-[5px]');
  return (
    <span aria-hidden="true"
      className={cn('flex flex-shrink-0 items-center justify-center bg-gradient-to-br from-[#46AEC8] to-[#4D77B6]',
        size === 'sm' ? 'h-7 w-7 gap-1 rounded-lg' : 'h-9 w-9 gap-[5px] rounded-xl')}>
      <style>{`
        @keyframes icomply-look { 0%,40%,100% { transform: none } 45%,60% { transform: translateX(2px) }
          65% { transform: scaleY(.15) } 70%,80% { transform: translateX(-2px) } 85% { transform: none } }
        .icomply-eye { animation: icomply-look 5s infinite }
        @media (prefers-reduced-motion: reduce) { .icomply-eye { animation: none } }
      `}</style>
      <span className={eye} />
      <span className={eye} />
    </span>
  );
}
