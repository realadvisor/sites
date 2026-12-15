/**
 * Extra controls on <EnquiryForm fields>. The crawl records headings and
 * controls; the form posts email, phone and a message textarea under those
 * wire names, and everything else as `field.<label>` under a hidden `section`.
 * enquiryAction folds that into the name and message the CRM already stores.
 */
export type EnquiryField =
  | { kind: 'heading'; label: string }
  | {
      kind: 'field';
      type: string;
      label: string;
      required?: boolean;
      options?: string[];
    };

const MESSAGE_LABELS = new Set(['message', 'votre avis', 'nachricht', 'messaggio', 'mensaje']);
/** Given name. "nombre" is the Spanish given name, not the full name. */
const GIVEN = new Set(['prenom', 'first name', 'vorname', 'nome', 'nombre']);
/** Family name. A bare "nom" / "name" is the full name, not this half. */
const FAMILY = new Set(['nom de famille', 'last name', 'nachname', 'cognome', 'apellidos', 'apellido']);
const FULL = new Set(['nom', 'name']);
const INPUT_TYPES = new Set(['text', 'email', 'tel', 'number', 'search', 'url', 'date']);

/** Same folding as the clone gate: accents, case, asterisks. */
export function labelKey(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[*:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** The posted name of one crawled control. Duplicate labels stay duplicate names; FormData keeps both. */
export function enquiryWireName(field: { type: string; label: string }): string {
  if (field.type === 'email') return 'email';
  if (field.type === 'tel') return 'phone';
  if (field.type === 'textarea' && MESSAGE_LABELS.has(labelKey(field.label))) return 'message';
  return `field.${field.label}`;
}

export function enquiryAutocomplete(field: { type: string; label: string }): string | undefined {
  if (field.type === 'email') return 'email';
  if (field.type === 'tel') return 'tel';
  const key = labelKey(field.label);
  if (GIVEN.has(key)) return 'given-name';
  if (FAMILY.has(key)) return 'family-name';
  if (FULL.has(key)) return 'name';
  return undefined;
}

export type EnquiryControl = {
  name: string;
  inputType: string;
  wide: boolean;
  maxLength?: number;
  autoComplete?: string;
  options: string[];
  choice: boolean;
};

/** How one crawled field renders. Unknown types become text. Radio and checkbox stay choices. */
export function describeEnquiryControl(field: { type: string; label: string; options?: string[] }): EnquiryControl {
  const choice = field.type === 'radio' || field.type === 'checkbox';
  const inputType =
    choice || field.type === 'select' || field.type === 'textarea'
      ? field.type
      : INPUT_TYPES.has(field.type)
        ? field.type
        : 'text';
  const name = enquiryWireName({ type: inputType === 'textarea' ? 'textarea' : field.type, label: field.label });
  const maxLength =
    name === 'message'
      ? 5000
      : inputType === 'email'
        ? 200
        : inputType === 'tel'
          ? 40
          : inputType === 'textarea'
            ? 2000
            : inputType === 'text' || inputType === 'search' || inputType === 'url'
              ? 200
              : undefined;
  return {
    name,
    inputType,
    wide: inputType === 'textarea' || choice,
    maxLength,
    autoComplete: enquiryAutocomplete({ type: inputType, label: field.label }),
    options: field.options ?? [],
    choice,
  };
}

/**
 * Walk the posted form in order. `section` starts a group, `field.<label>`
 * becomes "Label : value" under it. With no `name` input, the name is a given
 * name plus a family name, or a single nom / name. An empty message becomes
 * the grouped block, so a form whose textarea is optional still has one.
 * `section` and `field.*` are dropped. A body with neither is returned as-is.
 */
export function foldEnquiryEntries(entries: [string, string][]): Record<string, string> {
  const groups: { title?: string; lines: string[] }[] = [];
  let current: { title?: string; lines: string[] } = { lines: [] };
  groups.push(current);
  const labelled: { label: string; value: string }[] = [];
  const rest: [string, string][] = [];
  let sawName = false;

  for (const [key, raw] of entries) {
    if (key === 'section') {
      current = { title: raw.trim(), lines: [] };
      groups.push(current);
      continue;
    }
    if (key.startsWith('field.')) {
      const label = key.slice('field.'.length);
      const value = raw.trim();
      if (label && value) {
        labelled.push({ label, value });
        current.lines.push(`${label} : ${value}`);
      }
      continue;
    }
    if (key === 'name' && raw.trim()) sawName = true;
    rest.push([key, raw]);
  }

  const body: Record<string, string> = {};
  for (const [key, value] of rest) body[key] = value;

  if (!sawName) {
    const given = labelled.find((f) => GIVEN.has(labelKey(f.label)));
    const family = labelled.find((f) => FAMILY.has(labelKey(f.label)));
    const full = labelled.find((f) => FULL.has(labelKey(f.label)));
    const composed =
      given && (family || full) ? `${given.value} ${(family ?? full)!.value}` : full?.value || given?.value || family?.value;
    if (composed?.trim()) body.name = composed.trim().slice(0, 100);
  }

  const blocks = groups
    .filter((g) => g.lines.length)
    .map((g) => [g.title, ...g.lines].filter(Boolean).join('\n'));
  const note = (body.message ?? '').trim();
  if (blocks.length) body.message = [blocks.join('\n\n'), note].filter(Boolean).join('\n\n').slice(0, 5000);
  return body;
}
