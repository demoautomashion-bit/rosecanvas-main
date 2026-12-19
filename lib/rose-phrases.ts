export interface RosePhraseAtlasEntry {
  text: string
  u0: number
  v0: number
  u1: number
  v1: number
  aspect: number
}

export interface RosePhraseAtlas {
  canvas: HTMLCanvasElement
  entries: RosePhraseAtlasEntry[]
}

/**
 * 117 authentic, deduplicated "I love you" phrases across world languages.
 * Rendered once into a crisp high-resolution GPU texture atlas at startup.
 */
const RAW_PHRASES: readonly string[] = [
  'I love you', // 1 English
  'Te amo', // 2 Spanish
  'Je t’aime', // 3 French
  'Ti amo', // 4 Italian
  'Ich liebe dich', // 5 German
  'Eu te amo', // 6 Portuguese
  'Ik hou van jou', // 7 Dutch
  'Jag älskar dig', // 8 Swedish
  'Jeg elsker dig', // 9 Danish
  'Jeg elsker deg', // 10 Norwegian
  'Rakastan sinua', // 11 Finnish
  'Ég elska þig', // 12 Icelandic
  'Kocham cię', // 13 Polish
  'Miluji tě', // 14 Czech
  'Ľúbim ťa', // 15 Slovak
  'Szeretlek', // 16 Hungarian
  'Te iubesc', // 17 Romanian
  'Volim te', // 18 Croatian / Serbian / Bosnian
  'Ljubim te', // 19 Slovenian
  'Обичам те', // 20 Bulgarian
  'Я люблю тебя', // 21 Russian
  'Я тебе кохаю', // 22 Ukrainian
  'Я цябе кахаю', // 23 Belarusian
  'Σ’ αγαπώ', // 24 Greek
  'Seni seviyorum', // 25 Turkish
  'Te dua', // 26 Albanian
  'Aš tave myliu', // 27 Lithuanian
  'Es tevi mīlu', // 28 Latvian
  'Ma armastan sind', // 29 Estonian
  'Inħobbok', // 30 Maltese
  'T’estimo', // 31 Catalan
  'Quérote', // 32 Galician
  'Maite zaitut', // 33 Basque
  'Is breá liom tú', // 34 Irish
  'Rwy’n dy garu di', // 35 Welsh
  'Tha gaol agam ort', // 36 Scottish Gaelic
  'Mi amas vin', // 37 Esperanto
  'Ik hou van dy', // 38 West Frisian
  'Ech hunn dech gär', // 39 Luxembourgish
  'Те сакам', // 40 Macedonian
  'אני אוהב אותך', // 41 Hebrew
  'أحبك', // 42 Arabic
  'بحبك', // 43 Egyptian Arabic
  'دوستت دارم', // 44 Persian
  'میں تم سے پیار کرتا ہوں', // 45 Urdu
  'زه تا سره مینه لرم', // 46 Pashto
  'Ez te hez dikim', // 47 Kurdish
  'Mən səni sevirəm', // 48 Azerbaijani
  'Ես քեզ սիրում եմ', // 49 Armenian
  'მე შენ მიყვარხარ', // 50 Georgian
  'Мен сені сүйемін', // 51 Kazakh
  'Мен сени сүйөм', // 52 Kyrgyz
  'Men seni sevaman', // 53 Uzbek
  'Ман туро дӯст медорам', // 54 Tajik
  'Men seni söýýärin', // 55 Turkmen
  'Би чамд хайртай', // 56 Mongolian
  'मैं तुमसे प्यार करता हूँ', // 57 Hindi
  'मैं तुमसे प्यार करती हूँ', // 58 Hindi (fem)
  'আমি তোমাকে ভালোবাসি', // 59 Bengali
  'ਮੈਂ ਤੈਨੂੰ ਪਿਆਰ ਕਰਦਾ ਹਾਂ', // 60 Punjabi
  'હું તને પ્રેમ કરું છું', // 61 Gujarati
  'माझं तुझ्यावर प्रेम आहे', // 62 Marathi
  'म तिमीलाई माया गर्छु', // 63 Nepali
  'நான் உன்னை காதலிக்கிறேன்', // 64 Tamil
  'నేను నిన్ను ప్రేమిస్తున్నాను', // 65 Telugu
  'ನಾನು ನಿನ್ನನ್ನು ಪ್ರೀತಿಸುತ್ತೇನೆ', // 66 Kannada
  'ഞാൻ നിന്നെ സ്നേഹിക്കുന്നു', // 67 Malayalam
  'මම ඔයාට ආදරෙයි', // 68 Sinhala
  'ମୁଁ ତୁମକୁ ଭଲପାଏ', // 69 Odia
  'মই তোমাক ভালপাওঁ', // 70 Assamese
  'ང་ཁྱེད་རང་ལ་དགའ་པོ་ཡོད།', // 71 Tibetan
  '我爱你', // 72 Simplified Chinese
  '我愛你', // 73 Traditional Chinese
  '我愛妳', // 74 Cantonese / Trad (fem)
  '愛してる', // 75 Japanese
  '사랑해', // 76 Korean
  '사랑합니다', // 77 Korean (formal)
  'Anh yêu em', // 78 Vietnamese
  'Em yêu anh', // 79 Vietnamese (fem)
  'ฉันรักคุณ', // 80 Thai
  'ຂ້ອຍຮັກເຈົ້າ', // 81 Lao
  'ខ្ញុំស្រឡាញ់អ្នក', // 82 Khmer
  'မင်းကိုချစ်တယ်', // 83 Burmese
  'Saya cinta kamu', // 84 Indonesian
  'Aku cinta kamu', // 85 Indonesian (casual)
  'Saya cintakan awak', // 86 Malay
  'Mahal kita', // 87 Tagalog / Filipino
  'Gihigugma tika', // 88 Cebuano
  'Ay-ayaten ka', // 89 Ilocano
  'Palangga ta ikaw', // 90 Hiligaynon
  'Kuv hlub koj', // 91 Hmong
  'Aroha ahau ki a koe', // 92 Maori
  'Aloha wau iā ʻoe', // 93 Hawaiian
  'Ou te alofa ia te oe', // 94 Samoan
  'ʻOku ou ʻofa kiate koe', // 95 Tongan
  'Au domoni iko', // 96 Fijian
  'Nakupenda', // 97 Swahili
  'Ek het jou lief', // 98 Afrikaans
  'Ngiyakuthanda', // 99 Zulu
  'Ndiyakuthanda', // 100 Xhosa
  'Ke a go rata', // 101 Tswana
  'Ke a u rata', // 102 Sesotho
  'Ndagukunda', // 103 Kinyarwanda
  'Ndakunda', // 104 Kirundi
  'Ndinokuda', // 105 Shona
  'Nalingi yo', // 106 Lingala
  'Mo nífẹ̀ẹ́ rẹ', // 107 Yoruba
  'A hụrụ m gị n’anya', // 108 Igbo
  'Ina son ka', // 109 Hausa
  'Waan ku jeclahay', // 110 Somali
  'አፈቅርሃለሁ', // 111 Amharic
  'የፍቅረኪ እየ', // 112 Tigrinya
  'Tiako ianao', // 113 Malagasy
  'Me dɔ wo', // 114 Twi
  'Ndimakukonda', // 115 Chichewa
  'Te quiero', // 116 Spanish (warm)
  'Amo-te', // 117 European Portuguese
]

