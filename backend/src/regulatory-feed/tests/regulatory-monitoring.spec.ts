import { ForbiddenException } from '@nestjs/common';
import { importanceOf, itemId, toItem, topicsOf } from '../classify';
import { parseFeed, plainText } from '../feed-parser';
import { RegulatoryFeedService } from '../regulatory-feed.service';
import { decode, RegulatoryMonitorService } from '../regulatory-monitor.service';
import { cnpdNews, SOURCES, TOPICS } from '../sources';
import { watchOf } from '../watch';

const source = (key: string) => SOURCES.find((s) => s.key === key)!;
const NOW = new Date('2026-12-04T12:00:00Z');

const rss = (items: string) => `<?xml version="1.0"?><rss version="2.0"><channel><title>x</title>${items}</channel></rss>`;

describe('reading feeds', () => {
  it('reads RSS with CDATA, escaped markup and several categories', () => {
    const [entry] = parseFeed(rss(`<item>
      <title><![CDATA[ Guidelines on personal data ]]></title>
      <link>https://example.eu/a?x=1&amp;y=2</link>
      <description>&lt;p&gt;Adopted &amp;amp; published&lt;/p&gt;&lt;script&gt;alert(1)&lt;/script&gt;</description>
      <pubDate>Thu, 19 Nov 2026 12:00:00 +0000</pubDate>
      <category>GDPR</category><category>Fines</category>
    </item>`));
    expect(entry).toEqual({
      title: 'Guidelines on personal data',
      link: 'https://example.eu/a?x=1&y=2',
      summary: 'Adopted & published',
      publishedAt: new Date('2026-11-19T12:00:00Z'),
      categories: ['GDPR', 'Fines'],
    });
  });

  it('reads Atom, taking the link from its attribute', () => {
    const entries = parseFeed(`<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>A</title>
      <link rel="self" href="https://example.eu/self"/><link rel="alternate" href="https://example.eu/page"/>
      <summary>S</summary><updated>2026-12-01T00:00:00Z</updated></entry></feed>`);
    expect(entries).toEqual([expect.objectContaining({ title: 'A', link: 'https://example.eu/page', summary: 'S' })]);
  });

  it('drops entries without a title or a web address', () => {
    expect(parseFeed(rss('<item><title>A</title><link>javascript:alert(1)</link></item><item><link>https://e.eu/</link></item>'))).toEqual([]);
  });

  it('decodes the accented letters Portuguese feeds escape', () => {
    expect(plainText('2&ordm; Curso &ndash; Cessa&ccedil;&atilde;o, &Aacute;rea')).toBe('2º Curso – Cessação, Área');
  });

  it('reads each document in the encoding it declares', () => {
    const latin1 = Buffer.from('<?xml version="1.0" encoding="ISO-8859-1"?><rss><title>núm. protección</title></rss>', 'latin1');
    expect(decode(latin1.buffer.slice(latin1.byteOffset, latin1.byteOffset + latin1.byteLength) as ArrayBuffer)).toContain('núm. protección');
  });

  it('reads the CNPD news page', () => {
    const html = `<div class="c-card"><a href="/comunicacao-publica/noticias/presidente-na-48-&#170;-conferencia/">
      <div class="c-card-date">03/12/2026</div><div class="c-card-header">
      Sess&#227;o sobre o RGPD </div><div class="c-card-text"><p>Teve lugar em Coimbra.</p></div></a></div>
      <a href="/comunicacao-publica/noticias/sem-data/"><div class="c-card-header">x</div></a>`;
    expect(cnpdNews(html)).toEqual([{
      title: 'Sessão sobre o RGPD',
      link: 'https://www.cnpd.pt/comunicacao-publica/noticias/presidente-na-48-%C2%AA-conferencia/',
      summary: 'Teve lugar em Coimbra.',
      publishedAt: new Date('2026-12-03T00:00:00Z'),
      categories: [],
    }]);
    const small = '<a href="/comunicacao-publica/noticias/posse/"><div class="c-card-date">20/11/2026</div><div class="c-card-text"><p>Tomada de posse</p></div></a>';
    expect(cnpdNews(small)).toEqual([expect.objectContaining({ title: 'Tomada de posse', summary: '' })]);
  });

  it('reads dates written out, or only inside the description, and drops the repeated title', () => {
    const [long] = parseFeed(rss('<item><title>A</title><link>https://e.eu/a</link><pubDate>Friday, December 4, 2026 - 10:02</pubDate></item>'));
    expect(long.publishedAt?.getDate()).toBe(4);
    const [inside] = parseFeed(rss('<item><title>B</title><link>https://e.eu/b</link><description>&lt;span&gt;B&lt;/span&gt; &lt;time datetime="2026-11-30T10:54:16+01:00"&gt;30 November 2026&lt;/time&gt; The rest.</description></item>'));
    expect(inside.publishedAt?.toISOString()).toBe('2026-11-30T09:54:16.000Z');
    expect(inside.summary).toBe('The rest.');
    const [none] = parseFeed(rss('<item><title>C</title><link>https://e.eu/c</link></item>'));
    expect(none.publishedAt).toBeNull();
    expect(toItem(source('EDPB'), none, NOW)).toMatchObject({ publishedAt: NOW, dateUnknown: true });
  });

  it('accepts a link with spaces in its query', () => {
    const [entry] = parseFeed(rss('<item><title>A</title><link>https://e.fr/a?utm=RSS feeds</link></item>'));
    expect(entry.link).toBe('https://e.fr/a?utm=RSS%20feeds');
  });

  it('keeps comparisons that are not markup', () => {
    expect(plainText('limite &lt; 5 e &gt; 2')).toBe('limite < 5 e > 2');
  });
});

