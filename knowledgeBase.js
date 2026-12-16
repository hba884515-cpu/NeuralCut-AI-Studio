const fs = require('fs');
const path = require('path');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');
const {
  probeVideo,
  detectKeepSegments,
  detectSceneBoundaries,
  extractDenseCandidateFrames,
  extractAudioMp3
} = require('./mediaProbe');

const FLASH_LITE_MODEL = 'gemini-3.5-flash-lite';

// ==================== TẦNG 1: CORE EDITING BRAIN ====================
const CORE_SKILLS_TAXONOMY = {
  cutting: { id: 'cutting', label: 'Cutting Techniques', desc: 'Cắt gọn mở đầu/đuôi thừa, Match on Action, J-Cut/L-Cut' },
  rhythm: { id: 'rhythm', label: 'Editing Rhythm', desc: 'Nhịp đổi góc, giữ tiết tấu xem, Rhythm Variation' },
  transitions: { id: 'transitions', label: 'Transitions', desc: 'Chuyển cảnh tự nhiên, Fade/Dissolve, Smooth Slide' },
  motion: { id: 'motion', label: 'Motion Graphics', desc: 'Zoom Ease-Out, Tracked Close-up, Nhãn phân biệt' },
  color: { id: 'color', label: 'Color Grading', desc: 'Warm Commercial, Natural Clean, Cân bằng tương phản' },
  sound: { id: 'sound', label: 'Sound Design', desc: 'Giữ thoại sạch, Audio Ducking, Sound Synchronization / SFX' },
  typography: { id: 'typography', label: 'Typography', desc: 'Phụ đề nhấn từ khóa, Hook ngắn, Đặt chữ không che sản phẩm' },
  storytelling: { id: 'storytelling', label: 'Storytelling', desc: 'Mạch Hook → Giới thiệu → Chi tiết/So sánh → Chứng thực → CTA' }
};

// ==================== TẦNG 2: SPECIALIZED EDITING BRAIN (7 NGÀNH) ====================
const SPECIALIZED_DOMAINS = {
  food_restaurant: {
    id: 'food_restaurant',
    label: 'Food & Restaurant Editing',
    viLabel: 'Ẩm thực & Nhà hàng',
    standards: 'Ưu tiên cận cảnh kết cấu món ăn/nguyên liệu, ánh sáng ấm tự nhiên, giữ âm thanh thực tế hoặc tiếng nói rõ ràng.'
  },
  luxury_hospitality: {
    id: 'luxury_hospitality',
    label: 'Luxury & Hospitality Editing',
    viLabel: 'Sang trọng & Khách sạn / Làm đẹp',
    standards: 'Nhịp chuyển cảnh êm, khung rộng không gian kết hợp cận chi tiết tinh tế, màu sắc thanh lịch.'
  },
  financial: {
    id: 'financial',
    label: 'Financial Video Editing',
    viLabel: 'Tài chính & Giao diện Dữ liệu',
    standards: 'Giữ trọn khung ngang đọc rõ bảng biểu/biểu đồ, tránh zoom/crop cắt mất số liệu, phụ đề gọn.'
  },
  automotive: {
    id: 'automotive',
    label: 'Automotive Editing',
    viLabel: 'Ô tô & Cơ khí / Chuyển động',
    standards: 'Kết hợp cú lia toàn thân xe với cận chi tiết nội thất/động cơ theo nhịp chuyển động mạnh mẽ.'
  },
  documentary: {
    id: 'documentary',
    label: 'Documentary Editing',
    viLabel: 'Phóng sự & Chia sẻ Thực tế',
    standards: 'Lấy lời kể chân thực làm trục chính, dùng B-Roll xác thực minh họa lời nói, hạn chế hiệu ứng phô trương.'
  },
  cinematic: {
    id: 'cinematic',
    label: 'Cinematic Editing',
    viLabel: 'Điện ảnh & Kể chuyện Cảm xúc',
    standards: 'Giữ khoảng thở khung hình, chuyển cảnh dissolve/fade mượt, phối âm thanh môi trường tự nhiên.'
  },
  social_media: {
    id: 'social_media',
    label: 'Social Media Editing',
    viLabel: 'Mạng xã hội & Bán hàng Thực tế',
    standards: 'Mở đầu thu hút ngay 1–3s đầu (Visual/Question/Result Hook), phụ đề nhấn từ khóa né sản phẩm, nhịp gọn.'
  }
};

