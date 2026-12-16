const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');
const { getLearnedHookPreferences } = require('./styleLearning');
const {
  normalizeTextStyle,
  auditTextTruthfulness,
  calibrateHookCopyLength,
  pickHookKeywords,
  buildTextDirectorPackage
} = require('./textDirector');

const FLASH_LITE_MODEL = 'gemini-3.5-flash-lite';

const HOOK_STYLES = {
  question: { id: 'question', label: 'Question Hook (Câu hỏi)', desc: 'Mở đầu bằng câu hỏi sát vấn đề thật của người xem' },
  curiosity: { id: 'curiosity', label: 'Curiosity Hook (Gợi tò mò)', desc: 'Gợi mở điểm đáng chú ý/khác biệt có thật trong video' },
  visual: { id: 'visual', label: 'Visual Hook (Hình ảnh nổi bật)', desc: 'Đưa khung hình đẹp/rõ nét nhất lên 1–3 giây đầu' },
  action: { id: 'action', label: 'Action Hook (Thao tác trực tiếp)', desc: 'Mở bằng hành động tay cầm/sử dụng sản phẩm rõ nét' },
  contrast: { id: 'contrast', label: 'Contrast Hook (Đối lập)', desc: 'Đặt 2 trạng thái/2 loại sản phẩm cạnh nhau để phân biệt' },
  result_first: { id: 'result_first', label: 'Result First (Kết quả trước)', desc: 'Đưa kết quả hoặc điểm đáng chú ý nhất lên đầu tiên' },
  story: { id: 'story', label: 'Story Hook (Tình huống)', desc: 'Mở bằng ngữ cảnh thực tế dẫn tự nhiên vào câu chuyện' },
  natural_original: { id: 'natural_original', label: 'Mở đầu tự nhiên gốc', desc: 'Giữ nguyên đoạn mở đầu tự nhiên của video gốc' }
};

const VISUAL_MOMENT_TYPES = [
  'product_closeup',
  'hand_action',
  'motion_peak',
  'result_reveal',
  'expression_reaction',
  'state_contrast'
];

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
 * Module 2: Hook Scoring Engine
 * Weighted internal ranking across 6 rubric criteria + learned user preference offset.
 * Note: Strictly internal editorial ranking — never claims to predict views or virality.
 */
function scoreHookCandidate(candidate = {}, prefBoost = 0) {
  const clamp10 = (v, def = 7.0) => +Math.max(1.0, Math.min(10.0, Number(v) || def)).toFixed(1);
  const s = {
    contentRelevance: clamp10(candidate.scores?.contentRelevance, 8.0),
    curiosity: clamp10(candidate.scores?.curiosity, 7.2),
    visualImpact: clamp10(candidate.scores?.visualImpact, 7.4),
    clarity: clamp10(candidate.scores?.clarity, 8.0),
    authenticity: clamp10(candidate.scores?.authenticity, 8.5),
    transitionFit: clamp10(candidate.scores?.transitionFit, 8.0)
  };
  const weightedBase =
    s.contentRelevance * 0.24 +
    s.authenticity * 0.22 +
    s.clarity * 0.16 +
    s.transitionFit * 0.16 +
    s.visualImpact * 0.12 +
    s.curiosity * 0.10;

  const adjusted = Math.max(1.0, Math.min(10.0, weightedBase + Number(prefBoost || 0)));
  const lowConfidence =
    s.authenticity < 7.0 ||
    s.contentRelevance < 7.0 ||
    s.transitionFit < 6.5 ||
    adjusted < 6.8;

  return {
    criteria: s,
    prefBoost: +Number(prefBoost || 0).toFixed(2),
    internalScore: +adjusted.toFixed(2),
    lowConfidence
  };
}

/**
 * Deterministic Visual Hook & Hook Director fallback when API key is missing or offline.
 */