describe('classification', () => {
  it('finds topics in Portuguese and English, by whole words', () => {
    expect(topicsOf('Regime da proteção de dados pessoais')).toContain('PRIVACY');
    expect(topicsOf('Medidas de cibersegurança (NIS2)')).toContain('CYBERSECURITY');
    expect(topicsOf('Prevenção do branqueamento de capitais')).toContain('AML');
    expect(topicsOf('Adoration of the Magi')).toEqual([]);
  });

  it('only takes AI as an acronym when written in capitals', () => {
    expect(topicsOf('EU ban on AI apps')).toContain('AI');
    expect(topicsOf('Os serviços de IA')).toContain('AI');
    expect(topicsOf('Ficam aí as despesas')).toEqual([]);
  });

  it('calls binding acts high and the rest medium', () => {
    expect(importanceOf('Lei n.º 5/2026')).toBe('HIGH');
    expect(importanceOf('Decreto-Lei n.º 125/2025')).toBe('HIGH');
    expect(importanceOf('Regulation (EU) 2026/1')).toBe('HIGH');
    expect(importanceOf('Regulamento de Execução (UE) 2026/2')).toBe('MEDIUM');
    expect(importanceOf('EDPB publishes statement')).toBe('MEDIUM');
  });

  it('takes the title and date of the Diário da República', () => {
    const item = toItem(source('DRE'), {
      title: 'Lei n.º 5/2026  -  Diário da República n.º 235/2026, Série I de 2026-12-04'.replace(/\s+/g, ' '),
      link: 'https://diariodarepublica.pt/dr/detalhe/lei/5',
      summary: 'Assembleia da República Altera o regime de proteção de dados pessoais',
      publishedAt: null,
      categories: [],
    }, NOW)!;
    expect(item).toMatchObject({
      title: 'Lei n.º 5/2026', source: 'DRE', jurisdiction: 'PT', importance: 'HIGH', topics: ['PRIVACY'], frameworks: ['GDPR'],
      publishedAt: new Date('2026-12-04T00:00:00Z'),
    });
    expect(item.id).toBe(itemId('https://diariodarepublica.pt/dr/detalhe/lei/5'));
  });

  it('removes the CELEX number EUR-Lex puts before the title', () => {
    const entry = { title: 'CELEX:32026R0001: Regulamento (UE) 2026/1 sobre inteligência artificial', link: 'https://eur-lex.europa.eu/a', summary: '{}', publishedAt: NOW, categories: [] };
    expect(toItem(source('EU_OJ'), entry, NOW)).toMatchObject({ title: 'Regulamento (UE) 2026/1 sobre inteligência artificial', summary: null, topics: ['AI'] });
  });

  it('takes from the second series only what a regulator without a feed decides', () => {
    const entry = (title: string, summary: string) => ({ title, summary, link: 'https://dr.pt/' + title, publishedAt: NOW, categories: [] });
    expect(toItem(source('DRE_REG'), entry('Regulamento n.º 1/2026', 'Comissão do Mercado de Valores Mobiliários Altera o regime dos fundos'), NOW))
      .toMatchObject({ topics: ['FINANCIAL'], importance: 'HIGH' });
    expect(toItem(source('DRE_REG'), entry('Despacho n.º 2/2026', 'Banco de Portugal Designa um coordenador'), NOW)).toBeNull();
    expect(toItem(source('DRE_REG'), entry('Regulamento n.º 3/2026', 'Município de Braga Regulamento de proteção de dados'), NOW)).toBeNull();
  });

  it('finds topics in Spanish and French', () => {
    expect(topicsOf('Guía de protección de datos')).toContain('PRIVACY');
    expect(topicsOf('Lutte contre le blanchiment')).toContain('AML');
  });

  it('keeps nothing from a general source that names no topic, and everything from a specialised one', () => {
    const entry = { title: 'Autoriza a despesa com viaturas', link: 'https://x.pt/1', summary: '', publishedAt: NOW, categories: [] };
    expect(toItem(source('DRE'), entry, NOW)).toBeNull();
    expect(toItem(source('EDPB'), entry, NOW)?.topics).toEqual(['PRIVACY']);
  });

  it('judges a very long description by its opening only', () => {
    const entry = { title: 'Annual forum', link: 'https://x.eu/long', summary: `${'word '.repeat(200)}due diligence`, publishedAt: NOW, categories: [] };
    expect(toItem(source('FRA'), entry, NOW)).toBeNull();
  });

  it('leaves out what is more than three months old', () => {
    const entry = { title: 'GDPR', link: 'https://x.eu/old', summary: '', publishedAt: new Date('2019-06-26'), categories: [] };
    expect(toItem(source('EDPB'), entry, NOW)).toBeNull();
  });

  it('never dates a publication in the future', () => {
    const entry = { title: 'GDPR', link: 'https://x.eu/1', summary: '', publishedAt: new Date('2027-01-01'), categories: [] };
    expect(toItem(source('EDPB'), entry, NOW)?.publishedAt).toEqual(NOW);
  });
});

