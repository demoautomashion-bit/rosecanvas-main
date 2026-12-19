export interface RawRosePhrase {
  text: string
  preserveShaping: boolean
  graphemes: string[]
}

export interface MeasuredRosePhrase extends RawRosePhrase {
  /** Measured width in px at MEASURE_FONT_SIZE */
  baseWidth: number
  /** Per-grapheme advance widths in px at MEASURE_FONT_SIZE (empty when preserveShaping is true) */
  graphemeWidths: number[]
  /** Approximate visual width bucket for curve fitting */
  bucket: 'short' | 'medium' | 'long'
}

export const MEASURE_FONT_SIZE = 24

const RAW_PHRASES: readonly string[] = [
  'I LOVE YOU',
  'Te amo',
  'Je t’aime',
  '愛してる',
  '사랑해',
  '我爱你',
  'میں تم سے پیار کرتا ہوں',
  'أحبك',
  'मैं तुमसे प्यार करता हूँ',
  'Я люблю тебя',
  'Σ’ αγαπώ',
  'Seni seviyorum',
  'دوستت دارم',
  'Ti amo',
  'Ich liebe dich',
  'Eu te amo',
  'Nakupenda',
  'Mahal kita',
  'ฉันรักคุณ',
  'Anh yêu em',
  'אני אוהב אותך',
  'আমি তোমাকে ভালোবাসি',
  'Kocham cię',
  'Ik hou van jou',
  'Jag älskar dig',
  'Jeg elsker dig',
  'Jeg elsker deg',
  'Rakastan sinua',
  'Volim te',
  'Ljubim te',
  'Te iubesc',
  'Обичам те',
  'Miluji tě',
  'Ľúbim ťa',
  '愛してるよ',
  '사랑합니다',
  '我愛你',
  '我喜欢你',
  'म तिमीलाई माया गर्छु',
  'நான் உன்னை காதலிக்கிறேன்',
  'నేను నిన్ను ప్రేమిస్తున్నాను',
  'ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ',
  'ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു',
  'আমি তোমায় ভালোবাসি',
  'હું તને પ્રેમ કરું છું',
  'હું તમને પ્રેમ કરું છું',
  'माझं तुझ्यावर प्रेम आहे',
  'میں تم سے محبت کرتا ہوں',
  'אני אוהבת אותך',
  'بحبك',
  'أحبّك',
  'Ez te hez dikim',
  'زه تا سره مینه لرم',
  'Ман туро дӯст медорам',
  'Мен сені сүйемін',
  'Мен сени сүйөм',
  'Ես քեզ սիրում եմ',
  'მე შენ მიყვარხარ',
  'მიყვარხარ',
  'T’estimo',
  'Quérote',
  'Maite zaitut',
  'Szeretlek',
  'Ik hou van je',
  'Ek het jou lief',
  'Ngiyakuthanda',
  'Ke a go rata',
  'Ndagukunda',
  'A hụrụ m gị n’anya',
  'Mo nífẹ̀ẹ́ rẹ',
  'Nalingi yo',
  'Ina son ka',
  'Waan ku jeclahay',
  'Kuv hlub koj',
  'ຂ້ອຍຮັກເຈົ້າ',
  'ខ្ញុំស្រឡាញ់អ្នក',
  'မင်းကိုချစ်တယ်',
  'Saya cinta kamu',
  'Aku cinta kamu',
  'Gihigugma tika',
  'Aroha ahau ki a koe',
  'Ke aloha nei au iā ʻoe',
  'Ou te alofa ia te oe',
  'Aloha wau iā ʻoe',
  'Ani ohev otach',
  'Mi amas vin',
  'Ik hou van dy',
  'Ti tengu fòrça',
  'Te dua',
  'Te quiero',
  'Te amo mucho',
  'Love you',
  'أنا أحبك',
]