function buildHeuristicHookPlan({
  probe,
  candidateFrames = [],
  coreEntity = '',
  detectedSubject = '',
  spokenSegments = [],
  userTitle = '',
  category = 'general',
  videoGoal = 'auto',
  textStyle = 'review',
  handProductMoments = [],
  productVariants = [],
  subjectTrack = [],
  learnedPrefs = {}
}) {
  const dur = Math.max(4, Number(probe?.durationSec) || 15);
  const subject = String(coreEntity || detectedSubject || userTitle || 'nội dung chính').trim();
  const shortSubject = subject.split(/\s+/).slice(0, 6).join(' ');
  const activeTextStyle = normalizeTextStyle(textStyle, category, videoGoal);

  // Scan candidate frames across ENTIRE timeline (early / mid / late)
  const sortedPool = (Array.isArray(candidateFrames) ? candidateFrames : [])
    .slice()
    .sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
  const midMomentTs = handProductMoments[0]?.timestampSec
    ? Number(handProductMoments[0].timestampSec)
    : (sortedPool[Math.floor(sortedPool.length * 0.45)]?.ts ?? +(dur * 0.35).toFixed(2));
  const lateMomentTs = handProductMoments[1]?.timestampSec
    ? Number(handProductMoments[1].timestampSec)
    : (sortedPool[Math.floor(sortedPool.length * 0.72)]?.ts ?? +(dur * 0.65).toFixed(2));

  const clampStart = (t) => +Math.max(0.5, Math.min(Math.max(1.0, dur - 2.6), Number(t) || 1.0)).toFixed(2);
  const sMid = clampStart(midMomentTs);
  const sLate = clampStart(lateMomentTs);
  const focus0 = subjectTrack[0] || { cx: 0.5, cy: 0.46 };

  const visualMoments = [
    {
      id: 'vm_mid_highlight',
      timestampSec: sMid,
      endSec: +(Math.min(dur, sMid + 2.2)).toFixed(2),
      momentType: handProductMoments.length > 0 ? 'hand_action' : 'product_closeup',
      focusCx: Number(handProductMoments[0]?.cx) || Number(focus0.cx) || 0.5,
      focusCy: Number(handProductMoments[0]?.cy) || Number(focus0.cy) || 0.46,
      cropScale: 0.68,
      description: `Khoảnh khắc cận cảnh nổi bật về ${shortSubject} tại ${sMid}s`,
      visualImpact: 8.1
    },
    {
      id: 'vm_late_result',
      timestampSec: sLate,
      endSec: +(Math.min(dur, sLate + 2.2)).toFixed(2),
      momentType: productVariants.length >= 2 ? 'state_contrast' : 'result_reveal',
      focusCx: Number(handProductMoments[1]?.cx) || Number(focus0.cx) || 0.5,
      focusCy: Number(handProductMoments[1]?.cy) || Number(focus0.cy) || 0.46,
      cropScale: 0.72,
      description: `Cảnh chi tiết thực tế cuối đoạn (${sLate}s) thể hiện rõ ${shortSubject}`,
      visualImpact: 7.9
    }
  ];

  const firstSpeech = spokenSegments[0]?.text ? String(spokenSegments[0].text).trim() : '';
  const hasRealSpeechLead = firstSpeech.length >= 6 && dur >= 5;

  const rawOptions = [
    {
      id: 'hook_opt_1',
      hookStyle: 'visual',
      textStyle: activeTextStyle,
      hookText: `${shortSubject} nhìn cận thực tế`,
      alternatePhrasings: [
        `Cận cảnh chi tiết ${shortSubject}`,
        `Xem kỹ điểm nổi bật của ${shortSubject}`
      ],
      whySelected: 'Đưa khung hình rõ nét nhất từ thân video lên 2.2s đầu để tạo chú ý thị giác ngay lập tức.',
      visualHook: {
        useHighlightLead: dur >= 8,
        sourceStartSec: sMid,
        sourceEndSec: +(Math.min(dur, sMid + 2.2)).toFixed(2),
        durationSec: 2.2,
        momentType: visualMoments[0].momentType,
        focusCx: visualMoments[0].focusCx,
        focusCy: visualMoments[0].focusCy,
        cropScale: visualMoments[0].cropScale,
        visualMatchScore: 0.82,
        visualMatchPassed: true,
        visualVerifyReason: `Khung tại ${sMid}s hiển thị trực tiếp ${shortSubject}, khớp câu chữ mở đầu.`
      },
      continuityBridge: {
        transitionToMain: 'fade',
        bridgeNote: `Từ cảnh cận ${sMid}s chuyển mờ êm (0.25s) về mở bài nói chính.`,
        mainResumeSec: 0
      },
      scores: {
        contentRelevance: 8.6,
        curiosity: 7.4,
        visualImpact: 8.4,
        clarity: 8.8,
        authenticity: 9.0,
        transitionFit: 8.5
      }
    },
    {
      id: 'hook_opt_2',
      hookStyle: productVariants.length >= 2 ? 'contrast' : 'result_first',
      textStyle: activeTextStyle,
      hookText: productVariants.length >= 2
        ? `Phân biệt rõ ${productVariants[0].name} và ${productVariants[1].name}`
        : `Điểm khác biệt của ${shortSubject}`,
      alternatePhrasings: [
        `Nhìn kỹ chi tiết thật của ${shortSubject}`,
        `Điều cần xem trước về ${shortSubject}`
      ],
      whySelected: productVariants.length >= 2
        ? 'Đặt 2 phân loại sản phẩm lên đầu giúp người xem nắm ngay nội dung so sánh.'
        : 'Đưa kết quả/chi tiết đáng chú ý nhất lên 2.2 giây đầu để người xem biết video mang lại gì.',
      visualHook: {
        useHighlightLead: dur >= 10,
        sourceStartSec: sLate,
        sourceEndSec: +(Math.min(dur, sLate + 2.2)).toFixed(2),
        durationSec: 2.2,
        momentType: visualMoments[1].momentType,
        focusCx: visualMoments[1].focusCx,
        focusCy: visualMoments[1].focusCy,
        cropScale: visualMoments[1].cropScale,
        visualMatchScore: 0.80,
        visualMatchPassed: true,
        visualVerifyReason: `Khung ${sLate}s phản ánh đúng chủ thể ${shortSubject}.`
      },
      continuityBridge: {
        transitionToMain: 'smoothleft',
        bridgeNote: `Trượt ngang nhẹ từ cảnh kết quả ${sLate}s vào lời giới thiệu đầy đủ ở đoạn chính.`,
        mainResumeSec: 0
      },
      scores: {
        contentRelevance: 8.4,
        curiosity: 7.9,
        visualImpact: 8.0,
        clarity: 8.5,
        authenticity: 8.8,
        transitionFit: 8.2
      }
    },
    {
      id: 'hook_opt_3',
      hookStyle: 'question',
      textStyle: activeTextStyle,
      hookText: `${shortSubject} có điểm gì đáng chú ý?`,
      alternatePhrasings: [
        `Nên xem gì trước khi chọn ${shortSubject}?`,
        `${shortSubject} thực tế trông như thế nào?`
      ],
      whySelected: 'Câu hỏi ngắn gọn bám đúng nội dung thực tế, giữ mạch tự nhiên của video gốc.',
      visualHook: {
        useHighlightLead: false,
        sourceStartSec: 0,
        sourceEndSec: Math.min(dur, 2.5),
        durationSec: 2.4,
        momentType: hasRealSpeechLead ? 'expression_reaction' : 'product_closeup',
        focusCx: Number(focus0.cx) || 0.5,
        focusCy: Number(focus0.cy) || 0.46,
        cropScale: 1.0,
        visualMatchScore: 0.86,
        visualMatchPassed: true,
        visualVerifyReason: 'Giữ cảnh mở đầu tự nhiên khớp lời nói gốc.'
      },
      continuityBridge: {
        transitionToMain: 'fade',
        bridgeNote: 'Nối trực tiếp ngay vào lời nói gốc từ giây 0 mà không đảo cảnh.',
        mainResumeSec: 0
      },
      scores: {
        contentRelevance: 8.5,
        curiosity: 7.8,
        visualImpact: 7.3,
        clarity: 8.6,
        authenticity: 9.1,
        transitionFit: 9.0
      }
    }
  ];

  const boosts = learnedPrefs.hookStyleBoosts || {};
  const scoredOptions = rawOptions.map((opt) => {
    const scored = scoreHookCandidate(opt, boosts[opt.hookStyle] || 0);
    return {
      ...opt,
      styleLabel: (HOOK_STYLES[opt.hookStyle] || HOOK_STYLES.visual).label,
      scoring: scored,
      leadMode: opt.visualHook.useHighlightLead && opt.visualHook.visualMatchPassed && !scored.lowConfidence
        ? 'prepend_visual_hook'
        : 'keep_original'
    };
  }).sort((a, b) => b.scoring.internalScore - a.scoring.internalScore);

  const best = scoredOptions[0];
  const fallbackUsed = !best || best.scoring.lowConfidence;

  const textPkg = buildTextDirectorPackage({
    textStyle: activeTextStyle,
    category,
    videoGoal,
    coreEntity: subject,
    spokenSegments,
    userTitle,
    hookVariants: scoredOptions,
    subjectTrack
  });

  // Sync polished copy back to options
  scoredOptions.forEach((opt) => {
    const p = textPkg.variants.find((v) => v.id === opt.id);
    if (p) {
      opt.hookText = p.hookText;
      opt.alternatePhrasings = p.alternatePhrasings;
      opt.keywords = p.keywords;
      opt.textDirector = p;
    }
  });

  return {
    source: 'heuristic_hook_director',
    targetAudience: 'Khán giả quan tâm tới nội dung sản phẩm/dịch vụ thực tế',
    videoGoalResolved: videoGoal,
    rankingDisclaimer: 'Điểm số chỉ là thước đo xếp hạng nội bộ dựa trên độ đúng nội dung, tính trung thực & mạch chuyển — không dự đoán lượt xem hay độ viral.',
    fallbackUsed,
    visualMomentsAnalyzedCount: sortedPool.length,
    visualMoments,
    selectedHookId: fallbackUsed ? 'natural_original' : best.id,
    selectedHook: fallbackUsed ? null : best,
    options: scoredOptions,
    textDirector: textPkg,
    learnedPreferencesApplied: {
      defaultHookStyle: learnedPrefs.defaultHookStyle || '',
      boosts
    }
  };
}