describe('what an organisation follows', () => {
  it('follows every topic, in Portuguese and EU sources, until a choice is saved', () => {
    expect(watchOf(null)).toMatchObject({ configured: false, emailAlerts: false, topics: [...TOPICS] });
    expect(watchOf(null).sources).toContain('CNPD');
    expect(watchOf(null).sources).not.toContain('CNIL');
  });

  it('ignores topics and sources that no longer exist', () => {
    expect(watchOf({ topics: ['AI', 'OLD'], sources: ['DRE', 'GONE'], emailAlerts: true }))
      .toEqual({ topics: ['AI'], sources: ['DRE'], emailAlerts: true, configured: true });
  });
});

describe('collection', () => {
  const build = () => {
    const stored: any[] = [];
    const statuses = new Map<string, any>();
    const prisma = {
      regulatoryFeedItem: { createMany: jest.fn(async ({ data }) => { stored.push(...data); return { count: data.length }; }) },
      regulatorySourceStatus: {
        upsert: jest.fn(async ({ where, create }) => { statuses.set(where.sourceKey, create); }),
        findFirst: jest.fn(async () => null),
      },
    };
    const monitor = new RegulatoryMonitorService(prisma as any, {} as any, {} as any);
    return { monitor, prisma, stored, statuses };
  };

  it('goes on when one source fails, and records which', async () => {
    const { monitor, stored, statuses } = build();
    jest.spyOn(monitor, 'download').mockImplementation(async (url) => {
      if (url.includes('edpb')) return rss('<item><title>GDPR news</title><link>https://edpb.eu/1</link></item>');
      throw new Error('HTTP 503');
    });
    expect(await monitor.collect(NOW)).toBe(1);
    expect(stored.map((s) => s.source)).toEqual(['EDPB']);
    expect(statuses.get('EDPB')).toMatchObject({ lastError: null, lastSuccessAt: NOW, lastNewItems: 1 });
    expect(statuses.get('DRE')).toMatchObject({ lastError: 'HTTP 503', lastNewItems: 0 });
    expect(statuses.get('DRE').lastSuccessAt).toBeUndefined();
  });

  it('stores a publication listed by two addresses of one source once', async () => {
    const { monitor, stored } = build();
    jest.spyOn(monitor, 'download').mockImplementation(async (url) => {
      if (/rssId=(162|222)$/.test(url)) return rss('<item><title>Regulamento sobre cibersegurança</title><link>https://eur-lex.europa.eu/1</link></item>');
      return rss('');
    });
    await monitor.collect(NOW);
    expect(stored).toHaveLength(1);
  });

  it('does not collect again within half an hour', async () => {
    const { monitor, prisma } = build();
    prisma.regulatorySourceStatus.findFirst.mockResolvedValue({ lastRunAt: new Date(NOW.getTime() - 5 * 60_000) } as never);
    const download = jest.spyOn(monitor, 'download');
    expect(await monitor.collectIfDue(NOW)).toEqual({ started: false });
    expect(download).not.toHaveBeenCalled();
  });
});