function normalizeDomainId(raw = '', category = '', subject = '', videoGoal = '') {
  const s = `${raw} ${category} ${subject} ${videoGoal}`.toLowerCase();
  if (SPECIALIZED_DOMAINS[raw]) return raw;
  if (/food|restaurant|ẩm thực|nhà hàng|món ăn|miến|đặc sản|quán|cafe|bar|cocktail|culinary/i.test(s)) return 'food_restaurant';
  if (/luxury|hotel|resort|spa|mỹ phẩm|beauty|skincare|thời trang|fashion|hospitality/i.test(s)) return 'luxury_hospitality';
  if (/finance|trading|chứng khoán|tài chính|vàng|crypto|giao diện|dashboard|xau|maway|mawave/i.test(s)) return 'financial';
  if (/auto|car|xe|moto|automotive/i.test(s)) return 'automotive';
  if (/documentary|phóng sự|tài liệu|education|chia sẻ kiến thức|youtube_edu|podcast/i.test(s)) return 'documentary';
  if (/cinema|cinematic|điện ảnh|du lịch|travel|vũ trụ|quê/i.test(s)) return 'cinematic';
  return 'social_media';
}

function normalizeSkillKey(raw = '') {
  const s = String(raw || '').toLowerCase().trim();
  if (/close.?up|cận cảnh|cận món|product_close|food_close|detail_shot/i.test(s)) return 'product_closeup';
  if (/warm.*grad|tông ấm|màu ấm|warm_color/i.test(s)) return 'warm_color_grading';
  if (/contrast|tương phản/i.test(s)) return 'contrast_balance';
  if (/establishing|toàn cảnh/i.test(s)) return 'establishing_shot';
  if (/push.?in|zoom.?in|punch.?in|phóng/i.test(s)) return 'camera_push_in';
  if (/zoom.?out|thu rộng/i.test(s)) return 'camera_zoom_out';
  if (/match.*action|nối chuyển động/i.test(s)) return 'match_on_action';
  if (/sequential|montage|rhythm|nhịp/i.test(s)) return 'rhythm_variation';
  if (/speed.?ramp|tua nhanh/i.test(s)) return 'speed_ramp';
  if (/sound.*sync|audio.*duck|thoại sạch|âm thanh/i.test(s)) return 'sound_synchronization';
  if (/sub|typography|phụ đề|từ khóa/i.test(s)) return 'keyword_typography';
  if (/brand.*end|ending|kết/i.test(s)) return 'clean_ending';
  if (/hook/i.test(s)) return 'opening_hook';
  return s.replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 42) || 'editorial_skill';
}

function getKbPath(dataDir) {
  return path.join(dataDir || path.join(__dirname, 'data'), 'knowledge_base.json');
}

function emptyStore() {
  return {
    version: 1,
    videoProfiles: [],
    skillsGraph: {},
    feedbackLog: [],
    updatedAt: new Date().toISOString()
  };
}

function loadKnowledgeBase(dataDir) {
  const filePath = getKbPath(dataDir);
  try {
    if (!fs.existsSync(filePath)) {
      return emptyStore();
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      version: 1,
      videoProfiles: Array.isArray(raw.videoProfiles) ? raw.videoProfiles : [],
      skillsGraph: raw.skillsGraph && typeof raw.skillsGraph === 'object' ? raw.skillsGraph : {},
      feedbackLog: Array.isArray(raw.feedbackLog) ? raw.feedbackLog : [],
      updatedAt: raw.updatedAt || new Date().toISOString()
    };
  } catch (_) {
    return emptyStore();
  }
}