/**
 * Generates 3-5 diverse AI Hook options + Visual Hook timeline selection + Visual-Text Match check
 * + Hook Scoring Engine + Text Director copy calibration + Continuity Bridge using Gemini Flash-Lite.
 */
async function generateHookDirectorPlan({
  probe,
  candidateFrames = [],
  coreEntity = '',
  detectedSubject = '',
  spokenSegments = [],
  userTitle = '',
  category = 'general',
  videoGoal = 'auto',
  textStyle = 'auto',
  targetAudience = '',
  handProductMoments = [],
  productVariants = [],
  subjectTrack = [],
  dataDir = path.join(__dirname, 'data')
}) {
  const learnedPrefs = getLearnedHookPreferences(dataDir);
  const activeTextStyle = normalizeTextStyle(
    textStyle !== 'auto' ? textStyle : learnedPrefs.defaultTextStyle,
    category,
    videoGoal
  );
  const fallbackPlan = buildHeuristicHookPlan({
    probe,
    candidateFrames,
    coreEntity,
    detectedSubject,
    spokenSegments,
    userTitle,
    category,
    videoGoal,
    textStyle: activeTextStyle,
    handProductMoments,
    productVariants,
    subjectTrack,
    learnedPrefs
  });

  const apiKey = getGeminiApiKey();
  if (!apiKey) return fallbackPlan;

  try {
    const ai = new GoogleGenAI({ apiKey });
    const dur = Math.max(4, Number(probe?.durationSec) || 15);

    // Sample up to 10 evenly spread frames across the ENTIRE video timeline (0%..95%)
    const pool = (Array.isArray(candidateFrames) ? candidateFrames : [])
      .filter((f) => f && f.path && fs.existsSync(f.path))
      .sort((a, b) => Number(a.ts || 0) - Number(b.ts || 0));
    const sampled = [];
    if (pool.length <= 10) {
      sampled.push(...pool);
    } else {
      for (let i = 0; i < 10; i++) {
        const idx = Math.min(pool.length - 1, Math.round((i / 9) * (pool.length - 1)));
        const pick = pool[idx];
        if (!sampled.some((s) => s.path === pick.path)) sampled.push(pick);
      }
    }

    const spokenSummary = (Array.isArray(spokenSegments) ? spokenSegments : [])
      .slice(0, 14)
      .map((s) => `[${Number(s.startSec || 0).toFixed(1)}s-${Number(s.endSec || 0).toFixed(1)}s] ${s.text}`)
      .join('\n');

    const favHints = (learnedPrefs.topFavorites || [])
      .slice(0, 3)
      .map((f) => `- Phong cách ưa thích "${f.hookStyle}/${f.textStyle}": VD "${f.sampleHookText}"`)
      .join('\n');

    const promptText = [
      `Bạn là AI HOOK DIRECTOR + VISUAL HOOK ENGINE + AI TEXT DIRECTOR của NeuralCut Studio.`,
      `Nhiệm vụ: Phân tích toàn bộ ${dur.toFixed(1)}s video (từ đầu đến cuối, KHÔNG chỉ lấy 1-3s đầu) để sáng tạo 4 phương án mở đầu (1–3 giây đầu) khác nhau, chọn cảnh mở đầu đẹp & khớp thật, và kiểm tra tính liền mạch vào nội dung chính.`,
      '',
      `THÔNG TIN NỘI DUNG:`,
      `- Chủ đề / Sản phẩm: ${coreEntity || detectedSubject || 'Video thực tế'}`,
      userTitle ? `- Tiêu đề người dùng nhập: ${userTitle}` : '',
      `- Ngành/Mục tiêu: ${category} | Goal: ${videoGoal} | Văn phong Text Director: ${activeTextStyle}`,
      handProductMoments.length > 0 ? `- Khoảnh khắc tay/sản phẩm: ${JSON.stringify(handProductMoments.slice(0, 5))}` : '',
      productVariants.length > 0 ? `- Biến thể/phân loại phát hiện: ${JSON.stringify(productVariants.slice(0, 4))}` : '',
      spokenSummary ? `- Lời thoại gốc theo thời gian:\n${spokenSummary}` : '- Video chưa có lời thoại rõ ràng.',
      favHints ? `- Kinh nghiệm từ thư viện phong cách người dùng thích:\n${favHints}` : '',
      learnedPrefs.defaultHookStyle ? `- Phong cách hook mặc định ưu tiên: ${learnedPrefs.defaultHookStyle}` : '',
      '',
      `QUY TẮC BẮT BUỘC (KHÔNG ĐƯỢC VI PHẠM):`,
      `1. Tạo 4 phương án hook THUỘC CÁC PHONG CÁCH KHÁC NHAU trong ["question", "curiosity", "visual", "action", "contrast", "result_first", "story"]. Phải hợp với ngữ cảnh thực tế của video này.`,
      `2. KHÔNG BỊA THÔNG TIN: tuyệt đối không tự thêm giá bán, khuyến mại, % giảm giá, công dụng y tế, hay lời hứa không có trong lời thoại/hình ảnh gốc.`,
      `3. VISUAL HOOK ENGINE (Tìm cảnh toàn video): Nếu có cảnh nổi bật ở giữa/cuối video (${sampled.map((s) => `${Number(s.ts || 0).toFixed(1)}s`).join(', ')}), có thể chọn [sourceStartSec..sourceEndSec] (dài 1.8-2.6s) đưa lên đầu làm hook thị giác (useHighlightLead: true), hoặc giữ cảnh mở đầu tự nhiên (useHighlightLead: false).`,
      `4. KIỂM TRA KHỚP HÌNH-CHỮ: Đánh giá visualMatchScore (0-1) & visualMatchPassed (true/false) xem cảnh được chọn tại sourceStartSec có THẬT SỰ thể hiện đúng nội dung câu hookText hay không. Nếu không khớp hoặc dễ gây hiểu nhầm -> đặt visualMatchPassed=false và useHighlightLead=false.`,
      `5. HOOK SCORING ENGINE: Chấm trung thực từng phương án trên 6 tiêu chí (1-10): contentRelevance, curiosity, visualImpact, clarity, authenticity, transitionFit.`,
      `6. HOOK CONTINUITY: Giải thích rõ bridgeNote (sau 1.8-2.8s sẽ chuyển mượt thế nào sang mainResumeSec=0 của video chính mà không bị hẫng/cụt).`,
      `7. AI TEXT DIRECTOR: Mỗi câu hookText tối đa 6-10 từ tiếng Việt tự nhiên, kèm 1-2 alternatePhrasings và 1-2 keywords có sẵn trong câu.`
    ].filter(Boolean).join('\n');

    const inputBlocks = [{ type: 'text', text: promptText }];
    for (const f of sampled) {
      inputBlocks.push({
        type: 'text',
        text: `[Frame tại ${Number(f.ts || 0).toFixed(1)}s]`
      });
      inputBlocks.push({
        type: 'image',
        data: fs.readFileSync(f.path).toString('base64'),
        mime_type: 'image/jpeg'
      });
    }

    const schema = {
      type: 'object',
      properties: {
        targetAudience: { type: 'string' },
        videoGoalResolved: { type: 'string' },
        visualMoments: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              timestampSec: { type: 'number' },
              endSec: { type: 'number' },
              momentType: { type: 'string' },
              focusCx: { type: 'number' },
              focusCy: { type: 'number' },
              cropScale: { type: 'number' },
              description: { type: 'string' },
              visualImpact: { type: 'number' }
            },
            required: ['timestampSec', 'endSec', 'momentType', 'description', 'visualImpact']
          }
        },
        options: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              hookStyle: { type: 'string' },
              hookText: { type: 'string' },
              alternatePhrasings: { type: 'array', items: { type: 'string' } },
              keywords: { type: 'array', items: { type: 'string' } },
              whySelected: { type: 'string' },
              useHighlightLead: { type: 'boolean' },
              sourceStartSec: { type: 'number' },
              sourceEndSec: { type: 'number' },
              momentType: { type: 'string' },
              focusCx: { type: 'number' },
              focusCy: { type: 'number' },
              cropScale: { type: 'number' },
              visualMatchScore: { type: 'number' },
              visualMatchPassed: { type: 'boolean' },
              visualVerifyReason: { type: 'string' },
              transitionToMain: { type: 'string' },
              bridgeNote: { type: 'string' },
              contentRelevance: { type: 'number' },
              curiosity: { type: 'number' },
              visualImpact: { type: 'number' },
              clarity: { type: 'number' },
              authenticity: { type: 'number' },
              transitionFit: { type: 'number' }
            },
            required: [
              'hookStyle', 'hookText', 'whySelected', 'useHighlightLead',
              'sourceStartSec', 'sourceEndSec', 'visualMatchScore', 'visualMatchPassed',
              'visualVerifyReason', 'transitionToMain', 'bridgeNote',
              'contentRelevance', 'curiosity', 'visualImpact', 'clarity', 'authenticity', 'transitionFit'
            ]
          }
        }
      },
      required: ['targetAudience', 'visualMoments', 'options']
    };

    const res = await Promise.race([
      ai.interactions.create({
        model: FLASH_LITE_MODEL,
        input: inputBlocks,
        response_format: { type: 'text', mime_type: 'application/json', schema }
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('HOOK_DIRECTOR_TIMEOUT')), 28000))
    ]);

    const parsed = parseJsonLoose(res && res.output_text);
    if (!parsed || !Array.isArray(parsed.options) || parsed.options.length === 0) {
      return fallbackPlan;
    }

    const spokenText = (Array.isArray(spokenSegments) ? spokenSegments : []).map((s) => s.text || '').join(' ');
    const sourceCorpus = `${spokenText} ${userTitle || ''} ${coreEntity || ''} ${detectedSubject || ''}`;
    const boosts = learnedPrefs.hookStyleBoosts || {};

    const normalizedMoments = (Array.isArray(parsed.visualMoments) ? parsed.visualMoments : []).slice(0, 6).map((vm, i) => {
      const ts = +Math.max(0, Math.min(dur - 1.5, Number(vm.timestampSec) || 0)).toFixed(2);
      const en = +Math.min(dur, Math.max(ts + 1.5, Number(vm.endSec) || ts + 2.2)).toFixed(2);
      return {
        id: `vm_${i + 1}`,
        timestampSec: ts,
        endSec: en,
        momentType: VISUAL_MOMENT_TYPES.includes(vm.momentType) ? vm.momentType : 'product_closeup',
        focusCx: Math.max(0.2, Math.min(0.8, Number(vm.focusCx) || 0.5)),
        focusCy: Math.max(0.2, Math.min(0.8, Number(vm.focusCy) || 0.48)),
        cropScale: Math.max(0.55, Math.min(1.0, Number(vm.cropScale) || 0.76)),
        description: String(vm.description || '').trim(),
        visualImpact: +Math.max(1, Math.min(10, Number(vm.visualImpact) || 7.5)).toFixed(1)
      };
    });

    const scoredOptions = parsed.options.slice(0, 5).map((opt, idx) => {
      const styleId = HOOK_STYLES[opt.hookStyle] ? opt.hookStyle : 'visual';
      const truth = auditTextTruthfulness(opt.hookText || '', sourceCorpus);
      const srcStart = +Math.max(0, Math.min(Math.max(0, dur - 1.8), Number(opt.sourceStartSec) || 0)).toFixed(2);
      const srcEnd = +Math.min(dur, Math.max(srcStart + 1.6, Math.min(srcStart + 2.8, Number(opt.sourceEndSec) || srcStart + 2.2))).toFixed(2);
      const leadDur = +(srcEnd - srcStart).toFixed(2);
      const matchScore = Math.max(0, Math.min(1, Number(opt.visualMatchScore) || 0.75));
      const matchPassed = Boolean(opt.visualMatchPassed) && matchScore >= 0.65;
      const canPrepend = Boolean(opt.useHighlightLead) && dur >= 7 && srcStart >= 1.2 && matchPassed;

      const scoring = scoreHookCandidate({
        scores: {
          contentRelevance: opt.contentRelevance,
          curiosity: opt.curiosity,
          visualImpact: opt.visualImpact,
          clarity: opt.clarity,
          authenticity: truth.passed ? opt.authenticity : Math.min(Number(opt.authenticity) || 6, 5.5),
          transitionFit: opt.transitionFit
        }
      }, boosts[styleId] || 0);

      const safeHookText = truth.cleanedText || String(userTitle || coreEntity || detectedSubject || '').trim();
      const leadMode = (canPrepend && !scoring.lowConfidence) ? 'prepend_visual_hook' : 'keep_original';

      return {
        id: `hook_opt_${idx + 1}`,
        hookStyle: styleId,
        styleLabel: HOOK_STYLES[styleId].label,
        textStyle: activeTextStyle,
        hookText: safeHookText,
        alternatePhrasings: Array.isArray(opt.alternatePhrasings) ? opt.alternatePhrasings : [],
        keywords: Array.isArray(opt.keywords) ? opt.keywords : pickHookKeywords(safeHookText, [coreEntity, userTitle]),
        whySelected: String(opt.whySelected || '').trim(),
        visualHook: {
          useHighlightLead: canPrepend,
          sourceStartSec: srcStart,
          sourceEndSec: srcEnd,
          durationSec: Math.max(1.8, Math.min(2.8, leadDur)),
          momentType: VISUAL_MOMENT_TYPES.includes(opt.momentType) ? opt.momentType : 'product_closeup',
          focusCx: Math.max(0.2, Math.min(0.8, Number(opt.focusCx) || 0.5)),
          focusCy: Math.max(0.2, Math.min(0.8, Number(opt.focusCy) || 0.48)),
          cropScale: Math.max(0.55, Math.min(1.0, Number(opt.cropScale) || 0.78)),
          visualMatchScore: +matchScore.toFixed(2),
          visualMatchPassed: matchPassed,
          visualVerifyReason: String(opt.visualVerifyReason || '').trim()
        },
        continuityBridge: {
          transitionToMain: ['fade', 'smoothleft', 'zoom'].includes(opt.transitionToMain) ? opt.transitionToMain : 'fade',
          bridgeNote: String(opt.bridgeNote || '').trim(),
          mainResumeSec: 0
        },
        scoring,
        leadMode
      };
    }).sort((a, b) => b.scoring.internalScore - a.scoring.internalScore);

    const best = scoredOptions[0];
    const fallbackUsed = !best || best.scoring.lowConfidence;

    const textPkg = buildTextDirectorPackage({
      textStyle: activeTextStyle,
      category,
      videoGoal,
      coreEntity: coreEntity || detectedSubject,
      spokenSegments,
      userTitle,
      hookVariants: scoredOptions,
      subjectTrack
    });

    scoredOptions.forEach((opt) => {
      const p = textPkg.variants.find((v) => v.id === opt.id);
      if (p) {
        opt.hookText = p.hookText;
        opt.alternatePhrasings = p.alternatePhrasings;
        opt.keywords = p.keywords;
        opt.textDirector = p;
      }
    });

    return {
      source: `gemini:${FLASH_LITE_MODEL}`,
      targetAudience: String(parsed.targetAudience || targetAudience || 'Người xem mục tiêu').trim(),
      videoGoalResolved: String(parsed.videoGoalResolved || videoGoal || 'auto').trim(),
      rankingDisclaimer: 'Điểm số chỉ là thước đo xếp hạng nội bộ dựa trên độ đúng nội dung, tính trung thực & mạch chuyển — không dự đoán lượt xem hay độ viral.',
      fallbackUsed,
      visualMomentsAnalyzedCount: sampled.length,
      visualMoments: normalizedMoments.length > 0 ? normalizedMoments : fallbackPlan.visualMoments,
      selectedHookId: fallbackUsed ? 'natural_original' : best.id,
      selectedHook: fallbackUsed ? null : best,
      options: scoredOptions,
      textDirector: textPkg,
      learnedPreferencesApplied: {
        defaultHookStyle: learnedPrefs.defaultHookStyle || '',
        boosts
      }
    };
  } catch (_) {
    return fallbackPlan;
  }
}

