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
    '- Nếu có đoạn không có tiếng người nói (chỉ có nhạc hoặc im lặng), KHÔNG bịa lời thoại.',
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
            text: { type: 'string' }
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
            text: String(s.text || '').trim()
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
  neon_cyan: {
    primary: '&H00FFFFFF', // Crisp pure white main text with subtle cyan-tinted shadow/glass
    outline: '&H00261A10',
    back: '&H960C111E',
    borderStyle: 3,
    outlineSize: 10
  },
  tiktok_gold: {
    primary: '&H00FFFFFF',
    outline: '&H0012151E',
    back: '&HA6090D16',
    borderStyle: 3,
    outlineSize: 10
  },
  classic_white: {
    primary: '&H00FFFFFF',
    outline: '&H00141418',
    back: '&H70000000',
    borderStyle: 1,
    outlineSize: 2.2
  },
  boxed_dark: {
    primary: '&H00FFFFFF',
    outline: '&H000D111A',
    back: '&HB40B101B',
    borderStyle: 3,
    outlineSize: 11
  }
};

const STICKER_PRESETS = {
  hot_trend: { text: 'TRENDING', color: '&H00F8FAFC', outline: '&H000F172A', back: '&HB40F172A' },
  best_seller: { text: 'CHẤT LƯỢNG CAO', color: '&H007DF9FF', outline: '&H000F172A', back: '&HB40F172A' },
  new_drop: { text: 'MỚI 2026', color: '&H0038BDF8', outline: '&H000F172A', back: '&HB40F172A' },
  sale_deal: { text: 'ƯU ĐÃI', color: '&H00FFFFFF', outline: '&H001E293B', back: '&HB41E293B' },
  rec_dot: { text: '● THỰC TẾ', color: '&H00F8FAFC', outline: '&H000F172A', back: '&HB40F172A' }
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

function buildAssSubtitleFile({
  width = 1080,
  height = 1920,
  durationSec = 15,
  segments = [],
  callouts = [],
  hookText = '',
  hookDurationSec = 0,
  watermarkText = '',
  theme = 'tiktok_gold',
  subtitlePosition = 'bottom',
  titleAnim = 'pop_bounce',
  stickerBadge = 'none'
}) {
  const styleCfg = SUB_THEMES[theme] || SUB_THEMES.tiktok_gold;
  const minDim = Math.min(width, height);
  const subFontSize = Math.round(minDim * 0.042);
  const hookFontSize = Math.round(minDim * 0.045);
  const calloutTopSize = Math.round(minDim * 0.034);
  const calloutGoldSize = Math.round(minDim * 0.052);
  const wmFontSize = Math.round(minDim * 0.023);
  const stickerFontSize = Math.round(minDim * 0.024);

  const isPortrait = height > width;
  const subAlign =
    subtitlePosition === 'top' ? 8 : subtitlePosition === 'middle' || subtitlePosition === 'center' ? 5 : 2;
  const subMarginV =
    subtitlePosition === 'middle' || subtitlePosition === 'center'
      ? 0
      : Math.round(height * (isPortrait ? 0.21 : 0.10));
  const hookMarginV = Math.round(height * (isPortrait ? 0.11 : 0.08));
  const calloutMarginV = Math.round(height * (isPortrait ? 0.17 : 0.15));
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
    `Style: SubStyle,${subFontName},${subFontSize},${styleCfg.primary},&H00FFFFFF,${styleCfg.outline},${styleCfg.back},-1,0,0,0,100,100,0.4,0,${styleCfg.borderStyle},${styleCfg.outlineSize},${styleCfg.borderStyle === 3 ? 0 : 1.5},${subAlign},${marginLeft},${marginRight},${subMarginV},1`,
    `Style: HookStyle,${subFontName},${hookFontSize},&H00FFFFFF,&H00FFFFFF,&H000D111A,&HB80D111A,-1,0,0,0,100,100,0.6,0,3,12,0,8,${marginLeft},${marginRight},${hookMarginV},1`,
    `Style: CalloutStyle,${subFontName},${calloutTopSize},&H00F8FAFC,&H00FFFFFF,&H000D111A,&H900D111A,-1,0,0,0,100,100,0.8,0,1,2.2,1.5,8,${marginLeft},${marginRight},${calloutMarginV},1`,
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
      ? '{\\fad(140,120)}'
      : '{\\fad(90,80)\\fscx96\\fscy96\\t(0,130,\\fscx100\\fscy100)}';

  if (hookText && hookText.trim()) {
    const wrappedHook = wrapEditorialText(hookText.trim(), 26);
    lines.push(`Dialogue: 3,0:00:00.00,${hookEndStr},HookStyle,,0,0,0,,${hookAnim}${escapeAssText(wrappedHook)}`);
  }
  if (stickerBadge && stickerBadge !== 'none' && STICKER_PRESETS[stickerBadge]) {
    const stickerAnim = '{\\fad(200,180)}';
    lines.push(`Dialogue: 2,0:00:00.00,${endStr},StickerStyle,,0,0,0,,${stickerAnim}${escapeAssText(stickerCfg.text)}`);
  }
  if (watermarkText && watermarkText.trim()) {
    lines.push(`Dialogue: 1,0:00:00.00,${endStr},WmStyle,,0,0,0,,${escapeAssText(watermarkText.trim())}`);
  }

  // Modern Editorial Keyword Callouts (clean typography, minimal tracking & soft warm gold accent)
  if (Array.isArray(callouts)) {
    const calloutPop = '{\\fad(150,150)\\fscx92\\fscy92\\t(0,180,\\fscx100\\fscy100)}';
    for (const co of callouts) {
      if (!co) continue;
      const top = escapeAssText(wrapEditorialText(co.topLine || '', 26));
      const gold = escapeAssText(wrapEditorialText(co.goldHighlight || '', 22));
      if (!top && !gold) continue;
      const stSec = Math.max(0, Number(co.startSec) || 0);
      const enSec = Math.min(durationSec, Math.max(stSec + 1.0, Number(co.endSec) || stSec + 2.2));
      const st = formatAssTime(stSec);
      const en = formatAssTime(enSec);
      const body = top && gold
        ? `${calloutPop}{\\c&H00E2E8F0&\\fsp1.5\\fs${calloutTopSize}}${top}\\N{\\c&H005EEAD4&\\fsp0.5\\fs${calloutGoldSize}}${gold}`
        : `${calloutPop}{\\c&H005EEAD4&\\fsp0.5\\fs${calloutGoldSize}}${gold || top}`;
      lines.push(`Dialogue: 4,${st},${en},CalloutStyle,,0,0,0,,${body}`);
    }
  }

  for (const seg of segments) {
    if (!seg || !seg.text) continue;
    const st = formatAssTime(seg.startSec);
    const en = formatAssTime(Math.max((Number(seg.startSec) || 0) + 0.35, seg.endSec));
    const wrappedSub = wrapEditorialText(seg.text, width > height ? 44 : 30);
    lines.push(`Dialogue: 3,${st},${en},SubStyle,,0,0,0,,${subAnim}${escapeAssText(wrappedSub)}`);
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
