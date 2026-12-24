import { SessionData, TextCard } from '../types'

export type ExportResult = { ok: true } | { ok: false; error: string };

/**
 * Triggers a download. The object URL is revoked on a timer rather than immediately
 * after click(), which races the download in Firefox and Safari.
 */
function downloadBlob(blob: Blob, filename: string): ExportResult {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
    return { ok: true };
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error('vsort: download failed:', err);
    return { ok: false, error };
  }
}

const today = () => new Date().toISOString().slice(0, 10);

export function exportSessionToJson(data: SessionData): ExportResult {
  try {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    return downloadBlob(blob, `vsort-session-${today()}.vsort.json`);
  } catch (err) {
    const error = err instanceof Error ? err.message : String(err);
    console.error('vsort: could not serialise session:', err);
    return { ok: false, error };
  }
}

export function exportFactoidsToMarkdown(textCards: TextCard[]): ExportResult {
  let md = '# Simple Affinities\n\n';

  for (const item of textCards) {
    const text = item.text.trim();
    if (text === '') {
      md += `- [${item.color}] *(empty note)*\n`;
      continue;
    }
    // Keep multi-line notes inside their own list item instead of letting the extra
    // lines break out and become separate top-level content.
    const [first, ...rest] = text.split('\n');
    md += `- [${item.color}] ${first}\n`;
    for (const line of rest) {
      md += `  ${line}\n`;
    }
  }

  md += '\n';

  const blob = new Blob([md], { type: 'text/markdown' });
  return downloadBlob(blob, `vsort-notes-${today()}.md`);
}
