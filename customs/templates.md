---
layout: default
title: Custom Templates
permalink: /templates/
---

# Customization Templates

Select a template to view its full-size image, or download it for your customization request.

<style>
.sob-template-library { --template-border: #426176; --template-accent: #a1c5db; }
.sob-template-library .template-toolbar { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; margin: 0 0 14px; }
.sob-template-library .template-search { flex: 1 1 220px; min-width: 0; padding: 9px 12px; border: 1px solid var(--template-border); border-radius: 5px; font: inherit; color: inherit; background: transparent; }
.sob-template-library .template-search::placeholder { color: inherit; opacity: .65; }
.sob-template-library .template-nav { display: flex; flex-wrap: wrap; gap: 7px; margin: 0 0 24px; }
.sob-template-library .template-nav a, .sob-template-library a.template-download { display: inline-flex; align-items: center; justify-content: center; padding: 7px 11px; border: 1px solid var(--template-border); border-radius: 5px; color: inherit; text-decoration: none; font-size: .9rem; }
.sob-template-library a.template-download { background: #173747; color: #e0f1fa; font-weight: 600; }
.sob-template-library a.template-download:hover, .sob-template-library .template-nav a:hover { border-color: var(--template-accent); }
.sob-template-library .template-grid { display: grid; grid-template-columns: repeat(3, minmax(0,1fr)); gap: 12px; align-items: stretch; }
.sob-template-library .template-section { margin: 0 0 26px; scroll-margin-top: 20px; }
.sob-template-library .template-card { display: flex; flex-direction: column; min-width: 0; border: 1px solid var(--template-border); border-radius: 6px; overflow: hidden; scroll-margin-top: 20px; }
.sob-template-library .template-preview { display: flex; align-items: center; justify-content: center; height: 150px; padding: 8px; box-sizing: border-box; background: #626262; border-bottom: 1px solid var(--template-border); }
.sob-template-library .template-preview img { display: block; width: 100%; height: 100%; max-width: 100%; max-height: 100%; object-fit: contain; margin: 0; border: 0; border-radius: 0; }
.sob-template-library .template-info { padding: 10px; display: flex; flex-direction: column; gap: 6px; flex: 1; }
.sob-template-library .template-info h3 { font-size: .98rem; line-height: 1.35; margin: 0; overflow-wrap: anywhere; }
.sob-template-library .template-meta { font-size: .8rem; opacity: .75; margin: 0 0 4px; }
.sob-template-library .template-info a.template-download { margin-top: auto; }
.sob-template-library [hidden] { display: none !important; }
.sob-template-library a:focus-visible, .sob-template-library input:focus-visible { outline: 2px solid var(--template-accent); outline-offset: 2px; }
@media (max-width: 900px) { .sob-template-library .template-grid { grid-template-columns: repeat(2,minmax(0,1fr)); } }
@media (max-width: 520px) { .sob-template-library .template-grid { grid-template-columns: 1fr; } }
</style>

<div class="sob-template-library" id="template-library">
  <div class="template-toolbar">
    <input type="search" class="template-search" id="template-search" placeholder="Search templates..." aria-label="Search templates" hidden>
    <a class="template-download" href="{{ '/downloads/templates/all-customization-templates.zip' | relative_url }}" download>Download All Templates (ZIP)</a>
  </div>
  <nav class="template-nav" aria-label="Template categories">
    {% for category in site.data.templates %}
      <a href="#{{ category.id }}">{{ category.name | escape }}</a>
    {% endfor %}
  </nav>
  <p id="template-no-results" role="status" hidden>No matching templates found.</p>
  {% for category in site.data.templates %}
  <section id="{{ category.id }}" class="template-section" data-category="{{ category.name | escape }}">
    <h2>{{ category.name | escape }}</h2>
    <div class="template-grid">
      {% for template in category.items %}
      <article class="template-card" id="{{ template.id }}">
        <a class="template-preview" href="{{ template.file | relative_url }}" target="_blank" rel="noopener" aria-label="View full-size {{ template.name | escape }}">
          <img src="{{ template.file | relative_url }}" alt="{{ template.name | escape }} template" loading="lazy" width="{{ template.width }}" height="{{ template.height }}">
        </a>
        <div class="template-info">
          <h3>{{ template.name | escape }}</h3>
          <p class="template-meta">{{ template.format }} · {{ template.width }} × {{ template.height }}</p>
          <a class="template-download" href="{{ template.file | relative_url }}" download aria-label="Download {{ template.name | escape }}">Download</a>
        </div>
      </article>
      {% endfor %}
    </div>
  </section>
  {% endfor %}
</div>

<script>
(function () {
  const library = document.getElementById('template-library');
  if (!library) return;
  const search = library.querySelector('#template-search');
  const noResults = library.querySelector('#template-no-results');
  const sections = [...library.querySelectorAll('.template-section')];
  search.hidden = false;
  function filter() {
    const terms = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let visible = 0;
    sections.forEach(section => {
      let count = 0;
      section.querySelectorAll('.template-card').forEach(card => {
        const haystack = (section.dataset.category + ' ' + card.querySelector('h3').textContent + ' ' + card.id.replace(/-/g, ' ')).toLowerCase();
        const matches = terms.every(term => haystack.includes(term));
        card.hidden = !matches;
        if (matches) count++;
      });
      section.hidden = count === 0;
      visible += count;
    });
    noResults.hidden = visible !== 0;
  }
  search.addEventListener('input', filter);
  library.querySelectorAll('.template-nav a').forEach(link => {
    link.addEventListener('click', () => { search.value = ''; filter(); });
  });
})();
</script>
