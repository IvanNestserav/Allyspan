(async () => {
  const feature = document.querySelector('[data-latest-publication]');
  if (!feature) return;
  const language = document.documentElement.lang.toLowerCase();
  const prefix = language === 'en' ? '' : '/' + language;
  const indexPath = prefix + '/showcase/publications/';
  const parser = new DOMParser();
  const load = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Publication unavailable');
    return parser.parseFromString(await response.text(), 'text/html');
  };
  const dateFrom = doc => {
    const published = doc.querySelector('meta[property="article:published_time"]')?.content;
    if (published) return published;
    for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const data = JSON.parse(script.textContent);
        const article = (data['@graph'] || [data]).find(item => item.datePublished);
        if (article) return article.datePublished;
      } catch {}
    }
    return '';
  };
  try {
    const index = await load(indexPath);
    const entries = [...index.querySelectorAll('.publication-list .publication-entry')];
    const articles = await Promise.all(entries.map(async entry => {
      const link = entry.querySelector('a.publication-cover[href]');
      const heading = entry.querySelector('h3');
      if (!link || !heading) return null;
      const url = new URL(link.getAttribute('href'), location.origin);
      if (url.origin !== location.origin || !url.pathname.startsWith(indexPath) || url.pathname === indexPath) return null;
      const entryDate = entry.dataset.published;
      const article = entryDate ? null : await load(url).catch(() => null);
      return {url, heading:heading.textContent.trim(), date:Date.parse(entryDate || (article && dateFrom(article))) || 0, article};
    }));
    const latest = articles.filter(Boolean).sort((a,b) => b.date - a.date)[0];
    const current = feature.querySelector('.publication-action');
    if (!latest || !current || new URL(current.href).pathname === latest.url.pathname) return;
    const article = latest.article || await load(latest.url);
    const summary = article.querySelector('.article-summary')?.textContent.trim() ||
      article.querySelector('meta[name="description"]')?.content;
    feature.querySelector('#featured-title').textContent = latest.heading;
    const deck = feature.querySelector('.deck');
    deck.hidden = true;
    const intro = deck.nextElementSibling;
    intro.textContent = summary || '';
    intro.hidden = !summary;
    current.href = latest.url.href;
  } catch {
    // The current published article remains available when the Journal index cannot be loaded.
  }
})();
