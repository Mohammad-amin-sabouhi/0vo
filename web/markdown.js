// Small, safe Markdown renderer with code blocks, tables, lists, quotes and links.
(() => {
  const esc = s => String(s ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;');
  const inline = s => esc(s)
    .replace(/`([^`\n]+)`/g, (_, c) => `<code>${c}</code>`)
    .replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, '$1<em>$2</em>')
    .replace(/(^|[\s(])_([^_\n]+)_/g, '$1<em>$2</em>')
    .replace(/~~([^~]+)~~/g, '<del>$1</del>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>')
    .replace(/(^|[\s(])(https?:\/\/[^\s<)]+)/g, '$1<a href="$2" target="_blank" rel="noopener noreferrer">$2</a>');

  function splitRow(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  }

  function render(src) {
    const text = String(src ?? '').replace(/\r\n?/g, '\n');
    const lines = text.split('\n');
    let html = '', i = 0;
    const listStack = [];
    const closeLists = to => { while (listStack.length > to) { html += listStack.pop() === 'ol' ? '</ol>' : '</ul>'; } };
    while (i < lines.length) {
      const line = lines[i];
      const fence = line.match(/^\s*```([\w+#.-]*)\s*$/);
      if (fence) {
        closeLists(0);
        const lang = fence[1] || 'text';
        const buf = [];
        i++;
        while (i < lines.length && !/^\s*```\s*$/.test(lines[i])) buf.push(lines[i++]);
        i++;
        const code = buf.join('\n');
        html += `<div class="codeBlock"><div class="codeHead"><span>${esc(lang)}</span><button type="button" data-do="copycode" data-code="${encodeURIComponent(code)}">Copy</button></div><pre><code>${esc(code)}</code></pre></div>`;
        continue;
      }
      if (/^\s*$/.test(line)) { closeLists(0); i++; continue; }
      if (/^\s*(---|\*\*\*|___)\s*$/.test(line)) { closeLists(0); html += '<hr>'; i++; continue; }
      const h = line.match(/^(#{1,4})\s+(.*)$/);
      if (h) { closeLists(0); html += `<h${h[1].length + 2}>${inline(h[2])}</h${h[1].length + 2}>`; i++; continue; }
      if (/^\s*>/.test(line)) {
        closeLists(0);
        const buf = [];
        while (i < lines.length && /^\s*>/.test(lines[i])) buf.push(lines[i++].replace(/^\s*>\s?/, ''));
        html += `<blockquote>${render(buf.join('\n'))}</blockquote>`;
        continue;
      }
      if (/^\s*\|.*\|\s*$/.test(line) && i + 1 < lines.length && /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)+\|?\s*$/.test(lines[i + 1])) {
        closeLists(0);
        const head = splitRow(line); i += 2;
        let rows = '';
        while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i])) {
          rows += '<tr>' + splitRow(lines[i++]).map(c => `<td>${inline(c)}</td>`).join('') + '</tr>';
        }
        html += `<div class="tableWrap"><table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table></div>`;
        continue;
      }
      const ul = line.match(/^\s*[-*+]\s+(.*)$/);
      const ol = line.match(/^\s*(\d+)[.)]\s+(.*)$/);
      if (ul || ol) {
        const kind = ol ? 'ol' : 'ul';
        if (!listStack.length || listStack[listStack.length - 1] !== kind) {
          if (listStack.length && listStack[listStack.length - 1] !== kind) html += listStack.pop() === 'ol' ? '</ol>' : '</ul>';
          listStack.push(kind); html += kind === 'ol' ? '<ol>' : '<ul>';
        }
        html += `<li>${inline(ol ? ol[2] : ul[1])}</li>`; i++; continue;
      }
      closeLists(0);
      const buf = [];
      while (i < lines.length && !/^\s*$/.test(lines[i]) && !/^\s*(```|#{1,4}\s|>|\||[-*+]\s|\d+[.)]\s|---|\*\*\*)/.test(lines[i])) buf.push(lines[i++]);
      html += `<p>${inline(buf.join('\n')).replaceAll('\n', '<br>')}</p>`;
    }
    closeLists(0);
    return html;
  }
  window.MD = { render, esc, inline };
})();
