const fs = require('fs');
const path = require('path');

const DEFAULT_LIBRARY = {
  version: 1,
  defaultHookStyle: '',
  defaultTextStyle: 'review',
  hookStyleScores: {
    question: 0,
    curiosity: 0,
    visual: 0,
    action: 0,
    contrast: 0,
    result_first: 0,
    story: 0
  },
  textStyleScores: {
    sales: 0,
    review: 0,
    storytelling: 0,
    knowledge: 0,
    entertainment: 0,
    personal_brand: 0
  },
  favoriteProfiles: [],
  references: [
    {
      id: 'ref_seed_product_review',
      refSource: 'blueprint://review-dac-san-tay-bac',
      contentType: 'review',
      openingPattern: 'result_first: Đưa cận cảnh thành phẩm nổi bật ở 1.8s đầu + câu mở ngắn gọn',
      copyStructure: 'Kết quả nhìn thấy -> Điểm khác biệt nguyên liệu -> Trải nghiệm thực tế -> Nhắn nhủ tự nhiên',
      cutRhythmSec: 2.8,
      transitionStyle: 'fade',
      subtitleStyle: 'viral_highlight',
      audioStrategy: 'Giữ thoại thật 100%, tắt BGM khi nói liên tục, thêm pop SFX cực nhẹ ở nhịp chuyển',
      endingPattern: 'Khung toàn cảnh kết câu trọn vẹn + fade audio 0.3s',
      preferredHookStyle: 'result_first',
      sampleHookText: 'Nhìn sợi trong và dai thế này mới chuẩn hàng thật',
      likes: 1,
      dislikes: 0,
      isDefault: false,
      isFavorite: true,
      isSeed: true,
      createdAt: '2026-12-15T00:00:00.000Z'
    },
    {
      id: 'ref_seed_comparison_sales',
      refSource: 'blueprint://so-sanh-hai-loai-san-pham',
      contentType: 'sales',
      openingPattern: 'contrast: So sánh trực tiếp 2 mẫu thật trước camera kèm nhãn phân biệt',
      copyStructure: 'Nêu điểm khác nhau nhìn thấy -> Cận cảnh mẫu 1 -> Cận cảnh mẫu 2 -> Kết luận chọn loại phù hợp',
      cutRhythmSec: 3.1,
      transitionStyle: 'smoothleft',
      subtitleStyle: 'editorial_outline',
      audioStrategy: 'Thoại rõ, không nhạc lấn giọng',
      endingPattern: 'Chốt gọn nhu cầu phù hợp cho từng đối tượng',
      preferredHookStyle: 'contrast',
      sampleHookText: 'Cùng một tên gọi nhưng hai loại này khác nhau rõ rệt',
      likes: 0,
      dislikes: 0,
      isDefault: false,
      isFavorite: false,
      isSeed: true,
      createdAt: '2026-12-15T00:00:00.000Z'
    }
  ],
  feedbackHistory: []
};

function getStorePath(dataDir) {
  return path.join(dataDir || path.join(__dirname, 'data'), 'style_library.json');
}

function loadStyleLibrary(dataDir) {
  const filePath = getStorePath(dataDir);
  try {
    if (!fs.existsSync(filePath)) {
      fs.mkdirSync(path.dirname(filePath), { recursive: true });
      fs.writeFileSync(filePath, JSON.stringify(DEFAULT_LIBRARY, null, 2), 'utf8');
      return JSON.parse(JSON.stringify(DEFAULT_LIBRARY));
    }
    const raw = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    return {
      ...JSON.parse(JSON.stringify(DEFAULT_LIBRARY)),
      ...raw,
      hookStyleScores: { ...DEFAULT_LIBRARY.hookStyleScores, ...(raw.hookStyleScores || {}) },
      textStyleScores: { ...DEFAULT_LIBRARY.textStyleScores, ...(raw.textStyleScores || {}) },
      references: Array.isArray(raw.references) ? raw.references : DEFAULT_LIBRARY.references,
      favoriteProfiles: Array.isArray(raw.favoriteProfiles) ? raw.favoriteProfiles : [],
      feedbackHistory: Array.isArray(raw.feedbackHistory) ? raw.feedbackHistory : []
    };
  } catch (_) {
    return JSON.parse(JSON.stringify(DEFAULT_LIBRARY));
  }
}

