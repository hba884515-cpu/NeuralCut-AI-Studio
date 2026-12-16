const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');

function formatAssTime(sec) {
  const safe = Math.max(0, Number(sec) || 0);
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = Math.floor(safe % 60);
  const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function escapeAssText(text) {
  return String(text || '')
    .replace(/\\/g, '')
    .replace(/[{}]/g, '')
    .replace(/\r?\n/g, '\\N')
    .trim();
}

function parseJsonLoose(rawText) {
  const cleaned = String(rawText || '').trim();
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : cleaned;
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start >= 0 && end > start) {
    return JSON.parse(candidate.slice(start, end + 1));
  }
  return null;
}

/**
 * Transcribes speech in an MP3 file using Gemini Interactions API and produces CapCut-style subtitle segments.
 */
async function transcribeAudioWithGemini(mp3Path, opts = {}) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) {
    throw new Error('Chưa có Gemini API Key. Hãy nhập Key ở mục Cài đặt phía trên rồi bấm Lưu.');
  }
  if (!fs.existsSync(mp3Path)) {
    throw new Error('Không tìm thấy file âm thanh để nhận diện giọng nói.');
  }

  const ai = new GoogleGenAI({ apiKey });
  const stat = fs.statSync(mp3Path);
  const languageHint = opts.languageHint || 'tiếng Việt tự nhiên, đúng chính tả và dấu câu';
  const durationHint = Number(opts.durationSec) > 0 ? `Tổng thời lượng âm thanh: ${Number(opts.durationSec).toFixed(1)} giây.` : '';

  let audioBlock;
  if (stat.size <= 16 * 1024 * 1024) {
    audioBlock = {
      type: 'audio',
      data: fs.readFileSync(mp3Path).toString('base64'),
      mime_type: 'audio/mp3'
    };
  } else {
    const uploaded = await ai.files.upload({
      file: mp3Path,
      config: { mimeType: 'audio/mp3' }
    });
    audioBlock = {
      type: 'audio',
      uri: uploaded.uri,
      mime_type: uploaded.mimeType || 'audio/mp3'
    };
  }

  const prompt = [
    'Bạn là chuyên gia dựng phụ đề video ngắn (TikTok / Reels / YouTube Shorts).',
    `Hãy nghe đoạn âm thanh đính kèm và chép lại lời nói sang ${languageHint}.`,
    durationHint,
    'YÊU CẦU QUAN TRỌNG:',
    '- Chia phụ đề thành từng nhịp ngắn tự nhiên theo hơi nói (**3 đến 6 từ** mỗi đoạn, thời lượng **1.1 - 2.6 giây**/đoạn) để chữ chạy khớp khít theo từng lời người nói.',
    '- Mốc thời gian startSec (vừa cất tiếng) và endSec (vừa dứt hơi) chính xác theo giây (số thập phân), không chồng lấn câu sau, không giữ chữ khi im lặng.',
    '- Trích 1-2 từ khóa đắt giá nhất trong mỗi câu vào trường `keywords` để tô màu nhấn mạnh trên màn hình.',
    '- TUYỆT ĐỐI KHÔNG tự bịa thêm lời thoại, giá bán, khuyến mại, số liệu hay chi tiết nếu người nói không nhắc tới.',
    '- Kèm 1 hookTitle ngắn gọn hiện đại (3-6 từ) bám đúng nội dung, và 1 socialCaption tự nhiên.',
    '- Trả về JSON đúng schema.'
  ].filter(Boolean).join('\n');

  const schema = {
    type: 'object',
    properties: {
      hookTitle: { type: 'string' },
      socialCaption: { type: 'string' },
      segments: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            startSec: { type: 'number' },
            endSec: { type: 'number' },
            text: { type: 'string' },
            keywords: { type: 'array', items: { type: 'string' } }
          },
          required: ['startSec', 'endSec', 'text']
        }
      }
    },
    required: ['segments', 'hookTitle', 'socialCaption']
  };

  const models = ['gemini-3.5-flash-lite'];
  let lastErr = null;
  for (const model of models) {
    try {
      const interaction = await Promise.race([
        ai.interactions.create({
          model,
          input: [
            { type: 'text', text: prompt },
            audioBlock
          ],
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema
          }
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_SUB_TIMEOUT')), 25000))
      ]);
      const raw = interaction && interaction.output_text;
      if (!raw) continue;
      const parsed = parseJsonLoose(raw);
      if (parsed && Array.isArray(parsed.segments)) {
        const cleanSegs = parsed.segments
          .map(s => ({
            startSec: Math.max(0, Number(s.startSec) || 0),
            endSec: Math.max(0.2, Number(s.endSec) || 0),
            text: String(s.text || '').trim(),
            keywords: Array.isArray(s.keywords) ? s.keywords.map(k => String(k || '').trim()).filter(Boolean) : []
          }))
          .filter(s => s.text && s.endSec > s.startSec)
          .sort((a, b) => a.startSec - b.startSec);

        return {
          model,
          hookTitle: String(parsed.hookTitle || '').trim(),
          socialCaption: String(parsed.socialCaption || '').trim(),
          segments: cleanSegs
        };
      }
    } catch (err) {
      lastErr = err;
    }
  }

  throw new Error(`Gemini không tạo được phụ đề: ${lastErr ? lastErr.message : 'Empty response'}`);
}

