const LEET = {
  0: 'o',
  1: 'i',
  3: 'e',
  4: 'a',
  5: 's',
  7: 't',
  8: 'b',
  '@': 'a',
  $: 's',
  '!': 'i',
  '|': 'l',
};

export function foldText(input) {
  return String(input ?? '')
    .toLowerCase()
    .normalize('NFKC')
    .replace(/[0134578@$!|]/g, (char) => LEET[char] ?? char);
}

export function normalizeText(input) {
  return foldText(input)
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function compactText(input) {
  return normalizeText(input).replace(/\s/g, '');
}

/**
 * Match a blocked term. Whole-word matches always count. Compact matches
 * (which catch letter padding and leetspeak) need at least 5 characters to
 * keep false positives low.
 */
export function containsTerm(text, term) {
  const normalizedTerm = normalizeText(term);
  if (!normalizedTerm) return false;
  const words = normalizeText(text).split(' ');
  const termWords = normalizedTerm.split(' ');
  if (termWords.length === 1 && words.includes(normalizedTerm)) return true;
  const compactTerm = normalizedTerm.replace(/\s/g, '');
  if (compactTerm.length < 5) return false;
  return compactText(text).includes(compactTerm);
}

const CUSTOM_EMOJI = /<a?:\w{2,32}:\d{15,25}>/g;
const UNICODE_EMOJI = /\p{Extended_Pictographic}/gu;

export function countEmojis(text) {
  const value = String(text ?? '');
  const custom = value.match(CUSTOM_EMOJI)?.length ?? 0;
  const unicode = value.match(UNICODE_EMOJI)?.length ?? 0;
  return custom + unicode;
}

export function capsRatio(text) {
  const letters = [...String(text ?? '')].filter((char) => /\p{L}/u.test(char));
  if (letters.length === 0) return 0;
  const upper = letters.filter((char) => char === char.toUpperCase()).length;
  return upper / letters.length;
}

export function extractHosts(text) {
  const hosts = [];
  const regex = /https?:\/\/([^\s/?#]+)/gi;
  let match = regex.exec(String(text ?? ''));
  while (match) {
    hosts.push(match[1].toLowerCase().replace(/^www\./, ''));
    match = regex.exec(String(text ?? ''));
  }
  return hosts;
}