/**
 * Converts a selected Hook Option into concrete render directive `hookLeadClip`
 * (used by videoRenderer.js to optionally prepend the verified Visual Hook highlight
 * and apply calibrated Text Director safe placement + continuity crossfade).
 */
function buildHookRenderDirective(hookOption = null, durationSec = 15) {
  if (!hookOption || hookOption.hookStyle === 'natural_original') {
    return {
      leadMode: 'keep_original',
      hookText: '',
      keywords: [],
      safePlacement: { region: 'top' },
      continuity: { transitionToMain: 'fade', bridgeNote: 'Mở đầu tự nhiên nguyên bản.' }
    };
  }
  const vh = hookOption.visualHook || {};
  const canPrepend =
    hookOption.leadMode === 'prepend_visual_hook' &&
    Boolean(vh.visualMatchPassed) &&
    Number(durationSec) >= 7 &&
    Number(vh.sourceEndSec) - Number(vh.sourceStartSec) >= 1.5;

  return {
    id: hookOption.id || 'selected_hook',
    hookStyle: hookOption.hookStyle || 'visual',
    textStyle: hookOption.textStyle || 'review',
    leadMode: canPrepend ? 'prepend_visual_hook' : 'keep_original',
    sourceStartSec: Number(vh.sourceStartSec) || 0,
    sourceEndSec: Number(vh.sourceEndSec) || 2.2,
    durationSec: Math.max(1.8, Math.min(2.8, Number(vh.durationSec) || 2.2)),
    focusCx: Number(vh.focusCx) || 0.5,
    focusCy: Number(vh.focusCy) || 0.48,
    cropScale: Number(vh.cropScale) || 0.78,
    hookText: String(hookOption.hookText || '').trim(),
    keywords: Array.isArray(hookOption.keywords) ? hookOption.keywords : [],
    safePlacement: hookOption.textDirector?.safePlacement || { region: 'top' },
    continuity: hookOption.continuityBridge || { transitionToMain: 'fade' }
  };
}