describe('daily alert', () => {
  const build = (addon: boolean, items: any[]) => {
    const prisma = {
      regulatoryWatch: {
        findMany: jest.fn(async () => [{ organizationId: 'o1', topics: ['AI'], sources: ['DRE'], emailAlerts: true, lastAlertAt: new Date('2026-12-03T07:30:00Z') }]),
        update: jest.fn(),
      },
      organization: { findUnique: jest.fn(async () => ({ isActive: true, users: [{ id: 'u1', email: 'a@example.test' }] })) },
      regulatoryFeedItem: { findMany: jest.fn(async () => items) },
      notification: { create: jest.fn() },
    };
    const mail = { sendTicketEmail: jest.fn(async () => undefined), appLink: (p: string) => `https://app.example.test${p}` };
    const licensing = { hasActiveAddon: jest.fn(async () => addon) };
    return { monitor: new RegulatoryMonitorService(prisma as any, mail as any, licensing as any), prisma, mail };
  };

  it('tells the administrators about what is new, and remembers when', async () => {
    const { monitor, prisma, mail } = build(true, [{ source: 'DRE', title: 'Lei sobre IA' }]);
    expect(await monitor.alert(NOW)).toBe(1);
    expect(prisma.notification.create).toHaveBeenCalledTimes(1);
    expect(mail.sendTicketEmail).toHaveBeenCalledWith('a@example.test', expect.any(String), expect.objectContaining({
      url: 'https://app.example.test/regulatory-feed',
      facts: [['Diário da República (Série I)', 'Lei sobre IA']],
    }));
    expect(prisma.regulatoryWatch.update).toHaveBeenCalledWith({ where: { organizationId: 'o1' }, data: { lastAlertAt: NOW } });
  });

  it('says nothing when there is nothing new, or without the add-on', async () => {
    for (const [addon, items] of [[true, []], [false, [{ source: 'DRE', title: 'x' }]]] as const) {
      const { monitor, prisma, mail } = build(addon, [...items]);
      expect(await monitor.alert(NOW)).toBe(0);
      expect(mail.sendTicketEmail).not.toHaveBeenCalled();
      expect(prisma.regulatoryWatch.update).not.toHaveBeenCalled();
    }
  });
});