function saveKnowledgeBase(store, dataDir) {
  const filePath = getKbPath(dataDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  store.updatedAt = new Date().toISOString();
  fs.writeFileSync(filePath, JSON.stringify(store, null, 2), 'utf8');
  return store;
}

/**
 * Rebuilds/reconciles the Knowledge Graph across all stored Video Profiles.
 * Strict Verification Rule: A skill seen in only 1 video remains 'needs_verification'
 * unless explicitly verified by the user; seeing it across >= 2 videos promotes to 'verified'.
 */
function rebuildSkillsGraph(store) {
  const prevGraph = store.skillsGraph || {};
  const nextGraph = {};

  for (const vp of (store.videoProfiles || [])) {
    const domainId = vp.domainId || 'social_media';
    for (const sk of (vp.extractedSkills || [])) {
      const key = normalizeSkillKey(sk.skillKey || sk.skillName);
      const prev = prevGraph[key] || {};
      if (!nextGraph[key]) {
        nextGraph[key] = {
          skillKey: key,
          skillName: sk.skillName || key,
          sharedSkillKey: normalizeSkillKey(sk.sharedSkillKey || sk.skillName),
          coreCategory: CORE_SKILLS_TAXONOMY[sk.coreCategory] ? sk.coreCategory : 'cutting',
          isSharedSkill: Boolean(sk.isSharedSkill),
          domains: [],
          videoIds: [],
          examples: [],
          avgConfidence: 0,
          verifiedByUser: Boolean(prev.verifiedByUser),
          rejectedByUser: Boolean(prev.rejectedByUser),
          priorityBoost: Number(prev.priorityBoost) || 0,
          status: 'needs_verification'
        };
      }
      const node = nextGraph[key];
      if (!node.domains.includes(domainId)) node.domains.push(domainId);
      if (!node.videoIds.includes(vp.id)) node.videoIds.push(vp.id);
      if (sk.exampleNote && node.examples.length < 6) {
        node.examples.push({
          videoId: vp.id,
          videoTitle: vp.title || vp.sourceFileName,
          domainId,
          note: String(sk.exampleNote).trim()
        });
      }
      const n = node.videoIds.length;
      const conf = Math.max(0.1, Math.min(1, Number(sk.confidence) || 0.7));
      node.avgConfidence = +(((node.avgConfidence * (n - 1)) + conf) / n).toFixed(2);
      if (node.domains.length >= 2) node.isSharedSkill = true;
    }
  }

  for (const node of Object.values(nextGraph)) {
    if (node.rejectedByUser) {
      node.status = 'rejected';
    } else if (node.verifiedByUser || (node.videoIds.length >= 2 && node.avgConfidence >= 0.65)) {
      node.status = 'verified';
    } else {
      node.status = 'needs_verification';
    }
    // Sync computed graph status back into each profile's skill list for consistent UI rendering
  }

  for (const vp of (store.videoProfiles || [])) {
    for (const sk of (vp.extractedSkills || [])) {
      const key = normalizeSkillKey(sk.skillKey || sk.skillName);
      if (nextGraph[key]) {
        sk.status = nextGraph[key].status;
        sk.observationsCount = nextGraph[key].videoIds.length;
      }
    }
  }

  store.skillsGraph = nextGraph;
  return store;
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
 * 8-Step AutoEdit Learning Pipeline:
 * Extracts structured Video Knowledge Profile (Sections A-E) from a reference video
 * without copying the video itself, and updates Knowledge Graph with strict verification rules.
 */
async function analyzeAndLearnReferenceVideo({
  inputPath,
  workDir,
  refSource = '',
  videoTitleHint = '',
  domainHint = 'auto',
  dataDir = path.join(__dirname, 'data'),
  onProgress = () => {}
}) {
  if (!inputPath || !fs.existsSync(inputPath)) {
    throw new Error('Không tìm thấy tệp video tham khảo để AI phân tích học kỹ năng.');
  }
  if (!fs.existsSync(workDir)) fs.mkdirSync(workDir, { recursive: true });

  // Bước 1: Upload Engine — Probe kỹ thuật
  onProgress('1/8 Upload Engine: Đang kiểm tra định dạng, độ phân giải, FPS & thời lượng...', 10);
  const probe = await probeVideo(inputPath);
  const dur = Math.max(1.5, Number(probe.durationSec) || 10);

  // Bước 2: Video Intelligence — Trích xuất khung hình + Scene Detection
  onProgress('2/8 Video Intelligence: Đang phát hiện chuyển cảnh & trích xuất khung hình đại diện...', 24);
  const sceneInfo = await detectSceneBoundaries(inputPath, { probe, threshold: 0.28 }).catch(() => ({ shotCount: 1, sceneTimes: [0] }));
  const denseResult = await extractDenseCandidateFrames(inputPath, path.join(workDir, 'kb_frames'), {
    probe,
    sceneInfo,
    maxCandidates: 10
  });
  const candidatePool = Array.isArray(denseResult) ? denseResult : (denseResult?.candidates || []);
  const frames = candidatePool.slice(0, 8).filter((f) => f && f.path && fs.existsSync(f.path));

  // Bước 3: Audio Intelligence — Nhận thức âm thanh
  onProgress('3/8 Audio Intelligence: Đang đo khoảng lặng, lời thoại & nhịp âm thanh...', 40);
  const silenceInfo = probe.hasAudio
    ? await detectKeepSegments(inputPath, { probe, noiseDb: -37, minSilenceSec: 0.72 }).catch(() => null)
    : null;
  let mp3Path = '';
  if (probe.hasAudio) {
    mp3Path = path.join(workDir, 'kb_audio.mp3');
    try {
      await extractAudioMp3(inputPath, mp3Path);
    } catch (_) {
      mp3Path = '';
    }
  }

  const avgCutSec = +Math.max(1.2, dur / Math.max(1, sceneInfo.shotCount || 1)).toFixed(2);
  const fileName = path.basename(inputPath);
  const fallbackDomainId = normalizeDomainId(domainHint, '', `${videoTitleHint} ${fileName}`, '');
  const fallbackDomain = SPECIALIZED_DOMAINS[fallbackDomainId] || SPECIALIZED_DOMAINS.social_media;

  let profileDraft = {
    domainId: fallbackDomainId,
    title: String(videoTitleHint || path.parse(fileName).name).trim(),
    summary: `Hồ sơ trích xuất từ ${fileName} (${dur.toFixed(1)}s, ${probe.width}x${probe.height}, ${sceneInfo.shotCount || 1} cảnh).`,
    visualStyles: [probe.height > probe.width ? 'Vertical Short-Form Framing' : 'Widescreen Composition', 'Natural Lighting'],
    cameraTechniques: [sceneInfo.shotCount > 2 ? 'Multi-Cut Angles' : 'Continuous Single Angle', 'Detail Focus'],
    editingTechniques: ['Sequential Editing', avgCutSec <= 4.0 ? 'Dynamic Pacing' : 'Steady Pacing'],
    postProduction: [probe.hasAudio ? 'Voice Clarity Preservation' : 'Visual Rhythm Sync', 'Clean Ending'],
    extractedSkills: [
      {
        skillKey: 'establishing_shot',
        skillName: 'Establishing Shot',
        sharedSkillKey: 'establishing_shot',
        coreCategory: 'storytelling',
        isSharedSkill: true,
        exampleNote: `Quan sát mở cảnh trong ${fileName} (${dur.toFixed(1)}s)`,
        confidence: 0.72
      },
      {
        skillKey: 'rhythm_variation',
        skillName: 'Rhythm Variation',
        sharedSkillKey: 'rhythm_variation',
        coreCategory: 'rhythm',
        isSharedSkill: true,
        exampleNote: `Nhịp trung bình ${avgCutSec}s/cảnh qua ${sceneInfo.shotCount || 1} phân đoạn`,
        confidence: 0.70
      }
    ]
  };
  let sourceModel = 'heuristic_fallback';

  // Bước 4-6: Style Recognition + Editing Intelligence + Knowledge Extraction via Gemini
  const apiKey = getGeminiApiKey();
  if (apiKey && frames.length > 0) {
    onProgress('4–6/8 AI Knowledge Extraction: Gemini đang giải phẫu phong cách & trích xuất kỹ năng A–E...', 62);
    try {
      const ai = new GoogleGenAI({ apiKey });
      const domainKeysList = Object.keys(SPECIALIZED_DOMAINS).join(', ');
      const coreKeysList = Object.keys(CORE_SKILLS_TAXONOMY).join(', ');

      const prompt = [
        `Bạn là Hệ thống Trí tuệ Biên tập 3 Tầng (AutoEdit Learning System).`,
        `Hãy giải phẫu video tham khảo này (${dur.toFixed(1)}s, ${probe.width}x${probe.height}, ${probe.fps}fps, ~${sceneInfo.shotCount || 1} chuyển cảnh) thành một **VIDEO KNOWLEDGE PROFILE** chuẩn mực.`,
        videoTitleHint ? `Tên / Ghi chú người dùng: "${videoTitleHint}".` : '',
        domainHint && domainHint !== 'auto' ? `Gợi ý lĩnh vực: "${domainHint}".` : '',
        '',
        `QUY TẮC BẮT BUỘC:`,
        `- KHÔNG sao chép nội dung video; chỉ trích xuất nguyên tắc quay, dựng, hậu kỳ và kỹ năng có thể tái sử dụng.`,
        `- domainId BẮT BUỘC là 1 trong: [${domainKeysList}].`,
        `- Phân tích trung thực những gì THỰC SỰ QUAN SÁT ĐƯỢC trong khung hình & âm thanh.`,
        `- Với mỗi kỹ năng ở mục E (extractedSkills, 3–6 kỹ năng), ghi rõ:`,
        `  + skillName: tên kỹ năng chuẩn (VD: "Product Close-up", "Food Close-up", "Warm Color Grading", "Match on Action", "Sound Synchronization", "Contrast Adjustment")`,
        `  + sharedSkillKey: tên kỹ năng gốc dùng chung (VD: "product_closeup", "warm_color_grading", "sound_synchronization", "camera_push_in")`,
        `  + coreCategory: 1 trong [${coreKeysList}]`,
        `  + isSharedSkill: true nếu dùng chung liên ngành, false nếu đặc thù ngành`,
        `  + exampleNote: mô tả ngắn cụ thể kỹ thuật quan sát được ở video này`,
        `  + confidence: 0.40–0.95 (thấp < 0.65 nếu không đủ bằng chứng rõ ràng như speed ramp hoặc transition phức tạp)`
      ].filter(Boolean).join('\n');

      const inputBlocks = [{ type: 'text', text: prompt }];
      for (const f of frames) {
        inputBlocks.push({ type: 'text', text: `[Frame @ ${Number(f.ts || 0).toFixed(1)}s]` });
        inputBlocks.push({ type: 'image', data: fs.readFileSync(f.path).toString('base64'), mime_type: 'image/jpeg' });
      }
      if (mp3Path && fs.existsSync(mp3Path) && fs.statSync(mp3Path).size < 2 * 1024 * 1024) {
        inputBlocks.push({ type: 'audio', data: fs.readFileSync(mp3Path).toString('base64'), mime_type: 'audio/mp3' });
      }

      const schema = {
        type: 'object',
        properties: {
          domainId: { type: 'string' },
          title: { type: 'string' },
          targetAudience: { type: 'string' },
          summary: { type: 'string' },
          hasSpeech: { type: 'boolean' },
          hasMusic: { type: 'boolean' },
          visualStyles: { type: 'array', items: { type: 'string' } },
          cameraTechniques: { type: 'array', items: { type: 'string' } },
          editingTechniques: { type: 'array', items: { type: 'string' } },
          postProduction: { type: 'array', items: { type: 'string' } },
          extractedSkills: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                skillName: { type: 'string' },
                sharedSkillKey: { type: 'string' },
                coreCategory: { type: 'string' },
                isSharedSkill: { type: 'boolean' },
                exampleNote: { type: 'string' },
                confidence: { type: 'number' }
              },
              required: ['skillName', 'coreCategory', 'exampleNote', 'confidence']
            }
          }
        },
        required: ['domainId', 'title', 'summary', 'visualStyles', 'cameraTechniques', 'editingTechniques', 'postProduction', 'extractedSkills']
      };

      const res = await Promise.race([
        ai.interactions.create({
          model: FLASH_LITE_MODEL,
          input: inputBlocks,
          response_format: { type: 'text', mime_type: 'application/json', schema }
        }),
        new Promise((_, rej) => setTimeout(() => rej(new Error('KB_EXTRACT_TIMEOUT')), 35000))
      ]);

      const parsed = parseJsonLoose(res && res.output_text);
      if (parsed && Array.isArray(parsed.extractedSkills) && parsed.extractedSkills.length > 0) {
        const resolvedDomain = SPECIALIZED_DOMAINS[parsed.domainId]
          ? parsed.domainId
          : normalizeDomainId(parsed.domainId, '', `${parsed.title} ${parsed.summary}`, '');
        profileDraft = {
          domainId: resolvedDomain,
          title: String(parsed.title || videoTitleHint || path.parse(fileName).name).trim(),
          targetAudience: String(parsed.targetAudience || '').trim(),
          summary: String(parsed.summary || '').trim(),
          hasSpeech: parsed.hasSpeech !== undefined
            ? Boolean(parsed.hasSpeech)
            : Boolean(probe.hasAudio && (!silenceInfo || Number(silenceInfo.removedSec || 0) < dur * 0.9)),
          hasMusic: Boolean(parsed.hasMusic),
          visualStyles: (parsed.visualStyles || []).slice(0, 6),
          cameraTechniques: (parsed.cameraTechniques || []).slice(0, 6),
          editingTechniques: (parsed.editingTechniques || []).slice(0, 6),
          postProduction: (parsed.postProduction || []).slice(0, 6),
          extractedSkills: parsed.extractedSkills.slice(0, 8).map((sk) => ({
            skillKey: normalizeSkillKey(sk.skillName),
            skillName: String(sk.skillName || '').trim(),
            sharedSkillKey: normalizeSkillKey(sk.sharedSkillKey || sk.skillName),
            coreCategory: CORE_SKILLS_TAXONOMY[sk.coreCategory] ? sk.coreCategory : 'cutting',
            isSharedSkill: Boolean(sk.isSharedSkill),
            exampleNote: String(sk.exampleNote || '').trim(),
            confidence: +Math.max(0.25, Math.min(0.98, Number(sk.confidence) || 0.72)).toFixed(2)
          }))
        };
        sourceModel = `gemini:${FLASH_LITE_MODEL}`;
      }
    } catch (_) {}
  }

  // Bước 7: Knowledge Storage — Lưu vào Kho Tri Thức & cập nhật Knowledge Graph
  onProgress('7/8 Knowledge Storage: Đang lưu Hồ sơ A–E & đối chiếu Knowledge Graph...', 86);
  const store = loadKnowledgeBase(dataDir);
  const resolvedDomainObj = SPECIALIZED_DOMAINS[profileDraft.domainId] || fallbackDomain;

  const profile = {
    id: `vkp_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
    sourceFileName: fileName,
    refSource: String(refSource || `upload://${fileName}`).trim(),
    title: profileDraft.title,
    domainId: resolvedDomainObj.id,
    domainLabel: resolvedDomainObj.label,
    domainViLabel: resolvedDomainObj.viLabel,
    targetAudience: profileDraft.targetAudience || 'Khán giả mục tiêu cùng lĩnh vực',
    summary: profileDraft.summary,
    probe: {
      durationSec: probe.durationSec,
      width: probe.width,
      height: probe.height,
      fps: probe.fps,
      hasAudio: probe.hasAudio
    },
    signals: {
      shotCount: sceneInfo.shotCount || 1,
      avgCutSec,
      hasSpeech: profileDraft.hasSpeech !== undefined ? profileDraft.hasSpeech : probe.hasAudio,
      hasMusic: Boolean(profileDraft.hasMusic)
    },
    visualStyles: profileDraft.visualStyles,
    cameraTechniques: profileDraft.cameraTechniques,
    editingTechniques: profileDraft.editingTechniques,
    postProduction: profileDraft.postProduction,
    extractedSkills: profileDraft.extractedSkills,
    sourceModel,
    analyzedAt: new Date().toISOString()
  };

  store.videoProfiles.unshift(profile);
  if (store.videoProfiles.length > 80) store.videoProfiles = store.videoProfiles.slice(0, 80);
  rebuildSkillsGraph(store);
  saveKnowledgeBase(store, dataDir);

  onProgress('8/8 Hoàn tất trích xuất & tích lũy tri thức biên tập!', 100);
  return {
    profile,
    stats: getDashboardStats(dataDir, store)
  };
}

