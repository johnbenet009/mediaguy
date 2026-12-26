export const escapeSongHtml = (value: string) => value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\n/g, '<br>');

export const sanitizeSongHtml = (html: string) => {
  const parsed = new DOMParser().parseFromString(html, 'text/html');
  const cleanNode = (node: Node, depth = 0): string => {
    if (depth > 40) return escapeSongHtml(node.textContent || '');
    if (node.nodeType === Node.TEXT_NODE) return escapeSongHtml(node.textContent || '').replace(/&amp;amp;/g, '&amp;').replace(/&amp;lt;/g, '&lt;').replace(/&amp;gt;/g, '&gt;');
    if (!(node instanceof HTMLElement)) return '';
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED'].includes(node.tagName)) return '';
    const children = Array.from(node.childNodes).map(child => cleanNode(child, depth + 1)).join('');
    if (node.tagName === 'BR') return '<br>';
    if (['DIV', 'P'].includes(node.tagName)) return children === '<br>' ? '<br>' : `${children}<br>`;
    if (['B', 'STRONG', 'I', 'EM', 'U'].includes(node.tagName)) return `<${node.tagName.toLowerCase()}>${children}</${node.tagName.toLowerCase()}>`;
    if (node.tagName === 'SPAN') {
      const color = node.style.color;
      const safeColor = /^#[0-9a-f]{3,8}$/i.test(color) || /^rgb\([\d\s,]+\)$/i.test(color) ? color : '';
      const styles = [safeColor ? `color:${safeColor}` : '', node.style.fontWeight === 'bold' || Number(node.style.fontWeight) >= 600 ? 'font-weight:bold' : '', node.style.fontStyle === 'italic' ? 'font-style:italic' : '', node.style.textDecorationLine.includes('underline') || node.style.textDecoration.includes('underline') ? 'text-decoration:underline' : ''].filter(Boolean).join(';');
      return styles ? `<span style="${styles}">${children}</span>` : children;
    }
    return children;
  };
  return Array.from(parsed.body.childNodes).map(node => cleanNode(node)).join('');
};