/**
 * Converts manual multi-line script into evenly timed subtitle segments when user provides plain text.
 */
function buildSegmentsFromText(rawInput, totalDurationSec = 15) {
  const lines = String(rawInput || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const dur = Math.max(2, Number(totalDurationSec) || 15);
  const parsed = [];
  const step = dur / lines.length;
  lines.forEach((line, idx) => {
    const timed = line.match(/^(\d+(?:\.\d+)?)\s*[-–>:]\s*(\d+(?:\.\d+)?)\s*\|\s*(.+)$/);
    if (timed) {
      const s = Math.max(0, parseFloat(timed[1]));
      const e = Math.max(s + 0.3, parseFloat(timed[2]));
      parsed.push({ startSec: s, endSec: e, text: timed[3].trim() });
    } else {
      parsed.push({
        startSec: +(idx * step).toFixed(2),
        endSec: +Math.min(dur, (idx + 1) * step).toFixed(2),
        text: line
      });
    }
  });
  return parsed;
}

function wrapEditorialText(text, maxCharsPerLine = 34) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  if (clean.length <= maxCharsPerLine) return clean;
  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (cur && (cur.length + 1 + w.length) > maxCharsPerLine && lines.length < 1) {
      lines.push(cur);
      cur = w;
    } else {
      cur = cur ? `${cur} ${w}` : w;
    }
  }
  if (cur) lines.push(cur);
  return lines.join('\n');
}

const SUB_THEMES = {
  viral_highlight: {
    primary: '&H00FFFFFF',
    accent: '&H0036D6FF', // Warm Gold (BGR)
    outline: '&H000E1117',
    back: '&H70000000',
    borderStyle: 1,
    outlineSize: 3.4,
    shadowSize: 2.2,
    fontScale: 1.04
  },
  editorial_outline: {
    primary: '&H00FFFFFF',
    accent: '&H00F8D038', // Bright Cyan (BGR)
    outline: '&H0012141C',
    back: '&H68000000',
    borderStyle: 1,
    outlineSize: 3.2,
    shadowSize: 2.0,
    fontScale: 1.02
  },
  glass_pill: {
    primary: '&H00FFFFFF',
    accent: '&H005EEAD4', // Mint Gold (BGR)
    outline: '&H00101622',
    back: '&H620D1422', // Sleek 60% translucent pill
    borderStyle: 3,
    outlineSize: 8.5,
    shadowSize: 0,
    fontScale: 0.96
  },
  clean_minimal: {
    primary: '&H00F8FAFC',
    accent: '&H007DD3FC',
    outline: '&H00161A22',
    back: '&H48000000',
    borderStyle: 1,
    outlineSize: 2.4,
    shadowSize: 1.6,
    fontScale: 0.92
  },
  tiktok_gold: {
    primary: '&H00FFFFFF',
    accent: '&H0036D6FF', // Warm Gold
    outline: '&H0010131A',
    back: '&H64000000',
    borderStyle: 1,
    outlineSize: 3.3,
    shadowSize: 2.2,
    fontScale: 1.02
  },
  neon_cyan: {
    primary: '&H00FFFFFF',
    accent: '&H00FFE638',
    outline: '&H001A140C',
    back: '&H64000000',
    borderStyle: 1,
    outlineSize: 3.2,
    shadowSize: 2.0,
    fontScale: 1.0
  },
  classic_white: {
    primary: '&H00FFFFFF',
    accent: '&H00A5F3FC',
    outline: '&H00141418',
    back: '&H58000000',
    borderStyle: 1,
    outlineSize: 2.6,
    shadowSize: 1.8,
    fontScale: 0.96
  },
  boxed_dark: {
    primary: '&H00FFFFFF',
    accent: '&H0036D6FF',
    outline: '&H000D111A',
    back: '&H9C0B101B',
    borderStyle: 3,
    outlineSize: 9.5,
    shadowSize: 0,
    fontScale: 0.95
  }
};