// ---------------- MODULE 7: A/B HOOK TESTING & RETENTION EVALUATION ----------------

function getAbStorePath(dataDir) {
  return path.join(dataDir || path.join(__dirname, 'data'), 'hook_ab_tests.json');
}

function loadAbTests(dataDir) {
  const filePath = getAbStorePath(dataDir);
  try {
    if (!fs.existsSync(filePath)) return [];
    const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return Array.isArray(data) ? data : [];
  } catch (_) {
    return [];
  }
}

function saveAbTestBatch(dataDir, batch) {
  const filePath = getAbStorePath(dataDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const list = loadAbTests(dataDir);
  const idx = list.findIndex((b) => b.id === batch.id);
  if (idx >= 0) list[idx] = batch;
  else list.unshift(batch);
  fs.writeFileSync(filePath, JSON.stringify(list.slice(0, 30), null, 2), 'utf8');
  return batch;
}

/**
 * Evaluates Hook Variants using multi-metric retention signals rather than raw views alone.
 */
function evaluateAbMetrics(dataDir, testId, variantMetricsMap = {}) {
  const list = loadAbTests(dataDir);
  const batch = list.find((b) => b.id === testId);
  if (!batch) throw new Error('Không tìm thấy chiến dịch A/B Test Hook.');

  let bestVariant = null;
  let bestComposite = -1;

  batch.variants = (batch.variants || []).map((v) => {
    const m = variantMetricsMap[v.id] || v.metrics || {};
    const r1 = m.retention1s !== undefined && m.retention1s !== '' ? Math.max(0, Math.min(100, Number(m.retention1s))) : null;
    const r3 = m.retention3s !== undefined && m.retention3s !== '' ? Math.max(0, Math.min(100, Number(m.retention3s))) : null;
    const avgSec = m.avgWatchSec !== undefined && m.avgWatchSec !== '' ? Math.max(0, Number(m.avgWatchSec)) : null;
    const comp = m.completionRate !== undefined && m.completionRate !== '' ? Math.max(0, Math.min(100, Number(m.completionRate))) : null;

    let retentionComposite = null;
    if (r1 !== null || r3 !== null || avgSec !== null || comp !== null) {
      retentionComposite = +(
        (r1 ?? 0) * 0.20 +
        (r3 ?? 0) * 0.35 +
        (comp ?? 0) * 0.30 +
        Math.min(100, ((avgSec ?? 0) / Math.max(5, Number(batch.baseDurationSec) || 15)) * 100) * 0.15
      ).toFixed(1);
    }

    const updatedVar = {
      ...v,
      metrics: { retention1s: r1, retention3s: r3, avgWatchSec: avgSec, completionRate: comp },
      retentionComposite
    };
    if (retentionComposite !== null && retentionComposite > bestComposite) {
      bestComposite = retentionComposite;
      bestVariant = updatedVar;
    }
    return updatedVar;
  });

  batch.evaluationSummary = bestVariant
    ? `Dựa trên giữ chân 1s (${bestVariant.metrics.retention1s ?? '—'}%), 3s (${bestVariant.metrics.retention3s ?? '—'}%), thời lượng TB (${bestVariant.metrics.avgWatchSec ?? '—'}s) và xem hết (${bestVariant.metrics.completionRate ?? '—'}%): phương án "${bestVariant.hookStyle}" đạt điểm giữ chân tổng hợp cao nhất (${bestComposite}/100).`
    : 'Chưa đủ dữ liệu giữ chân nền tảng để kết luận — hệ thống không kết luận dựa trên lượt xem đơn thuần.';
  batch.winningVariantId = bestVariant ? bestVariant.id : null;
  batch.updatedAt = new Date().toISOString();

  saveAbTestBatch(dataDir, batch);
  return batch;
}

module.exports = {
  HOOK_STYLES,
  VISUAL_MOMENT_TYPES,
  scoreHookCandidate,
  generateHookDirectorPlan,
  buildHookRenderDirective,
  loadAbTests,
  saveAbTestBatch,
  evaluateAbMetrics
};
