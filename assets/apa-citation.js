(() => {
  'use strict';

  const field = id => document.getElementById(id);
  const value = id => field(id).value.trim();
  const sourceType = () => document.querySelector('[name="source-type"]:checked').value;
  const translate = message => window.ALLYSPAN_LOCALE?.messages[message] ?? message;
  const status = (id, message) => { field(id).textContent = message ? translate(message) : ''; };
  const escape = text => text.replace(/[&<>]/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;'})[char]);
  const italic = text => '<i>' + escape(text) + '</i>';
  const fullStop = text => /[.!?…][”’\"]?$/.test(text) ? '' : '.';
  const doiFrom = text => {
    const doi = text.replace(/^(?:https?:\/\/(?:www\.|dx\.)?doi\.org\/|doi:\s*)/i, '');
    return /^10\.\d{4,9}\/[^\s<>"\u0000-\u001f]+$/i.test(doi) ? doi : '';
  };
  const formatDate = date => new Intl.DateTimeFormat('en-US', {
    month:'long', ...(date.length > 2 ? {day:'numeric'} : {}), timeZone:'UTC'
  }).format(new Date(Date.UTC(2000, date[1] - 1, date[2] || 1)));
  const initials = given => given.split(/\s+/).map(name => name.split('-').map(part =>
    [...part.matchAll(/(?:^|(?<=\.))(\p{L}\p{M}*)/gu)].map(match =>
      match[1].toUpperCase() + '.').join(' ')
  ).filter(Boolean).join('-')).filter(Boolean).join(' ');
  const formatAuthors = authors => {
    const names = authors.map(({family, given, suffix}) =>
      [family, initials(given), suffix].filter(Boolean).join(', '));
    if (names.length < 2) return names[0] || '';
    if (names.length <= 20) return names.slice(0, -1).join(', ') + ', & ' + names.at(-1);
    return names.slice(0, 19).join(', ') + ', … ' + names.at(-1);
  };
  const authorsFrom = input => input.split('\n').map(line => line.trim()).filter(Boolean).map(line => {
    const [family, given = '', suffix = ''] = line.split(',').map(part => part.trim());
    return /^(?:Inc\.?|LLC|Ltd\.?|Corp\.?)$/i.test(given)
      ? {family: line, given: '', suffix: ''}
      : {family, given, suffix};
  });
  const dateParts = input => {
    const parts = input.split('-').map(Number);
    const [year, month, day] = parts;
    if (!/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/.test(input) || !year) return null;
    if (parts.length > 1 && (month < 1 || month > 12)) return null;
    if (parts.length > 2 && (day < 1 || day > new Date(Date.UTC(2000 + year % 400, month, 0)).getUTCDate())) return null;
    return parts;
  };

  function renderCitation() {
    const type = sourceType();
    const title = value('title');
    const description = value('description');
    const authors = authorsFrom(value('authors'));
    const year = value('year');
    const partialDate = type === 'webpage' ? value('date') : '';
    const date = dateParts(year + (partialDate ? '-' + partialDate : ''));
    const doi = type === 'webpage' ? '' : doiFrom(value('doiOut'));
    const url = value('url');
    const retrieval = type === 'webpage' && value('retrieved') ? dateParts(value('retrieved')) : null;
    const edition = type === 'book' ? value('edition') : '';
    let error = '';
    if (!title && !description) error = 'Enter a title or a description of the work.';
    else if ((year || partialDate) && !date) error = 'Enter a four-digit year and a valid month or day.';
    else if (type !== 'webpage' && value('doiOut') && !doi) error = 'Enter a valid DOI.';
    else if (url && (!/^https?:\/\//i.test(url) || !field('url').validity.valid)) error = 'Enter an HTTP or HTTPS URL.';
    else if (retrieval && !url) error = 'Enter a URL when using a retrieval date.';
    else if (!doi && !url && !((type === 'journal' && value('journal')) || (type === 'book' && value('publisher')))) {
      error = 'Add a journal name, publisher, DOI, or URL as applicable so readers can find the source.';
    }
    else if (edition && !/^[1-9]\d{0,2}$/.test(edition)) error = 'Enter the edition as a number, such as 2.';
    status('citation-error', error);
    field('copy').disabled = field('reference').hidden = field('citations').hidden = Boolean(error);
    field('empty-reference').hidden = !error;
    status('copy-status', '');
    if (error) return;

    const dateLabel = year || 'n.d.';
    const fullDate = partialDate ? year + ', ' + formatDate(date) : dateLabel;
    const sourceTitle = title ? (type === 'journal' ? escape(title) : italic(title)) : '[' + escape(description) + ']';
    const formattedAuthors = formatAuthors(authors);
    const authorIs = other => authors.length === 1 && !authors[0].given &&
      authors[0].family.toLowerCase() === other.toLowerCase();
    const editionNumber = Number(edition);
    const suffix = editionNumber % 100 >= 11 && editionNumber % 100 <= 13
      ? 'th' : ({1:'st',2:'nd',3:'rd'})[editionNumber % 10] || 'th';
    const editionText = editionNumber > 1 ? ' (' + editionNumber + suffix + ' ed.)' : '';
    const workLabel = sourceTitle + editionText + fullStop(editionText || (title || ']'));
    let reference = formattedAuthors
      ? escape(formattedAuthors) + fullStop(formattedAuthors) + ' (' + fullDate + '). ' + workLabel
      : workLabel + ' (' + fullDate + ').';

    if (type === 'journal') {
      const journal = value('journal');
      const volume = value('volume');
      const issue = value('issue');
      const article = value('article-number');
      const pages = value('pages').replace(/(\d)\s*[-–]\s*(?=\d)/g, '$1–');
      const publication = [journal && italic(journal),
        (volume && italic(volume)) + (issue ? '(' + escape(issue) + ')' : ''),
        article ? 'Article ' + escape(article) : escape(pages)].filter(Boolean).join(', ');
      if (publication) reference += ' ' + publication + '.';
    }
    if (type === 'book' && value('publisher') && !authorIs(value('publisher'))) {
      reference += ' ' + escape(value('publisher')) + fullStop(value('publisher'));
    }
    if (type === 'webpage' && value('site') && !authorIs(value('site'))) {
      reference += ' ' + escape(value('site')) + fullStop(value('site'));
    }
    if (doi) reference += ' https://doi.org/' + escape(doi);
    else if (url) reference += (retrieval ? ' Retrieved ' + formatDate(retrieval) +
      ', ' + retrieval[0] + ', from ' : ' ') + escape(url);

    const titleCase = title.replace(/\p{L}[\p{L}\p{M}’']*/gu, (word, index) =>
      index && /^(a|an|the|at|by|for|in|of|on|to|up|and|as|but|if|nor|or|so|yet)$/i.test(word) &&
      !/[:.!?–—]\s*$/.test(title.slice(0,index)) ? word.toLowerCase() :
      word[0].toUpperCase() + word.slice(1));
    const missingAuthor = !title ? '[' + escape(description) + ']' : italic(titleCase);
    const citationName = narrative => {
      const names = authors.map(author => escape(author.family));
      if (!names.length) return missingAuthor;
      if (names.length === 1) return names[0];
      if (names.length === 2) return names.join(narrative ? ' and ' : ' &amp; ');
      return names[0] + ' et al.';
    };
    field('reference').innerHTML = reference;
    if (!authors.length && title && type === 'journal') {
      field('parenthetical').textContent = '(“' + titleCase + ',” ' + dateLabel + ')';
      field('narrative').textContent = '“' + titleCase + '” (' + dateLabel + ')';
    } else {
      field('parenthetical').innerHTML = '(' + citationName(false) + ', ' + dateLabel + ')';
      field('narrative').innerHTML = citationName(true) + ' (' + dateLabel + ')';
    }
  }

  const form = field('citation-form');
  function syncFields() {
    const type = sourceType();
    for (const name of ['journal', 'book', 'web']) {
      field(name + '-fields').hidden = type !== (name === 'web' ? 'webpage' : name);
    }
    field('date-fields').hidden = field('web-fields').hidden;
    field('doi-fields').hidden = type === 'webpage';
  }
  let revision = 0;
  function clearResult() {
    revision += 1;
    field('copy').disabled = true;
    field('reference').hidden = field('citations').hidden = true;
    field('empty-reference').hidden = false;
    status('citation-error', '');
    status('copy-status', '');
  }
  form.addEventListener('input', clearResult);
  document.querySelector('.apa-source-types').addEventListener('change', () => {
    syncFields();
    clearResult();
  });
  form.addEventListener('submit', event => { event.preventDefault(); renderCitation(); });
  syncFields();

  field('copy').addEventListener('click', async () => {
    const reference = field('reference');
    const formatted = '<p style="margin:0 0 0 0.5in;text-indent:-0.5in">' + reference.innerHTML + '</p>';
    try {
      try {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([formatted], {type:'text/html'}),
          'text/plain': new Blob([reference.textContent], {type:'text/plain'})
        })]);
      } catch {
        await navigator.clipboard.writeText(reference.textContent);
        status('copy-status', 'Reference copied as plain text. Apply a 0.5-inch hanging indent after pasting.');
        return;
      }
      status('copy-status', 'Reference copied.');
    } catch {
      status('copy-status', 'Could not copy automatically. Select and copy the reference manually.');
    }
  });

  const clean = text => {
    const template = document.createElement('template');
    template.innerHTML = String(text ?? '');
    template.content.querySelectorAll('script,style').forEach(node => node.remove());
    return template.content.textContent.replace(/\s+/g, ' ').trim();
  };
  const lookup = field('lookup');
  lookup.addEventListener('click', async () => {
    const doi = doiFrom(value('doi'));
    if (!doi) { status('lookup-status', 'Enter a valid DOI.'); return; }
    const startingRevision = revision;
    const submitted = value('doi');
    lookup.disabled = true;
    status('lookup-status', 'Looking up DOI…');
    try {
      const response = await fetch('https://api.crossref.org/works/' + encodeURIComponent(doi), {
        credentials:'omit', referrerPolicy:'no-referrer', signal:AbortSignal.timeout(10000)
      });
      if (response.status === 404) { status('lookup-status', 'Crossref could not find this DOI.'); return; }
      if (!response.ok) throw new Error('Crossref request failed');
      const {message: work} = await response.json();
      if (!work?.type) throw new Error('Missing record');
      const type = ({'journal-article':'journal','book':'book','monograph':'book','edited-book':'book'})[work.type];
      if (!type) { status('lookup-status', 'Crossref returned a source type this generator does not support.'); return; }
      if (startingRevision !== revision || submitted !== value('doi')) {
        status('lookup-status', 'Your inputs changed during lookup. Run the lookup again to import the record.');
        return;
      }
      const rawTitle = clean(work.title?.[0]);
      const title = type === 'book' ? rawTitle.replace(/\s+\(\d+(?:st|nd|rd|th) ed\.\)\.?$/i, '') : rawTitle;
      const numberedEdition = rawTitle.slice(title.length).match(/\((\d+)(?:st|nd|rd|th) ed\.\)/i)?.[1];
      const subtitle = clean(work.subtitle?.[0]);
      const dates = [work['published-print'], work.published, work['published-online'], work.issued];
      const year = dates.map(item => item?.['date-parts']?.[0]?.[0]).find(y => /^\d{4}$/.test(y));
      const authorText = (work.author ?? []).map(person =>
        clean(person.name) || [person.family, person.given, person.suffix].map(clean).filter(Boolean).join(', ')
      ).filter(Boolean).join('\n');
      const data = {
        year, authors:authorText, title:subtitle && title && !title.toLowerCase().endsWith(subtitle.toLowerCase())
          ? title + ': ' + subtitle : title,
        journal:type === 'journal' ? clean(work['container-title']?.[0]) : '',
        volume:work.volume, issue:work.issue, pages:work.page,
        'article-number':work['article-number'], publisher:clean(work.publisher),
        edition:/^\d+$/.test(work['edition-number']) ? work['edition-number'] : numberedEdition,
        doiOut:doiFrom(work.DOI ?? '') || doi, url:'', date:'', description:'', site:'', retrieved:''
      };
      for (const [id, entry] of Object.entries(data)) field(id).value = entry ?? '';
      field('type-' + type).checked = true;
      syncFields();
      renderCitation();
      status('lookup-status', 'Crossref details imported. Check them against the original source.');
    } catch {
      status('lookup-status', 'DOI lookup failed. Try again or enter the details manually.');
    } finally {
      lookup.disabled = false;
    }
  });
})();
