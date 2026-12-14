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
    '- Chia phụ đề thành từng câu ngắn dễ đọc (khoảng 4 đến 9 từ mỗi đoạn, thời lượng 1.5 - 4 giây/đoạn).',
    '- Mốc thời gian startSec và endSec chính xác theo giây (số thập phân), endSec > startSec, tăng dần đều.',
    '- Nếu có đoạn không có tiếng người nói (chỉ có nhạc hoặc im lặng), KHÔNG bịa lời thoại.',
    '- Kèm 1 hookTitle ngắn (tối đa 8 từ, viết hoa/nổi bật) làm tiêu đề gắn đầu video, và 1 socialCaption tự nhiên.',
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

const SUB_THEMES = {
  neon_cyan: {
    primary: '&H00FFE500', // Neon cyan (ASS BGR)
    outline: '&H004D1220',
    back: '&H80000000',
    borderStyle: 1,
    outlineSize: 4
  },
  tiktok_gold: {
    primary: '&H0016CCFA', // Vibrant gold (ASS BGR)
    outline: '&H00000000',
    back: '&H80000000',
    borderStyle: 1,
    outlineSize: 4
  },
  classic_white: {
    primary: '&H00FFFFFF',
    outline: '&H00000000',
    back: '&H80000000',
    borderStyle: 1,
    outlineSize: 4
  },
  boxed_dark: {
    primary: '&H00FFFFFF',
    outline: '&H00101010',
    back: '&HB0000000',
    borderStyle: 3,
    outlineSize: 3
  }
};

const STICKER_PRESETS = {
  hot_trend: { text: 'HOT TREND', color: '&H0045D9FF', outline: '&H000018A8', back: '&HC80F172A' },
  best_seller: { text: 'BEST SELLER', color: '&H0016CCFA', outline: '&H001E293B', back: '&HC80F172A' },
  new_drop: { text: 'NEW 2026 AI', color: '&H00FFE500', outline: '&H004D1220', back: '&HC80F172A' },
  sale_deal: { text: 'SAN DEAL HOT', color: '&H00FFFFFF', outline: '&H001122CC', back: '&HC81122CC' },
  rec_dot: { text: '[REC] LIVE', color: '&H003B3BFF', outline: '&H00000000', back: '&H80000000' }
};

