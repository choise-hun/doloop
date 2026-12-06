import React from 'react';
import styles from './DocViewer.module.css';

// Keep the Markdown subset in React text nodes. Link/image tokens stay literal.
const inlineTokens = /(!?\[[^\[\]\n]*\](?:\([^\n()[\]]*\)|\[[^\[\]\n]*\])|\x60[^\x60]+\x60|\*\*[^*]+\*\*|__[^_]+__|\*[^*]+\*|_[^_]+_)/g;
function inline(text: string) {
  return text.split(inlineTokens).map((part, index) => {
    if (index % 2 === 0 || part.startsWith('[') || part.startsWith('![')) return part;
    if (part.startsWith('`')) return <code key={index}>{part.slice(1, -1)}</code>;
    if (part.startsWith('**') || part.startsWith('__')) return <strong key={index}>{part.slice(2, -2)}</strong>;
    return <em key={index}>{part.slice(1, -1)}</em>;
  });
}

const heading = /^(#{1,6})[ \t]+(.+)$/;
const fence = /^[ \t]{0,3}(`{3,}|~{3,})/;
const listItem = /^[ \t]{0,3}([-+*]|\d{1,9}\.)[ \t]+(.+)$/;

function markdown(text: string) {
  const lines = text.replace(/\r\n?/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let index = 0;
  while (index < lines.length) {
    const key = index;
    const line = lines[index++];
    if (!line.trim()) continue;
    const code = fence.exec(line);
    const title = heading.exec(line);
    const item = listItem.exec(line);
    if (code) {
      const delimiter = code[1];
      const closesFence = (candidate: string) => {
        const end = fence.exec(candidate);
        return end && end[1][0] === delimiter[0] && end[1].length >= delimiter.length &&
          !candidate.slice(end[0].length).trim();
      };
      const body: string[] = [];
      while (index < lines.length && !closesFence(lines[index])) body.push(lines[index++]);
      if (index < lines.length) index++;
      blocks.push(<pre key={key}><code>{body.join('\n')}</code></pre>);
    } else if (title) {
      blocks.push(React.createElement('h' + title[1].length, { key }, inline(title[2])));
    } else if (item) {
      const ordered = item[1].endsWith('.');
      const items = [<li key={key}>{inline(item[2])}</li>];
      while (index < lines.length) {
        const next = listItem.exec(lines[index]);
        if (!next || next[1].endsWith('.') !== ordered) break;
        items.push(<li key={index++}>{inline(next[2])}</li>);
      }
      blocks.push(ordered ? <ol key={key} start={Number.parseInt(item[1], 10)}>{items}</ol> : <ul key={key}>{items}</ul>);
    } else {
      const paragraph = [line];
      while (index < lines.length && lines[index].trim() &&
          !heading.test(lines[index]) && !fence.test(lines[index]) && !listItem.test(lines[index])) {
        paragraph.push(lines[index++]);
      }
      blocks.push(<p key={key}>{inline(paragraph.join('\n'))}</p>);
    }
  }
  return blocks;
}

export function NoteTextPreview({ text, mime }: { text: string; mime: string }) {
  return mime === 'text/markdown'
    ? <article className={styles.noteText}>{markdown(text)}</article>
    : <pre className={styles.noteText}>{text}</pre>;
}
