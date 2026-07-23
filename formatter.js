/**
 * Converts common Markdown-ish syntax (what an n8n workflow / LLM is likely
 * to produce) into WhatsApp's actual supported text formatting.
 *
 * WhatsApp supports:
 *   *bold*
 *   _italic_
 *   ~strikethrough~
 *   ```monospace```
 *   Bullet lines simply rendered as plain text starting with "• " (no native list markup)
 *
 * It does NOT support: headings (#), numbered auto-lists, tables, links previews via markdown, etc.
 */

function convertInlineFormatting(line) {
  // Bold: **text** or __text__ -> *text*
  line = line.replace(/\*\*(.+?)\*\*/g, '*$1*');
  line = line.replace(/__(.+?)__/g, '*$1*');

  // Strikethrough: ~~text~~ -> ~text~
  line = line.replace(/~~(.+?)~~/g, '~$1~');

  // Italic: single *text* that ISN'T already our bold marker is ambiguous with markdown,
  // so we standardize on underscore for italic input: _text_ stays _text_ (WhatsApp native).

  return line;
}

function convertLine(line) {
  const trimmed = line.trim();

  // Markdown heading -> bold line (no native heading support in WhatsApp)
  const headingMatch = trimmed.match(/^#{1,6}\s+(.*)$/);
  if (headingMatch) {
    return `*${convertInlineFormatting(headingMatch[1])}*`;
  }

  // Bullet list item: "- item" or "* item" -> "• item"
  const bulletMatch = trimmed.match(/^[-*]\s+(.*)$/);
  if (bulletMatch) {
    return `• ${convertInlineFormatting(bulletMatch[1])}`;
  }

  // Numbered list item: keep the number, just fix inline formatting
  const numberedMatch = trimmed.match(/^(\d+)[.)]\s+(.*)$/);
  if (numberedMatch) {
    return `${numberedMatch[1]}. ${convertInlineFormatting(numberedMatch[2])}`;
  }

  return convertInlineFormatting(line);
}

/**
 * Builds the final WhatsApp message text from structured post fields.
 * @param {Object} post
 * @param {string} [post.title]
 * @param {string} post.content
 * @param {string} [post.footer]
 * @returns {string}
 */
function buildWhatsAppMessage({ title, content, footer }) {
  const parts = [];

  if (title && title.trim()) {
    parts.push(`*${convertInlineFormatting(title.trim())}*`);
  }

  if (content && content.trim()) {
    const formattedBody = content
      .split('\n')
      .map(convertLine)
      .join('\n');
    parts.push(formattedBody);
  }

  if (footer && footer.trim()) {
    parts.push(`_${convertInlineFormatting(footer.trim())}_`);
  }

  return parts.join('\n\n').trim();
}

module.exports = { buildWhatsAppMessage, convertLine, convertInlineFormatting };
