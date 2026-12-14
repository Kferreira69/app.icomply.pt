import { existsSync, readFileSync } from 'fs';
import { join } from 'path';

// The Academy lists videos before they are recorded. Until one has an address, no screen may offer to play it or give
// it a duration.
const root = join(__dirname, '..', '..', 'frontend');
const read = (...p: string[]) => readFileSync(join(root, ...p), 'utf8').replace(/\r\n/g, '\n');

// the frontend is absent when the backend is built on its own (Docker image)
(existsSync(join(root, 'src')) ? describe : describe.skip)('videos that are not recorded yet', () => {
  it('the Academy card only has a play button and a duration when the video has an address', () => {
    const page = read('src', 'app', '(dashboard)', 'academy', 'page.tsx');
    const card = page.slice(page.indexOf('{video.url ? ('), page.indexOf("{t('soon')}"));
    expect(card).toContain('href={video.url}');
    expect(card).toContain('{video.duration}');
    expect(page.match(/\{video\.duration\}/g)).toHaveLength(1);
    expect(page.match(/<Play className="w-5 h-5/g)).toHaveLength(1);
  });

  it('the Academy header only counts recorded videos', () => {
    const page = read('src', 'app', '(dashboard)', 'academy', 'page.tsx');
    expect(page).toContain('const recorded = VIDEOS.filter(v => v.url);');
    expect(page).toContain('{recorded.length > 0 && (');
    expect(page).not.toContain('{VIDEOS.length}');
  });

  it('the video guides of the help page follow the same rule', () => {
    const page = read('src', 'app', '(dashboard)', 'help', 'page.tsx');
    const card = page.slice(page.indexOf('{v.url ? ('), page.indexOf("{t('videoSoon')}"));
    expect(card).toContain('{v.duration}');
    expect(card).toContain('<Play ');
    expect(page.match(/\{v\.duration\}/g)).toHaveLength(1);
  });

  it('the search does not give a duration to a video that cannot be watched', () => {
    expect(read('src', 'lib', 'search', 'catalog.ts')).toContain('v.url ? v.duration : labels.videoSoon');
  });

  it('every language says that they are coming', () => {
    for (const lang of ['pt', 'en', 'es', 'fr']) {
      const messages = JSON.parse(read('messages', `${lang}.json`));
      for (const key of ['soon', 'soonSubtitle']) expect(messages.academyPage[key]).toBeTruthy();
      for (const key of ['videoSoon', 'videoGuidesSoonText']) expect(messages.helpPage[key]).toBeTruthy();
    }
  });
});