// Connected, RTL, and Indic/SE-Asian scripts whose ligatures/shaping break if split per glyph
const SHAPED_SCRIPT_RE =
  /[\u0590-\u08FF\u0900-\u0DFF\u0E00-\u109F\u1780-\u17FF\uFB1D-\uFEFC]/

const COMBINING_RE = /[\u0300-\u036F\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]/

const segmenter =
  typeof Intl !== 'undefined' && typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter(undefined, { granularity: 'grapheme' })
    : null

function splitGraphemes(text: string): string[] {
  if (segmenter) {
    return Array.from(segmenter.segment(text), (part) => part.segment)
  }
  return Array.from(text)
}

function buildUniquePhrases(): RawRosePhrase[] {
  const seen = new Set<string>()
  const result: RawRosePhrase[] = []

  for (const raw of RAW_PHRASES) {
    const text = raw.trim()
    if (!text || seen.has(text)) continue
    seen.add(text)

    // Preserve shaping for RTL/Indic/SE-Asian scripts or strings containing combining marks if Intl.Segmenter is absent
    const preserveShaping =
      SHAPED_SCRIPT_RE.test(text) || (!segmenter && COMBINING_RE.test(text))

    result.push({
      text,
      preserveShaping,
      graphemes: preserveShaping ? [] : splitGraphemes(text),
    })
  }

  return result
}

export const ROSE_PHRASES: readonly RawRosePhrase[] = buildUniquePhrases()

export interface PhraseCatalog {
  all: MeasuredRosePhrase[]
  short: MeasuredRosePhrase[]
  medium: MeasuredRosePhrase[]
  long: MeasuredRosePhrase[]
  /** Curve-safe phrases (can wrap smoothly char-by-char along tight arcs) */
  wrappableShort: MeasuredRosePhrase[]
  wrappableMedium: MeasuredRosePhrase[]
  wrappableAll: MeasuredRosePhrase[]
}

export function measurePhraseCatalog(
  context: CanvasRenderingContext2D,
  fontFamily: string,
): PhraseCatalog {
  context.save()
  context.font = `600 ${MEASURE_FONT_SIZE}px ${fontFamily}`

  const all: MeasuredRosePhrase[] = []
  const short: MeasuredRosePhrase[] = []
  const medium: MeasuredRosePhrase[] = []
  const long: MeasuredRosePhrase[] = []
  const wrappableShort: MeasuredRosePhrase[] = []
  const wrappableMedium: MeasuredRosePhrase[] = []
  const wrappableAll: MeasuredRosePhrase[] = []

  for (const item of ROSE_PHRASES) {
    const baseWidth = Math.max(context.measureText(item.text).width, MEASURE_FONT_SIZE * 0.8)
    const graphemeWidths: number[] = []
    if (!item.preserveShaping) {
      for (const ch of item.graphemes) {
        graphemeWidths.push(Math.max(context.measureText(ch).width, MEASURE_FONT_SIZE * 0.22))
      }
    }

    const bucket: 'short' | 'medium' | 'long' =
      baseWidth <= MEASURE_FONT_SIZE * 4.4
        ? 'short'
        : baseWidth <= MEASURE_FONT_SIZE * 7.8
          ? 'medium'
          : 'long'

    const measured: MeasuredRosePhrase = {
      ...item,
      baseWidth,
      graphemeWidths,
      bucket,
    }

    all.push(measured)
    if (bucket === 'short') short.push(measured)
    else if (bucket === 'medium') medium.push(measured)
    else long.push(measured)

    if (!item.preserveShaping) {
      wrappableAll.push(measured)
      if (bucket === 'short') wrappableShort.push(measured)
      else if (bucket === 'medium') wrappableMedium.push(measured)
    }
  }

  context.restore()

  return {
    all,
    short: short.length ? short : all,
    medium: medium.length ? medium : all,
    long: long.length ? long : all,
    wrappableShort: wrappableShort.length ? wrappableShort : all,
    wrappableMedium: wrappableMedium.length ? wrappableMedium : all,
    wrappableAll: wrappableAll.length ? wrappableAll : all,
  }
}
