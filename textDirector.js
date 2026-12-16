const TEXT_STYLES = {
  sales: {
    id: 'sales',
    label: 'Bán hàng',
    tone: 'Rõ lợi ích thật, ngắn gọn, đi thẳng điểm nổi bật quan sát được từ sản phẩm'
  },
  review: {
    id: 'review',
    label: 'Review sản phẩm',
    tone: 'Khách quan, tả đúng chất liệu/trải nghiệm thật trên khung hình và lời nói'
  },
  storytelling: {
    id: 'storytelling',
    label: 'Kể chuyện',
    tone: 'Gợi tình huống tự nhiên, dẫn dắt theo mạch diễn biến có thật'
  },
  knowledge: {
    id: 'knowledge',
    label: 'Chia sẻ kiến thức',
    tone: 'Súc tích, nhấn điểm cốt lõi giúp người xem hiểu nhanh ngay từ giây đầu'
  },
  entertainment: {
    id: 'entertainment',
    label: 'Giải trí',
    tone: 'Nhịp nhanh, câu ngắn gọn, tạo điểm bất ngờ tự nhiên không lố'
  },
  personal_brand: {
    id: 'personal_brand',
    label: 'Thương hiệu cá nhân',
    tone: 'Chân thành, khẳng định góc nhìn riêng từ trải nghiệm thực tế'
  }
};

function normalizeTextStyle(styleId = 'auto', category = '', videoGoal = 'auto') {
  const s = String(styleId || '').trim().toLowerCase();
  if (TEXT_STYLES[s]) return s;
  if (videoGoal === 'tiktok_sales' || category === 'product_sales' || category === 'food') return 'sales';
  if (videoGoal === 'review') return 'review';
  if (videoGoal === 'storytelling' || category === 'lifestyle' || category === 'vlog') return 'storytelling';
  if (videoGoal === 'education' || category === 'finance' || category === 'education') return 'knowledge';
  return 'review';
}

/**
 * Estimates comfortable Vietnamese reading duration for on-screen hook copy
 * and calibrates word count so viewers finish reading inside displaySec (1.8-3.0s).
 */
function calibrateHookCopyLength(rawText = '', displayDurationSec = 2.4) {
  const clean = String(rawText || '').replace(/\s+/g, ' ').trim();
  if (!clean) return { text: '', wordCount: 0, estimatedReadSec: 0, fitsDisplayWindow: true };
  const words = clean.split(/\s+/).filter(Boolean);
  const maxWords = displayDurationSec <= 2.0 ? 10 : (displayDurationSec <= 2.6 ? 12 : 14);
  let fittedWords = words;
  let clipped = false;
  if (words.length > maxWords) {
    // Prefer splitting cleanly at natural punctuation before exceeding maxWords
    const sub = words.slice(0, maxWords).join(' ');
    const clauseBreak = sub.match(/^(.{12,}?)[,;:\-–]/);
    if (clauseBreak && clauseBreak[1].split(/\s+/).length >= 5) {
      fittedWords = clauseBreak[1].trim().split(/\s+/);
    } else {
      fittedWords = words.slice(0, maxWords);
      const dangling = new Set(['của', 'về', 'giữa', 'cùng', 'và', 'với', 'cho', 'từ', 'trong', 'tại', 'trên', 'dưới', 'là', 'phi', 'vũ']);
      while (fittedWords.length > 5 && dangling.has(fittedWords[fittedWords.length - 1].toLowerCase().replace(/[?.!,]/g, ''))) {
        fittedWords.pop();
      }
    }
    clipped = true;
  }
  const fittedText = fittedWords.join(' ').replace(/[,:;.\-]+$/, '').trim();
  // Average Vietnamese short-hook reading pace ~4.5 words/sec
  const estimatedReadSec = +(0.35 + fittedWords.length / 4.5).toFixed(2);
  return {
    text: fittedText,
    wordCount: fittedWords.length,
    estimatedReadSec,
    fitsDisplayWindow: estimatedReadSec <= Math.max(2.2, Number(displayDurationSec) || 2.4) + 0.45,
    clipped
  };
}