function saveStyleLibrary(lib, dataDir) {
  const filePath = getStorePath(dataDir);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, JSON.stringify(lib, null, 2), 'utf8');
  return lib;
}

/**
 * Adds a reference video blueprint (principles only — never copies raw video).
 */
function learnReferenceStyleBlueprint(dataDir, entry = {}) {
  const lib = loadStyleLibrary(dataDir);
  const item = {
    id: `ref_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    refSource: String(entry.refSource || entry.videoName || 'manual://reference').trim().slice(0, 220),
    contentType: String(entry.contentType || 'review').trim(),
    openingPattern: String(entry.openingPattern || 'Mở trực diện 1.8–2.5s bằng cảnh đặc trưng').trim(),
    copyStructure: String(entry.copyStructure || 'Hook -> Bối cảnh -> Chi tiết thật -> Kết thúc tự nhiên').trim(),
    cutRhythmSec: Math.max(1.0, Math.min(12.0, Number(entry.cutRhythmSec) || 3.0)),
    transitionStyle: String(entry.transitionStyle || 'fade').trim(),
    subtitleStyle: String(entry.subtitleStyle || 'viral_highlight').trim(),
    audioStrategy: String(entry.audioStrategy || 'Giữ giọng nói sạch, chỉ thêm BGM khi không thoại').trim(),
    endingPattern: String(entry.endingPattern || 'Khung sạch chốt ý + fade âm 0.3s').trim(),
    preferredHookStyle: String(entry.preferredHookStyle || 'visual').trim(),
    sampleHookText: String(entry.sampleHookText || '').trim().slice(0, 120),
    likes: Number(entry.likes) || 0,
    dislikes: Number(entry.dislikes) || 0,
    isDefault: Boolean(entry.isDefault),
    isFavorite: Boolean(entry.isFavorite),
    isSeed: false,
    createdAt: new Date().toISOString()
  };
  if (item.isDefault) {
    lib.references.forEach((r) => { r.isDefault = false; });
    lib.defaultHookStyle = item.preferredHookStyle;
    lib.defaultTextStyle = item.contentType;
  }
  lib.references.unshift(item);
  if (lib.references.length > 60) lib.references = lib.references.slice(0, 60);
  saveStyleLibrary(lib, dataDir);
  return { item, library: lib };
}

/**
 * Records explicit user feedback on a Hook Director variant and updates priority weights
 * so future hook scoring reflects user preferences.
 */
function recordHookFeedback(dataDir, payload = {}) {
  const lib = loadStyleLibrary(dataDir);
  const action = String(payload.action || 'like').trim(); // like | dislike | set_default | edit_hook | save_favorite
  const hookStyle = String(payload.hookStyle || '').trim();
  const textStyle = String(payload.textStyle || '').trim();
  const hookText = String(payload.hookText || '').trim().slice(0, 120);
  const editedHookText = String(payload.editedHookText || '').trim().slice(0, 120);
  const subject = String(payload.subject || '').trim().slice(0, 100);
  const refId = String(payload.refId || '').trim();

  if (hookStyle && lib.hookStyleScores[hookStyle] === undefined) {
    lib.hookStyleScores[hookStyle] = 0;
  }
  if (textStyle && lib.textStyleScores[textStyle] === undefined) {
    lib.textStyleScores[textStyle] = 0;
  }

  if (action === 'like') {
    if (hookStyle) lib.hookStyleScores[hookStyle] = +Math.min(2.0, (lib.hookStyleScores[hookStyle] || 0) + 0.35).toFixed(2);
    if (textStyle) lib.textStyleScores[textStyle] = +Math.min(2.0, (lib.textStyleScores[textStyle] || 0) + 0.25).toFixed(2);
  } else if (action === 'dislike') {
    if (hookStyle) lib.hookStyleScores[hookStyle] = +Math.max(-2.0, (lib.hookStyleScores[hookStyle] || 0) - 0.45).toFixed(2);
  } else if (action === 'set_default') {
    if (hookStyle) {
      lib.defaultHookStyle = hookStyle;
      lib.hookStyleScores[hookStyle] = +Math.min(2.0, (lib.hookStyleScores[hookStyle] || 0) + 0.6).toFixed(2);
    }
    if (textStyle) lib.defaultTextStyle = textStyle;
    lib.references.forEach((r) => { r.isDefault = Boolean(refId && r.id === refId); });
  } else if (action === 'save_favorite') {
    const fav = {
      id: `fav_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
      name: String(payload.favoriteName || `${hookStyle || 'hook'} • ${textStyle || 'style'}`).trim().slice(0, 60),
      hookStyle,
      textStyle: textStyle || lib.defaultTextStyle || 'review',
      subtitleStyle: String(payload.subtitleStyle || 'viral_highlight').trim(),
      transitionStyle: String(payload.transitionStyle || 'fade').trim(),
      sampleHookText: editedHookText || hookText,
      subject,
      createdAt: new Date().toISOString()
    };
    lib.favoriteProfiles.unshift(fav);
    if (lib.favoriteProfiles.length > 30) lib.favoriteProfiles = lib.favoriteProfiles.slice(0, 30);
    if (hookStyle) lib.hookStyleScores[hookStyle] = +Math.min(2.0, (lib.hookStyleScores[hookStyle] || 0) + 0.5).toFixed(2);
  } else if (action === 'edit_hook') {
    if (hookStyle) lib.hookStyleScores[hookStyle] = +Math.min(2.0, (lib.hookStyleScores[hookStyle] || 0) + 0.2).toFixed(2);
  }

  if (refId) {
    const ref = lib.references.find((r) => r.id === refId);
    if (ref) {
      if (action === 'like') ref.likes = (ref.likes || 0) + 1;
      if (action === 'dislike') ref.dislikes = (ref.dislikes || 0) + 1;
      if (action === 'save_favorite') ref.isFavorite = true;
      if (action === 'edit_hook' && editedHookText) ref.sampleHookText = editedHookText;
    }
  }

  lib.feedbackHistory.unshift({
    id: `fb_${Date.now()}`,
    action,
    hookStyle,
    textStyle,
    hookText: editedHookText || hookText,
    subject,
    createdAt: new Date().toISOString()
  });
  if (lib.feedbackHistory.length > 100) lib.feedbackHistory = lib.feedbackHistory.slice(0, 100);

  saveStyleLibrary(lib, dataDir);
  return { ok: true, preferences: getLearnedHookPreferences(dataDir), library: lib };
}

/**
 * Returns normalized ranking boosts per hookStyle & favorite examples for prompt guidance.
 */
function getLearnedHookPreferences(dataDir) {
  const lib = loadStyleLibrary(dataDir);
  const boosts = {};
  for (const [k, v] of Object.entries(lib.hookStyleScores || {})) {
    // Map raw score [-2..2] smoothly to [-0.8..+1.0] ranking adjustment
    const clamped = Math.max(-2.0, Math.min(2.0, Number(v) || 0));
    let delta = clamped * 0.45;
    if (lib.defaultHookStyle === k) delta += 0.35;
    boosts[k] = +delta.toFixed(2);
  }
  return {
    defaultHookStyle: lib.defaultHookStyle || '',
    defaultTextStyle: lib.defaultTextStyle || 'review',
    hookStyleBoosts: boosts,
    textStyleScores: lib.textStyleScores || {},
    topFavorites: (lib.favoriteProfiles || []).slice(0, 5),
    topReferences: (lib.references || []).slice(0, 6)
  };
}

module.exports = {
  loadStyleLibrary,
  saveStyleLibrary,
  learnReferenceStyleBlueprint,
  recordHookFeedback,
  getLearnedHookPreferences
};