const STICKER_PRESETS = {
  hot_trend: { text: 'TRENDING', color: '&H00F8FAFC', outline: '&H000F172A', back: '&H960F172A' },
  best_seller: { text: 'CHẤT LƯỢNG CAO', color: '&H007DF9FF', outline: '&H000F172A', back: '&H960F172A' },
  new_drop: { text: 'MỚI 2026', color: '&H0038BDF8', outline: '&H000F172A', back: '&H960F172A' },
  sale_deal: { text: 'ƯU ĐÃI', color: '&H00FFFFFF', outline: '&H001E293B', back: '&H961E293B' },
  rec_dot: { text: '● THỰC TẾ', color: '&H00F8FAFC', outline: '&H000F172A', back: '&H960F172A' }
};

function getTitleAnimTag(titleAnim) {
  if (titleAnim === 'pop_bounce') {
    return '{\\fad(180,180)\\fscx92\\fscy92\\t(0,220,\\fscx102\\fscy102)\\t(220,340,\\fscx100\\fscy100)}';
  }
  if (titleAnim === 'slide_up') {
    return '{\\fad(220,180)\\fscy90\\t(0,240,\\fscy100)}';
  }
  if (titleAnim === 'fade_smooth') {
    return '{\\fad(280,220)}';
  }
  return '{\\fad(180,160)}';
}

const STOP_KW_WORDS = new Set([
  'và', 'là', 'của', 'cho', 'với', 'trong', 'này', 'đây', 'đó', 'một', 'những', 'các',
  'khi', 'thì', 'mà', 'nên', 'vì', 'nhưng', 'nếu', 'để', 'được', 'rất', 'lắm', 'cũng',
  'đang', 'sẽ', 'đã', 'nhé', 'nha', 'ạ', 'ơi', 'bạn', 'mình', 'em', 'anh', 'chị', 'cô', 'bác'
]);

/**
 * Highlights 1-2 spoken keywords inline inside a subtitle line using ASS color + subtle pop scale
 * without modifying any actual spoken words.
 */
function formatHighlightedSubText(wrappedText, keywords = [], styleCfg = SUB_THEMES.viral_highlight) {
  const escaped = escapeAssText(wrappedText);
  if (!escaped) return '';

  let targets = Array.isArray(keywords)
    ? keywords.map((k) => String(k || '').trim()).filter((k) => k.length >= 2)
    : [];

  if (!targets.length) {
    // Pick up to 1 salient non-stopword bigram or numeric/product term already present in the line
    const plainWords = String(wrappedText || '').replace(/\n/g, ' ').split(/\s+/).filter(Boolean);
    const numWord = plainWords.find((w) => /\d/.test(w));
    if (numWord) {
      targets = [numWord.replace(/[.,!?]+$/g, '')];
    } else if (plainWords.length >= 3) {
      const contentIdx = plainWords.findIndex((w) => !STOP_KW_WORDS.has(w.toLowerCase()) && w.length >= 3);
      if (contentIdx >= 0) {
        const pair = plainWords[contentIdx + 1] && !STOP_KW_WORDS.has(plainWords[contentIdx + 1].toLowerCase())
          ? `${plainWords[contentIdx]} ${plainWords[contentIdx + 1]}`
          : plainWords[contentIdx];
        targets = [pair.replace(/[.,!?]+$/g, '')];
      }
    }
  }

  if (!targets.length) return escaped;

  const accent = styleCfg.accent || '&H0036D6FF';
  const primary = styleCfg.primary || '&H00FFFFFF';
  let result = escaped;
  for (const kw of targets.slice(0, 2)) {
    const safeKw = escapeAssText(kw).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    if (!safeKw) continue;
    const re = new RegExp(`(${safeKw})`, 'i');
    if (re.test(result) && !result.includes(`\\c${accent}`)) {
      result = result.replace(re, `{\\c${accent}\\fscx108\\fscy108}$1{\\c${primary}\\fscx100\\fscy100}`);
      break;
    }
  }
  return result;
}

