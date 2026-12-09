/**
 * A ticket as lines, shared by the on-screen preview and the ESC/POS encoder, so what the
 * kitchen sees on paper is what the preview showed.
 */
export type TicketLine =
  | { kind: 'text'; text: string; bold?: boolean; big?: boolean; align?: 'left' | 'center'; invert?: boolean; indent?: boolean }
  | { kind: 'pair'; left: string; right: string; bold?: boolean; big?: boolean }
  | { kind: 'rule' }
  | { kind: 'gap' };

/** Characters per line in font A: 48 on 80 mm paper, 32 on 58 mm. */
export type PaperWidth = 48 | 32;

const ESC = 0x1b;
const GS = 0x1d;

/** Code page 865 (Nordic), ESC t 5 on Epson-compatible printers: covers æ ø å and common accents. */
const CP865: Record<string, number> = {
  Ç: 0x80,
  ü: 0x81,
  é: 0x82,
  â: 0x83,
  ä: 0x84,
  à: 0x85,
  å: 0x86,
  ç: 0x87,
  ê: 0x88,
  ë: 0x89,
  è: 0x8a,
  ï: 0x8b,
  î: 0x8c,
  ì: 0x8d,
  Ä: 0x8e,
  Å: 0x8f,
  É: 0x90,
  æ: 0x91,
  Æ: 0x92,
  ô: 0x93,
  ö: 0x94,
  ò: 0x95,
  û: 0x96,
  ù: 0x97,
  ÿ: 0x98,
  Ö: 0x99,
  Ü: 0x9a,
  ø: 0x9b,
  '£': 0x9c,
  Ø: 0x9d,
  á: 0xa0,
  í: 0xa1,
  ó: 0xa2,
  ú: 0xa3,
  ñ: 0xa4,
  Ñ: 0xa5,
  '½': 0xab,
  '¼': 0xac,
  '«': 0xae,
  '¤': 0xaf,
  ß: 0xe1,
  '·': 0xfa,
  '°': 0xf8,
};

/** Typographic characters the printer lacks, written as plain ASCII. */
const ASCII: Record<string, string> = {
  '×': 'x',
  '–': '-',
  '—': '-',
  '−': '-',
  '…': '...',
  '→': '->',
  '‘': "'",
  '’': "'",
  '“': '"',
  '”': '"',
  '•': '*',
  ' ': ' ',
  ' ': ' ',
  ' ': ' ',
};

/** Unicode → CP865 bytes; anything unknown becomes "?". */
export function encodeText(text: string): number[] {
  const out: number[] = [];
  for (const raw of text.normalize('NFC')) {
    const ch = ASCII[raw] ?? raw;
    for (const c of ch) {
      const code = c.charCodeAt(0);
      if (code >= 0x20 && code < 0x7f) out.push(code);
      else if (CP865[c] !== undefined) out.push(CP865[c]);
      else out.push(0x3f);
    }
  }
  return out;
}

/** Length as printed (one column per character after the ASCII replacements). */
const printedLength = (s: string) => [...s.normalize('NFC')].reduce((n, c) => n + (ASCII[c] ?? c).length, 0);

/** Word-wraps to `width` columns; words longer than a line are split. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const word of para.split(/\s+/).filter(Boolean)) {
      let w = word;
      while (printedLength(w) > width) {
        if (line) {
          lines.push(line);
          line = '';
        }
        lines.push(w.slice(0, width));
        w = w.slice(width);
      }
      if (!line) line = w;
      else if (printedLength(line) + 1 + printedLength(w) <= width) line += ` ${w}`;
      else {
        lines.push(line);
        line = w;
      }
    }
    lines.push(line);
  }
  return lines;
}

/** Left text and right-aligned value on one line; the left side wraps when both do not fit. */
export function pair(left: string, right: string, width: number): string[] {
  const room = width - printedLength(right) - 1;
  if (room < 4) return [...wrap(left, width), ' '.repeat(Math.max(0, width - printedLength(right))) + right];
  const lefts = wrap(left, room);
  const last = lefts.pop() ?? '';
  return [...lefts, last + ' '.repeat(width - printedLength(last) - printedLength(right)) + right];
}

/**
 * ESC/POS bytes for a ticket: initialise, Nordic code page, the lines, feed and a partial cut.
 * `big` is double width and height, so it gets half the columns.
 */
export function encodeTicket(lines: TicketLine[], width: PaperWidth = 48): Uint8Array {
  const out: number[] = [ESC, 0x40, ESC, 0x74, 5];
  const style = (bold: boolean, big: boolean, invert = false) => {
    out.push(ESC, 0x45, bold ? 1 : 0);
    out.push(GS, 0x21, big ? 0x11 : 0x00);
    out.push(GS, 0x42, invert ? 1 : 0);
  };
  const row = (text: string) => out.push(...encodeText(text), 0x0a);

  for (const line of lines) {
    switch (line.kind) {
      case 'rule':
        style(false, false);
        out.push(ESC, 0x61, 0);
        row('-'.repeat(width));
        break;
      case 'gap':
        out.push(0x0a);
        break;
      case 'pair': {
        const big = !!line.big;
        style(!!line.bold, big);
        out.push(ESC, 0x61, 0);
        for (const r of pair(line.left, line.right, big ? width / 2 : width)) row(r);
        break;
      }
      case 'text': {
        const big = !!line.big;
        const cols = (big ? width / 2 : width) - (line.indent ? 2 : 0);
        style(!!line.bold, big, line.invert);
        out.push(ESC, 0x61, line.align === 'center' ? 1 : 0);
        for (const r of wrap(line.text, cols)) row(line.indent ? `  ${r}` : r);
        break;
      }
    }
  }
  style(false, false);
  out.push(ESC, 0x61, 0);
  // Feed past the cutter, then partial cut (GS V 66 n feeds n dots and cuts).
  out.push(ESC, 0x64, 3, GS, 0x56, 66, 0);
  return Uint8Array.from(out);
}