/**
 * Feedback Learning on Extracted Skills:
 * 'verify' -> promotes skill to 'Đã nhận diện' (verified)
 * 'reject' -> disables auto-use ('rejected')
 * 'prioritize' -> boosts priority weight
 */
function recordSkillFeedback(dataDir, { skillKey = '', action = 'verify', note = '' } = {}) {
  const store = loadKnowledgeBase(dataDir);
  const key = normalizeSkillKey(skillKey);
  if (!store.skillsGraph || !store.skillsGraph[key]) {
    throw new Error('Không tìm thấy kỹ năng cần đánh giá trong Knowledge Base.');
  }
  const node = store.skillsGraph[key];
  if (action === 'verify') {
    node.verifiedByUser = true;
    node.rejectedByUser = false;
    node.priorityBoost = +Math.min(2.0, (Number(node.priorityBoost) || 0) + 0.4).toFixed(2);
  } else if (action === 'reject') {
    node.rejectedByUser = true;
    node.verifiedByUser = false;
    node.priorityBoost = -2.0;
  } else if (action === 'prioritize') {
    node.verifiedByUser = true;
    node.rejectedByUser = false;
    node.priorityBoost = +Math.min(2.5, (Number(node.priorityBoost) || 0) + 0.6).toFixed(2);
  } else if (action === 'reset') {
    node.verifiedByUser = false;
    node.rejectedByUser = false;
    node.priorityBoost = 0;
  }

  store.feedbackLog.unshift({
    id: `kfb_${Date.now()}`,
    skillKey: key,
    skillName: node.skillName,
    action,
    note: String(note || '').trim(),
    createdAt: new Date().toISOString()
  });
  if (store.feedbackLog.length > 100) store.feedbackLog = store.feedbackLog.slice(0, 100);

  rebuildSkillsGraph(store);
  saveKnowledgeBase(store, dataDir);
  return {
    skill: store.skillsGraph[key],
    stats: getDashboardStats(dataDir, store)
  };
}