function buildUniqueList(): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const raw of RAW_PHRASES) {
    const clean = raw.trim()
    if (!clean || seen.has(clean)) continue
    seen.add(clean)
    out.push(clean)
  }
  return out
}

export const ROSE_PHRASES: readonly string[] = buildUniqueList()

/**
 * Packs all unique multilingual phrases cleanly into a high-resolution RGBA Canvas
 * texture atlas so WebGL2 can render ~22,000 crisp GPU-instanced phrase quads at 60+ fps.
 */
export function buildPhraseAtlas(fontFamily: string): RosePhraseAtlas {
  const width = 2048
  const height = 2048
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: false })
  if (!ctx) {
    return { canvas, entries: [] }
  }

  ctx.clearRect(0, 0, width, height)

  const fontSize = 42
  const padX = 12
  const padY = 8
  const cellHeight = 66
  const maxDrawW = 540

  ctx.font = `600 ${fontSize}px ${fontFamily}, "Noto Serif", Georgia, "Times New Roman", "Noto Sans Arabic", "Noto Sans Devanagari", "Noto Sans CJK SC", serif`
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#ffffff'

  const entries: RosePhraseAtlasEntry[] = []
  let cursorX = padX
  let cursorY = padY

  for (const text of ROSE_PHRASES) {
    const metrics = ctx.measureText(text)
    const measuredW = Math.ceil(Math.max(metrics.width, fontSize * 1.1))
    // Cap exceptionally wide strings horizontally so all 117 phrases fit cleanly inside the 2048x2048 atlas
    const drawW = Math.min(measuredW, maxDrawW)
    const slotW = drawW + padX * 2

    if (cursorX + slotW > width - padX) {
      cursorX = padX
      cursorY += cellHeight + padY
    }
    if (cursorY + cellHeight > height) {
      break
    }

    const cy = cursorY + cellHeight * 0.52
    if (measuredW > drawW) {
      ctx.save()
      ctx.translate(cursorX + padX, cy)
      ctx.scale(drawW / measuredW, 1)
      ctx.fillText(text, 0, 0)
      ctx.restore()
    } else {
      ctx.fillText(text, cursorX + padX, cy)
    }

    const u0 = (cursorX + padX * 0.5) / width
    const u1 = (cursorX + padX * 1.5 + drawW) / width
    const v0 = cursorY / height
    const v1 = (cursorY + cellHeight) / height
    const aspect = (drawW + padX) / cellHeight

    entries.push({ text, u0, v0, u1, v1, aspect })
    cursorX += slotW
  }

  return { canvas, entries }
}
