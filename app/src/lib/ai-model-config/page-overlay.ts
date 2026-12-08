// Extract fal's own UI overlay from a model page's embedded HTML. The page
// ships the playground config inline: per-field `ui: { important }` flags
// (main area vs "More"), plus enums/defaults the queue openapi.json omits
// (e.g. aspect_ratio choices, image_size presets). Consuming fal's curation
// directly is the only way to match their display exactly.

export interface OverlayField {
  important?: boolean;
  enum?: Array<string | number | boolean>;
  default?: unknown;
  type?: string;
}

export interface PageOverlay {
  /** Top-level input fields with fal's UI metadata, keyed by field name. */
  fields: Record<string, OverlayField>;
}

/** Find every balanced {...} block that starts right after `"properties":`. */
function propertiesBlocks(unescaped: string): Array<Record<string, unknown>> {
  const blocks: Array<Record<string, unknown>> = [];
  const marker = '"properties":';
  let idx = unescaped.indexOf(marker);
  while (idx !== -1) {
    const start = idx + marker.length;
    if (unescaped[start] === '{') {
      const end = balancedEnd(unescaped, start);
      if (end !== -1) {
        try {
          blocks.push(JSON.parse(unescaped.slice(start, end + 1)));
        } catch {
          /* skip malformed block */
        }
      }
    }
    idx = unescaped.indexOf(marker, idx + 1);
  }
  return blocks;
}

/** Index of the brace closing the one at `start`, -1 when unbalanced. */
function balancedEnd(s: string, start: number): number {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < s.length; i++) {
    const ch = s[i];
    if (escaped) {
      escaped = false;
      continue;
    }
    if (ch === '\\') {
      escaped = true;
      continue;
    }
    if (ch === '"') {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth === 0) return i;
    }
  }
  return -1;
}

export function extractPageOverlay(html: string): PageOverlay | null {
  // The config is embedded as an escaped JSON string: \"properties\":{…}
  const unescaped = html.includes('\\"properties\\":')
    ? html.replace(/\\"/g, '"')
    : html;

  const blocks = propertiesBlocks(unescaped);
  // Input schema = the properties block containing a prompt field; output
  // schemas (video/images/…) don't.
  const input =
    blocks.find((b) => typeof b.prompt === 'object') ?? blocks[0] ?? null;
  if (!input) return null;

  const fields: Record<string, OverlayField> = {};
  for (const [name, raw] of Object.entries(input)) {
    if (!raw || typeof raw !== 'object') continue;
    const prop = raw as Record<string, unknown>;
    const overlay: OverlayField = {};
    const ui = prop.ui as Record<string, unknown> | undefined;
    if (ui && ui.important === true) overlay.important = true;
    if (Array.isArray(prop.enum)) {
      overlay.enum = prop.enum as OverlayField['enum'];
    } else {
      // Unions keep the enum on a branch (image_size): take the first
      // branch that declares one so the field can render as a select.
      for (const combiner of ['anyOf', 'oneOf'] as const) {
        const branches = prop[combiner];
        if (!Array.isArray(branches)) continue;
        const withEnum = branches.find(
          (b) => b && typeof b === 'object' && Array.isArray((b as any).enum)
        ) as Record<string, unknown> | undefined;
        if (withEnum) {
          overlay.enum = withEnum.enum as OverlayField['enum'];
          break;
        }
      }
    }
    if ('default' in prop) overlay.default = prop.default;
    if (typeof prop.type === 'string') overlay.type = prop.type;
    fields[name] = overlay;
  }

  return { fields };
}