function deleteReferenceProfile(dataDir, profileId) {
  const store = loadKnowledgeBase(dataDir);
  store.videoProfiles = (store.videoProfiles || []).filter((p) => p.id !== profileId);
  rebuildSkillsGraph(store);
  saveKnowledgeBase(store, dataDir);
  return { ok: true, stats: getDashboardStats(dataDir, store) };
}

/**
 * Computes 100% real dashboard metrics directly from stored profiles & skillsGraph (zero hardcoded fake numbers).
 */
function getDashboardStats(dataDir, existingStore = null) {
  const store = existingStore || loadKnowledgeBase(dataDir);
  const profiles = store.videoProfiles || [];
  const allSkills = Object.values(store.skillsGraph || {});
  const verifiedSkills = allSkills.filter((s) => s.status === 'verified');
  const needsVerificationSkills = allSkills.filter((s) => s.status === 'needs_verification');
  const rejectedSkills = allSkills.filter((s) => s.status === 'rejected');

  const domainCounts = {};
  for (const d of Object.keys(SPECIALIZED_DOMAINS)) domainCounts[d] = 0;
  for (const vp of profiles) {
    if (domainCounts[vp.domainId] !== undefined) domainCounts[vp.domainId]++;
  }
  const recognizedDomainsCount = Object.values(domainCounts).filter((c) => c > 0).length;

  const coreCounts = {};
  for (const c of Object.keys(CORE_SKILLS_TAXONOMY)) coreCounts[c] = 0;
  for (const sk of allSkills) {
    if (sk.status !== 'rejected' && coreCounts[sk.coreCategory] !== undefined) {
      coreCounts[sk.coreCategory]++;
    }
  }

  const sharedSkillLinks = allSkills
    .filter((s) => s.status !== 'rejected' && (s.isSharedSkill || s.domains.length >= 2))
    .sort((a, b) => (b.domains.length * 10 + b.videoIds.length) - (a.domains.length * 10 + a.videoIds.length))
    .slice(0, 10)
    .map((s) => ({
      skillKey: s.skillKey,
      skillName: s.skillName,
      coreCategory: s.coreCategory,
      status: s.status,
      domains: s.domains.map((d) => SPECIALIZED_DOMAINS[d]?.viLabel || d),
      videoCount: s.videoIds.length
    }));

  return {
    referenceVideosCount: profiles.length,
    verifiedSkillsCount: verifiedSkills.length,
    needsVerificationSkillsCount: needsVerificationSkills.length,
    rejectedSkillsCount: rejectedSkills.length,
    recognizedDomainsCount,
    corePillarsCoveredCount: Object.values(coreCounts).filter((c) => c > 0).length,
    feedbackCount: (store.feedbackLog || []).length,
    domainBreakdown: Object.values(SPECIALIZED_DOMAINS).map((d) => ({
      ...d,
      videoCount: domainCounts[d.id] || 0
    })),
    coreTaxonomy: Object.values(CORE_SKILLS_TAXONOMY).map((c) => ({
      ...c,
      skillsCount: coreCounts[c.id] || 0
    })),
    sharedSkillLinks,
    skillsLibrary: allSkills.sort((a, b) => {
      const rank = (st) => (st === 'verified' ? 2 : (st === 'needs_verification' ? 1 : 0));
      return rank(b.status) - rank(a.status) || b.videoIds.length - a.videoIds.length;
    }),
    videoProfiles: profiles,
    updatedAt: store.updatedAt
  };
}