/**
 * Strict anti-fabrication guard: checks that hook copy does NOT invent prices,
 * discounts, promos, or unmentioned guarantees absent from spoken transcript / user title.
 */
function auditTextTruthfulness(candidateText = '', sourceCorpus = '') {
  const txt = String(candidateText || '').trim();
  const src = String(sourceCorpus || '').toLowerCase();
  const violations = [];

  const priceMatches = txt.match(/\b\d+(?:[.,]\d+)?\s*(?:k|nghìn|ngàn|triệu|đồng|vnd|đ)\b/gi) || [];
  for (const m of priceMatches) {
    if (!src.includes(m.toLowerCase().trim())) {
      violations.push(`Tự thêm giá "${m}" không có trong nguồn`);
    }
  }

  const promoPatterns = [
    /(?:giảm|sale|ưu đãi)\s*\d+\s*%/gi,
    /mua\s*\d+\s*tặng\s*\d+/gi,
    /miễn\s*phí\s*(?:ship|vận chuyển)/gi,
    /chỉ\s*hôm\s*nay/gi,
    /duy\s*nhất\s*hôm\s*nay/gi,
    /cam\s*kết\s*100\s*%/gi,
    /chữa\s*(?:khỏi|dứt\s*điểm)/gi
  ];
  for (const rx of promoPatterns) {
    const matches = txt.match(rx) || [];
    for (const m of matches) {
      if (!src.includes(m.toLowerCase().trim())) {
        violations.push(`Tự thêm thông tin/cam kết "${m}" không có trong nguồn`);
      }
    }
  }

  let safeText = txt;
  if (violations.length > 0) {
    for (const rx of promoPatterns) safeText = safeText.replace(rx, '').trim();
    safeText = safeText.replace(/\b\d+(?:[.,]\d+)?\s*(?:k|nghìn|ngàn|triệu|đồng|vnd|đ)\b/gi, '').replace(/\s{2,}/g, ' ').trim();
  }
  return {
    passed: violations.length === 0,
    violations,
    cleanedText: safeText
  };
}

/**
 * Extracts 1-3 short highlight keywords present in hookText without inventing words.
 */
function pickHookKeywords(hookText = '', entityHints = []) {
  const words = String(hookText || '').trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const lower = hookText.toLowerCase();
  const found = [];
  for (const h of (entityHints || [])) {
    const clean = String(h || '').trim();
    if (clean && clean.length >= 2 && clean.length <= 22 && lower.includes(clean.toLowerCase())) {
      found.push(clean);
      if (found.length >= 2) return found;
    }
  }
  if (found.length === 0 && words.length >= 3) {
    // Highlight last 2 meaningful words cleanly
    const tail = words.slice(-2).join(' ').replace(/[,.:;!?]+$/, '');
    if (tail.length >= 3) found.push(tail);
  }
  return found.slice(0, 2);
}

/**
 * Determines non-occluding overlay region ('top' | 'bottom' | 'top_left') for hook copy
 * so faces, eyes, and hero products remain unobstructed during the first 1-3s.
 */
function computeSafeHookRegion(subjectTrack = [], visualFocus = null) {
  let cy = 0.48;
  let boxH = 0.5;
  let targetType = 'subject';

  if (visualFocus && Number.isFinite(Number(visualFocus.cy))) {
    cy = Number(visualFocus.cy);
  } else if (Array.isArray(subjectTrack) && subjectTrack.length > 0) {
    const early = subjectTrack.find((t) => Number(t.startSec) <= 3.0) || subjectTrack[0];
    if (early) {
      cy = Number(early.cy) || 0.48;
      boxH = Number(early.boxH) || 0.5;
      targetType = String(early.targetType || 'subject');
    }
  }

  // If person's head/face sits high (cy < 0.42), push hook text cleanly to lower band above subtitles
  // or upper safe margin if product fills middle/lower area
  let hookPos = 'top';
  let avoidReason = 'Đặt trên vùng trống phía trên, tránh che chủ thể chính giữa khung';
  if (targetType === 'person' && cy < 0.36) {
    hookPos = 'upper_safe';
    avoidReason = 'Chủ thể đứng gần vùng trên — giữ khoảng an toàn đỉnh màn hình không che mặt';
  } else if (cy > 0.55) {
    hookPos = 'top';
    avoidReason = 'Sản phẩm/thao tác nằm nửa dưới khung — đặt hook phía trên để lộ trọn sản phẩm';
  } else if (boxH > 0.65) {
    hookPos = 'top';
    avoidReason = 'Chủ thể chiếm phần lớn giữa khung — neo tiêu đề ở cạnh trên thanh thoát';
  }

  return {
    region: hookPos,
    focusCx: visualFocus && Number.isFinite(Number(visualFocus.cx)) ? +Number(visualFocus.cx).toFixed(3) : 0.5,
    focusCy: +cy.toFixed(3),
    avoidReason
  };
}

