(() => {
  const main = document.querySelector('main');
  const original = [...main.querySelectorAll(':scope > section')];
  const labels = { about: 'Introduction', research: 'About', contact: 'Contact', publications: 'Publications', experience: 'Experience', skills: 'Skills', media: 'Media' };
  const palettes = {
    'Original · Cocoa and blue': ['#f8f7f2', '#542817', '#a9c0df'],
    'Botanical · Forest and sage': ['#f7f7ec', '#254738', '#c4d3ba'],
    'Terracotta · Clay and blush': ['#fff7f0', '#793d2d', '#f0c4b4'],
    'Nightfall · Navy and lilac': ['#f7f6fd', '#293451', '#c9c8e8']
  };
  const initial = {
    name: document.title, description: document.querySelector('meta[name=description]').content,
    orcid: '0009-0006-5490-4306', shape: 'angular', colors: Object.values(palettes)[0],
    sections: original.map(node => ({ id: node.id, label: labels[node.id] || node.id,
      placement: 'home', html: node.outerHTML }))
  };
  const previewKey = 'portfolio-builder-preview';
  const page = new URLSearchParams(location.search);
  const isPreview = page.get('preview') === '1';
  let current = { revision: 0, site: null };
  let draft;
  let token;
  let tab = 'Profile';
  let message;

  function el(tag, value, attrs = {}) {
    const node = document.createElement(tag);
    if (value != null) node.textContent = value;
    for (const [key, val] of Object.entries(attrs)) node.setAttribute(key, val);
    return node;
  }
  function safeUrl(value, image = false) {
    if (!value?.trim()) return false;
    if (image && /^data:image\/(png|jpeg|webp|gif);base64,[a-z\d+/=]+$/i.test(value)) return true;
    try {
      const url = new URL(value, document.baseURI);
      return (image ? ['https:', 'http:'] : ['https:', 'http:', 'mailto:', 'tel:']).includes(url.protocol);
    } catch { return false; }
  }
  const allowedTags = new Set('SECTION DIV ARTICLE P H1 H2 H3 H4 H5 H6 SPAN IMG A BUTTON UL OL LI STRONG EM B I BR SMALL FIGURE FIGCAPTION SVG PATH TIME BLOCKQUOTE'.split(' '));
  function sectionNode(section) {
    const doc = new DOMParser().parseFromString(section.html, 'text/html');
    const node = doc.body.firstElementChild;
    if (node?.tagName !== 'SECTION') return el('section', null, { id: section.id });
    for (const child of [node, ...node.querySelectorAll('*')]) {
      if (!allowedTags.has(child.tagName.toUpperCase())) { child.remove(); continue; }
      for (const attr of [...child.attributes]) {
        if (!/^(class|id|href|src|alt|title|role|type|target|rel|hidden|loading|width|height|viewbox|d|fill|stroke|tabindex|aria-[\w-]+|data-[\w-]+)$/i.test(attr.name)) child.removeAttribute(attr.name);
        if (/^(href|src|data-(modal-link|link|peek-url|peek-pdf))$/i.test(attr.name) &&
          !safeUrl(attr.value, attr.name === 'src')) child.removeAttribute(attr.name);
      }
      if (child.tagName === 'A' && child.target === '_blank') child.rel = 'noopener noreferrer';
    }
    node.id = section.id;
    return node;
  }

  function apply(site) {
    window.portfolioProfile = site;
    const root = document.documentElement;
    root.dataset.portfolioShape = site.shape;
    ['--cream', '--brown', '--blue'].forEach((key, i) => root.style.setProperty(key, site.colors[i]));
    root.style.setProperty('--brown-dark', 'color-mix(in srgb, var(--brown) 70%, black)');
    document.title = site.name;
    document.querySelector('meta[name=description]').content = site.description;
    const sectionId = page.get('page');
    const selected = site.sections.find(section => section.id === sectionId && section.placement === 'page');
    if (selected) document.title = selected.label + ' | ' + site.name;
    main.replaceChildren();
    const nav = document.querySelector('.nav');
    const home = new URL(location.href);
    home.search = '';
    home.hash = '';
    if (isPreview) home.searchParams.set('preview', '1');
    nav.replaceChildren(el('a', 'Home', { href: home.href }));
    site.sections.forEach(section => {
      const node = sectionNode(section);
      node.hidden = selected ? section !== selected : section.placement !== 'home';
      main.append(node);
      if (section.placement === 'hidden') return;
      const link = new URL(home);
      if (section.placement === 'page') link.searchParams.set('page', section.id);
      else link.hash = section.id;
      const anchor = el('a', section.label, { href: link.href });
      if (selected === section) anchor.setAttribute('aria-current', 'page');
      nav.append(el('span', '·', { 'aria-hidden': 'true' }), anchor);
    });
    document.querySelector('.site-footer p').replaceChildren(document.createTextNode('© '),
      el('span', new Date().getFullYear(), { id: 'year' }), document.createTextNode(' ' + site.name));
    if (site.fresh) document.querySelector('link[rel=icon]')?.remove();
  }

  async function api(path, method = 'GET', payload) {
    const headers = {};
    if (payload) headers['Content-Type'] = 'application/json';
    if (token) headers.Authorization = 'Bearer ' + token;
    const response = await fetch('api/' + path, { method, headers, body: payload && JSON.stringify(payload), cache: 'no-store' });
    if (!response.headers.get('content-type')?.includes('application/json')) {
      throw new Error('Start the portfolio server to use the editor.');
    }
    const result = await response.json();
    if (!response.ok) throw new Error(result.error);
    return result;
  }

  const dialog = el('dialog', null, { class: 'portfolio-studio', 'aria-labelledby': 'studio-title' });
  function button(label, action, className = '') {
    const node = el('button', label, { type: 'button', class: className });
    node.onclick = action;
    return node;
  }
  function field(label, value, change, { type = 'text', options, attrs = {} } = {}) {
    const node = el('label', label);
    const control = el(options ? 'select' : type === 'textarea' ? 'textarea' : 'input', null, attrs);
    if (options) for (const [key, title] of options) control.append(el('option', title, { value: key }));
    else if (type !== 'textarea') control.type = type;
    control.value = value || '';
    control.oninput = () => change(control.value, control);
    node.append(control);
    return node;
  }

  function frame(title, explanation) {
    const heading = el('div', null, { class: 'row spread' });
    heading.append(el('h2', title, { id: 'studio-title' }), button('Close', () => dialog.close()));
    message = el('p', '', { class: 'message', role: 'status' });
    dialog.replaceChildren(heading, el('p', explanation, { class: 'hint' }), message);
  }

  function login() {
    frame('Unlock website editor', 'Enter the password configured for this site.');
    const form = el('form');
    const pass = field('Editor password', '', () => {}, { type: 'password', attrs: { required: '', autocomplete: 'current-password' } });
    const submit = el('button', 'Unlock', { type: 'submit', class: 'primary' });
    form.append(pass, submit);
    dialog.append(form);
    form.onsubmit = async event => {
      event.preventDefault();
      submit.disabled = true;
      try {
        token = (await api('login', 'POST', { password: pass.querySelector('input').value })).token;
        current = await api('site');
        draft = structuredClone(current.site || initial);
        studio();
      } catch (error) { message.textContent = error.message; }
      finally { submit.disabled = false; }
    };
  }

  function makeSection(id, title, body, placement = 'home') {
    const section = el('section', null, { id, class: 'section custom-section' });
    const content = el('div', null, { class: 'content-wrap' });
    content.append(el('h1', title), el('p', body));
    section.append(content);
    return { id, label: title, placement, html: section.outerHTML };
  }

  function freshSite() {
    if (!confirm('Replace this draft with a blank portfolio? The published site stays visible until you publish.')) return;
    const publications = structuredClone(initial.sections.find(section => section.id === 'publications'));
    publications.placement = 'hidden';
    const intro = sectionNode(makeSection('about', 'Your name', 'Write a short introduction.'));
    intro.querySelector('h1').className = 'starter-name';
    intro.querySelector('p').className = 'hero-text';
    const about = sectionNode(makeSection('research', 'About', 'Add your biography.'));
    about.querySelector('p').className = 'starter-bio';
    const headshot = el('img', null, { class: 'headshot-img', hidden: '', alt: 'Portrait' });
    about.querySelector('.content-wrap').append(headshot);
    const links = el('section', null, { id: 'contact', class: 'hero-contact-bar' });
    draft = { name: 'Your name', description: '', orcid: '', shape: 'angular',
      colors: [...initial.colors], fresh: true,
      sections: [
        { id: 'about', label: 'Introduction', placement: 'home', html: intro.outerHTML },
        { id: 'research', label: 'About', placement: 'home', html: about.outerHTML },
        { id: 'contact', label: 'Contact', placement: 'hidden', html: links.outerHTML },
        publications,
        makeSection('projects', 'Projects', 'Describe a project or add a link.', 'hidden'),
        makeSection('teaching', 'Teaching', 'List your courses or describe your teaching.', 'hidden'),
        makeSection('experience', 'Experience', 'Add a role or affiliation.', 'hidden')
      ] };
    tab = 'Profile';
    studio();
  }

  function update(id, callback) {
    const section = draft.sections.find(item => item.id === id);
    if (!section) return;
    const node = sectionNode(section);
    callback(node, section);
    section.html = node.outerHTML;
  }

  function photoPicker(change) {
    const label = el('label', 'Upload a photo (up to 2 MB)');
    const input = el('input', null, { type: 'file', accept: 'image/jpeg,image/png,image/webp,image/gif' });
    input.onchange = () => {
      const file = input.files[0];
      if (!file) return;
      if (file.size > 2_000_000 || !/^image\/(jpeg|png|webp|gif)$/.test(file.type)) {
        message.textContent = 'Choose a JPG, PNG, WebP or GIF under 2 MB.';
        return;
      }
      const reader = new FileReader();
      reader.onload = () => { change(reader.result); message.textContent = 'Photo added to your draft.'; };
      reader.onerror = () => { message.textContent = 'Could not read the photo.'; };
      reader.readAsDataURL(file);
    };
    label.append(input);
    return label;
  }

  function profile() {
    const find = (id, selector) => {
      const section = draft.sections.find(item => item.id === id);
      return section && sectionNode(section).querySelector(selector);
    };
    const hero = find('about', '.hero-text');
    const bio = find('research', '.about-text, .starter-bio');
    const photo = find('research', '.headshot-img');
    const photoChange = value => update('research', node => {
      const img = node.querySelector('.headshot-img');
      if (!img) return;
      if (safeUrl(value, true)) img.src = value;
      else img.removeAttribute('src');
      img.hidden = !img.hasAttribute('src');
    });
    dialog.append(
      field('Name', draft.name, value => {
        draft.name = value;
        update('about', node => { const title = node.querySelector('.starter-name'); if (title) title.textContent = value; });
      }),
      field('Site description for search engines', draft.description, value => { draft.description = value; }),
      field('ORCID iD', draft.orcid, value => {
        draft.orcid = value.trim().replace(/^https?:\/\/orcid\.org\//i, '').toUpperCase();
        const publications = draft.sections.find(section => section.id === 'publications');
        if (draft.fresh && draft.orcid && publications?.placement === 'hidden') publications.placement = 'home';
      }, { attrs: { placeholder: '0000-0000-0000-000X' } })
    );
    if (hero) dialog.append(field('Short introduction', [...hero.querySelectorAll('.hero-line')].map(line => line.textContent.trim()).join(' ') || hero.textContent.trim(),
      value => update('about', node => { node.querySelector('.hero-text').textContent = value; }), { type: 'textarea' }));
    if (bio) dialog.append(field('Biography', [...bio.querySelectorAll('p')].map(p => p.textContent.trim()).join('\n\n') || bio.textContent.trim(),
      value => update('research', node => {
        const target = node.querySelector('.about-text, .starter-bio');
        if (target.matches('p')) target.textContent = value;
        else target.replaceChildren(...value.split(/\n\s*\n/).map(line => el('p', line)));
      }), { type: 'textarea' }));
    if (photo) {
      const src = photo.getAttribute('src') || '';
      dialog.append(field('Headshot URL', src.startsWith('data:') ? '' : src, photoChange, { attrs: { placeholder: src.startsWith('data:') ? 'Uploaded photo' : 'https://…' } }),
        photoPicker(photoChange), field('Headshot description', photo.alt, value => update('research', node => { node.querySelector('.headshot-img').alt = value; })));
    }
    const contact = draft.sections.find(section => section.id === 'contact');
    if (contact) {
      const links = [...sectionNode(contact).querySelectorAll('a')];
      dialog.append(field('Email and social links · one per line as Label | URL',
        links.map(link => link.textContent.trim() + ' | ' + link.getAttribute('href')).join('\n'),
        value => update('contact', (node, section) => {
          const next = value.split('\n').map(line => line.split('|').map(part => part.trim()))
            .filter(([label, url]) => label && safeUrl(url));
          node.replaceChildren();
          next.forEach(([label, url], i) => {
            if (i) node.append(el('span', '|', { 'aria-hidden': 'true' }));
            const originalLink = links.find(link => link.getAttribute('href') === url);
            if (originalLink) {
              const copy = originalLink.cloneNode(true);
              copy.textContent = label;
              node.append(copy);
            } else node.append(el('a', label, { href: url }));
          });
          if (draft.fresh && next.length && section.placement === 'hidden') section.placement = 'home';
        }), { type: 'textarea', attrs: { placeholder: 'Email | mailto:you@example.com\nLinkedIn | https://linkedin.com/in/…' } }));
    }
    dialog.append(button('Start a blank portfolio', freshSite));
  }

  function design() {
    const swatches = el('div', null, { class: 'row' });
    for (const [name, colors] of Object.entries(palettes)) {
      swatches.append(button(name, () => { draft.colors = [...colors]; studio(); }));
    }
    dialog.append(el('h3', 'Ready-made palettes'), swatches);
    const controls = el('div', null, { class: 'row' });
    ['Background', 'Primary', 'Accent'].forEach((label, i) => controls.append(
      field(label, draft.colors[i], value => { draft.colors[i] = value; }, { type: 'color' })));
    dialog.append(controls, field('Shape', draft.shape, value => { draft.shape = value; }, {
      options: [['angular', 'Angular · original square edges'], ['curved', 'Curved · rounded sections and cards']]
    }));
  }

  function editContent(section, panel) {
    const node = sectionNode(section);
    const save = () => { section.html = node.outerHTML; };
    const walker = document.createTreeWalker(node, NodeFilter.SHOW_TEXT);
    let text;
    while ((text = walker.nextNode())) {
      if (!text.textContent.trim() || text.parentElement.closest('#orcid-status, #publication-carousel')) continue;
      const part = text;
      const parent = part.parentElement;
      const label = /^H[1-6]$/.test(parent.tagName) ? 'Heading' : parent.closest('a') ? 'Link text' : parent.closest('button') ? 'Button text' : 'Text';
      panel.append(field(label, part.textContent.trim().replace(/\s{2,}/g, ' '), value => {
        part.textContent = value;
        save();
      }, { type: part.textContent.trim().length > 90 ? 'textarea' : 'text' }));
    }
    const attributes = {
      href: 'Link URL', src: 'Image URL', alt: 'Image description', title: 'Tooltip',
      'data-modal-title': 'Popup heading', 'data-modal-role': 'Popup role', 'data-modal-dates': 'Popup dates',
      'data-modal-body': 'Popup text', 'data-modal-link': 'Popup link', 'data-peek-title': 'Preview heading',
      'data-peek-body': 'Preview text', 'data-peek-url': 'Preview link', 'data-peek-pdf': 'Preview PDF'
    };
    for (const element of node.querySelectorAll('*')) {
      for (const [attr, label] of Object.entries(attributes)) {
        if (!element.hasAttribute(attr)) continue;
        const value = element.getAttribute(attr);
        panel.append(field(label, value.startsWith('data:image/') ? '' : value, next => {
          if (next) element.setAttribute(attr, next);
          else element.removeAttribute(attr);
          save();
        }, { type: attr.endsWith('-body') ? 'textarea' : 'text' }));
      }
    }
    const actions = el('div', null, { class: 'row' });
    for (const [label, tag, value, attrs] of [
      ['Add paragraph', 'p', 'New paragraph', {}],
      ['Add heading', 'h2', 'New heading', {}],
      ['Add link', 'a', 'New link', { href: 'https://example.com' }],
      ['Add image', 'img', null, { src: 'https://example.com/photo.jpg', alt: 'Image description' }]
    ]) {
      actions.append(button(label, () => {
        (node.querySelector('.content-wrap') || node).append(el(tag, value, attrs));
        save();
        panel.replaceChildren();
        editContent(section, panel);
      }));
    }
    const advanced = el('details');
    advanced.append(el('summary', 'Advanced · section markup'),
      field('HTML', section.html, value => { section.html = value; }, { type: 'textarea' }),
      button('Refresh content fields', () => { panel.replaceChildren(); editContent(section, panel); }));
    panel.append(actions, advanced);
  }

  function sections() {
    dialog.append(el('p', 'Choose where each section appears, then open it to edit the content. Hidden sections stay in your draft for reuse.', { class: 'hint' }));
    draft.sections.forEach((section, i) => {
      const details = el('details');
      const summary = el('summary', section.label + ' · ' + ({ home: 'Home', page: 'Own page', hidden: 'Hidden' })[section.placement]);
      const row = el('div', null, { class: 'row' });
      const move = offset => {
        [draft.sections[i], draft.sections[i + offset]] = [draft.sections[i + offset], draft.sections[i]];
        studio();
      };
      const up = button('Move up', () => move(-1));
      const down = button('Move down', () => move(1));
      up.disabled = i === 0;
      down.disabled = i === draft.sections.length - 1;
      row.append(up, down, button('Delete section', () => {
        if (confirm('Delete “' + section.label + '” from this draft?')) {
          draft.sections.splice(i, 1);
          studio();
        }
      }));
      const content = el('div');
      details.append(summary,
        field('Navigation label', section.label, value => { section.label = value; summary.textContent = value; }),
        field('Placement', section.placement, value => { section.placement = value; }, {
          options: [['home', 'On the home page'], ['page', 'On its own page'], ['hidden', 'Hidden']]
        }), row, content);
      details.addEventListener('toggle', () => { if (details.open && !content.children.length) editContent(section, content); });
      if (section.id === 'publications') {
        const publicationSettings = el('div');
        publicationSettings.append(field('Publication source', draft.publicationMode || 'orcid',
          value => { draft.publicationMode = value; }, {
            options: [['orcid', 'Import from ORCID'], ['manual', 'Use my manual list']]
          }), field('Manual or fallback publications · one per line', draft.publicationsText || '',
          value => { draft.publicationsText = value; }, {
            type: 'textarea', attrs: { placeholder: 'Title | Authors | Journal | Year | https://…' }
          }));
        details.insertBefore(publicationSettings, content);
      }
      dialog.append(details);
    });
    dialog.append(button('Add a custom section', () => {
      const title = prompt('What should the section be called?')?.trim();
      if (!title) return;
      const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
      const base = 'section-' + (slug || 'custom');
      let id = base;
      let suffix = 1;
      while (draft.sections.some(section => section.id === id)) id = base + '-' + ++suffix;
      draft.sections.push(makeSection(id, title, 'Add your content here.'));
      studio();
      dialog.querySelector('details:last-of-type').open = true;
    }));
  }

  function studio() {
    frame('Website editor', 'Changes stay in this editor until you choose Publish changes.');
    const navigation = el('div', null, { class: 'row', 'aria-label': 'Editor screens' });
    for (const name of ['Profile', 'Design', 'Sections']) {
      const control = button(name, () => { tab = name; studio(); });
      control.setAttribute('aria-pressed', String(tab === name));
      if (tab === name) control.className = 'primary';
      navigation.append(control);
    }
    dialog.append(navigation);
    ({ Profile: profile, Design: design, Sections: sections })[tab]();
    const row = el('div', null, { class: 'row' });
    const publish = button('Publish changes', async () => {
      publish.disabled = true;
      message.textContent = 'Publishing…';
      try {
        await api('site', 'PUT', { revision: current.revision, site: draft });
        location.reload();
      } catch (error) { message.textContent = error.message; dialog.scrollTop = 0; }
      finally { publish.disabled = false; }
    }, 'primary');
    row.append(button('Preview draft', () => {
      try {
        sessionStorage.setItem(previewKey, JSON.stringify(draft));
        const preview = new URL(location.href);
        preview.search = '?preview=1';
        preview.hash = '';
        const windowHandle = window.open(preview, '_blank');
        if (!windowHandle) throw new Error('The browser blocked the preview window.');
        windowHandle.opener = null;
      } catch (error) { message.textContent = error.message; dialog.scrollTop = 0; }
    }), publish);
    dialog.append(row);
    dialog.scrollTop = 0;
  }

  async function start() {
    try {
      current = await api('site');
      if (isPreview) {
        const preview = JSON.parse(sessionStorage.getItem(previewKey));
        if (preview) current.site = preview;

      }
      if (current.site) apply(current.site);
    } catch (error) { console.warn(error.message); }
    const legacy = el('script', null, { src: 'script.js' });
    document.body.append(legacy);
    if (location.hash) requestAnimationFrame(() => document.getElementById(location.hash.slice(1))?.scrollIntoView());
    if (isPreview) return;
    const edit = button('✎ Edit site', () => {
      if (draft) studio();
      else login();
      dialog.showModal();
    }, 'portfolio-edit');
    document.body.append(edit, dialog);
  }
  start();
})();