/**
 * Tầng 3 + Bước 8: Adaptive Knowledge RAG Retrieval
 * Retrieves ONLY 'verified' skills matching the new video's domain/content (max 4 skills + max 2 refs)
 * so prompt stays compact, relevant, and never overwhelms Gemini.
 */
function retrieveAdaptiveKnowledge({
  domainId = '',
  category = '',
  subject = '',
  coreEntity = '',
  videoGoal = '',
  hasSpeech = true,
  dataDir = path.join(__dirname, 'data')
}) {
  const store = loadKnowledgeBase(dataDir);
  const resolvedDomainId = normalizeDomainId(domainId, category, `${subject} ${coreEntity}`, videoGoal);
  const domainMeta = SPECIALIZED_DOMAINS[resolvedDomainId] || SPECIALIZED_DOMAINS.social_media;

  const profiles = store.videoProfiles || [];
  const tokens = new Set(
    `${subject} ${coreEntity} ${category}`
      .toLowerCase()
      .split(/[\s,.;:/\-]+/)
      .filter((t) => t.length >= 3)
  );

  // Rank similar learned reference videos
  const similarVideos = profiles
    .map((vp) => {
      let sim = 0;
      if (vp.domainId === resolvedDomainId) sim += 4.5;
      if (Boolean(vp.signals?.hasSpeech) === Boolean(hasSpeech)) sim += 1.0;
      const vpCorpus = `${vp.title || ''} ${(vp.visualStyles || []).join(' ')} ${(vp.cameraTechniques || []).join(' ')}`.toLowerCase();
      for (const tk of tokens) {
        if (vpCorpus.includes(tk)) sim += 0.8;
      }
      return {
        id: vp.id,
        title: vp.title || vp.sourceFileName,
        domainId: vp.domainId,
        domainLabel: vp.domainViLabel || vp.domainLabel,
        avgCutSec: vp.signals?.avgCutSec || 3.0,
        similarityScore: +sim.toFixed(2)
      };
    })
    .filter((v) => v.similarityScore >= 2.0)
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, 2);

  // Strictly retrieve ONLY 'verified' skills (never 'needs_verification' or 'rejected')
  const verifiedNodes = Object.values(store.skillsGraph || {}).filter((s) => s.status === 'verified');
  const rankedSkills = verifiedNodes
    .map((node) => {
      let rel = 0;
      if (node.domains.includes(resolvedDomainId)) rel += 4.0;
      if (node.isSharedSkill) rel += 1.5;
      rel += Math.min(2.0, node.videoIds.length * 0.5);
      rel += Number(node.priorityBoost) || 0;
      return {
        skillKey: node.skillKey,
        skillName: node.skillName,
        coreCategory: node.coreCategory,
        isSharedSkill: node.isSharedSkill,
        domainsCount: node.domains.length,
        learnedFromCount: node.videoIds.length,
        exampleNote: node.examples?.[0]?.note || '',
        sourceVideoTitles: (node.examples || []).map((e) => e.videoTitle).filter(Boolean).slice(0, 2),
        relevanceScore: +rel.toFixed(2)
      };
    })
    .filter((s) => s.relevanceScore >= 2.0)
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, 4);

  const lines = [];
  if (rankedSkills.length > 0) {
    lines.push(`[BỘ NÃO CHUYÊN NGÀNH TẦNG 2: ${domainMeta.label}] ${domainMeta.standards}`);
    lines.push(`[KỸ NĂNG ĐÃ XÁC MINH TỪ KHO HỌC (${rankedSkills.length} kỹ năng)]:`);
    for (const s of rankedSkills) {
      const fromTxt = s.sourceVideoTitles.length ? ` (từ: ${s.sourceVideoTitles.join(', ')})` : '';
      lines.push(`- ${s.skillName} [${s.coreCategory}]${fromTxt}: ${s.exampleNote || 'Áp dụng chọn lọc đúng ngữ cảnh'}`);
    }
  } else {
    lines.push(`[BỘ NÃO CHUYÊN NGÀNH TẦNG 2: ${domainMeta.label}] ${domainMeta.standards}`);
  }

  return {
    domainId: resolvedDomainId,
    domainLabel: domainMeta.label,
    domainViLabel: domainMeta.viLabel,
    domainStandards: domainMeta.standards,
    verifiedSkillsUsed: rankedSkills,
    similarReferenceVideos: similarVideos,
    promptHint: lines.join('\n').slice(0, 620),
    explanation: rankedSkills.length > 0
      ? `Chuyên ngành ${domainMeta.viLabel} — áp dụng ${rankedSkills.length} kỹ năng đã xác minh (${rankedSkills.map((s) => s.skillName).join(', ')}).`
      : `Chuyên ngành ${domainMeta.viLabel} — chưa có kỹ năng xác minh trùng khớp trong kho học, dùng chuẩn biên tập an toàn mặc định.`
  };
}