/**
 * Resolves safe per-segment subtitle alignment & margin so subtitles never cover tracked products/hands.
 */
function resolveDynamicSubOverride(seg, subjectTrack = [], defaultPosition = 'bottom', width = 1080, height = 1920) {
  const isPortrait = height > width;
  const reqPos = String(seg.position || '').toLowerCase();
  let chosen = ['top', 'middle', 'bottom'].includes(reqPos) ? reqPos : defaultPosition;

  if (!['top', 'middle', 'bottom'].includes(reqPos) && Array.isArray(subjectTrack) && subjectTrack.length > 0) {
    const mid = ((Number(seg.startSec) || 0) + (Number(seg.endSec) || 0)) * 0.5;
    const active = subjectTrack.find((t) => mid >= (Number(t.startSec) || 0) && mid <= (Number(t.endSec) || 999));
    if (active) {
      const cy = Number(active.cy) || 0.45;
      const boxH = Number(active.boxH) || 0.45;
      const bottomEdge = cy + boxH * 0.42;
      if (chosen === 'bottom' && (cy >= 0.58 || bottomEdge >= 0.76)) {
        // Product or hand is highlighted near bottom -> lift subtitle into clear top-safe band
        chosen = 'top';
      } else if (chosen === 'top' && cy <= 0.34) {
        chosen = 'bottom';
      }
    }
  }

  const sizeScale = Number.isFinite(Number(seg.emphasisScale))
    ? Math.max(0.9, Math.min(1.16, Number(seg.emphasisScale)))
    : 1.0;
  const scaleTag = Math.abs(sizeScale - 1.0) >= 0.04
    ? `\\fscx${Math.round(sizeScale * 100)}\\fscy${Math.round(sizeScale * 100)}`
    : '';

  if (chosen === 'top') {
    const yPos = Math.round(height * (isPortrait ? 0.16 : 0.14));
    return `{\\an8\\pos(${Math.round(width * (isPortrait ? 0.46 : 0.5))},${yPos})${scaleTag}}`;
  }
  if (chosen === 'middle') {
    const yPos = Math.round(height * 0.5);
    return `{\\an5\\pos(${Math.round(width * (isPortrait ? 0.46 : 0.5))},${yPos})${scaleTag}}`;
  }
  return scaleTag ? `{${scaleTag}}` : '';
}