function getTitleAnimTag(titleAnim) {
  if (titleAnim === 'pop_bounce') {
    return '{\\fad(160,140)\\fscx76\\fscy76\\t(0,170,\\fscx108\\fscy108)\\t(170,290,\\fscx100\\fscy100)}';
  }
  if (titleAnim === 'slide_up') {
    return '{\\fad(220,160)\\fscy82\\t(0,220,\\fscy104)\\t(220,340,\\fscy100)}';
  }
  if (titleAnim === 'fade_smooth') {
    return '{\\fad(320,240)}';
  }
  return '';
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
  const subFontSize = Math.round(minDim * 0.056);
  const hookFontSize = Math.round(minDim * 0.056);
  const calloutTopSize = Math.round(minDim * 0.056);
  const calloutGoldSize = Math.round(minDim * 0.072);
  const wmFontSize = Math.round(minDim * 0.028);
  const stickerFontSize = Math.round(minDim * 0.032);

  const subAlign =
    subtitlePosition === 'top' ? 8 : subtitlePosition === 'middle' || subtitlePosition === 'center' ? 5 : 2;
  const subMarginV =
    subtitlePosition === 'middle' || subtitlePosition === 'center' ? 0 : Math.round(height * 0.11);
  const hookMarginV = Math.round(height * 0.10);
  const calloutMarginV = Math.round(height * 0.17);
  const wmMarginV = Math.round(height * 0.03);
  const stickerMarginV = Math.round(height * 0.035);
  const marginSide = Math.round(width * 0.06);

  const localFontsDir = path.join(__dirname, 'fonts');
  const hasCustomFonts =
    fs.existsSync(localFontsDir) &&
    fs.readdirSync(localFontsDir).some((f) => /\.(ttf|otf)$/i.test(f));
  const subFontName = hasCustomFonts ? 'Be Vietnam Pro' : 'Arial';
  const stickerCfg = STICKER_PRESETS[stickerBadge] || STICKER_PRESETS.hot_trend;

  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    `PlayResX: ${width}`,
    `PlayResY: ${height}`,
    'WrapStyle: 1',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: SubStyle,${subFontName},${subFontSize},${styleCfg.primary},&H00FFFFFF,${styleCfg.outline},${styleCfg.back},-1,0,0,0,100,100,0,0,${styleCfg.borderStyle},${styleCfg.outlineSize},2,${subAlign},${marginSide},${marginSide},${subMarginV},1`,
    `Style: HookStyle,${subFontName},${hookFontSize},&H0016CCFA,&H00FFFFFF,&H000F172A,&HC80F172A,-1,0,0,0,100,100,0,0,3,8,0,8,${marginSide},${marginSide},${hookMarginV},1`,
    `Style: CalloutStyle,${subFontName},${calloutTopSize},&H00FFFFFF,&H00FFFFFF,&H000F172A,&H90000000,-1,0,0,0,100,100,0,0,1,5,2,8,${marginSide},${marginSide},${calloutMarginV},1`,
    `Style: WmStyle,${subFontName},${wmFontSize},&H55FFFFFF,&H00FFFFFF,&H88000000,&H00000000,-1,0,0,0,100,100,1,0,1,2,1,9,${marginSide},${Math.round(width * 0.04)},${wmMarginV},1`,
    `Style: StickerStyle,${subFontName},${stickerFontSize},${stickerCfg.color},&H00FFFFFF,${stickerCfg.outline},${stickerCfg.back},-1,0,0,0,100,100,1,0,3,6,0,7,${Math.round(width * 0.04)},${marginSide},${stickerMarginV},1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text'
  ];

  const endStr = formatAssTime(Math.max(1, durationSec));
  const hookEndSec = hookDurationSec > 0 ? Math.min(durationSec, hookDurationSec) : (Array.isArray(callouts) && callouts.length > 0 ? Math.min(durationSec, 3.4) : durationSec);
  const hookEndStr = formatAssTime(Math.max(0.8, hookEndSec));
  const hookAnim = getTitleAnimTag(titleAnim);
  const subAnim =
    titleAnim === 'pop_bounce'
      ? '{\\fad(100,80)\\fscx90\\fscy90\\t(0,120,\\fscx103\\fscy103)\\t(120,210,\\fscx100\\fscy100)}'
      : titleAnim === 'fade_smooth'
        ? '{\\fad(160,120)}'
        : '';

  if (hookText && hookText.trim()) {
    lines.push(`Dialogue: 3,0:00:00.00,${hookEndStr},HookStyle,,0,0,0,,${hookAnim}${escapeAssText(hookText.trim())}`);
  }
  if (stickerBadge && stickerBadge !== 'none' && STICKER_PRESETS[stickerBadge]) {
    const stickerAnim = '{\\fad(180,150)\\fscx85\\fscy85\\t(0,220,\\fscx106\\fscy106)\\t(220,340,\\fscx100\\fscy100)}';
    lines.push(`Dialogue: 2,0:00:00.00,${endStr},StickerStyle,,0,0,0,,${stickerAnim}${escapeAssText(stickerCfg.text)}`);
  }
  if (watermarkText && watermarkText.trim()) {
    lines.push(`Dialogue: 1,0:00:00.00,${endStr},WmStyle,,0,0,0,,${escapeAssText(watermarkText.trim())}`);
  }

  // Video 5 Style Two-Tone Gold & White Kinetic Keyword Callouts
  if (Array.isArray(callouts)) {
    const calloutPop = '{\\fad(120,130)\\fscx76\\fscy76\\t(0,150,\\fscx108\\fscy108)\\t(150,250,\\fscx100\\fscy100)}';
    for (const co of callouts) {
      if (!co) continue;
      const top = escapeAssText(co.topLine || '');
      const gold = escapeAssText(co.goldHighlight || '');
      if (!top && !gold) continue;
      const stSec = Math.max(0, Number(co.startSec) || 0);
      const enSec = Math.min(durationSec, Math.max(stSec + 1.0, Number(co.endSec) || stSec + 2.2));
      const st = formatAssTime(stSec);
      const en = formatAssTime(enSec);
      const body = top && gold
        ? `${calloutPop}{\\c&H00FFFFFF&\\fs${calloutTopSize}}${top}\\N{\\c&H0016CCFA&\\fs${calloutGoldSize}}${gold}`
        : `${calloutPop}{\\c&H0016CCFA&\\fs${calloutGoldSize}}${gold || top}`;
      lines.push(`Dialogue: 4,${st},${en},CalloutStyle,,0,0,0,,${body}`);
    }
  }

  for (const seg of segments) {
    if (!seg || !seg.text) continue;
    const st = formatAssTime(seg.startSec);
    const en = formatAssTime(Math.max((Number(seg.startSec) || 0) + 0.25, seg.endSec));
    lines.push(`Dialogue: 3,${st},${en},SubStyle,,0,0,0,,${subAnim}${escapeAssText(seg.text)}`);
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