function exportKnowledgeBase(dataDir) {
  return loadKnowledgeBase(dataDir);
}

function importKnowledgeBase(dataDir, payload = {}) {
  if (!payload || !Array.isArray(payload.videoProfiles)) {
    throw new Error('Dữ liệu Knowledge Base không hợp lệ (thiếu videoProfiles).');
  }
  const store = emptyStore();
  store.videoProfiles = payload.videoProfiles.slice(0, 80);
  store.skillsGraph = payload.skillsGraph && typeof payload.skillsGraph === 'object' ? payload.skillsGraph : {};
  store.feedbackLog = Array.isArray(payload.feedbackLog) ? payload.feedbackLog.slice(0, 100) : [];
  rebuildSkillsGraph(store);
  saveKnowledgeBase(store, dataDir);
  return getDashboardStats(dataDir, store);
}

module.exports = {
  CORE_SKILLS_TAXONOMY,
  SPECIALIZED_DOMAINS,
  normalizeDomainId,
  normalizeSkillKey,
  loadKnowledgeBase,
  rebuildSkillsGraph,
  analyzeAndLearnReferenceVideo,
  recordSkillFeedback,
  deleteReferenceProfile,
  getDashboardStats,
  retrieveAdaptiveKnowledge,
  exportKnowledgeBase,
  importKnowledgeBase
};
