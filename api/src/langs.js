// Languages the site is offered in. The AI writes its replies in the language the user chose.
const NAMES = { en: 'English', zh: 'Simplified Chinese (Mandarin)', hi: 'Hindi', es: 'Spanish', ar: 'Arabic', fr: 'French', bn: 'Bengali', pt: 'Portuguese', ru: 'Russian', ur: 'Urdu', de: 'German', id: 'Indonesian', ja: 'Japanese', tr: 'Turkish', vi: 'Vietnamese', ko: 'Korean', ln: 'Lingala', sw: 'Swahili', it: 'Italian', pl: 'Polish' };

// Returns a supported language code, or 'en'.
function normLang(v) { return typeof v === 'string' && Object.prototype.hasOwnProperty.call(NAMES, v) ? v : 'en'; }

// A line to add to an AI system prompt ('' for English, so English prompts are unchanged).
function langLine(code) {
  const l = normLang(code);
  if (l === 'en') return '';
  return 'Language: the candidate uses ' + NAMES[l] + '. Write every sentence meant for them (spoken lines, questions, feedback, summaries, strengths and focus points) in natural ' + NAMES[l] + '. Keep the JSON keys and the grade letters exactly as specified, and keep code in English.';
}

module.exports = { NAMES, normLang, langLine };