function buildAssSubtitleFile({
  width = 1080,
  height = 1920,
  durationSec = 15,
  segments = [],
  callouts = [],
  variantLabels = [],
  subjectTrack = [],
  hookText = '',
  hookDurationSec = 0,
  hookKeywords = [],
  hookSafePlacement = null,
  watermarkText = '',
  theme = 'viral_highlight',
  subtitlePosition = 'bottom',
  titleAnim = 'pop_bounce',
  stickerBadge = 'none'
}) {
  const styleCfg = SUB_THEMES[theme] || SUB_THEMES.viral_highlight;
  const minDim = Math.min(width, height);
  const subFontSize = Math.round(minDim * 0.050 * (styleCfg.fontScale || 1.0));
  const hookFontSize = Math.round(minDim * 0.048);
  const calloutTopSize = Math.round(minDim * 0.034);
  const calloutGoldSize = Math.round(minDim * 0.052);
  const labelBadgeSize = Math.round(minDim * 0.034);
  const wmFontSize = Math.round(minDim * 0.022);
  const stickerFontSize = Math.round(minDim * 0.024);

  const isPortrait = height > width;
  const subAlign =
    subtitlePosition === 'top' ? 8 : subtitlePosition === 'middle' || subtitlePosition === 'center' ? 5 : 2;
  const subMarginV =
    subtitlePosition === 'middle' || subtitlePosition === 'center'
      ? 0
      : Math.round(height * (isPortrait ? 0.21 : 0.09));
  const isUpperSafe = hookSafePlacement && hookSafePlacement.region === 'upper_safe';
  const hookMarginV = Math.round(height * (isUpperSafe ? (isPortrait ? 0.065 : 0.045) : (isPortrait ? 0.105 : 0.075)));
  const calloutMarginV = Math.round(height * (isPortrait ? 0.17 : 0.14));
  const wmMarginV = Math.round(height * (isPortrait ? 0.045 : 0.032));
  const stickerMarginV = Math.round(height * (isPortrait ? 0.045 : 0.034));
  const marginLeft = Math.round(width * 0.065);
  const marginRight = Math.round(width * (isPortrait ? 0.13 : 0.065));

  const localFontsDir = path.join(__dirname, 'fonts');
  const hasCustomFonts =
    fs.existsSync(localFontsDir) &&
    fs.readdirSync(localFontsDir).some((f) => /\.(ttf|otf)$/i.test(f));
  const subFontName = hasCustomFonts ? 'Be Vietnam Pro' : 'Helvetica Neue';
  const stickerCfg = STICKER_PRESETS[stickerBadge] || STICKER_PRESETS.hot_trend;

  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: SubStyle,${subFontName},${subFontSize},${styleCfg.primary},&H00FFFFFF,${styleCfg.outline},${styleCfg.back},-1,0,0,0,100,100,0.4,0,${styleCfg.borderStyle},${styleCfg.outlineSize},${styleCfg.shadowSize ?? 1.8},${subAlign},${marginLeft},${marginRight},${subMarginV},1`,
    `Style: HookStyle,${subFontName},${hookFontSize},&H00FFFFFF,&H00FFFFFF,&H000D111A,&H780D111A,-1,0,0,0,100,100,0.6,0,1,3.2,2.0,8,${marginLeft},${marginRight},${hookMarginV},1`,
    `Style: CalloutStyle,${subFontName},${calloutTopSize},&H00F8FAFC,&H00FFFFFF,&H000D111A,&H640D111A,-1,0,0,0,100,100,0.8,0,1,2.6,1.6,8,${marginLeft},${marginRight},${calloutMarginV},1`,
    `Style: LabelBadgeStyle,${subFontName},${labelBadgeSize},&H00111827,&H00FFFFFF,&H0036D6FF,&H0036D6FF,-1,0,0,0,100,100,0.6,0,3,8,0,7,${marginLeft},${marginRight},${Math.round(height * 0.11)},1`,
    `Style: WmStyle,${subFontName},${wmFontSize},&H75FFFFFF,&H00FFFFFF,&H60000000,&H00000000,0,0,0,0,100,100,1,0,1,1.2,0,9,${marginLeft},${Math.round(width * 0.045)},${wmMarginV},1`,
    `Style: StickerStyle,${subFontName},${stickerFontSize},${stickerCfg.color},&H00FFFFFF,${stickerCfg.outline},${stickerCfg.back},-1,0,0,0,100,100,1.2,0,3,8,0,7,${Math.round(width * 0.045)},${marginRight},${stickerMarginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ];

  const endStr = formatAssTime(Math.max(1, durationSec));
  const hookEndSec = hookDurationSec > 0 ? Math.min(durationSec, hookDurationSec) : Math.min(durationSec, 3.2);
  const hookEndStr = formatAssTime(Math.max(0.8, hookEndSec));
  const hookAnim = getTitleAnimTag(titleAnim);
  const subAnim =
    titleAnim === 'fade_smooth'
      ? '{\\fad(120,100)}'
      : '{\\fad(80,70)\\fscx96\\fscy96\\t(0,110,\\fscx100\\fscy100)}';

  const hasHookShown = Boolean(hookText && hookText.trim());
  if (hasHookShown) {
    const wrappedHook = wrapEditorialText(hookText.trim(), 24);
    const richHook = formatHighlightedSubText(wrappedHook, hookKeywords, '&H00FFFFFF', '&H0036D6FF');
    lines.push(`Dialogue: 3,0:00:00.00,${hookEndStr},HookStyle,,0,0,0,,${hookAnim}${richHook}`);
  }
  if (stickerBadge && stickerBadge !== 'none' && STICKER_PRESETS[stickerBadge]) {
    const stickerAnim = '{\\fad(200,180)}';
    lines.push(`Dialogue: 2,0:00:00.00,${endStr},StickerStyle,,0,0,0,,${stickerAnim}${escapeAssText(stickerCfg.text)}`);
  }
  if (watermarkText && watermarkText.trim()) {
    lines.push(`Dialogue: 1,0:00:00.00,${endStr},WmStyle,,0,0,0,,${escapeAssText(watermarkText.trim())}`);
  }

  // Variant / Comparison Badges (e.g. "LOẠI 1: MIẾN DONG ĐỎ" vs "LOẠI 2: MIẾN TRẮNG")
  if (Array.isArray(variantLabels)) {
    for (const vl of variantLabels) {
      if (!vl || !vl.label) continue;
      let stSec = Math.max(0, Number(vl.startSec) || 0);
      if (hasHookShown && stSec < hookEndSec) stSec = hookEndSec;
      const enSec = Math.min(durationSec, Math.max(stSec + 1.0, Number(vl.endSec) || stSec + 2.5));
      if (enSec - stSec < 0.8) continue;
      const st = formatAssTime(stSec);
      const en = formatAssTime(enSec);
      const badgeAnim = '{\\fad(140,140)\\fscx92\\fscy92\\t(0,160,\\fscx100\\fscy100)}';
      const alignTag = vl.side === 'top_right' ? '{\\an9}' : (vl.side === 'top_center' ? '{\\an8}' : '{\\an7}');
      lines.push(`Dialogue: 5,${st},${en},LabelBadgeStyle,,0,0,0,,${alignTag}${badgeAnim}${escapeAssText(vl.label)}`);
    }
  }

  // Modern Editorial Keyword Callouts (borderless two-tone typography)
  if (Array.isArray(callouts)) {
    const calloutPop = '{\\fad(150,150)\\fscx92\\fscy92\\t(0,180,\\fscx100\\fscy100)}';
    for (const co of callouts) {
      if (!co) continue;
      const top = escapeAssText(wrapEditorialText(co.topLine || '', 26));
      const gold = escapeAssText(wrapEditorialText(co.goldHighlight || '', 22));
      if (!top && !gold) continue;
      let stSec = Math.max(0, Number(co.startSec) || 0);
      if (hasHookShown && stSec < hookEndSec) stSec = hookEndSec;
      const enSec = Math.min(durationSec, Math.max(stSec + 1.0, Number(co.endSec) || stSec + 2.2));
      if (enSec - stSec < 0.8) continue;
      const st = formatAssTime(stSec);
      const en = formatAssTime(enSec);
      const body = top && gold
        ? `${calloutPop}{\\c&H00F8FAFC&\\fsp1.2\\fs${calloutTopSize}}${top}\\N{\\c${styleCfg.accent}\\fsp0.4\\fs${calloutGoldSize}}${gold}`
        : `${calloutPop}{\\c${styleCfg.accent}\\fsp0.4\\fs${calloutGoldSize}}${gold || top}`;
      lines.push(`Dialogue: 4,${st},${en},CalloutStyle,,0,0,0,,${body}`);
    }
  }

  for (const seg of segments) {
    if (!seg || !seg.text) continue;
    const st = formatAssTime(seg.startSec);
    const en = formatAssTime(Math.max((Number(seg.startSec) || 0) + 0.35, seg.endSec));
    const wrappedSub = wrapEditorialText(seg.text, width > height ? 40 : 28);
    const highlighted = formatHighlightedSubText(wrappedSub, seg.keywords || [], styleCfg);
    const posOverride = resolveDynamicSubOverride(seg, subjectTrack, subtitlePosition, width, height);
    lines.push(`Dialogue: 3,${st},${en},SubStyle,,0,0,0,,${posOverride}${subAnim}${highlighted}`);
  }

  return lines.join('\n') + '\n';
}

module.exports = {
  transcribeAudioWithGemini,
  buildSegmentsFromText,
  buildAssSubtitleFile,
  SUB_THEMES,
  STICKER_PRESETS
};