describe('only who pays', () => {
  const actor = { id: 'u1', organizationId: 'o1' };
  const service = (addon: boolean) => {
    const prisma = {
      regulatoryWatch: { findUnique: jest.fn(async () => null), upsert: jest.fn() },
      regulatoryFeedState: { findMany: jest.fn(async () => []), upsert: jest.fn() },
      regulatoryFeedItem: { findMany: jest.fn(async () => []), findFirst: jest.fn(async () => null) },
    };
    const licensing = { hasActiveAddon: jest.fn(async () => addon) };
    const monitor = { collectIfDue: jest.fn() };
    const feed = new RegulatoryFeedService(prisma as any, licensing as any, {} as any, {} as any, {} as any, monitor as any);
    return { feed, prisma, monitor };
  };

  it('refuses the new actions without the add-on', async () => {
    const { feed, prisma, monitor } = service(false);
    await expect(feed.saveWatch(actor, { topics: ['AI'], sources: ['DRE'], emailAlerts: true })).rejects.toThrow(ForbiddenException);
    await expect(feed.refresh('o1')).rejects.toThrow('Regulatory Monitoring');
    await expect(feed.registerChange(actor, 'rm-1')).rejects.toThrow(ForbiddenException);
    await expect(feed.createTask(actor, 'rm-1', {})).rejects.toThrow(ForbiddenException);
    expect(prisma.regulatoryWatch.upsert).not.toHaveBeenCalled();
    expect(monitor.collectIfDue).not.toHaveBeenCalled();
  });

  it('does not show collected publications without the add-on', async () => {
    const { feed, prisma } = service(false);
    await feed.list('o1');
    expect((prisma.regulatoryFeedItem.findMany.mock.calls[0] as any)[0].where)
      .toEqual({ OR: [{ NOT: { id: { startsWith: 'rm-' } } }, { id: { in: [] } }] });
  });

  it('does not mark a publication the organisation cannot see', async () => {
    const { feed, prisma } = service(false);
    await expect(feed.markRead(actor, 'rm-1')).rejects.toThrow('Publicação não encontrada');
    expect(prisma.regulatoryFeedState.upsert).not.toHaveBeenCalled();
  });

  it('refuses unknown topics and empty choices', async () => {
    const { feed } = service(true);
    await expect(feed.saveWatch(actor, { topics: ['X'], sources: ['DRE'], emailAlerts: false })).rejects.toThrow('Tema inválido');
    await expect(feed.saveWatch(actor, { topics: ['AI'], sources: [], emailAlerts: false })).rejects.toThrow('Fonte é obrigatório');
  });
});

describe('setting a publication aside', () => {
  const actor = { id: 'u1', organizationId: 'o1' };
  const build = (states: any[] = []) => {
    const item = { id: 'old-1', title: 'x', source: 'DRE', publishedAt: new Date(), topics: [], frameworks: [], jurisdiction: 'PT', importance: 'MEDIUM', isRead: false };
    const prisma = {
      regulatoryWatch: { findUnique: jest.fn(async () => null) },
      regulatoryFeedState: { findMany: jest.fn(async () => states), upsert: jest.fn() },
      regulatoryFeedItem: { findMany: jest.fn(async () => [item]), findFirst: jest.fn(async () => item) },
    };
    const feed = new RegulatoryFeedService(prisma as any, { hasActiveAddon: jest.fn(async () => false) } as any, {} as any, {} as any, {} as any, {} as any);
    return { feed, prisma };
  };

  it('keeps it for the organisation, and brings it back', async () => {
    const { feed, prisma } = build();
    await feed.setArchived(actor, 'old-1', { archived: true });
    expect((prisma.regulatoryFeedState.upsert.mock.calls[0] as any)[0].update.archivedAt).toBeInstanceOf(Date);
    await feed.setArchived(actor, 'old-1', { archived: false });
    expect((prisma.regulatoryFeedState.upsert.mock.calls[1] as any)[0].update.archivedAt).toBeNull();
  });

  it('refuses a body without a clear answer', async () => {
    const { feed, prisma } = build();
    await expect(feed.setArchived(actor, 'old-1', {})).rejects.toThrow();
    expect(prisma.regulatoryFeedState.upsert).not.toHaveBeenCalled();
  });

  it('lists the date it was set aside and stops counting it as unread', async () => {
    const archivedAt = new Date('2026-12-05T10:00:00Z');
    const { feed } = build([{ itemId: 'old-1', archivedAt, readAt: null }]);
    expect((await feed.list('o1'))[0].archivedAt).toEqual(archivedAt);
    expect((await feed.unreadCount('o1')).count).toBe(0);
  });
});