/**
 * Builds structured Text Director bundle strictly separating:
 * 1) spokenSpeech (raw audio transcript)
 * 2) subtitles (synced captions)
 * 3) editorialHooks (styled, length-calibrated, verified hook copy variants)
 */
function buildTextDirectorPackage({
  textStyle = 'review',
  category = 'general',
  videoGoal = 'auto',
  coreEntity = '',
  spokenSegments = [],
  userTitle = '',
  hookVariants = [],
  subjectTrack = []
}) {
  const activeStyleId = normalizeTextStyle(textStyle, category, videoGoal);
  const styleMeta = TEXT_STYLES[activeStyleId] || TEXT_STYLES.review;
  const spokenText = (Array.isArray(spokenSegments) ? spokenSegments : [])
    .map((s) => String(s.text || '').trim())
    .filter(Boolean)
    .join(' ');
  const sourceCorpus = `${spokenText} ${userTitle || ''} ${coreEntity || ''}`.trim();

  const polishedVariants = (Array.isArray(hookVariants) ? hookVariants : []).map((hv) => {
    const dur = Math.max(1.8, Math.min(3.2, Number(hv.visualHook?.durationSec || hv.displayDurationSec) || 2.4));
    const truth = auditTextTruthfulness(hv.hookText || '', sourceCorpus);
    const baseText = truth.cleanedText || String(userTitle || coreEntity || '').trim();
    const cal = calibrateHookCopyLength(baseText, dur);
    const safeRegion = computeSafeHookRegion(subjectTrack, hv.visualHook || null);
    const keywords = Array.isArray(hv.keywords) && hv.keywords.length > 0
      ? hv.keywords.filter((k) => cal.text.toLowerCase().includes(String(k || '').toLowerCase())).slice(0, 2)
      : pickHookKeywords(cal.text, [coreEntity, userTitle]);

    return {
      id: hv.id,
      hookStyle: hv.hookStyle,
      textStyle: activeStyleId,
      hookText: cal.text,
      alternatePhrasings: Array.isArray(hv.alternatePhrasings)
        ? hv.alternatePhrasings
            .map((alt) => {
              const tAlt = auditTextTruthfulness(alt, sourceCorpus);
              return calibrateHookCopyLength(tAlt.cleanedText, dur).text;
            })
            .filter((t) => t && t !== cal.text)
            .slice(0, 2)
        : [],
      keywords,
      wordCount: cal.wordCount,
      estimatedReadSec: cal.estimatedReadSec,
      displayDurationSec: dur,
      fitsDisplayWindow: cal.fitsDisplayWindow,
      truthfulnessPassed: truth.passed,
      truthfulnessWarnings: truth.violations,
      safePlacement: safeRegion
    };
  });

  return {
    activeTextStyle: styleMeta,
    supportedStyles: Object.values(TEXT_STYLES),
    layers: {
      spokenSpeech: spokenText,
      subtitleSegmentsCount: Array.isArray(spokenSegments) ? spokenSegments.length : 0,
      editorialHooksCount: polishedVariants.length
    },
    variants: polishedVariants
  };
}

module.exports = {
  TEXT_STYLES,
  normalizeTextStyle,
  calibrateHookCopyLength,
  auditTextTruthfulness,
  pickHookKeywords,
  computeSafeHookRegion,
  buildTextDirectorPackage
};
