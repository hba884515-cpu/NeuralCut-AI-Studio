(() => {
  'use strict';

  const STYLE_PRESETS = {
    tiktok_viral: {
      label: 'TikTok / Reels Viral',
      ratio: '9:16',
      frameStyle: 'blur_fit',
      effectPreset: 'commercial',
      transitionStyle: 'zoom',
      secondaryTransition: 'match_cut',
      videoEffect: 'sharpen',
      motionStyle: 'pulse_zoom',
      titleAnim: 'pop_bounce',
      stickerBadge: 'hot_trend',
      subTheme: 'neon_cyan',
      speed: 1.05,
      brightness: 0.02,
      contrast: 1.10,
      saturation: 1.18,
      autoCutSilence: true,
      colorBoost: true
    },
    cinematic_tech: {
      label: 'Cinematic Công Nghệ',
      ratio: '16:9',
      frameStyle: 'crop_fill',
      effectPreset: 'cinematic',
      transitionStyle: 'fade',
      secondaryTransition: 'none',
      videoEffect: 'film_grain',
      motionStyle: 'smooth_ken_burns',
      titleAnim: 'fade_smooth',
      stickerBadge: 'new_drop',
      subTheme: 'classic_white',
      speed: 1.0,
      brightness: -0.02,
      contrast: 1.14,
      saturation: 1.05,
      autoCutSilence: true,
      colorBoost: true
    },
    podcast_news: {
      label: 'Podcast / Tin Tức AI',
      ratio: '16:9',
      frameStyle: 'blur_fit',
      effectPreset: 'documentary',
      transitionStyle: 'wipe_slide',
      secondaryTransition: 'none',
      videoEffect: 'none',
      motionStyle: 'none',
      titleAnim: 'slide_up',
      stickerBadge: 'rec_dot',
      subTheme: 'boxed_dark',
      speed: 1.0,
      brightness: 0,
      contrast: 1.06,
      saturation: 1.02,
      autoCutSilence: true,
      colorBoost: true
    },
    product_review: {
      label: 'Review Sản Phẩm Nhanh',
      ratio: '1:1',
      frameStyle: 'crop_fill',
      effectPreset: 'warm',
      transitionStyle: 'whip_pan',
      secondaryTransition: 'white_flash',
      videoEffect: 'glow_bloom',
      motionStyle: 'pulse_zoom',
      titleAnim: 'pop_bounce',
      stickerBadge: 'best_seller',
      subTheme: 'tiktok_gold',
      speed: 1.1,
      brightness: 0.03,
      contrast: 1.08,
      saturation: 1.20,
      autoCutSilence: true,
      colorBoost: true
    }
  };

  const VIDEO_TEMPLATES = [
    {
      id: 'tpl_pip_expert_viral',
      category: 'short',
      title: 'Chuyên Gia PiP Cắt B-Roll 9:16',
      desc: 'Đúng chuẩn TikTok viral: cảnh minh họa B-Roll full màn hình + khung diễn giả PiP góc phải & chữ Trắng-Vàng.',
      previewImg: '/assets/tpl_pip_expert.jpg',
      pipInsetImg: '/assets/tpl_podcast_studio.jpg',
      pipLabel: 'LIVE PiP',
      hotBadge: '🔥 HOT TREND',
      hotBadgeClass: '',
      directorMode: 'pip_expert',
      logoEndCard: true,
      calloutTop: 'BÍ MẬT ĐỂ KÊNH ĐẠT',
      calloutGold: '1 TRIỆU VIEW / THÁNG',
      gradient: 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)',
      ratio: '9:16',
      stylePreset: 'tiktok_viral',
      effectPreset: 'commercial',
      transitionStyle: 'whip_pan',
      secondaryTransition: 'zoom',
      videoEffect: 'sharpen',
      titleAnim: 'pop_bounce',
      stickerBadge: 'hot_trend',
      subTheme: 'tiktok_gold',
      hookText: 'Bí mật để kênh đạt 1 triệu view mỗi tháng',
      watermarkText: '@NeuralCut.AI',
      speed: 1.05,
      contrast: 1.12,
      saturation: 1.14
    },
    {
      id: 'tpl_review_broll_cutaway',
      category: 'short',
      title: 'Review Công Nghệ + B-Roll Tự Động',
      desc: 'Tự động cắt cảnh sản phẩm B-Roll chen giữa lời thoại, hiệu ứng Glitch + RGB Split cực bắt mắt.',
      previewImg: '/assets/tpl_review_broll.jpg',
      pipInsetImg: '/assets/tpl_ecom_studio.jpg',
      pipLabel: 'B-ROLL',
      hotBadge: '⚡ PRO DIRECTOR',
      hotBadgeClass: 'pro',
      directorMode: 'review_broll',
      logoEndCard: true,
      calloutTop: 'MỞ HỘP SIÊU PHẨM',
      calloutGold: 'ĐÁNG NÂNG CẤP NHẤT',
      gradient: 'linear-gradient(135deg, #1d4ed8 0%, #7c3aed 60%, #00e5ff 100%)',
      ratio: '9:16',
      stylePreset: 'tiktok_viral',
      effectPreset: 'cool',
      transitionStyle: 'glitch',
      secondaryTransition: 'zoom',
      videoEffect: 'rgb_split',
      titleAnim: 'pop_bounce',
      stickerBadge: 'new_drop',
      subTheme: 'neon_cyan',
      hookText: 'Mở hộp siêu phẩm đáng nâng cấp nhất năm nay',
      watermarkText: '@TechReview.AI',
      speed: 1.05,
      contrast: 1.10,
      saturation: 1.16
    },
    {
      id: 'tpl_trading_brief',
      category: 'short',
      title: 'Bản Tin Tài Chính & Vàng 9:16',
      desc: 'Nhịp cắt gọn Motion Blur + Whip Pan, HUD biểu đồ tài chính sắc nét, thu hút nhà đầu tư ngay 3 giây đầu.',
      previewImg: '/assets/tpl_trading_hud.jpg',
      pipInsetImg: '/assets/tpl_pip_expert.jpg',
      pipLabel: 'ANALYST',
      hotBadge: '🔥 XU HƯỚNG #1',
      hotBadgeClass: '',
      directorMode: 'pip_expert',
      logoEndCard: false,
      calloutTop: 'BIẾN ĐỘNG GIÁ VÀNG',
      calloutGold: 'VÙNG MUA QUAN TRỌNG',
      gradient: 'linear-gradient(135deg, #0284c7 0%, #4338ca 60%, #7c3aed 100%)',
      ratio: '9:16',
      stylePreset: 'tiktok_viral',
      effectPreset: 'documentary',
      transitionStyle: 'motion_blur',
      secondaryTransition: 'whip_pan',
      videoEffect: 'sharpen',
      titleAnim: 'slide_up',
      stickerBadge: 'rec_dot',
      subTheme: 'tiktok_gold',
      hookText: 'Nhịp sóng & Vùng giá cần chú ý hôm nay',
      watermarkText: '@AlphaSignal',
      speed: 1.05,
      contrast: 1.08,
      saturation: 1.06
    },
    {
      id: 'tpl_ecom_square',
      category: 'business',
      title: 'Săn Deal TikTok Shop Montage 9:16',
      desc: 'Nhịp dựng Speed Ramp + Match Cut dồn dập, kết thúc bằng Logo End-Card chốt đơn chuyên nghiệp.',
      previewImg: '/assets/tpl_ecom_studio.jpg',
      pipInsetImg: '/assets/tpl_review_broll.jpg',
      pipLabel: 'DEAL HOT',
      hotBadge: '🚀 CHỐT ĐƠN',
      hotBadgeClass: '',
      directorMode: 'montage_fast',
      logoEndCard: true,
      calloutTop: 'FLASH SALE HÔM NAY',
      calloutGold: 'GIẢM SỐC 50% CHÍNH HÃNG',
      gradient: 'linear-gradient(135deg, #2563eb 0%, #a855f7 65%, #ec4899 100%)',
      ratio: '9:16',
      stylePreset: 'product_review',
      effectPreset: 'commercial',
      transitionStyle: 'zoom',
      secondaryTransition: 'match_cut',
      videoEffect: 'speed_ramp',
      titleAnim: 'pop_bounce',
      stickerBadge: 'sale_deal',
      subTheme: 'tiktok_gold',
      hookText: 'Top sản phẩm đang giảm sốc đáng mua nhất',
      watermarkText: '@BrandStudio',
      speed: 1.08,
      contrast: 1.12,
      saturation: 1.22
    },
    {
      id: 'tpl_mono_luxury',
      category: 'business',
      title: 'Luxury Quiet Wealth Editorial 9:16',
      desc: 'Tone trầm sang trọng kết hợp Glow Bloom + Circle Reveal dành riêng cho bất động sản, xe sang, đồng hồ.',
      previewImg: '/assets/tpl_fashion_luxury.jpg',
      pipInsetImg: '/assets/tpl_pip_expert.jpg',
      pipLabel: 'VIP',
      hotBadge: '👑 LUXURY',
      hotBadgeClass: 'pro',
      directorMode: 'review_broll',
      logoEndCard: true,
      calloutTop: 'PHONG CÁCH THƯỢNG LƯU',
      calloutGold: 'ĐẲNG CẤP KHÁC BIỆT',
      gradient: 'linear-gradient(135deg, #0f172a 0%, #475569 55%, #eab308 100%)',
      ratio: '9:16',
      stylePreset: 'cinematic_tech',
      effectPreset: 'luxury',
      transitionStyle: 'circle_reveal',
      secondaryTransition: 'black_fade',
      videoEffect: 'glow_bloom',
      titleAnim: 'fade_smooth',
      stickerBadge: 'best_seller',
      subTheme: 'classic_white',
      hookText: 'Thiết kế tối giản — Đẳng cấp khác biệt',
      watermarkText: 'STUDIO EDITION',
      speed: 1.0,
      contrast: 1.16,
      saturation: 0.96
    },
    {
      id: 'tpl_podcast_pro',
      category: 'tech',
      title: 'Podcast Triệu View + Cutaway AI 9:16',
      desc: 'Cắt khoảng lặng thông minh, tự nhấn mạnh câu nói đắt giá & chèn cảnh minh họa theo ngữ cảnh.',
      previewImg: '/assets/tpl_podcast_studio.jpg',
      pipInsetImg: '/assets/tpl_trading_hud.jpg',
      pipLabel: 'QUOTE',
      hotBadge: '🎙️ VIRAL PODCAST',
      hotBadgeClass: 'pro',
      directorMode: 'pip_expert',
      logoEndCard: false,
      calloutTop: 'TƯ DUY NGƯỜI DẪN ĐẦU',
      calloutGold: 'ĐỪNG LÀM VIỆC THEO CẢM TÍNH',
      gradient: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 65%, #06b6d4 100%)',
      ratio: '9:16',
      stylePreset: 'podcast_news',
      effectPreset: 'cinematic',
      transitionStyle: 'fade',
      secondaryTransition: 'zoom',
      videoEffect: 'sharpen',
      titleAnim: 'slide_up',
      stickerBadge: 'none',
      subTheme: 'tiktok_gold',
      hookText: 'Góc nhìn chuyên gia về tự động hóa AI',
      watermarkText: '@MindsetLab',
      speed: 1.0,
      contrast: 1.10,
      saturation: 1.04
    },
    {
      id: 'tpl_ai_cinema',
      category: 'tech',
      title: 'Film & Cinematic Showcase 16:9',
      desc: 'Phong cách điện ảnh Kodak Film, chuyển cảnh Fade Dissolve + Light Leak cùng hạt Film Grain nghệ thuật.',
      previewImg: '/assets/tpl_cinema_story.jpg',
      hotBadge: '🎬 CINEMA 4K',
      hotBadgeClass: 'pro',
      directorMode: 'review_broll',
      logoEndCard: true,
      calloutTop: 'THẾ HỆ STUDIO AI',
      calloutGold: 'CÔNG NGHỆ ĐIỆN ẢNH MỚI',
      gradient: 'linear-gradient(135deg, #0f172a 0%, #0f766e 55%, #f97316 100%)',
      ratio: '16:9',
      stylePreset: 'cinematic_tech',
      effectPreset: 'cinematic',
      transitionStyle: 'fade',
      secondaryTransition: 'light_leak',
      videoEffect: 'film_grain',
      titleAnim: 'fade_smooth',
      stickerBadge: 'none',
      subTheme: 'classic_white',
      hookText: 'Thế hệ Video Studio AI tiếp theo',
      watermarkText: 'NEURALCUT LABS',
      speed: 1.0,
      contrast: 1.14,
      saturation: 1.05
    },
    {
      id: 'tpl_culinary_warm',
      category: 'short',
      title: 'Ẩm Thực & Lifestyle Ấm Áp 9:16',
      desc: 'Color Warm Film tôn màu món ăn hấp dẫn, cắt nhịp Whip Pan + Slow Motion mượt mà, cực hút view FoodTok.',
      previewImg: '/assets/tpl_culinary_warm.jpg',
      hotBadge: '🍜 FOODTOK HIT',
      hotBadgeClass: '',
      directorMode: 'montage_fast',
      logoEndCard: false,
      calloutTop: 'QUÁN NGON NỨC TIẾNG',
      calloutGold: 'NHẤT ĐỊNH PHẢI THỬ',
      gradient: 'linear-gradient(135deg, #78350f 0%, #d97706 65%, #1e293b 100%)',
      ratio: '9:16',
      stylePreset: 'product_review',
      effectPreset: 'warm',
      transitionStyle: 'whip_pan',
      secondaryTransition: 'light_leak',
      videoEffect: 'glow_bloom',
      titleAnim: 'pop_bounce',
      stickerBadge: 'hot_trend',
      subTheme: 'tiktok_gold',
      hookText: 'Trải nghiệm ẩm thực chuẩn vị gây nghiện',
      watermarkText: '@Foodie.VN',
      speed: 1.04,
      contrast: 1.08,
      saturation: 1.24
    },
    {
      id: 'tpl_speed_montage_capcut',
      category: 'short',
      title: 'CapCut Giật Nhạc Speed Ramp 9:16',
      desc: 'Bắt beat âm nhạc tự động, zoom giật theo nhịp trống kết hợp Flash + Motion Blur cực cháy trên Reels.',
      previewImg: '/assets/tpl_ecom_studio.jpg',
      hotBadge: '⚡ TREND GIẬT BEAT',
      hotBadgeClass: '',
      directorMode: 'montage_fast',
      logoEndCard: true,
      calloutTop: 'BIẾN HÌNH TRONG 3 GIÂY',
      calloutGold: 'NHỊP BEAT CỰC CHÁY',
      gradient: 'linear-gradient(135deg, #db2777 0%, #7c3aed 60%, #06b6d4 100%)',
      ratio: '9:16',
      stylePreset: 'tiktok_viral',
      effectPreset: 'cool',
      transitionStyle: 'white_flash',
      secondaryTransition: 'zoom',
      videoEffect: 'speed_ramp',
      titleAnim: 'pop_bounce',
      stickerBadge: 'new_drop',
      subTheme: 'neon_cyan',
      hookText: 'Biến hình cực mượt theo từng nhịp beat',
      watermarkText: '@BeatCut.AI',
      speed: 1.12,
      contrast: 1.14,
      saturation: 1.20
    },
    {
      id: 'tpl_news_split_16_9',
      category: 'tech',
      title: 'Breaking Tech & AI News 16:9',
      desc: 'Bản tin YouTube công nghệ: HUD phân tích tin tức + khung chuyên gia + phụ đề rõ nét tốc độ cao.',
      previewImg: '/assets/tpl_trading_hud.jpg',
      pipInsetImg: '/assets/tpl_review_broll.jpg',
      pipLabel: 'DEMO',
      hotBadge: '📡 YOUTUBE PRO',
      hotBadgeClass: 'pro',
      directorMode: 'review_broll',
      logoEndCard: true,
      calloutTop: 'CẬP NHẬT CÔNG NGHỆ',
      calloutGold: 'BƯỚC NGOẶT AI 2026',
      gradient: 'linear-gradient(135deg, #0284c7 0%, #0f172a 100%)',
      ratio: '16:9',
      stylePreset: 'podcast_news',
      effectPreset: 'cool',
      transitionStyle: 'wipe_slide',
      secondaryTransition: 'glitch',
      videoEffect: 'sharpen',
      titleAnim: 'slide_up',
      stickerBadge: 'rec_dot',
      subTheme: 'neon_cyan',
      hookText: 'Toàn cảnh công nghệ mới thay đổi cuộc chơi',
      watermarkText: 'TECH INSIGHT',
      speed: 1.0,
      contrast: 1.12,
      saturation: 1.08
    },
    {
      id: 'tpl_brand_lookbook_1_1',
      category: 'business',
      title: 'Lookbook Thời Trang Vuông 1:1',
      desc: 'Khung 1:1 chuẩn Facebook/Instagram Ads, màu Vintage Film + Light Leak tôn trọn chất liệu sản phẩm.',
      previewImg: '/assets/tpl_fashion_luxury.jpg',
      hotBadge: '🛍️ ADS HIGH CTR',
      hotBadgeClass: '',
      directorMode: 'montage_fast',
      logoEndCard: true,
      calloutTop: 'BỘ SƯU TẬP GIỚI HẠN',
      calloutGold: 'ƯU ĐÃI ĐỘC QUYỀN',
      gradient: 'linear-gradient(135deg, #1e293b 0%, #b45309 100%)',
      ratio: '1:1',
      stylePreset: 'product_review',
      effectPreset: 'luxury',
      transitionStyle: 'light_leak',
      secondaryTransition: 'fade',
      videoEffect: 'film_grain',
      titleAnim: 'fade_smooth',
      stickerBadge: 'best_seller',
      subTheme: 'classic_white',
      hookText: 'Bộ sưu tập mới nhất — Số lượng giới hạn',
      watermarkText: '@LuxuryAtelier',
      speed: 1.0,
      contrast: 1.14,
      saturation: 1.02
    },
    {
      id: 'tpl_story_documentary',
      category: 'tech',
      title: 'Kể Chuyện Truyền Cảm Hứng 9:16',
      desc: 'Nhịp kể chậm rãi sâu lắng với màu Vintage Film, Light Leak chuyển cảnh & B-Roll minh họa cảm xúc.',
      previewImg: '/assets/tpl_cinema_story.jpg',
      pipInsetImg: '/assets/tpl_podcast_studio.jpg',
      pipLabel: 'STORY',
      hotBadge: '✨ STORYTELLING',
      hotBadgeClass: 'pro',
      directorMode: 'review_broll',
      logoEndCard: false,
      calloutTop: 'CÂU CHUYỆN ÍT NGƯỜI BIẾT',
      calloutGold: 'BÀI HỌC TRIỆU ĐÔ',
      gradient: 'linear-gradient(135deg, #334155 0%, #0f172a 100%)',
      ratio: '9:16',
      stylePreset: 'podcast_news',
      effectPreset: 'vintage',
      transitionStyle: 'light_leak',
      secondaryTransition: 'fade',
      videoEffect: 'lens_flare',
      titleAnim: 'fade_smooth',
      stickerBadge: 'none',
      subTheme: 'classic_white',
      hookText: 'Bài học thay đổi tư duy mà bạn cần nghe hôm nay',
      watermarkText: '@DeepStory',
      speed: 0.96,
      contrast: 1.06,
      saturation: 0.95
    }
  ];

  const SAMPLE_SHOWCASE_PROJECTS = [
    {
      id: 'sample_proj_1',
      name: 'Chiến dịch Ra Mắt AI SaaS 2026',
      inputName: '',
      ratio: '9:16',
      stylePreset: 'tiktok_viral',
      status: 'sample',
      durationSec: 28,
      updatedAt: 'Mẫu hệ thống'
    },
    {
      id: 'sample_proj_2',
      name: 'Highlight Phân Tích Thị Trường Sáng',
      inputName: '',
      ratio: '16:9',
      stylePreset: 'cinematic_tech',
      status: 'sample',
      durationSec: 45,
      updatedAt: 'Mẫu hệ thống'
    },
    {
      id: 'sample_proj_3',
      name: 'Video Quảng Cáo Sản Phẩm 1:1',
      inputName: '',
      ratio: '1:1',
      stylePreset: 'product_review',
      status: 'sample',
      durationSec: 18,
      updatedAt: 'Mẫu hệ thống'
    }
  ];

  const state = {
    view: 'home',
    pendingView: null,
    theme: localStorage.getItem('nc_theme') || 'dark',
    authenticated: false,
    user: null,
    authMode: 'login',
    keyStatus: { hasKey: false, source: 'none' },
    uploads: [],
    samples: [],
    bgms: [],
    outputs: [],
    projects: [],
    templates: VIDEO_TEMPLATES.slice(),
    templateFilter: 'all',
    lastTemplateScanAt: '',
    lastCloneDna: null,
    lastCloneRef: '',
    selectedInput: '',
    currentProbe: null,
    analysis: null,
    activeJobId: null,
    latestResult: null,
    brain: {
      mediaMode: 'video',
      ratioMode: 'auto',
      bgmDecision: 'auto',
      transitionMood: 'auto',
      transitionStyleOverride: 'auto',
      selectedTemplate: null,
      zoom: 1.0,
      voiceoverMode: 'auto',
      directorMode: 'auto',
      lastPlan: null,
      lastResult: null,
      running: false
    },
    editor: {
      enableDirector: true,
      directorMode: 'auto',
      ratio: '9:16',
      frameStyle: 'blur_fit',
      stylePreset: 'tiktok_viral',
      effectPreset: 'commercial',
      transitionStyle: 'zoom',
      secondaryTransition: 'none',
      videoEffect: 'sharpen',
      motionStyle: 'pulse_zoom',
      backdropTheme: 'cyber_neon',
      vignette: false,
      fastPreset: true,
      colorBoost: true,
      brightness: 0,
      contrast: 1.05,
      saturation: 1.1,
      speed: 1.0,
      imageDurationSec: 6,
      autoCutSilence: true,
      voiceVolume: 1.2,
      bgmName: '',
      bgmVolume: 0.2,
      voiceoverText: '',
      autoSubtitles: true,
      subTheme: 'neon_cyan',
      subtitlePosition: 'bottom',
      titleAnim: 'pop_bounce',
      stickerBadge: 'none',
      hookText: '',
      watermarkText: '',
      manualSubtitlesText: '',
      trimStart: 0,
      trimEnd: 0,
      zoomPct: 100
    }
  };

  const $ = (id) => document.getElementById(id);

  function showToast(msg) {
    const stack = $('toastStack');
    if (!stack) return;
    const item = document.createElement('div');
    item.className = 'toast';
    item.textContent = msg;
    stack.appendChild(item);
    setTimeout(() => {
      item.style.opacity = '0';
      setTimeout(() => item.remove(), 220);
    }, 3400);
  }

  function formatSec(sec) {
    const s = Math.max(0, Number(sec) || 0);
    const m = Math.floor(s / 60);
    const r = Math.floor(s % 60);
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function formatBytes(bytes) {
    const b = Number(bytes) || 0;
    if (b < 1024 * 1024) return `${Math.max(1, Math.round(b / 1024))} KB`;
    return `${(b / (1024 * 1024)).toFixed(1)} MB`;
  }

  async function api(url, opts = {}) {
    const res = await fetch(url, {
      credentials: 'same-origin',
      headers: {
        ...(opts.body && typeof opts.body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        ...(opts.headers || {})
      },
      ...opts
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 401) {
      state.authenticated = false;
      state.user = null;
      updateAuthUI();
      throw Object.assign(new Error(data.error || 'Vui lòng đăng nhập'), { status: 401 });
    }
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || `HTTP ${res.status}`);
    }
    return data;
  }

  // ==================== THEME & NEURAL CANVAS ====================
  function applyTheme(theme) {
    state.theme = theme === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-theme', state.theme);
    localStorage.setItem('nc_theme', state.theme);
    const icon = state.theme === 'dark' ? '☀️' : '🌙';
    if ($('btnThemeToggle')) $('btnThemeToggle').textContent = icon;
    if ($('btnGateThemeToggle')) $('btnGateThemeToggle').textContent = icon;
  }

  function initNeuralCanvas() {
    const canvas = $('neuralCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    window.addEventListener('resize', () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    const nodeCount = Math.min(54, Math.max(24, Math.floor(width / 30)));
    const nodes = Array.from({ length: nodeCount }, (_, idx) => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.45,
      vy: (Math.random() - 0.5) * 0.45,
      r: 1.6 + Math.random() * 2.2,
      hue: idx % 2 === 0 ? 'cyan' : 'purple'
    }));

    function draw() {
      ctx.clearRect(0, 0, width, height);
      const isLight = state.theme === 'light';
      const lineBase = isLight ? '109, 40, 217' : '0, 229, 255';

      for (let i = 0; i < nodes.length; i++) {
        const a = nodes[i];
        a.x += a.vx;
        a.y += a.vy;
        if (a.x < 0 || a.x > width) a.vx *= -1;
        if (a.y < 0 || a.y > height) a.vy *= -1;

        ctx.beginPath();
        ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2);
        ctx.fillStyle =
          a.hue === 'cyan'
            ? isLight
              ? 'rgba(37, 99, 235, 0.42)'
              : 'rgba(0, 229, 255, 0.72)'
            : isLight
            ? 'rgba(124, 58, 237, 0.38)'
            : 'rgba(168, 85, 247, 0.68)';
        ctx.fill();

        for (let j = i + 1; j < nodes.length; j++) {
          const b = nodes[j];
          const dx = a.x - b.x;
          const dy = a.y - b.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 155) {
            ctx.beginPath();
            ctx.moveTo(a.x, a.y);
            ctx.lineTo(b.x, b.y);
            ctx.strokeStyle = `rgba(${lineBase}, ${(1 - dist / 155) * (isLight ? 0.16 : 0.3)})`;
            ctx.lineWidth = 1;
            ctx.stroke();
          }
        }
      }
      requestAnimationFrame(draw);
    }

    draw();
  }

  // ==================== NAVIGATION & AUTH ====================
  function switchProjectsSubtab(subtab = 'list') {
    document.querySelectorAll('#projectsSubTabs .nav-pill').forEach((b) => {
      b.classList.toggle('active', b.dataset.subtab === subtab);
    });
    document.querySelectorAll('#view-projects .subtab-pane').forEach((p) => {
      p.classList.toggle('active', p.id === `subtab-${subtab}`);
    });
  }

  function navigateTo(view, requireAuth = false) {
    const protectedViews = ['brain', 'knowledge', 'editor', 'results', 'projects'];
    if ((requireAuth || protectedViews.includes(view)) && !state.authenticated) {
      state.pendingView = view;
      updateAuthUI();
      return;
    }
    state.view = view;
    const mainEl = document.querySelector('.main-content');
    if (mainEl) mainEl.classList.toggle('is-infinite-brain', view === 'brain');
    document.querySelectorAll('.view-section').forEach((el) => {
      el.classList.toggle('active', el.id === `view-${view}`);
    });
    document.querySelectorAll('#mainNav .nav-pill').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.view === view);
    });
    if (view === 'brain') {
      refreshFreeBoardBounds($('brainWorkspaceBoard'));
      applyBrainZoom(state.brain.zoom || 1.0, false);
    }
    if (view === 'knowledge' && typeof loadKnowledgeDashboard === 'function') {
      loadKnowledgeDashboard();
    }
    if (view === 'editor') {
      syncEditorControlsFromState();
      renderTimeline();
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function updateAuthUI() {
    document.body.classList.toggle('auth-locked', !state.authenticated);
    const btn = $('btnAuthAction');
    const quickBtn = $('btnHomeQuickLogin');
    if (state.authenticated && state.user) {
      btn.textContent = `👤 ${state.user.displayName || state.user.username} • Thoát`;
      btn.classList.remove('btn-primary');
      btn.classList.add('btn-ghost');
      if (quickBtn) quickBtn.textContent = 'Mở Dự án & Kho Video →';
    } else {
      btn.textContent = 'Đăng nhập';
      btn.classList.add('btn-primary');
      btn.classList.remove('btn-ghost');
      if (quickBtn) quickBtn.textContent = 'Đăng nhập Workspace →';
    }
  }

  function openAuthModal() {
    if ($('authErrorMsg')) $('authErrorMsg').textContent = '';
    $('authModal').classList.add('open');
  }

  function closeAuthModal() {
    $('authModal').classList.remove('open');
  }

  function setAuthMode(mode) {
    state.authMode = mode;
    const isReg = mode === 'register';
    if ($('tabLoginBtn')) $('tabLoginBtn').classList.toggle('active', !isReg);
    if ($('tabRegisterBtn')) $('tabRegisterBtn').classList.toggle('active', isReg);
    if ($('registerNameWrap')) $('registerNameWrap').style.display = isReg ? 'block' : 'none';
    if ($('btnAuthSubmit')) $('btnAuthSubmit').textContent = isReg ? 'Tạo tài khoản & Vào Studio' : 'Đăng nhập Studio';

    if ($('gateTabLoginBtn')) $('gateTabLoginBtn').classList.toggle('active', !isReg);
    if ($('gateTabRegisterBtn')) $('gateTabRegisterBtn').classList.toggle('active', isReg);
    if ($('gateRegisterNameWrap')) $('gateRegisterNameWrap').style.display = isReg ? 'block' : 'none';
    if ($('btnGateSubmit')) $('btnGateSubmit').textContent = isReg ? '⚡ Đăng Ký & Mở Studio' : '🚀 Đăng Nhập Vào Studio';
  }

  async function submitAuthCredentials(username, password, displayName, errorEl) {
    if (errorEl) errorEl.textContent = '';
    const endpoint = state.authMode === 'register' ? '/api/auth/register' : '/api/auth/login';
    try {
      const res = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username, password, displayName })
      });
      state.authenticated = true;
      state.user = res.user;
      updateAuthUI();
      closeAuthModal();
      showToast(`Chào mừng ${res.user.displayName || res.user.username}!`);
      await refreshStudioData();
      const nextView = state.pendingView || 'home';
      state.pendingView = null;
      navigateTo(nextView);
    } catch (err) {
      if (errorEl) errorEl.textContent = err.message;
    }
  }

  async function checkSessionAndLoad() {
    try {
      const me = await api('/api/auth/me');
      state.authenticated = Boolean(me.authenticated);
      state.user = me.user || null;
      updateAuthUI();
      if (state.authenticated) {
        await refreshStudioData();
      } else {
        renderDashboard();
        renderTemplates('all');
      }
    } catch {
      state.authenticated = false;
      updateAuthUI();
      renderDashboard();
      renderTemplates('all');
    }
  }

  async function refreshStudioData() {
    if (!state.authenticated) return;
    const data = await api('/api/status');
    state.keyStatus = data.keyStatus || { hasKey: false, source: 'none' };
    state.uploads = data.uploads || [];
    state.samples = data.samples || [];
    state.bgms = data.bgms || [];
    state.outputs = data.outputs || [];
    state.projects = data.projects || [];

    const dot = $('geminiDot');
    const lbl = $('geminiLabel');
    if (state.keyStatus.hasKey) {
      dot.classList.remove('warn');
      lbl.textContent = 'Gemini Ready';
    } else {
      dot.classList.add('warn');
      lbl.textContent = 'Thiếu API Key';
    }
    $('keySourceInfo').textContent = state.keyStatus.hasKey
      ? `API Key đang hoạt động (nguồn: ${state.keyStatus.source}).`
      : 'Chưa phát hiện Gemini API Key. Dán key bên dưới để kích hoạt AI phụ đề.';

    if (!state.selectedInput && state.uploads.length > 0) {
      await selectInputMedia(state.uploads[0].name, true);
    }

    renderDashboard();
    renderMediaLibrary();
    renderSampleList();
    renderMediaSelectors();
    renderBgmSelector();
    renderOutputsList();
    renderTemplates('all');
  }

  // ==================== 2. DASHBOARD ====================
  function renderDashboard() {
    const search = ($('projectSearch')?.value || '').trim().toLowerCase();
    const filter = $('projectStatusFilter')?.value || 'all';

    $('statProjects').textContent = state.projects.length || SAMPLE_SHOWCASE_PROJECTS.length;
    $('statOutputs').textContent = state.outputs.length;
    $('statUploads').textContent = state.uploads.length;

    const merged = state.projects.length > 0 ? state.projects : SAMPLE_SHOWCASE_PROJECTS;
    const filtered = merged.filter((p) => {
      const matchStatus = filter === 'all' || p.status === filter;
      const hay = `${p.name} ${p.stylePreset} ${p.ratio} ${p.inputName || ''}`.toLowerCase();
      return matchStatus && (!search || hay.includes(search));
    });

    const grid = $('projectsGrid');
    if (!grid) return;

    if (filtered.length === 0) {
      grid.innerHTML = `<div class="glass-card" style="padding:28px; grid-column:1/-1; text-align:center; color:var(--text-muted);">Không tìm thấy dự án phù hợp. Hãy bấm <strong>+ Dự án mới</strong> để bắt đầu.</div>`;
      return;
    }

    grid.innerHTML = filtered
      .map((p) => {
        const presetLabel = STYLE_PRESETS[p.stylePreset]?.label || p.stylePreset || 'TikTok Viral';
        const statusBadge =
          p.status === 'done'
            ? '<span class="badge badge-green">Đã xuất MP4</span>'
            : p.status === 'sample'
            ? '<span class="badge badge-purple">Dự án mẫu</span>'
            : '<span class="badge badge-blue">Đang chỉnh sửa</span>';
        return `
          <div class="glass-card project-card">
            <div class="project-thumb">
              <span class="badge badge-blue">${p.ratio || '9:16'}</span>
              ${statusBadge}
            </div>
            <div>
              <h3 style="margin:0 0 6px; font-size:16px;">${escapeHtml(p.name)}</h3>
              <div class="project-meta">
                <span>🎨 ${escapeHtml(presetLabel)}</span>
                <span>•</span>
                <span>⏱️ ${p.durationSec ? formatSec(p.durationSec) : 'Tự động'}</span>
              </div>
              <div style="font-size:12px; color:var(--text-muted); margin-top:4px;">
                Nguồn: ${escapeHtml(p.inputName || 'Chưa gắn tệp')}
              </div>
            </div>
            <div class="project-actions">
              <button class="btn btn-primary btn-sm" style="flex:1;" data-open-project="${escapeHtml(p.id)}">Mở Editor</button>
              ${
                p.outputName
                  ? `<button class="btn btn-ghost btn-sm" data-view-output="${escapeHtml(p.outputName)}">Xem</button>`
                  : ''
              }
              ${
                p.status !== 'sample'
                  ? `<button class="btn btn-danger btn-sm" data-del-project="${escapeHtml(p.id)}">Xóa</button>`
                  : ''
              }
            </div>
          </div>
        `;
      })
      .join('');

    grid.querySelectorAll('[data-open-project]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const proj = merged.find((x) => x.id === btn.dataset.openProject);
        if (!proj) return;
        applyStylePreset(proj.stylePreset || 'tiktok_viral');
        state.editor.ratio = proj.ratio || '9:16';
        if (proj.inputName && state.uploads.some((u) => u.name === proj.inputName)) {
          await selectInputMedia(proj.inputName, true);
        }
        navigateTo('editor', true);
      });
    });

    grid.querySelectorAll('[data-view-output]').forEach((btn) => {
      btn.addEventListener('click', () => {
        loadOutputInExport(btn.dataset.viewOutput);
        navigateTo('results', true);
      });
    });

    grid.querySelectorAll('[data-del-project]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/api/projects/${encodeURIComponent(btn.dataset.delProject)}`, { method: 'DELETE' });
          showToast('Đã xóa dự án khỏi Dashboard');
          await refreshStudioData();
        } catch (err) {
          showToast(`Lỗi xóa dự án: ${err.message}`);
        }
      });
    });
  }

  // ==================== 3. UPLOAD & MEDIA LIBRARY ====================
  function renderSampleList() {
    const box = $('sampleList');
    if (!box) return;
    if (state.samples.length === 0) {
      box.innerHTML = `<div style="font-size:12.5px; color:var(--text-muted);">Chưa tìm thấy video mẫu cục bộ. Bạn có thể kéo thả trực tiếp video/ảnh của bạn phía trên.</div>`;
      return;
    }
    box.innerHTML = state.samples
      .map(
        (s) => `
      <div class="output-row">
        <div style="min-width:0;">
          <strong style="display:block; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(s.name)}</strong>
          <span style="font-size:11.5px; color:var(--text-muted);">${formatBytes(s.sizeBytes)}</span>
        </div>
        <button class="btn btn-ghost btn-sm" data-import-sample="${escapeHtml(s.name)}">+ Nhập mẫu</button>
      </div>`
      )
      .join('');

    box.querySelectorAll('[data-import-sample]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          btn.disabled = true;
          btn.textContent = 'Đang nhập...';
          const res = await api('/api/import-sample', {
            method: 'POST',
            body: JSON.stringify({ sampleName: btn.dataset.importSample })
          });
          await refreshStudioData();
          await selectInputMedia(res.file.name);
          showToast(`Đã nhập mẫu ${res.file.name}`);
        } catch (err) {
          showToast(`Lỗi nhập mẫu: ${err.message}`);
        } finally {
          btn.disabled = false;
          btn.textContent = '+ Nhập mẫu';
        }
      });
    });
  }

  function renderMediaLibrary() {
    const grid = $('mediaLibraryGrid');
    if (!grid) return;
    if (state.uploads.length === 0) {
      grid.innerHTML = `<div style="grid-column:1/-1; text-align:center; padding:36px; color:var(--text-muted);">Kho media đang trống. Kéo thả ảnh/video hoặc bấm "+ Nhập mẫu" bên trái.</div>`;
      return;
    }

    grid.innerHTML = state.uploads
      .map((u) => {
        const isImg = u.mediaType === 'image' || /\.(png|jpe?g|webp)$/i.test(u.name);
        const selected = state.selectedInput === u.name ? 'selected' : '';
        return `
        <div class="media-item ${selected}" data-select-media="${escapeHtml(u.name)}">
          <div class="media-thumb-box">
            ${
              isImg
                ? `<img src="${escapeHtml(u.url)}" alt="${escapeHtml(u.name)}" loading="lazy" />`
                : `<video src="${escapeHtml(u.url)}#t=0.5" muted preload="metadata"></video>`
            }
          </div>
          <div style="font-size:12.5px; font-weight:700; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(u.name)}</div>
          <div style="display:flex; justify-content:space-between; align-items:center; font-size:11px; color:var(--text-muted);">
            <span>${isImg ? '🖼️ Ảnh' : '🎥 Video'}</span>
            <span>${formatBytes(u.sizeBytes)}</span>
          </div>
        </div>`;
      })
      .join('');

    grid.querySelectorAll('[data-select-media]').forEach((card) => {
      card.addEventListener('click', () => selectInputMedia(card.dataset.selectMedia));
    });
  }

  function renderMediaSelectors() {
    const optionsHtml =
      state.uploads.length === 0
        ? '<option value="">-- Chưa có media --</option>'
        : state.uploads
            .map(
              (u) =>
                `<option value="${escapeHtml(u.name)}" ${u.name === state.selectedInput ? 'selected' : ''}>${
                  u.mediaType === 'image' ? '🖼️' : '🎥'
                } ${escapeHtml(u.name)}</option>`
            )
            .join('');

    if ($('analysisMediaSelect')) $('analysisMediaSelect').innerHTML = optionsHtml;
    if ($('editorMediaSelect')) $('editorMediaSelect').innerHTML = optionsHtml;
    if ($('brainMediaSelect')) $('brainMediaSelect').innerHTML = optionsHtml;
    if ($('brainStoryClipsSelect')) {
      const prevStory = new Set(Array.from($('brainStoryClipsSelect').selectedOptions || []).map((o) => o.value));
      $('brainStoryClipsSelect').innerHTML = state.uploads
        .map(
          (u) =>
            `<option value="${escapeHtml(u.name)}" ${prevStory.has(u.name) ? 'selected' : ''}>${
              u.mediaType === 'image' ? '🖼️' : '🎥'
            } ${escapeHtml(u.name)}</option>`
        )
        .join('');
    }

    if ($('brainBrollSelect')) {
      const prevSelected = new Set(getSelectedBrainBrollNames());
      const brollOpts = state.uploads
        .map(
          (u) =>
            `<option value="${escapeHtml(u.name)}" ${prevSelected.has(u.name) ? 'selected' : ''}>${
              u.mediaType === 'image' ? '🖼️' : '🎥'
            } ${escapeHtml(u.name)}</option>`
        )
        .join('');
      $('brainBrollSelect').innerHTML =
        `<option value="" ${prevSelected.size === 0 ? 'selected' : ''}>✨ Để trống = AI tự vẽ &amp; chèn B-Roll minh họa</option>` +
        brollOpts;
    }

    if ($('brainCloneSelect') || $('kbSelectUploadedVideo')) {
      const vidOpts = state.uploads
        .filter((u) => u.mediaType !== 'image')
        .map((u) => `<option value="${escapeHtml(u.name)}">🎥 ${escapeHtml(u.name)}</option>`)
        .join('');
      if ($('brainCloneSelect')) {
        const prevClone = $('brainCloneSelect').value;
        $('brainCloneSelect').innerHTML = `<option value="">Chọn video mẫu trong kho upload...</option>` + vidOpts;
        if (prevClone) $('brainCloneSelect').value = prevClone;
      }
      if ($('kbSelectUploadedVideo')) {
        const prevKb = $('kbSelectUploadedVideo').value;
        $('kbSelectUploadedVideo').innerHTML = `<option value="">Chọn video trong kho upload để AI phân tích học...</option>` + vidOpts;
        if (prevKb) $('kbSelectUploadedVideo').value = prevKb;
      }
    }
  }

  function renderBgmSelector() {
    const sel = $('edBgmSelect');
    if (!sel) return;
    const prev = state.editor.bgmName;
    sel.innerHTML =
      '<option value="">-- Không dùng nhạc nền --</option>' +
      state.bgms.map((b) => `<option value="${escapeHtml(b.name)}">🎵 ${escapeHtml(b.name)}</option>`).join('');
    sel.value = prev && state.bgms.some((b) => b.name === prev) ? prev : '';
  }

  function setBrainMediaMode(mode, silent = false) {
    const resolved = mode === 'photo' ? 'photo' : 'video';
    state.brain.mediaMode = resolved;
    document.querySelectorAll('#brainMediaModeGroup .chip-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.brainMediaMode === resolved);
    });
    if ($('brainPhotoStudioBox')) {
      $('brainPhotoStudioBox').style.display = resolved === 'photo' ? 'block' : 'none';
    }
    if ($('brainMediaModeBadge')) {
      $('brainMediaModeBadge').textContent = resolved === 'photo' ? '🖼️ Ảnh → Video AI' : '🎬 Edit Video';
    }
    if (!silent) {
      showToast(resolved === 'photo'
        ? 'Đã bật chế độ Ảnh → Video AI (tự quay, lên kịch bản & chèn minh họa)'
        : 'Đã chuyển về chế độ Auto Edit Video');
    }
  }

  async function selectInputMedia(name, silent = false) {
    state.selectedInput = name;
    if ($('selectedMediaBadge')) $('selectedMediaBadge').textContent = name ? `Đang chọn: ${name}` : 'Chưa chọn tệp nào';
    if ($('brainSelectedBadge')) $('brainSelectedBadge').textContent = name ? name : 'Chưa chọn tệp';
    renderMediaLibrary();
    renderMediaSelectors();

    try {
      const data = await api(`/api/probe?name=${encodeURIComponent(name)}`);
      state.currentProbe = data.probe;
      updateStageMedia(data.url, data.probe);

      // Update AI Brain input preview & signal pipeline node
      const isCloudHost = /onrender\.com|railway|herokuapp/i.test(window.location.hostname || '');
      const durSec = Number(data.probe?.durationSec) || 10;
      const estWaitSec = Math.max(15, Math.round(durSec * (isCloudHost ? 4.5 : 1.5) + 16));
      const estWaitText = formatEtaLabel(estWaitSec);

      const isImg = data.probe?.mediaType === 'image' || /\.(png|jpe?g|webp)$/i.test(name);
      if (typeof setBrainMediaMode === 'function') {
        setBrainMediaMode(isImg ? 'photo' : 'video', true);
      }

      if ($('brainInputPreview')) {
        $('brainInputPreview').classList.add('active');
        $('brainInputFileTitle').textContent = name;
        const dims = data.probe?.width && data.probe?.height ? `${data.probe.width}×${data.probe.height}` : 'HD';
        const dur = isImg
          ? ` • Ảnh tĩnh → AI dựng ${$('brainPhotoDurationSelect')?.value || 10}s`
          : (data.probe?.durationSec ? ` • ${formatSec(data.probe.durationSec)}` : '');
        $('brainInputFileMeta').textContent = `${dims}${dur} • Ước tính AI dựng: ~${estWaitText}`;
        $('brainInputThumb').innerHTML = isImg
          ? `<img src="${escapeHtml(data.url)}" alt="${escapeHtml(name)}" />`
          : `<video src="${escapeHtml(data.url)}#t=0.4" muted preload="metadata"></video>`;
      }
      if ($('brainEtaText') && !state.brain.running) {
        $('brainEtaText').textContent = isImg
          ? `Đã nạp ảnh (${name}) • Sẵn sàng dựng Video AI ~${estWaitText}`
          : `Đã nạp video (${formatSec(durSec)}) • Dự kiến dựng: ~${estWaitText}`;
      }
      if ($('sigInputNode')) {
        $('sigInputNode').textContent = `${isImg ? '🖼️' : '🎥'} ${name}`;
        $('sigInputNode').classList.add('lit');
      }
      if (!silent && state.view === 'brain') {
        launchVideoPacketToBrain(name);
      }

      if (!silent) showToast(`Đã nạp ${name} vào Studio`);
    } catch (err) {
      if (!silent) showToast(`Không đọc được metadata: ${err.message}`);
    }
  }

  async function uploadSelectedFile(file) {
    if (!file) return;
    if (!state.authenticated) {
      openAuthModal();
      return;
    }
    const label = $('uploadProgressText');
    const banner = $('renderBanner');
    const bar = $('renderProgressBar');
    const statusTxt = $('renderStatusText');
    const pctLbl = $('renderPercentLabel');
    const isInEditor = state.view === 'editor';

    if (label) label.textContent = `📤 Đang tải lên 0%: ${file.name} (${formatBytes(file.size)})...`;
    if (isInEditor && banner) {
      banner.classList.add('active');
      if (bar) bar.style.width = '4%';
      if (statusTxt) statusTxt.textContent = `📤 Đang tải video lên máy chủ: ${file.name} (${formatBytes(file.size)})...`;
      if (pctLbl) pctLbl.textContent = '0%';
    }
    if ($('stageFileLabel')) $('stageFileLabel').textContent = `Đang tải lên 0%...`;

    try {
      const data = await uploadFileWithProgress(file, ({ pct, etaSec }) => {
        const etaTxt = etaSec ? ` • Còn ~${formatEtaLabel(etaSec)}` : '';
        if (label) label.textContent = `📤 Đang tải lên ${pct}%${etaTxt}: ${file.name} (${formatBytes(file.size)})...`;
        if (isInEditor && banner) {
          if (bar) bar.style.width = `${pct}%`;
          if (statusTxt) statusTxt.textContent = `📤 Đang tải lên ${file.name} (${formatBytes(file.size)})${etaTxt}`;
          if (pctLbl) pctLbl.textContent = `${pct}%`;
        }
        if ($('stageFileLabel')) $('stageFileLabel').textContent = `Đang tải lên ${pct}%...`;
      });

      if (label) label.textContent = `✅ Đã tải lên thành công: ${data.file.name}`;
      if (isInEditor && banner) {
        if (bar) bar.style.width = '100%';
        if (statusTxt) statusTxt.textContent = `✅ Đã tải lên xong: ${data.file.name} — Đã nạp vào Trình chỉnh sửa!`;
        if (pctLbl) pctLbl.textContent = '100%';
      }
      await refreshStudioData();
      await selectInputMedia(data.file.name);
      if ($('fileInput')) $('fileInput').value = '';
      if ($('editorQuickFileInput')) $('editorQuickFileInput').value = '';
    } catch (err) {
      if (label) label.textContent = `❌ Lỗi: ${err.message}`;
      if (isInEditor && statusTxt) {
        statusTxt.textContent = `❌ Lỗi tải lên: ${err.message}`;
        if (pctLbl) pctLbl.textContent = 'Lỗi';
      }
      if ($('stageFileLabel')) $('stageFileLabel').textContent = state.selectedInput || 'Chưa chọn nguồn';
      showToast(`Upload thất bại: ${err.message}`);
    }
  }

  // ==================== 4. AI ANALYSIS ====================
  function renderWaveform(durationSec, keepSegments = []) {
    const box = $('waveformBars');
    if (!box) return;
    const totalBars = 48;
    const dur = Math.max(1, Number(durationSec) || 10);
    const bars = [];
    for (let i = 0; i < totalBars; i++) {
      const t = ((i + 0.5) / totalBars) * dur;
      const inKeep =
        keepSegments.length === 0 || keepSegments.some((seg) => t >= seg.start && t <= seg.end);
      const h = inKeep ? 24 + ((i * 19) % 58) : 10 + ((i * 7) % 14);
      bars.push(`<div class="wave-bar ${inKeep ? '' : 'silent'}" style="height:${h}%"></div>`);
    }
    box.innerHTML = bars.join('');
  }

  async function runAiAnalysis() {
    const target = $('analysisMediaSelect').value || state.selectedInput;
    if (!target) {
      showToast('Hãy tải lên hoặc chọn một video/ảnh trước');
      navigateTo('upload', true);
      return;
    }
    if (target !== state.selectedInput) {
      await selectInputMedia(target, true);
    }

    const stepper = $('analysisStepper');
    const setStep = (activeStep) => {
      stepper.querySelectorAll('.step-row').forEach((row) => {
        const stepNum = Number(row.dataset.step);
        row.classList.toggle('done', stepNum < activeStep);
        row.classList.toggle('running', stepNum === activeStep);
      });
    };

    $('btnRunAnalysis').disabled = true;
    $('analysisStatusBadge').textContent = 'Đang phân tích...';
    setStep(1);
    const timer1 = setTimeout(() => setStep(2), 550);
    const timer2 = setTimeout(() => setStep(3), 1250);

    try {
      const res = await api('/api/jobs/analyze', {
        method: 'POST',
        body: JSON.stringify({ inputName: target })
      });
      clearTimeout(timer1);
      clearTimeout(timer2);
      setStep(4);

      const an = res.analysis;
      state.analysis = an;
      $('analysisStatusBadge').textContent = 'Hoàn tất phân tích';
      $('anDuration').textContent = formatSec(an.durationSec);
      $('anRemoved').textContent = `${an.removedSec || 0}s (${an.silenceCount || 0} đoạn)`;
      $('anSubCount').textContent = `${(an.segments || []).length} câu`;
      $('anStyleBadge').textContent = STYLE_PRESETS[an.recommendedStyle]?.label || an.recommendedStyle;
      $('anHookOutput').value = an.hookTitle || '';
      $('anCaptionOutput').value = an.socialCaption || '';
      $('anAiNote').textContent = an.aiNote || '';

      renderWaveform(an.durationSec, an.keepSegments || []);

      const list = $('analysisTranscript');
      if ((an.segments || []).length === 0) {
        list.innerHTML = `<div style="padding:14px; color:var(--text-muted); font-size:13px;">Không có giọng nói hoặc nội dung phụ đề. Bạn có thể tự nhập phụ đề hoặc Hook trong Editor.</div>`;
      } else {
        list.innerHTML = an.segments
          .map(
            (s) => `
          <div class="transcript-row">
            <span class="time-tag">${formatSec(s.startSec)} → ${formatSec(s.endSec)}</span>
            <span>${escapeHtml(s.text)}</span>
          </div>`
          )
          .join('');
      }
      showToast('AI đã phân tích xong nội dung!');
    } catch (err) {
      clearTimeout(timer1);
      clearTimeout(timer2);
      stepper.querySelectorAll('.step-row').forEach((r) => r.classList.remove('running'));
      $('analysisStatusBadge').textContent = 'Lỗi phân tích';
      showToast(`Phân tích AI lỗi: ${err.message}`);
    } finally {
      $('btnRunAnalysis').disabled = false;
    }
  }

  function applyAnalysisToEditor() {
    if (state.analysis) {
      if (state.analysis.hookTitle) state.editor.hookText = $('anHookOutput').value || state.analysis.hookTitle;
      if (state.analysis.recommendedStyle) applyStylePreset(state.analysis.recommendedStyle);
      if ((state.analysis.segments || []).length > 0) {
        state.editor.manualSubtitlesText = state.analysis.segments.map((s) => s.text).join('\n');
      }
      if ($('anCaptionOutput').value) {
        $('exportCaptionBox').value = $('anCaptionOutput').value;
      }
    }
    navigateTo('editor', true);
    showToast('Đã nạp kết quả phân tích AI vào Timeline Editor');
  }

  // ==================== 5. EDITOR, PREVIEW & MULTI-TRACK TIMELINE ====================
  function updateStageMedia(url, probe) {
    const video = $('editorVideoPlayer');
    const img = $('editorImagePlayer');
    const empty = $('previewEmptyState');
    const isImg = probe?.mediaType === 'image' || /\.(png|jpe?g|webp)(\?|$)/i.test(url || '');

    $('stageFileLabel').textContent = state.selectedInput || 'Chưa chọn nguồn';
    $('imageDurationWrap').style.display = isImg ? 'flex' : 'none';

    if (!url) {
      video.style.display = 'none';
      img.style.display = 'none';
      empty.style.display = 'block';
      return;
    }

    empty.style.display = 'none';
    if (isImg) {
      video.pause();
      video.removeAttribute('src');
      video.style.display = 'none';
      img.src = url;
      img.style.display = 'block';
      $('stageDurationLabel').textContent = `00:00 / ${formatSec(state.editor.imageDurationSec)}`;
    } else {
      img.style.display = 'none';
      video.src = url;
      video.style.display = 'block';
      video.load();
    }
    updatePreviewEffects();
    renderTimeline();
  }

  function updatePreviewEffects() {
    const frame = $('previewFrame');
    if (!frame) return;
    frame.classList.remove('ratio-916', 'ratio-11');
    if (state.editor.ratio === '9:16') frame.classList.add('ratio-916');
    if (state.editor.ratio === '1:1') frame.classList.add('ratio-11');
    $('stageRatioBadge').textContent = state.editor.ratio === 'keep' ? 'Tỷ lệ gốc' : state.editor.ratio;

    const bri = 1 + Number(state.editor.brightness || 0);
    const con = Number(state.editor.contrast || 1);
    const sat = Number(state.editor.saturation || 1);
    let extra = '';
    const ep = state.editor.effectPreset;
    if (ep === 'cool' || ep === 'cyber_blue') extra = 'hue-rotate(10deg) saturate(1.14)';
    else if (ep === 'cinematic') extra = 'contrast(1.12) saturate(0.95)';
    else if (ep === 'warm' || ep === 'warm_viral') extra = 'sepia(0.16) saturate(1.18)';
    else if (ep === 'vintage') extra = 'sepia(0.28) contrast(0.92) saturate(0.84)';
    else if (ep === 'film') extra = 'contrast(1.10) sepia(0.08) saturate(1.06)';
    else if (ep === 'documentary') extra = 'contrast(1.04) saturate(0.96)';
    else if (ep === 'luxury') extra = 'contrast(1.16) brightness(0.96) saturate(0.90)';
    else if (ep === 'commercial') extra = 'brightness(1.04) contrast(1.08) saturate(1.22)';
    else if (ep === 'bw_pro') extra = 'grayscale(1) contrast(1.15)';

    if (state.editor.videoEffect === 'blur') extra += ' blur(1.5px)';
    if (state.editor.videoEffect === 'glow_bloom') extra += ' brightness(1.06)';

    const filterCss = `brightness(${bri.toFixed(2)}) contrast(${con.toFixed(2)}) saturate(${sat.toFixed(2)}) ${extra}`;
    $('editorVideoPlayer').style.filter = filterCss;
    $('editorImagePlayer').style.filter = filterCss;

    const hookEl = $('previewHookOverlay');
    if (state.editor.hookText.trim()) {
      hookEl.style.display = 'block';
      hookEl.textContent = state.editor.hookText.trim();
    } else {
      hookEl.style.display = 'none';
    }

    const stickerEl = $('previewStickerOverlay');
    if (stickerEl) {
      const stickerLabels = {
        hot_trend: '🔥 HOT TREND',
        best_seller: '💎 BEST SELLER',
        new_drop: '⚡ NEW 2026 AI',
        sale_deal: '🏷️ SAN DEAL HOT',
        rec_dot: '🔴 [REC] LIVE'
      };
      const lbl = stickerLabels[state.editor.stickerBadge];
      if (lbl) {
        stickerEl.style.display = 'block';
        stickerEl.textContent = lbl;
      } else {
        stickerEl.style.display = 'none';
      }
    }

    $('previewWmOverlay').textContent = state.editor.watermarkText.trim();

    const subEl = $('previewSubOverlay');
    subEl.classList.remove('pos-top', 'pos-center');
    if (state.editor.subtitlePosition === 'top') subEl.classList.add('pos-top');
    if (state.editor.subtitlePosition === 'center') subEl.classList.add('pos-center');
    updateLiveSubtitleAtTime($('editorVideoPlayer').currentTime || 0);
  }

  function getTimelineSegments() {
    const dur = Math.max(
      1,
      state.currentProbe?.mediaType === 'image'
        ? Number(state.editor.imageDurationSec || 6)
        : Number(state.currentProbe?.durationSec || state.analysis?.durationSec || 15)
    );

    const manualLines = (state.editor.manualSubtitlesText || '')
      .split(/\n+/)
      .map((s) => s.trim())
      .filter(Boolean);

    let subSegs = [];
    if (manualLines.length > 0) {
      const step = dur / manualLines.length;
      subSegs = manualLines.map((text, idx) => ({
        startSec: Number((idx * step).toFixed(2)),
        endSec: Number(((idx + 1) * step).toFixed(2)),
        text
      }));
    } else if (state.analysis?.segments?.length) {
      subSegs = state.analysis.segments;
    } else if (state.editor.autoSubtitles) {
      subSegs = [
        { startSec: 0, endSec: dur * 0.35, text: 'AI sẽ nghe & tạo phụ đề tự động' },
        { startSec: dur * 0.36, endSec: dur * 0.72, text: 'Đồng bộ nhịp cắt & âm thanh' },
        { startSec: dur * 0.73, endSec: dur, text: 'Xuất thành phẩm sắc nét' }
      ];
    }

    return { dur, subSegs };
  }

  function updateLiveSubtitleAtTime(t) {
    const subEl = $('previewSubOverlay');
    if (!subEl) return;
    if (!state.editor.autoSubtitles) {
      subEl.style.display = 'none';
      return;
    }
    const { subSegs } = getTimelineSegments();
    const active = subSegs.find((s) => t >= s.startSec && t <= s.endSec) || subSegs[0];
    if (active) {
      subEl.style.display = 'block';
      subEl.textContent = active.text;
    } else {
      subEl.style.display = 'none';
    }
  }

  function renderTimeline() {
    const { dur, subSegs } = getTimelineSegments();
    const inner = $('timelineInner');
    if (inner) {
      inner.style.width = `${state.editor.zoomPct || 100}%`;
    }
    $('rulerEnd').textContent = formatSec(dur);
    $('timelineSummaryBadge').textContent = `${state.selectedInput || 'Chưa chọn tệp'} • ${formatSec(dur)} • ${subSegs.length} phụ đề`;

    const videoLane = $('trackVideoLane');
    const audioLane = $('trackAudioLane');
    const subLane = $('trackSubLane');
    if (!videoLane || !audioLane || !subLane) return;

    const trimStart = Math.min(dur, Math.max(0, Number(state.editor.trimStart || 0)));
    const trimEnd =
      Number(state.editor.trimEnd || 0) > trimStart
        ? Math.min(dur, Number(state.editor.trimEnd))
        : dur;
    const leftPct = (trimStart / dur) * 100;
    const widthPct = Math.max(4, ((trimEnd - trimStart) / dur) * 100);

    videoLane.innerHTML = `<div class="clip-block clip-video" style="left:${leftPct}%; width:${widthPct}%;">🎥 ${escapeHtml(
      state.selectedInput || 'Video Clip'
    )} (${state.editor.speed}x • ${state.editor.effectPreset})</div>`;

    const bgmLabel = state.editor.bgmName ? ` + BGM: ${state.editor.bgmName}` : '';
    audioLane.innerHTML = `<div class="clip-block clip-audio" style="left:${leftPct}%; width:${widthPct}%;">🔊 Giọng gốc (${state.editor.voiceVolume}x)${escapeHtml(
      bgmLabel
    )}</div>`;

    subLane.innerHTML = subSegs
      .map((seg) => {
        const sLeft = Math.max(0, (seg.startSec / dur) * 100);
        const sWidth = Math.max(3, ((seg.endSec - seg.startSec) / dur) * 100);
        return `<div class="clip-block clip-sub" style="left:${sLeft}%; width:${sWidth}%;" title="${escapeHtml(
          seg.text
        )}">${escapeHtml(seg.text)}</div>`;
      })
      .join('');

    updatePlayheadPosition($('editorVideoPlayer').currentTime || 0, dur);
  }

  function updatePlayheadPosition(currentTime, durationOverride) {
    const playhead = $('timelinePlayhead');
    const lane = $('trackVideoLane');
    if (!playhead || !lane) return;
    const dur = durationOverride || Math.max(1, Number($('editorVideoPlayer').duration || state.currentProbe?.durationSec || 15));
    const ratio = Math.min(1, Math.max(0, currentTime / dur));
    const laneOffset = 112;
    const px = laneOffset + ratio * lane.clientWidth;
    playhead.style.left = `${px}px`;
  }

  function applyStylePreset(styleKey) {
    const preset = STYLE_PRESETS[styleKey];
    if (!preset) return;
    state.editor.stylePreset = styleKey;
    state.editor.ratio = preset.ratio;
    state.editor.frameStyle = preset.frameStyle;
    state.editor.effectPreset = preset.effectPreset;
    if (preset.transitionStyle) state.editor.transitionStyle = preset.transitionStyle;
    if (preset.secondaryTransition !== undefined) state.editor.secondaryTransition = preset.secondaryTransition;
    if (preset.videoEffect !== undefined) state.editor.videoEffect = preset.videoEffect;
    if (preset.motionStyle !== undefined) state.editor.motionStyle = preset.motionStyle;
    if (preset.titleAnim !== undefined) state.editor.titleAnim = preset.titleAnim;
    if (preset.stickerBadge !== undefined) state.editor.stickerBadge = preset.stickerBadge;
    state.editor.subTheme = preset.subTheme;
    state.editor.speed = preset.speed;
    state.editor.brightness = preset.brightness;
    state.editor.contrast = preset.contrast;
    state.editor.saturation = preset.saturation;
    state.editor.autoCutSilence = preset.autoCutSilence;
    state.editor.colorBoost = preset.colorBoost;
    syncEditorControlsFromState();
  }

  function syncEditorControlsFromState() {
    document.querySelectorAll('#ratioGroup .chip-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset.ratio === state.editor.ratio);
    });
    document.querySelectorAll('#stylePresetGroup .style-option').forEach((b) => {
      b.classList.toggle('active', b.dataset.style === state.editor.stylePreset);
    });
    document.querySelectorAll('#colorGradeGrid .color-grade-chip').forEach((b) => {
      b.classList.toggle('active', b.dataset.color === state.editor.effectPreset);
    });

    $('edFrameStyle').value = state.editor.frameStyle;
    $('edFastPreset').checked = state.editor.fastPreset;
    if ($('edEnableDirector')) $('edEnableDirector').checked = state.editor.enableDirector !== false;
    $('edEffectPreset').value = state.editor.effectPreset;
    if ($('edTransitionStyle')) $('edTransitionStyle').value = state.editor.transitionStyle || 'none';
    if ($('edSecondaryTransition')) $('edSecondaryTransition').value = state.editor.secondaryTransition || 'none';
    if ($('edVideoEffect')) $('edVideoEffect').value = state.editor.videoEffect || 'none';
    if ($('edMotionStyle')) $('edMotionStyle').value = state.editor.motionStyle || 'none';
    if ($('edBackdropTheme')) $('edBackdropTheme').value = state.editor.backdropTheme || 'dark_clean';
    if ($('edVignette')) $('edVignette').checked = Boolean(state.editor.vignette);
    $('edColorBoost').checked = state.editor.colorBoost;
    $('edBrightness').value = state.editor.brightness;
    $('valBrightness').textContent = Number(state.editor.brightness).toFixed(2);
    $('edContrast').value = state.editor.contrast;
    $('valContrast').textContent = Number(state.editor.contrast).toFixed(2);
    $('edSaturation').value = state.editor.saturation;
    $('valSaturation').textContent = Number(state.editor.saturation).toFixed(2);
    $('edSpeed').value = state.editor.speed;
    $('valSpeed').textContent = `${state.editor.speed}x`;
    $('edImageDuration').value = state.editor.imageDurationSec;
    $('valImgDur').textContent = `${state.editor.imageDurationSec}s`;

    $('edAutoCutSilence').checked = state.editor.autoCutSilence;
    $('edVoiceVolume').value = state.editor.voiceVolume;
    $('valVoiceVol').textContent = `${state.editor.voiceVolume}x`;
    $('edBgmSelect').value = state.editor.bgmName || '';
    $('edBgmVolume').value = state.editor.bgmVolume;
    $('valBgmVol').textContent = Number(state.editor.bgmVolume).toFixed(2);
    if ($('edVoiceoverText')) $('edVoiceoverText').value = state.editor.voiceoverText || '';

    $('edAutoSubtitles').checked = state.editor.autoSubtitles;
    $('edSubTheme').value = state.editor.subTheme;
    $('edSubPos').value = state.editor.subtitlePosition;
    if ($('edTitleAnim')) $('edTitleAnim').value = state.editor.titleAnim || 'pop_bounce';
    if ($('edStickerBadge')) $('edStickerBadge').value = state.editor.stickerBadge || 'none';
    $('edHookText').value = state.editor.hookText;
    $('edWatermarkText').value = state.editor.watermarkText;
    $('edManualSubtitles').value = state.editor.manualSubtitlesText;
    $('edTrimStart').value = state.editor.trimStart;
    $('edTrimEnd').value = state.editor.trimEnd;

    updatePreviewEffects();
    renderTimeline();
  }

  async function saveCurrentProject(status = 'draft', outputName = '') {
    if (!state.authenticated) return;
    const baseName = state.selectedInput ? state.selectedInput.replace(/\.[^.]+$/, '') : 'Dự án AI mới';
    await api('/api/projects', {
      method: 'POST',
      body: JSON.stringify({
        name: state.editor.hookText.trim() || `AI Studio - ${baseName}`,
        inputName: state.selectedInput || '',
        ratio: state.editor.ratio,
        stylePreset: state.editor.stylePreset,
        status,
        outputName,
        durationSec: state.currentProbe?.durationSec || state.editor.imageDurationSec || 0
      })
    });
    await refreshStudioData();
  }

  async function startAutoEditJob() {
    const target = $('editorMediaSelect').value || state.selectedInput;
    if (!target) {
      showToast('Hãy chọn hoặc tải lên video/ảnh trước khi bấm Edit AI!');
      navigateTo('projects', true);
      switchProjectsSubtab('media');
      return;
    }

    const banner = $('renderBanner');
    const bar = $('renderProgressBar');
    banner.classList.add('active');
    bar.style.width = '18%';
    $('renderStatusText').textContent = '⚙️ AI đang khởi tạo pipeline dựng video...';
    $('renderPercentLabel').textContent = 'Đang chạy';
    $('renderLogTail').textContent = '';
    if ($('btnEditorQuickDownload')) $('btnEditorQuickDownload').style.display = 'none';
    if ($('btnEditorViewOutputs')) $('btnEditorViewOutputs').style.display = 'none';
    $('btnAutoEditAI').disabled = true;

    try {
      const payload = {
        inputName: target,
        ratio: state.editor.ratio,
        frameStyle: state.editor.frameStyle,
        fastPreset: state.editor.fastPreset,
        trimStart: Number(state.editor.trimStart || 0),
        trimEnd: Number(state.editor.trimEnd || 0),
        autoCutSilence: state.editor.autoCutSilence,
        transitionStyle: state.editor.transitionStyle || 'none',
        secondaryTransition: state.editor.secondaryTransition || 'none',
        videoEffect: state.editor.videoEffect || 'none',
        motionStyle: state.editor.motionStyle || 'none',
        backdropTheme: state.editor.backdropTheme || 'dark_clean',
        vignette: Boolean(state.editor.vignette),
        speed: Number(state.editor.speed || 1),
        colorBoost: state.editor.colorBoost,
        brightness: Number(state.editor.brightness || 0),
        contrast: Number(state.editor.contrast || 1),
        saturation: Number(state.editor.saturation || 1),
        effectPreset: state.editor.effectPreset,
        imageDurationSec: Number(state.editor.imageDurationSec || 6),
        autoSubtitles: state.editor.autoSubtitles,
        manualSubtitlesText: state.editor.manualSubtitlesText,
        subTheme: state.editor.subTheme,
        subtitlePosition: state.editor.subtitlePosition,
        titleAnim: state.editor.titleAnim || 'pop_bounce',
        stickerBadge: state.editor.stickerBadge || 'none',
        hookText: state.editor.hookText,
        watermarkText: state.editor.watermarkText,
        bgmName: state.editor.bgmName,
        bgmVolume: Number(state.editor.bgmVolume || 0.2),
        voiceVolume: Number(state.editor.voiceVolume || 1.2),
        voiceoverText: state.editor.voiceoverText || '',
        enableDirector: state.editor.enableDirector !== false,
        directorMode: $('brainDirectorMode')?.value || state.editor.directorMode || 'auto',
        brollNames: getSelectedBrainBrollNames(),
        storyboardOverride:
          state.editor.storyboardOverride && state.editor._storyboardForFile === target
            ? state.editor.storyboardOverride
            : null,
        enableBroll: $('brainEnableBroll')?.checked !== false,
        enablePunchIn: $('brainEnablePunchIn')?.checked !== false,
        enableSfx: $('brainEnableSfx')?.checked !== false,
        enableLogoEndCard: Boolean($('brainEnableLogoCard')?.checked)
      };

      const startRes = await api('/api/jobs/edit', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      state.activeJobId = startRes.jobId;
      await pollJobUntilDone(startRes.jobId);
    } catch (err) {
      $('renderStatusText').textContent = `❌ Render lỗi: ${err.message}`;
      $('renderPercentLabel').textContent = 'Lỗi';
      showToast(`Lỗi Edit AI: ${err.message}`);
    } finally {
      $('btnAutoEditAI').disabled = false;
    }
  }

  async function pollJobUntilDone(jobId) {
    while (true) {
      await new Promise((r) => setTimeout(r, 1100));
      const { job } = await api(`/api/jobs/${encodeURIComponent(jobId)}`);
      const pct = typeof job.progressPct === 'number' ? job.progressPct : 10;
      const elapsed = Number(job.elapsedSec) || 0;
      const etaLabel = job.etaSec > 0 ? ` • Còn ~${formatEtaLabel(job.etaSec)}` : '';
      $('renderProgressBar').style.width = `${pct}%`;
      $('renderPercentLabel').textContent = `${pct}% (${formatEtaLabel(elapsed)}${etaLabel})`;
      $('renderStatusText').textContent = job.progressText || 'Đang xử lý video...';
      if (job.logs?.length) {
        $('renderLogTail').textContent = job.logs[job.logs.length - 1];
      }

      if (job.status === 'done') {
        const outName = job.result?.outputName || job.result?.outputFile || job.outputName;
        const outUrl = job.result?.outputUrl || `/outputs/${encodeURIComponent(outName)}`;
        $('renderProgressBar').style.width = '100%';
        $('renderPercentLabel').textContent = `Hoàn tất 100% (${formatEtaLabel(elapsed)})`;
        $('renderStatusText').textContent = `✅ Đã render xong: ${outName}`;
        if ($('btnEditorQuickDownload')) {
          $('btnEditorQuickDownload').href = `${outUrl}?download=1`;
          $('btnEditorQuickDownload').setAttribute('download', outName);
          $('btnEditorQuickDownload').style.display = 'inline-flex';
        }
        if ($('btnEditorViewOutputs')) {
          $('btnEditorViewOutputs').style.display = 'inline-flex';
        }
        state.latestResult = job.result;
        try { await saveCurrentProject('done', outName); } catch (_) {}
        displayExportResult(job.result, outName);
        showToast('Video AI đã xuất thành công!');
        navigateTo('results', true);
        return;
      }
      if (job.status === 'error') {
        throw new Error(job.error || 'Render video thất bại');
      }
    }
  }

  // ==================== 6. TEMPLATES ====================
  function applyTemplatePreset(tpl) {
    applyStylePreset(tpl.stylePreset);
    state.editor.ratio = tpl.ratio;
    state.editor.effectPreset = tpl.effectPreset;
    if (tpl.transitionStyle !== undefined) state.editor.transitionStyle = tpl.transitionStyle;
    if (tpl.secondaryTransition !== undefined) state.editor.secondaryTransition = tpl.secondaryTransition;
    if (tpl.videoEffect !== undefined) state.editor.videoEffect = tpl.videoEffect;
    if (tpl.titleAnim !== undefined) state.editor.titleAnim = tpl.titleAnim;
    if (tpl.stickerBadge !== undefined) state.editor.stickerBadge = tpl.stickerBadge;
    state.editor.directorMode = tpl.directorMode || 'auto';
    state.editor.enableDirector = true;
    state.editor.subTheme = tpl.subTheme;
    state.editor.hookText = tpl.hookText;
    state.editor.watermarkText = tpl.watermarkText;
    state.editor.speed = tpl.speed;
    state.editor.contrast = tpl.contrast;
    state.editor.saturation = tpl.saturation;

    state.brain.selectedTemplate = tpl;
    state.brain.directorMode = tpl.directorMode || 'auto';
    state.brain.transitionStyleOverride = tpl.transitionStyle || 'auto';
    if ($('brainDirectorMode')) $('brainDirectorMode').value = state.brain.directorMode;
    if ($('brainTransitionOverride') && tpl.transitionStyle) {
      const opt = Array.from($('brainTransitionOverride').options).find((o) => o.value === tpl.transitionStyle);
      if (opt) $('brainTransitionOverride').value = tpl.transitionStyle;
    }
    if ($('brainActiveTemplatePill')) {
      $('brainActiveTemplatePill').innerHTML = `✨ Đang khóa theo mẫu: <strong>${escapeHtml(tpl.title)}</strong> (${escapeHtml(tpl.ratio)} • ${escapeHtml(tpl.transitionStyle)} • ${escapeHtml(tpl.effectPreset)})`;
    }
    if ($('brainEnableLogoCard') && tpl.logoEndCard !== undefined) {
      $('brainEnableLogoCard').checked = Boolean(tpl.logoEndCard);
    }
    syncEditorControlsFromState();
  }

  function getActiveTemplates() {
    return Array.isArray(state.templates) && state.templates.length > 0 ? state.templates : VIDEO_TEMPLATES;
  }

  function syncTemplateMetaUI(meta = {}) {
    if (meta.lastScanAt) state.lastTemplateScanAt = meta.lastScanAt;
    const total = meta.totalCount || getActiveTemplates().length;
    const badge = $('tplSyncMetaBadge');
    if (badge) {
      let timeText = 'Vừa cập nhật';
      if (state.lastTemplateScanAt) {
        try {
          timeText = new Date(state.lastTemplateScanAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
        } catch {
          timeText = 'Mới nhất';
        }
      }
      badge.textContent = `🔄 Hiện có ${total} mẫu • Quét lúc ${timeText}`;
    }
    if (Array.isArray(meta.sourceLogs) && meta.sourceLogs.length > 0) {
      const pillsBox = $('tplSourcesPills');
      if (pillsBox) {
        pillsBox.innerHTML = meta.sourceLogs
          .map((s) => {
            const live = s.liveOk ? '🟢 Live' : '⚡ Đồng bộ AI';
            const cls = s.group === 'pro' ? 'pro' : 'social';
            return `<span class="tpl-source-chip ${cls}" title="HTTP ${s.status || 200} • ${escapeHtml(s.note || '')}">${escapeHtml(s.name)} <small>(${live})</small></span>`;
          })
          .join('');
      }
    }
  }

  async function loadLiveTemplates() {
    try {
      const res = await fetch('/api/templates');
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data.templates) && data.templates.length > 0) {
        state.templates = data.templates;
        syncTemplateMetaUI(data);
        renderTemplates(state.templateFilter || 'all');
        renderHomeSyncedTemplates();
      }
    } catch {
      // Fallback safely to built-in VIDEO_TEMPLATES
    }
  }

  function renderTemplates(category = 'all') {
    state.templateFilter = category;
    const grid = $('templatesGrid');
    if (!grid) return;
    const directorLabels = {
      pip_expert: '🪟 PiP Chuyên Gia',
      review_broll: '🎥 B-Roll Cutaway',
      montage_fast: '⚡ Montage Nhanh',
      auto: '🧠 Auto Director'
    };
    const pool = getActiveTemplates();
    const list = pool.filter((t) => {
      if (category === 'all') return true;
      if (category === 'new') return Boolean(t.isNew);
      if (category === 'social') return t.sourceGroup === 'social';
      if (category === 'pro') return t.sourceGroup === 'pro';
      return t.category === category;
    });

    if (list.length === 0) {
      grid.innerHTML = `<div class="glass-card" style="grid-column:1/-1; padding:28px; text-align:center;">
        <p style="margin:0 0 10px; color:var(--text-muted);">Chưa có mẫu nào trong nhóm bộ lọc này. Hãy bấm <strong>⚡ Quét & Cập Nhật Mẫu Mới Ngay</strong> để AI kéo thêm xu hướng mới nhất!</p>
      </div>`;
      return;
    }

    grid.innerHTML = list
      .map((t) => {
        const bgStyle = t.previewImg ? '#02050d' : t.gradient;
        const imgTag = t.previewImg
          ? `<img class="tpl-bg-img" src="${escapeHtml(t.previewImg)}" loading="lazy" alt="${escapeHtml(t.title)}" />`
          : '';
        const pipHtml = t.pipInsetImg
          ? `<div class="tpl-pip-inset">
              <img src="${escapeHtml(t.pipInsetImg)}" loading="lazy" alt="${escapeHtml(t.pipLabel || 'PiP')}" />
              <div class="tpl-pip-label">${escapeHtml(t.pipLabel || 'PiP')}</div>
            </div>`
          : '';
        const hotClass = t.hotBadgeClass ? ` ${t.hotBadgeClass}` : '';
        const hotTag = t.hotBadge
          ? `<span class="tpl-hot-tag${hotClass}">${escapeHtml(t.hotBadge)}</span>`
          : `<span class="badge" style="background:rgba(255,255,255,0.2); color:#fff;">${escapeHtml(t.effectPreset)}</span>`;
        const sourceTag = t.sourcePlatform
          ? `<span class="tpl-source-badge">${escapeHtml(t.sourcePlatform)}</span>`
          : '';
        const newTag = t.isNew ? '<span class="tpl-new-pill">🆕 MỚI QUÉT</span>' : '';
        const dirText = directorLabels[t.directorMode || 'auto'] || directorLabels.auto;
        return `
      <div class="glass-card template-card">
        <div class="template-preview" style="background:${bgStyle}">
          ${imgTag}
          <div class="tpl-scrim"></div>
          <div class="tpl-top-row">
            <span class="badge" style="background:rgba(2,5,13,0.78); border:1px solid rgba(56,189,248,0.4); color:#fff;">${escapeHtml(t.ratio)}</span>
            ${sourceTag}
            ${newTag}
            ${hotTag}
          </div>
          <div class="tpl-mid-row">
            ${pipHtml}
          </div>
          <div class="tpl-bot-row">
            <div class="tpl-callout-box">
              ${t.calloutTop ? `<div class="tpl-callout-white">${escapeHtml(t.calloutTop)}</div>` : ''}
              <div class="tpl-callout-gold">${escapeHtml(t.calloutGold || t.hookText)}</div>
            </div>
            <div class="tpl-fx-strip">
              <span class="tpl-fx-pill">${escapeHtml(dirText)}</span>
              <span class="tpl-fx-pill">🎞️ ${escapeHtml(t.transitionStyle)}</span>
              <span class="tpl-fx-pill">✨ ${escapeHtml(t.videoEffect)}</span>
              ${t.logoEndCard ? '<span class="tpl-fx-pill">🏷️ End-Card</span>' : ''}
            </div>
          </div>
        </div>
        <div>
          <h3 style="margin:0 0 6px; font-size:16.5px;">${escapeHtml(t.title)}</h3>
          <p style="margin:0; font-size:13px; line-height:1.5; color:var(--text-muted);">${escapeHtml(t.desc)}</p>
        </div>
        <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:auto;">
          <button class="btn btn-primary btn-sm" style="flex:1;" data-apply-template="${escapeHtml(t.id)}">🎛️ Nạp Editor</button>
          <button class="btn btn-neon btn-sm" style="flex:1;" data-brain-template="${escapeHtml(t.id)}">🧠 Bộ Não AI</button>
        </div>
      </div>`;
      })
      .join('');

    grid.querySelectorAll('[data-apply-template]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const tpl = getActiveTemplates().find((x) => x.id === btn.dataset.applyTemplate);
        if (!tpl) return;
        applyTemplatePreset(tpl);
        showToast(`Đã nạp mẫu "${tpl.title}" vào Trình chỉnh sửa`);
        navigateTo('editor', true);
        if (!state.selectedInput) {
          if (state.uploads.length > 0) {
            await selectInputMedia(state.uploads[0].name, true);
          } else {
            try {
              const imp = await api('/api/import-sample', {
                method: 'POST',
                body: JSON.stringify({ sampleName: 'demo_ai_studio_6s.mp4' })
              });
              await refreshStudioData();
              if (imp?.file?.name) await selectInputMedia(imp.file.name, true);
            } catch (_) {}
          }
        }
      });
    });

    grid.querySelectorAll('[data-brain-template]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const tpl = getActiveTemplates().find((x) => x.id === btn.dataset.brainTemplate);
        if (!tpl) return;
        applyTemplatePreset(tpl);
        state.brain.ratioMode = tpl.ratio || 'auto';
        document.querySelectorAll('#brainRatioGroup .chip-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.brainRatio === state.brain.ratioMode);
        });
        if ($('brainRatioHint')) $('brainRatioHint').textContent = `Theo mẫu ${tpl.ratio}`;
        showToast(`Đã chọn mẫu "${tpl.title}" — Thả video vào Bộ Não AI để tự dựng!`);
        navigateTo('brain', true);
      });
    });
  }

  // ==================== 7. EXPORT & OUTPUTS ====================
  function displayExportResult(result, fallbackName) {
    if (!result) return;
    const outName = result.outputName || result.outputFile || fallbackName || '';
    const url = result.outputUrl || `/outputs/${encodeURIComponent(outName)}`;
    loadOutputInExport(outName, url);

    const outProbe = result.outputProbe || {};
    const outDur = outProbe.durationSec ?? result.outputDurationSec;
    const width = outProbe.width ?? result.width;
    const height = outProbe.height ?? result.height;
    const removed = result.silenceInfo?.removedSec ?? result.removedSilenceSec;

    $('expOutDuration').textContent = outDur ? formatSec(outDur) : '--';
    $('expRemovedSec').textContent = removed != null ? `${removed}s` : '0s';
    $('expDimensions').textContent = width && height ? `${width}×${height}` : '--';

    if (result.socialCaption) {
      $('exportCaptionBox').value = result.socialCaption;
    } else if (!$('exportCaptionBox').value.trim()) {
      $('exportCaptionBox').value = `${state.editor.hookText || 'Video dựng tự động bằng NeuralCut AI Studio'}\n\n#AIVideoStudio #NeuralCutAI #AutoEdit`;
    }
  }

  function loadOutputInExport(fileName, urlOverride) {
    const player = $('exportVideoPlayer');
    const empty = $('exportEmptyMsg');
    const dl = $('btnDownloadFinal');
    const url = urlOverride || `/outputs/${encodeURIComponent(fileName)}`;

    empty.style.display = 'none';
    player.style.display = 'block';
    player.src = url;
    player.load();

    $('exportFileBadge').textContent = fileName;
    dl.style.display = 'inline-flex';
    dl.href = `${url}?download=1`;
    dl.setAttribute('download', fileName);
  }

  function renderOutputsList() {
    const list = $('outputsList');
    if (!list) return;
    if (state.outputs.length === 0) {
      list.innerHTML = `<div style="font-size:13px; color:var(--text-muted); padding:14px;">Chưa có video nào được xuất.</div>`;
      return;
    }

    list.innerHTML = state.outputs
      .map(
        (o) => `
      <div class="output-row">
        <div style="min-width:0;">
          <strong style="display:block; font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(o.name)}</strong>
          <span style="font-size:11.5px; color:var(--text-muted);">${formatBytes(o.sizeBytes)}</span>
        </div>
        <div style="display:flex; gap:6px;">
          <button class="btn btn-ghost btn-sm" data-play-out="${escapeHtml(o.name)}">Xem</button>
          <a class="btn btn-primary btn-sm" href="${escapeHtml(o.url)}?download=1" download>Tải</a>
          <button class="btn btn-danger btn-sm" data-del-out="${escapeHtml(o.name)}">✕</button>
        </div>
      </div>`
      )
      .join('');

    list.querySelectorAll('[data-play-out]').forEach((btn) => {
      btn.addEventListener('click', () => loadOutputInExport(btn.dataset.playOut));
    });

    list.querySelectorAll('[data-del-out]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        try {
          await api(`/outputs/${encodeURIComponent(btn.dataset.delOut)}`, { method: 'DELETE' });
          showToast('Đã xóa video khỏi kho xuất');
          await refreshStudioData();
        } catch (err) {
          showToast(`Lỗi xóa video: ${err.message}`);
        }
      });
    });
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // ==================== EVENT WIRING ====================
  function bindEvents() {
    // Theme toggle (Studio + Auth Gate)
    $('btnThemeToggle').addEventListener('click', () => {
      applyTheme(state.theme === 'dark' ? 'light' : 'dark');
    });
    if ($('btnGateThemeToggle')) {
      $('btnGateThemeToggle').addEventListener('click', () => {
        applyTheme(state.theme === 'dark' ? 'light' : 'dark');
      });
    }

    // Top Navigation
    document.querySelectorAll('#mainNav .nav-pill').forEach((btn) => {
      btn.addEventListener('click', () => navigateTo(btn.dataset.view));
    });
    document.querySelectorAll('[data-goto]').forEach((el) => {
      el.addEventListener('click', () => navigateTo(el.dataset.goto));
    });
    document.querySelector('.brand-wrap').addEventListener('click', () => navigateTo('home'));

    // Hero buttons
    $('btnHeroStart').addEventListener('click', () => navigateTo('brain', true));
    $('btnHomeQuickLogin').addEventListener('click', () => {
      if (state.authenticated) navigateTo('projects', true);
      else openAuthModal();
    });

    // Full-screen Auth Gate events
    if ($('gateTabLoginBtn')) $('gateTabLoginBtn').addEventListener('click', () => setAuthMode('login'));
    if ($('gateTabRegisterBtn')) $('gateTabRegisterBtn').addEventListener('click', () => setAuthMode('register'));
    if ($('btnGateQuickFill')) {
      $('btnGateQuickFill').addEventListener('click', () => {
        setAuthMode('login');
        $('gateUsername').value = 'admin';
        $('gatePassword').value = '123456';
      });
    }
    if ($('gateAuthForm')) {
      $('gateAuthForm').addEventListener('submit', (e) => {
        e.preventDefault();
        submitAuthCredentials(
          $('gateUsername').value.trim(),
          $('gatePassword').value,
          $('gateDisplayName').value.trim(),
          $('gateErrorMsg')
        );
      });
    }

    // Auth button & modal
    $('btnAuthAction').addEventListener('click', async () => {
      if (state.authenticated) {
        await api('/api/auth/logout', { method: 'POST' });
        state.authenticated = false;
        state.user = null;
        updateAuthUI();
        navigateTo('home');
        showToast('Đã đăng xuất');
      } else {
        openAuthModal();
      }
    });

    $('btnCloseAuth').addEventListener('click', closeAuthModal);
    $('tabLoginBtn').addEventListener('click', () => setAuthMode('login'));
    $('tabRegisterBtn').addEventListener('click', () => setAuthMode('register'));

    $('authForm').addEventListener('submit', (e) => {
      e.preventDefault();
      submitAuthCredentials(
        $('authUsername').value.trim(),
        $('authPassword').value,
        $('authDisplayName').value.trim(),
        $('authErrorMsg')
      );
    });

    // Gemini Key Modal
    $('btnKeyStatus').addEventListener('click', () => {
      if (!state.authenticated) {
        openAuthModal();
        return;
      }
      $('keyModal').classList.add('open');
    });
    $('btnCloseKey').addEventListener('click', () => $('keyModal').classList.remove('open'));
    $('keyForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api('/api/config/key', {
          method: 'POST',
          body: JSON.stringify({ apiKey: $('geminiApiKeyInput').value.trim() })
        });
        $('geminiApiKeyInput').value = '';
        $('keyModal').classList.remove('open');
        await refreshStudioData();
        showToast('Đã cập nhật Gemini API Key!');
      } catch (err) {
        showToast(`Lỗi lưu key: ${err.message}`);
      }
    });

    // Projects & Media Vault Subtabs
    document.querySelectorAll('#projectsSubTabs .nav-pill').forEach((btn) => {
      btn.addEventListener('click', () => switchProjectsSubtab(btn.dataset.subtab));
    });
    $('projectSearch').addEventListener('input', renderDashboard);
    $('projectStatusFilter').addEventListener('change', renderDashboard);
    $('btnRefreshDashboard').addEventListener('click', refreshStudioData);
    $('btnNewProject').addEventListener('click', () => switchProjectsSubtab('media'));

    // Media Library Dropzone (inside Projects > Kho Media Gốc)
    const dz = $('dropzone');
    const fi = $('fileInput');
    $('btnPickFile').addEventListener('click', (e) => {
      e.stopPropagation();
      fi.click();
    });
    dz.addEventListener('click', () => fi.click());
    fi.addEventListener('change', () => uploadSelectedFile(fi.files?.[0]));
    dz.addEventListener('dragover', (e) => {
      e.preventDefault();
      dz.classList.add('dragover');
    });
    dz.addEventListener('dragleave', () => dz.classList.remove('dragover'));
    dz.addEventListener('drop', (e) => {
      e.preventDefault();
      dz.classList.remove('dragover');
      if (e.dataTransfer?.files?.[0]) uploadSelectedFile(e.dataTransfer.files[0]);
    });

    $('btnAnalyzeSelected').addEventListener('click', () => {
      navigateTo('brain', true);
      if (state.selectedInput && $('brainAutoExecuteToggle')?.checked) {
        startBrainAutopilot();
      } else if (state.selectedInput) {
        measureBrainOnly();
      }
    });
    if ($('btnMediaToEditor')) {
      $('btnMediaToEditor').addEventListener('click', () => navigateTo('editor', true));
    }

    // Editor Quick Upload & Export Jump
    if ($('btnEditorQuickUpload') && $('editorQuickFileInput')) {
      $('btnEditorQuickUpload').addEventListener('click', () => $('editorQuickFileInput').click());
      $('editorQuickFileInput').addEventListener('change', () => uploadSelectedFile($('editorQuickFileInput').files?.[0]));
    }
    if ($('btnEditorViewOutputs')) {
      $('btnEditorViewOutputs').addEventListener('click', () => {
        navigateTo('results', true);
      });
    }

    // Editor Left Controls
    $('editorMediaSelect').addEventListener('change', (e) => {
      if (e.target.value) selectInputMedia(e.target.value);
    });

    document.querySelectorAll('#ratioGroup .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editor.ratio = btn.dataset.ratio;
        syncEditorControlsFromState();
      });
    });

    document.querySelectorAll('#stylePresetGroup .style-option').forEach((btn) => {
      btn.addEventListener('click', () => {
        applyStylePreset(btn.dataset.style);
      });
    });

    $('edFrameStyle').addEventListener('change', (e) => (state.editor.frameStyle = e.target.value));
    $('edFastPreset').addEventListener('change', (e) => (state.editor.fastPreset = e.target.checked));

    // Editor Inspector Tabs
    document.querySelectorAll('#inspectorTabs .tab-mini').forEach((btn) => {
      btn.addEventListener('click', () => {
        const pane = btn.dataset.pane;
        document.querySelectorAll('#inspectorTabs .tab-mini').forEach((b) => b.classList.toggle('active', b === btn));
        document.querySelectorAll('.inspector-pane').forEach((p) => p.classList.toggle('active', p.dataset.pane === pane));
      });
    });

    // Editor Sliders & Inputs
    $('edEffectPreset').addEventListener('change', (e) => {
      state.editor.effectPreset = e.target.value;
      document.querySelectorAll('#colorGradeGrid .color-grade-chip').forEach((b) => {
        b.classList.toggle('active', b.dataset.color === state.editor.effectPreset);
      });
      updatePreviewEffects();
      renderTimeline();
    });
    document.querySelectorAll('#colorGradeGrid .color-grade-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.editor.effectPreset = btn.dataset.color;
        if ($('edEffectPreset')) $('edEffectPreset').value = btn.dataset.color;
        document.querySelectorAll('#colorGradeGrid .color-grade-chip').forEach((b) => {
          b.classList.toggle('active', b === btn);
        });
        updatePreviewEffects();
        renderTimeline();
      });
    });
    $('edColorBoost').addEventListener('change', (e) => (state.editor.colorBoost = e.target.checked));
    $('edBrightness').addEventListener('input', (e) => {
      state.editor.brightness = Number(e.target.value);
      $('valBrightness').textContent = state.editor.brightness.toFixed(2);
      updatePreviewEffects();
    });
    $('edContrast').addEventListener('input', (e) => {
      state.editor.contrast = Number(e.target.value);
      $('valContrast').textContent = state.editor.contrast.toFixed(2);
      updatePreviewEffects();
    });
    $('edSaturation').addEventListener('input', (e) => {
      state.editor.saturation = Number(e.target.value);
      $('valSaturation').textContent = state.editor.saturation.toFixed(2);
      updatePreviewEffects();
    });
    $('edSpeed').addEventListener('input', (e) => {
      state.editor.speed = Number(e.target.value);
      $('valSpeed').textContent = `${state.editor.speed}x`;
      $('editorVideoPlayer').playbackRate = state.editor.speed;
      renderTimeline();
    });
    $('edImageDuration').addEventListener('input', (e) => {
      state.editor.imageDurationSec = Number(e.target.value);
      $('valImgDur').textContent = `${state.editor.imageDurationSec}s`;
      renderTimeline();
    });

    $('edAutoCutSilence').addEventListener('change', (e) => (state.editor.autoCutSilence = e.target.checked));
    $('edVoiceVolume').addEventListener('input', (e) => {
      state.editor.voiceVolume = Number(e.target.value);
      $('valVoiceVol').textContent = `${state.editor.voiceVolume}x`;
      renderTimeline();
    });
    $('edBgmSelect').addEventListener('change', (e) => {
      state.editor.bgmName = e.target.value;
      renderTimeline();
    });
    $('edBgmVolume').addEventListener('input', (e) => {
      state.editor.bgmVolume = Number(e.target.value);
      $('valBgmVol').textContent = state.editor.bgmVolume.toFixed(2);
    });

    $('btnUploadBgm').addEventListener('click', () => $('bgmFileInput').click());
    $('bgmFileInput').addEventListener('change', async () => {
      const f = $('bgmFileInput').files?.[0];
      if (!f) return;
      try {
        const res = await fetch('/api/upload-bgm', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'X-Filename': encodeURIComponent(f.name) },
          body: f
        });
        const data = await res.json();
        if (!res.ok || !data.ok) throw new Error(data.error || 'Upload BGM thất bại');
        state.editor.bgmName = data.bgm.name;
        await refreshStudioData();
        showToast(`Đã tải nhạc nền: ${data.bgm.name}`);
      } catch (err) {
        showToast(`Lỗi tải BGM: ${err.message}`);
      }
    });

    $('edAutoSubtitles').addEventListener('change', (e) => {
      state.editor.autoSubtitles = e.target.checked;
      updatePreviewEffects();
      renderTimeline();
    });
    $('edSubTheme').addEventListener('change', (e) => (state.editor.subTheme = e.target.value));
    $('edSubPos').addEventListener('change', (e) => {
      state.editor.subtitlePosition = e.target.value;
      updatePreviewEffects();
    });
    $('edHookText').addEventListener('input', (e) => {
      state.editor.hookText = e.target.value;
      updatePreviewEffects();
    });
    $('edWatermarkText').addEventListener('input', (e) => {
      state.editor.watermarkText = e.target.value;
      updatePreviewEffects();
    });
    $('edManualSubtitles').addEventListener('input', (e) => {
      state.editor.manualSubtitlesText = e.target.value;
      updatePreviewEffects();
      renderTimeline();
    });
    $('edTrimStart').addEventListener('input', (e) => {
      state.editor.trimStart = Number(e.target.value || 0);
      renderTimeline();
    });
    $('edTrimEnd').addEventListener('input', (e) => {
      state.editor.trimEnd = Number(e.target.value || 0);
      renderTimeline();
    });

    // Video Transport & Timeline Sync
    const vid = $('editorVideoPlayer');
    vid.addEventListener('loadedmetadata', () => {
      $('stageDurationLabel').textContent = `${formatSec(0)} / ${formatSec(vid.duration)}`;
      renderTimeline();
    });
    vid.addEventListener('timeupdate', () => {
      $('stageDurationLabel').textContent = `${formatSec(vid.currentTime)} / ${formatSec(vid.duration || 0)}`;
      updateLiveSubtitleAtTime(vid.currentTime);
      updatePlayheadPosition(vid.currentTime, vid.duration || 1);
    });
    vid.addEventListener('error', () => {
      if (!vid.getAttribute('src')) return;
      const errCode = vid.error ? vid.error.code : 'unknown';
      showToast(`Không phát được video (Mã ${errCode}). Hãy thử tải lại tệp MP4 H.264 hoặc nhấn Tự Động Edit Video!`);
    });

    $('btnStagePlayPause').addEventListener('click', () => {
      if (vid.style.display === 'none') return;
      if (vid.paused) {
        const p = vid.play();
        if (p && typeof p.catch === 'function') {
          p.catch((err) => showToast(`Không phát được video: ${err.message}`));
        }
      } else {
        vid.pause();
      }
    });
    $('btnStageJumpStart').addEventListener('click', () => {
      if (vid.style.display === 'none') return;
      vid.currentTime = Number(state.editor.trimStart || 0);
    });

    $('timelineZoom').addEventListener('input', (e) => {
      state.editor.zoomPct = Number(e.target.value);
      renderTimeline();
    });

    const handleTimelineSeek = (e) => {
      const lane = $('trackVideoLane');
      if (!lane || vid.style.display === 'none' || !vid.duration) return;
      const rect = lane.getBoundingClientRect();
      const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
      vid.currentTime = ratio * vid.duration;
    };
    ['trackVideoLane', 'trackAudioLane', 'trackSubLane', 'timelineRuler'].forEach((id) => {
      const el = $(id);
      if (el) el.addEventListener('click', handleTimelineSeek);
    });

    // Save Project & Auto Edit CTA
    $('btnSaveProject').addEventListener('click', async () => {
      try {
        await saveCurrentProject('draft');
        showToast('Đã lưu cấu hình dự án vào Dashboard!');
      } catch (err) {
        showToast(`Lỗi lưu dự án: ${err.message}`);
      }
    });
    $('btnAutoEditAI').addEventListener('click', startAutoEditJob);

    // Templates filter
    document.querySelectorAll('#templateFilterBar .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('#templateFilterBar .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        renderTemplates(btn.dataset.cat);
      });
    });

    // Export Actions
    $('btnRefreshOutputs').addEventListener('click', refreshStudioData);
    $('btnCopyCaption').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText($('exportCaptionBox').value || '');
        showToast('Đã sao chép AI Caption!');
      } catch {
        showToast('Không truy cập được clipboard');
      }
    });

    // CapCut-level Editor additions
    if ($('edTransitionStyle')) {
      $('edTransitionStyle').addEventListener('change', (e) => {
        state.editor.transitionStyle = e.target.value;
        renderTimeline();
      });
    }
    if ($('edSecondaryTransition')) {
      $('edSecondaryTransition').addEventListener('change', (e) => {
        state.editor.secondaryTransition = e.target.value;
      });
    }
    if ($('edVideoEffect')) {
      $('edVideoEffect').addEventListener('change', (e) => {
        state.editor.videoEffect = e.target.value;
        updatePreviewEffects();
        renderTimeline();
      });
    }
    if ($('edTitleAnim')) {
      $('edTitleAnim').addEventListener('change', (e) => {
        state.editor.titleAnim = e.target.value;
      });
    }
    if ($('edStickerBadge')) {
      $('edStickerBadge').addEventListener('change', (e) => {
        state.editor.stickerBadge = e.target.value;
        updatePreviewEffects();
      });
    }
    if ($('edMotionStyle')) {
      $('edMotionStyle').addEventListener('change', (e) => (state.editor.motionStyle = e.target.value));
    }
    if ($('edBackdropTheme')) {
      $('edBackdropTheme').addEventListener('change', (e) => (state.editor.backdropTheme = e.target.value));
    }
    if ($('edVignette')) {
      $('edVignette').addEventListener('change', (e) => (state.editor.vignette = e.target.checked));
    }
    if ($('edVoiceoverText')) {
      $('edVoiceoverText').addEventListener('input', (e) => (state.editor.voiceoverText = e.target.value));
    }

    // ==================== AI BRAIN AUTOPILOT EVENTS ====================
    const bDz = $('brainDropzone');
    const bFi = $('brainFileInput');
    if (bDz && bFi) {
      $('btnBrainPickFile').addEventListener('click', (e) => {
        e.stopPropagation();
        bFi.click();
      });
      bDz.addEventListener('click', () => bFi.click());
      bFi.addEventListener('change', () => handleBrainUpload(bFi.files?.[0]));
      bDz.addEventListener('dragover', (e) => {
        e.preventDefault();
        bDz.classList.add('dragover');
      });
      bDz.addEventListener('dragleave', () => bDz.classList.remove('dragover'));
      bDz.addEventListener('drop', (e) => {
        e.preventDefault();
        bDz.classList.remove('dragover');
        if (e.dataTransfer?.files?.[0]) handleBrainUpload(e.dataTransfer.files[0]);
      });
    }

    if ($('brainMediaSelect')) {
      $('brainMediaSelect').addEventListener('change', async (e) => {
        if (!e.target.value) return;
        await selectInputMedia(e.target.value, true);
        if ($('brainAutoExecuteToggle')?.checked) {
          startBrainAutopilot();
        } else {
          measureBrainOnly();
        }
      });
    }

    document.querySelectorAll('#brainMediaModeGroup .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        setBrainMediaMode(btn.dataset.brainMediaMode || 'video', false);
      });
    });

    if ($('btnToggleSafeZone') && $('brainPreviewVideoBox')) {
      $('btnToggleSafeZone').addEventListener('click', () => {
        const active = $('brainPreviewVideoBox').classList.toggle('show-safezone');
        $('btnToggleSafeZone').classList.toggle('active', active);
        showToast(active ? 'Đã bật Lưới Vùng An Toàn TikTok/Reels!' : 'Đã tắt Lưới Vùng An Toàn.');
      });
    }

    document.querySelectorAll('#brainRatioGroup .chip-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        state.brain.ratioMode = btn.dataset.brainRatio;
        document.querySelectorAll('#brainRatioGroup .chip-btn').forEach((b) => b.classList.toggle('active', b === btn));
        $('brainRatioHint').textContent =
          state.brain.ratioMode === 'auto' ? 'Theo khuyến nghị' : `Khóa cứng ${state.brain.ratioMode}`;
      });
    });

    if ($('brainVoiceoverMode')) {
      $('brainVoiceoverMode').addEventListener('change', (e) => {
        state.brain.voiceoverMode = e.target.value;
        syncVoiceoverButtons();
      });
    }

    if ($('btnBrVoiceYes')) {
      $('btnBrVoiceYes').addEventListener('click', () => {
        state.brain.voiceoverMode = 'yes';
        if ($('brainVoiceoverMode')) $('brainVoiceoverMode').value = 'yes';
        syncVoiceoverButtons();
      });
    }
    if ($('btnBrVoiceNo')) {
      $('btnBrVoiceNo').addEventListener('click', () => {
        state.brain.voiceoverMode = 'no';
        if ($('brainVoiceoverMode')) $('brainVoiceoverMode').value = 'no';
        syncVoiceoverButtons();
      });
    }

    if ($('edEnableDirector')) {
      $('edEnableDirector').addEventListener('change', (e) => {
        state.editor.enableDirector = e.target.checked;
      });
    }
    if ($('brainDirectorMode')) {
      $('brainDirectorMode').addEventListener('change', (e) => {
        state.brain.directorMode = e.target.value;
      });
    }
    if ($('btnPickBrollUpload') && $('brollFileInput')) {
      $('btnPickBrollUpload').addEventListener('click', () => $('brollFileInput').click());
      $('brollFileInput').addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        if (!files.length) return;
        const uploadedNames = [];
        showToast(`Đang nạp ${files.length} tệp B-Roll...`);
        for (const f of files) {
          try {
            const res = await fetch('/api/upload', {
              method: 'POST',
              credentials: 'same-origin',
              headers: { 'X-Filename': encodeURIComponent(f.name) },
              body: f
            });
            const data = await res.json();
            if (res.ok && data.ok && data.file?.name) {
              uploadedNames.push(data.file.name);
            }
          } catch (_) {}
        }
        e.target.value = '';
        if (uploadedNames.length) {
          await refreshStudioData();
          const sel = $('brainBrollSelect');
          if (sel) {
            Array.from(sel.options).forEach((opt) => {
              if (uploadedNames.includes(opt.value)) opt.selected = true;
              else if (!opt.value) opt.selected = false;
            });
          }
          showToast(`Đã nạp ${uploadedNames.length} tệp B-Roll minh họa!`);
        }
      });
    }
    if ($('btnBrainCloneStyle')) {
      $('btnBrainCloneStyle').addEventListener('click', async () => {
        const refName = $('brainCloneSelect')?.value;
        if (!refName) {
          showToast('Hãy chọn 1 video mẫu trong danh sách để học style!');
          return;
        }
        const btn = $('btnBrainCloneStyle');
        const statusEl = $('brainCloneStatus');
        const saveTplBtn = $('btnSaveCloneToTemplates');
        btn.disabled = true;
        btn.textContent = '⏳ Đang học...';
        if (saveTplBtn) saveTplBtn.style.display = 'none';
        if (statusEl) {
          statusEl.style.display = 'block';
          statusEl.textContent = `🔍 AI đang giải mã nhịp cắt & phong cách của ${refName}...`;
        }
        try {
          const res = await api('/api/brain/clone-style', {
            method: 'POST',
            body: JSON.stringify({ inputName: refName })
          });
          const style = res.dna || res.style || {};
          state.lastCloneDna = style;
          state.lastCloneRef = refName;
          if (style.directorMode) {
            state.brain.directorMode = style.directorMode;
            if ($('brainDirectorMode')) $('brainDirectorMode').value = style.directorMode;
          }
          if ($('brainEnableLogoCard') && style.logoEndCard !== undefined) {
            $('brainEnableLogoCard').checked = Boolean(style.logoEndCard);
          }
          if (statusEl) {
            statusEl.textContent = `✅ Đã học style [${style.directorMode || 'review_broll'}] • ${style.transitionStyle || 'zoom'} • ${style.effectPreset || 'commercial'}. ${style.summary || style.styleSummary || ''}`;
          }
          if (saveTplBtn) saveTplBtn.style.display = 'block';
          triggerTorusBurst('#a855f7', 1600);
          showToast('Đã sao chép phong cách video mẫu thành công!');
        } catch (err) {
          if (statusEl) statusEl.textContent = `❌ Lỗi học style: ${err.message}`;
          showToast(`Lỗi học style: ${err.message}`);
        } finally {
          btn.disabled = false;
          btn.textContent = '🧬 Học Style';
        }
      });
    }

    if ($('btnSaveCloneToTemplates')) {
      $('btnSaveCloneToTemplates').addEventListener('click', async () => {
        if (!state.lastCloneDna) return;
        const btn = $('btnSaveCloneToTemplates');
        btn.disabled = true;
        btn.textContent = '⏳ Đang lưu vào Kho Mẫu...';
        try {
          const res = await api('/api/templates/from-dna', {
            method: 'POST',
            body: JSON.stringify({ dna: state.lastCloneDna, refName: state.lastCloneRef })
          });
          if (Array.isArray(res.templates)) {
            state.templates = res.templates;
            syncTemplateMetaUI({ totalCount: res.templates.length, lastScanAt: new Date().toISOString() });
            renderTemplates(state.templateFilter || 'all');
            renderHomeSyncedTemplates();
          }
          showToast(`💾 Đã lưu "${res.template?.title || 'Mẫu mới'}" vào Kho Mẫu Video!`);
        } catch (err) {
          showToast(`Lỗi lưu mẫu: ${err.message}`);
        } finally {
          btn.disabled = false;
          btn.textContent = '💾 Lưu Phong Cách Này Thành Mẫu Mới Trong Kho Mẫu';
        }
      });
    }

    if ($('btnScanTemplates')) {
      $('btnScanTemplates').addEventListener('click', async () => {
        if (!state.authenticated) {
          showToast('Hãy đăng nhập Studio để quét & nạp thêm mẫu mới!');
          openAuthModal();
          return;
        }
        const btn = $('btnScanTemplates');
        const note = $('tplScanStatusNote');
        const focusSource = $('tplScanSource')?.value || 'all';
        const topic = $('tplScanTopic')?.value.trim() || '';
        btn.disabled = true;
        btn.textContent = '⏳ Đang quét xu hướng...';
        if (note) {
          note.textContent = '📡 Đang quét CapCut, TikTok Creative Center, Reels, Envato, Motion Array, Mixkit & Canva...';
        }
        try {
          const res = await api('/api/templates/scan', {
            method: 'POST',
            body: JSON.stringify({ count: 6, focusSource, topic })
          });
          if (Array.isArray(res.templates)) {
            state.templates = res.templates;
            syncTemplateMetaUI(res);
            renderHomeSyncedTemplates();
            // Switch filter to 'new' or current so newly scanned cards appear right on top
            state.templateFilter = 'all';
            document.querySelectorAll('#templateFilterBar .chip-btn').forEach((b) => {
              b.classList.toggle('active', b.dataset.cat === 'all');
            });
            renderTemplates('all');
          }
          const added = res.addedCount || 0;
          if (note) {
            note.textContent = `✅ Đã quét xong! Vừa cập nhật +${added} mẫu mới (Tổng cộng ${res.totalCount || state.templates.length} mẫu sẵn sàng dựng).`;
          }
          triggerTorusBurst('#facc15', 1800);
          showToast(`🔥 Đã thêm +${added} mẫu xu hướng mới vào Kho Mẫu!`);
        } catch (err) {
          if (note) note.textContent = `❌ Lỗi quét mẫu: ${err.message}`;
          showToast(`Lỗi quét mẫu: ${err.message}`);
        } finally {
          btn.disabled = false;
          btn.textContent = '🔄 Quét & Thêm Mẫu Mới (+6)';
        }
      });
    }

    if ($('brainBgmSelect')) {
      $('brainBgmSelect').addEventListener('change', (e) => {
        state.brain.bgmDecision = e.target.value;
      });
    }
    if ($('brainTransitionMoodGroup')) {
      $('brainTransitionMoodGroup').querySelectorAll('[data-trans-mood]').forEach((btn) => {
        btn.addEventListener('click', () => {
          state.brain.transitionMood = btn.dataset.transMood || 'auto';
          $('brainTransitionMoodGroup').querySelectorAll('[data-trans-mood]').forEach((b) => {
            b.classList.toggle('active', b === btn);
          });
        });
      });
    }
    if ($('brainTransitionOverride')) {
      $('brainTransitionOverride').addEventListener('change', (e) => {
        state.brain.transitionStyleOverride = e.target.value;
      });
    }

    if ($('btnBrainMeasureOnly')) $('btnBrainMeasureOnly').addEventListener('click', measureBrainOnly);
    if ($('btnBrainExecute')) $('btnBrainExecute').addEventListener('click', startBrainAutopilot);
    if ($('btnAssembleStory')) $('btnAssembleStory').addEventListener('click', assembleStoryClips);
    if ($('btnBrainProceed')) {
      $('btnBrainProceed').addEventListener('click', () => {
        const cortex = $('brainPanelCortex');
        if (cortex) cortex.scrollIntoView({ behavior: 'smooth', block: 'center' });
        triggerTorusBurst('#facc15', 1600);
        startBrainAutopilot();
      });
    }
    if ($('btnBrainSendToEditor')) {
      $('btnBrainSendToEditor').addEventListener('click', () => {
        applyBrainPlanToEditor(state.brain.lastPlan, state.brain.lastResult?.appliedRatio);
        navigateTo('editor', true);
      });
    }
    if ($('btnBrainOpenResultsTab')) {
      $('btnBrainOpenResultsTab').addEventListener('click', () => navigateTo('results', true));
    }
    if ($('btnNoticeGoResults')) {
      $('btnNoticeGoResults').addEventListener('click', () => navigateTo('results', true));
    }
    for (const dlId of ['btnBrainDownload', 'btnEditorQuickDownload', 'btnDownloadFinal']) {
      const el = $(dlId);
      if (el) {
        el.addEventListener('click', (e) => {
          const rawHref = el.getAttribute('href') || '';
          if (!rawHref || rawHref === '#' || rawHref.startsWith('javascript:')) {
            if (dlId === 'btnBrainDownload' && state.brain.lastResult?.outputUrl) {
              el.href = `${state.brain.lastResult.outputUrl}?download=1`;
              el.setAttribute('download', state.brain.lastResult.outputName || 'video.mp4');
              return;
            }
            if ((dlId === 'btnEditorQuickDownload' || dlId === 'btnDownloadFinal') && state.latestResult?.outputUrl) {
              el.href = `${state.latestResult.outputUrl}?download=1`;
              el.setAttribute('download', state.latestResult.outputName || 'video.mp4');
              return;
            }
            e.preventDefault();
            showToast('⏳ Video đang xử lý hoặc chưa sẵn sàng để tải MP4.');
          }
        });
      }
    }
    initBrainBoardDragAndDrop();
    initNeuralTorusRenderer();
  }

  // ==================== DRAGGABLE 4-PANEL AI BRAIN BOARD ====================
  const BRAIN_LAYOUT_KEY = 'nc_brain_layout_v2';
  const DEFAULT_BRAIN_ORDER = ['ingest', 'cortex', 'controls', 'preview'];
  let brainAbsorbTimer = null;

  function launchVideoPacketToBrain(label = 'Video') {
    const sourceEl = $('brainInputPreview')?.classList.contains('active')
      ? $('brainInputPreview')
      : $('brainDropzone') || $('brainPanelIngest');
    const brainOrb = $('brainOrb');
    if (!sourceEl || !brainOrb) return;

    const fromRect = sourceEl.getBoundingClientRect();
    const toRect = brainOrb.getBoundingClientRect();
    if (!fromRect.width || !toRect.width) return;

    const startX = fromRect.left + fromRect.width / 2;
    const startY = fromRect.top + fromRect.height / 2;
    const endX = toRect.left + toRect.width / 2;
    const endY = toRect.top + toRect.height / 2;

    const packet = document.createElement('div');
    packet.className = 'flying-video-orb';
    const shortName = String(label || 'Video').slice(0, 18);
    packet.innerHTML = `<span>🎬</span><span>${escapeHtml(shortName)}</span>`;
    packet.style.left = `${startX}px`;
    packet.style.top = `${startY}px`;
    document.body.appendChild(packet);

    const anim = packet.animate(
      [
        { transform: 'translate(-50%, -50%) scale(0.85)', opacity: 0.95 },
        {
          transform: `translate(${(endX - startX) * 0.5 - packet.offsetWidth / 2}px, ${(endY - startY) * 0.5 - 56}px) scale(1.08)`,
          opacity: 1,
          offset: 0.45
        },
        {
          transform: `translate(${endX - startX - packet.offsetWidth / 2}px, ${endY - startY - packet.offsetHeight / 2}px) scale(0.28)`,
          opacity: 0
        }
      ],
      {
        duration: 780,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'forwards'
      }
    );

    anim.onfinish = () => {
      packet.remove();
      triggerTorusBurst('#00e5ff', 1300);
      brainOrb.classList.remove('absorbing');
      void brainOrb.offsetWidth;
      brainOrb.classList.add('absorbing');
      if (brainAbsorbTimer) clearTimeout(brainAbsorbTimer);
      brainAbsorbTimer = setTimeout(() => {
        brainOrb.classList.remove('absorbing');
      }, 950);
    };
  }

  function getBoardMode(board) {
    if (!board) return 'free';
    if (board.classList.contains('layout-free')) return 'free';
    if (board.classList.contains('layout-row')) return 'row';
    if (board.classList.contains('layout-col')) return 'col';
    return 'grid';
  }

  function syncBoardModeButtons(mode) {
    document.querySelectorAll('#brainLayoutBar [data-board-mode]').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.boardMode === mode);
    });
  }

  function getDefaultFreeCoords() {
    const vp = $('brainInfiniteViewport');
    const vw = vp?.clientWidth || window.innerWidth || 390;
    const isMobile = window.innerWidth < 860;
    if (isMobile) {
      const cardW = Math.min(368, Math.max(296, vw - 22));
      return {
        ingest: { x: 8, y: 10, w: cardW, h: 495, z: 2 },
        cortex: { x: 8, y: 523, w: cardW, h: 690, z: 3 },
        controls: { x: 8, y: 1231, w: cardW, h: 760, z: 2 },
        preview: { x: 8, y: 2009, w: cardW, h: 480, z: 2 }
      };
    }
    const bw = Math.min(1620, Math.max(960, vw - 16));
    const gap = 18;
    const leftColW = Math.round((bw - gap) * 0.43);
    const rightColW = Math.round((bw - gap) * 0.56);
    return {
      ingest: { x: 16, y: 12, w: leftColW, h: 495, z: 2 },
      cortex: { x: leftColW + gap + 16, y: 12, w: rightColW, h: 720, z: 3 },
      controls: { x: 16, y: 525, w: leftColW, h: 760, z: 2 },
      preview: { x: leftColW + gap + 16, y: 750, w: rightColW, h: 480, z: 2 }
    };
  }

  function applyBrainZoom(nextZoom, persist = true) {
    const board = $('brainWorkspaceBoard');
    const stage = $('brainZoomStage');
    const isFree = Boolean(board && board.classList.contains('layout-free'));
    if (!isFree) {
      state.brain.zoom = 1.0;
      if (board) board.style.transform = '';
      if (stage) {
        stage.style.width = '';
        stage.style.height = '';
      }
      if ($('btnBrainZoomReset')) $('btnBrainZoomReset').textContent = '100%';
      return;
    }
    const z = Math.min(1.65, Math.max(0.28, Number(nextZoom) || 1.0));
    state.brain.zoom = +z.toFixed(2);
    if (board) {
      board.style.transform = `scale(${state.brain.zoom})`;
    }
    if (stage && board) {
      const baseW = Math.max(parseFloat(board.style.width) || board.offsetWidth || 3600, 1200);
      const baseH = Math.max(parseFloat(board.style.height) || board.offsetHeight || 3000, 1200);
      stage.style.width = `${Math.round(baseW * state.brain.zoom)}px`;
      stage.style.height = `${Math.round(baseH * state.brain.zoom)}px`;
    }
    if ($('btnBrainZoomReset')) {
      $('btnBrainZoomReset').textContent = `${Math.round(state.brain.zoom * 100)}%`;
    }
    if (persist) saveBrainBoardLayout();
  }

  function refreshFreeBoardBounds(board) {
    const stage = $('brainZoomStage');
    const vp = $('brainInfiniteViewport');
    if (!board || !board.classList.contains('layout-free')) {
      if (vp) vp.classList.remove('mode-free');
      if (board) {
        board.style.width = '';
        board.style.height = '';
        board.style.minHeight = '';
        board.style.minWidth = '';
        board.style.transform = '';
      }
      if (stage) {
        stage.style.width = '';
        stage.style.height = '';
      }
      return;
    }
    if (vp) vp.classList.add('mode-free');
    let maxRight = Math.max(3600, (vp?.clientWidth || window.innerWidth) + 800);
    let maxBottom = 3000;
    board.querySelectorAll('.brain-module').forEach((card) => {
      const left = parseFloat(card.style.left) || 0;
      const top = parseFloat(card.style.top) || 0;
      const w = parseFloat(card.style.width) || card.offsetWidth || 360;
      const h = parseFloat(card.style.height) || card.offsetHeight || 420;
      if (left + w + 900 > maxRight) maxRight = Math.ceil(left + w + 900);
      if (top + h + 900 > maxBottom) maxBottom = Math.ceil(top + h + 900);
    });
    board.style.width = `${maxRight}px`;
    board.style.height = `${maxBottom}px`;
    if (stage) {
      const z = state.brain.zoom || 1.0;
      stage.style.width = `${Math.round(maxRight * z)}px`;
      stage.style.height = `${Math.round(maxBottom * z)}px`;
    }
  }

  function readFreeCoords(board) {
    const coords = {};
    board.querySelectorAll('.brain-module').forEach((card) => {
      const k = card.dataset.brainPanel;
      coords[k] = {
        x: Math.round(parseFloat(card.style.left) || 0),
        y: Math.round(parseFloat(card.style.top) || 0),
        w: Math.round(parseFloat(card.style.width) || card.offsetWidth || 340),
        h: Math.round(parseFloat(card.style.height) || card.offsetHeight || 420),
        z: Number(card.style.zIndex) || 2
      };
    });
    return coords;
  }

  function clearPanelFreeStyles(board) {
    const vp = $('brainInfiniteViewport');
    if (vp) vp.classList.remove('mode-free');
    board.style.width = '';
    board.style.height = '';
    board.style.minHeight = '';
    board.style.minWidth = '';
    board.style.transform = '';
    const stage = $('brainZoomStage');
    if (stage) {
      stage.style.width = '';
      stage.style.height = '';
    }
    board.querySelectorAll('.brain-module').forEach((card) => {
      card.style.left = '';
      card.style.top = '';
      card.style.width = '';
      card.style.height = '';
      card.style.zIndex = '';
    });
  }

  function saveBrainBoardLayout() {
    const board = $('brainWorkspaceBoard');
    if (!board) return;
    const panels = Array.from(board.querySelectorAll('.brain-module'));
    const order = panels.map((p) => p.dataset.brainPanel);
    const wide = panels.filter((p) => p.classList.contains('is-wide')).map((p) => p.dataset.brainPanel);
    const mode = getBoardMode(board);
    const prevRaw = localStorage.getItem('nc_brain_layout_v6');
    let prevFree = null;
    try { prevFree = prevRaw ? JSON.parse(prevRaw).free : null; } catch (_) {}
    const free = mode === 'free' ? readFreeCoords(board) : prevFree;
    localStorage.setItem('nc_brain_layout_v6', JSON.stringify({ order, wide, mode, zoom: state.brain.zoom || 1.0, free }));
  }

  function applyBrainBoardLayout(saved) {
    const board = $('brainWorkspaceBoard');
    const vp = $('brainInfiniteViewport');
    if (!board) return;
    const mode = ['free', 'grid', 'row', 'col'].includes(saved?.mode) ? saved.mode : 'free';
    board.classList.remove('layout-free', 'layout-row', 'layout-col');
    if (mode !== 'grid') board.classList.add(`layout-${mode}`);
    if (vp) vp.classList.toggle('mode-free', mode === 'free');
    syncBoardModeButtons(mode);

    const savedOrder = Array.isArray(saved?.order) ? saved.order : [];
    const seen = new Set();
    const order = [];
    savedOrder.forEach((k) => {
      if (DEFAULT_BRAIN_ORDER.includes(k) && !seen.has(k)) {
        seen.add(k);
        order.push(k);
      }
    });
    DEFAULT_BRAIN_ORDER.forEach((k) => {
      if (!seen.has(k)) order.push(k);
    });

    const wideSet = new Set(Array.isArray(saved?.wide) ? saved.wide : []);
    order.forEach((key) => {
      const panel = board.querySelector(`[data-brain-panel="${key}"]`);
      if (panel) {
        panel.classList.toggle('is-wide', wideSet.has(key));
        board.appendChild(panel);
      }
    });

    if (mode === 'free') {
      const defaults = getDefaultFreeCoords();
      const coords = saved?.free || defaults;
      const isMobile = window.innerWidth < 860;
      board.querySelectorAll('.brain-module').forEach((card) => {
        const k = card.dataset.brainPanel;
        const c = coords[k] || defaults[k];
        if (!c) return;
        const cardW = isMobile
          ? Math.max(280, Number(c.w) || defaults[k]?.w || 340)
          : Math.max(300, Number(c.w) || defaults[k]?.w || 460);
        card.style.left = `${Math.max(0, Number(c.x) || 0)}px`;
        card.style.top = `${Math.max(0, Number(c.y) || 0)}px`;
        card.style.width = `${cardW}px`;
        card.style.height = `${Math.max(220, Number(c.h) || defaults[k]?.h || 440)}px`;
        card.style.zIndex = String(Number(c.z) || 2);
      });
      refreshFreeBoardBounds(board);
      const safeZoom = (saved?.zoom >= 0.28 && saved?.zoom <= 1.65) ? saved.zoom : 1.0;
      applyBrainZoom(safeZoom, false);
    } else {
      clearPanelFreeStyles(board);
      applyBrainZoom(1.0, false);
    }
  }

  function initBrainBoardDragAndDrop() {
    const board = $('brainWorkspaceBoard');
    if (!board) return;

    // Ensure every module has a crisp bottom-right resize handle
    board.querySelectorAll('.brain-module').forEach((card) => {
      const key = card.dataset.brainPanel;
      if (!card.querySelector('.panel-resize-grip')) {
        const grip = document.createElement('div');
        grip.className = 'panel-resize-grip';
        grip.dataset.resizePanel = key;
        grip.title = 'Kéo góc này để phóng to / thu nhỏ khung';
        card.appendChild(grip);
      }
      card.addEventListener('pointerdown', () => {
        if (!board.classList.contains('layout-free')) return;
        let maxZ = 2;
        board.querySelectorAll('.brain-module').forEach((m) => {
          maxZ = Math.max(maxZ, Number(m.style.zIndex) || 2);
        });
        card.style.zIndex = String(Math.min(35, maxZ + 1));
      });
    });

    try {
      const raw = localStorage.getItem('nc_brain_layout_v6');
      if (raw) {
        applyBrainBoardLayout(JSON.parse(raw));
      } else {
        applyBrainBoardLayout({ order: DEFAULT_BRAIN_ORDER, wide: [], mode: 'free', zoom: 1.0, free: getDefaultFreeCoords() });
      }
    } catch (_) {
      applyBrainBoardLayout({ order: DEFAULT_BRAIN_ORDER, wide: [], mode: 'free', zoom: 1.0, free: getDefaultFreeCoords() });
    }

    // Freeform corner resize handler (Desktop + Mobile)
    board.querySelectorAll('.panel-resize-grip').forEach((grip) => {
      grip.addEventListener('pointerdown', (e) => {
        if (!board.classList.contains('layout-free')) return;
        e.preventDefault();
        e.stopPropagation();
        const card = board.querySelector(`[data-brain-panel="${grip.dataset.resizePanel}"]`);
        if (!card) return;
        const startX = e.clientX;
        const startY = e.clientY;
        const startW = card.offsetWidth;
        const startH = card.offsetHeight;

        const onMove = (ev) => {
          const z = state.brain.zoom || 1;
          const nw = Math.max(280, Math.min(3200, Math.round(startW + (ev.clientX - startX) / z)));
          const nh = Math.max(200, Math.min(3200, Math.round(startH + (ev.clientY - startY) / z)));
          card.style.width = `${nw}px`;
          card.style.height = `${nh}px`;
          refreshFreeBoardBounds(board);
        };
        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          saveBrainBoardLayout();
        };
        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
    });

    board.querySelectorAll('[data-drag-panel]').forEach((handle) => {
      handle.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target.closest('button, input, select, textarea, a, .panel-order-tools')) return;

        const panelKey = handle.dataset.dragPanel;
        const sourceCard = board.querySelector(`[data-brain-panel="${panelKey}"]`);
        if (!sourceCard) return;

        e.preventDefault();

        // Freeform X/Y absolute dragging anywhere on infinite workspace (Desktop + Mobile)
        if (board.classList.contains('layout-free')) {
          let maxZ = 2;
          board.querySelectorAll('.brain-module').forEach((m) => {
            maxZ = Math.max(maxZ, Number(m.style.zIndex) || 2);
          });
          sourceCard.style.zIndex = String(Math.min(35, maxZ + 1));

          const startX = e.clientX;
          const startY = e.clientY;
          const origLeft = parseFloat(sourceCard.style.left) || 0;
          const origTop = parseFloat(sourceCard.style.top) || 0;
          let moved = false;

          const onFreeMove = (ev) => {
            const z = state.brain.zoom || 1;
            const dx = (ev.clientX - startX) / z;
            const dy = (ev.clientY - startY) / z;
            if (!moved && Math.hypot(dx * z, dy * z) < 4) return;
            moved = true;
            sourceCard.classList.add('is-dragging');
            const nl = Math.max(0, Math.round(origLeft + dx));
            const nt = Math.max(0, Math.round(origTop + dy));
            sourceCard.style.left = `${nl}px`;
            sourceCard.style.top = `${nt}px`;
            refreshFreeBoardBounds(board);
          };

          const onFreeUp = () => {
            window.removeEventListener('pointermove', onFreeMove);
            window.removeEventListener('pointerup', onFreeUp);
            window.removeEventListener('pointercancel', onFreeUp);
            sourceCard.classList.remove('is-dragging');
            if (moved) {
              saveBrainBoardLayout();
              showToast('Đã đặt & lưu vị trí tự do!');
            }
          };

          window.addEventListener('pointermove', onFreeMove);
          window.addEventListener('pointerup', onFreeUp);
          window.addEventListener('pointercancel', onFreeUp);
          return;
        }

        // Grid / Row / Col swap dragging
        const rect = sourceCard.getBoundingClientRect();
        const offsetX = e.clientX - rect.left;
        const offsetY = e.clientY - rect.top;
        const startX = e.clientX;
        const startY = e.clientY;
        let draggingStarted = false;
        let ghost = null;
        let hoverTarget = null;

        const clearHover = () => {
          board.querySelectorAll('.brain-module').forEach((el) => el.classList.remove('drag-over-target'));
          hoverTarget = null;
        };

        const onPointerMove = (ev) => {
          const dist = Math.hypot(ev.clientX - startX, ev.clientY - startY);
          if (!draggingStarted && dist < 5) return;

          if (!draggingStarted) {
            draggingStarted = true;
            sourceCard.classList.add('is-dragging');
            ghost = sourceCard.cloneNode(true);
            ghost.removeAttribute('id');
            ghost.querySelectorAll('[id]').forEach((el) => el.removeAttribute('id'));
            ghost.classList.remove('is-dragging', 'drag-over-target');
            ghost.classList.add('brain-drag-ghost');
            ghost.style.position = 'fixed';
            ghost.style.width = `${rect.width}px`;
            ghost.style.height = `${Math.min(rect.height, 420)}px`;
            ghost.style.margin = '0';
            ghost.style.pointerEvents = 'none';
            ghost.style.zIndex = '9999';
            document.body.appendChild(ghost);
          }

          if (ghost) {
            ghost.style.left = `${ev.clientX - offsetX}px`;
            ghost.style.top = `${ev.clientY - offsetY}px`;
          }

          const under = document.elementsFromPoint(ev.clientX, ev.clientY);
          const candidate = under.find(
            (el) => el.classList?.contains('brain-module') && el !== sourceCard && board.contains(el)
          );

          if (candidate !== hoverTarget) {
            clearHover();
            if (candidate) {
              hoverTarget = candidate;
              hoverTarget.classList.add('drag-over-target');
            }
          }
        };

        const onPointerUp = () => {
          window.removeEventListener('pointermove', onPointerMove);
          window.removeEventListener('pointerup', onPointerUp);
          window.removeEventListener('pointercancel', onPointerUp);

          sourceCard.classList.remove('is-dragging');
          if (ghost) {
            ghost.remove();
            ghost = null;
          }

          if (draggingStarted && hoverTarget && hoverTarget !== sourceCard) {
            const sourceNext = sourceCard.nextElementSibling === hoverTarget ? sourceCard : sourceCard.nextElementSibling;
            board.insertBefore(sourceCard, hoverTarget);
            board.insertBefore(hoverTarget, sourceNext);
            saveBrainBoardLayout();
            showToast('Đã di chuyển & lưu vị trí khối Bộ Não AI!');
          }
          clearHover();
        };

        window.addEventListener('pointermove', onPointerMove);
        window.addEventListener('pointerup', onPointerUp);
        window.addEventListener('pointercancel', onPointerUp);
      });
    });

    document.querySelectorAll('#brainLayoutBar [data-board-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const mode = btn.dataset.boardMode || 'free';
        const raw = localStorage.getItem('nc_brain_layout_v6');
        let saved = {};
        try { if (raw) saved = JSON.parse(raw); } catch (_) {}
        applyBrainBoardLayout({ ...saved, mode });
        saveBrainBoardLayout();
        const labelMap = { free: 'Tự do X/Y vô tận (kéo & zoom mọi nơi)', grid: 'Lưới 2×2', row: 'Thẳng tắp 1 Hàng', col: 'Thẳng tắp 1 Cột' };
        showToast(`Bố cục: ${labelMap[mode] || mode}`);
      });
    });

    board.querySelectorAll('[data-toggle-wide]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const card = board.querySelector(`[data-brain-panel="${btn.dataset.toggleWide}"]`);
        if (!card) return;
        if (board.classList.contains('layout-free')) {
          const vp = $('brainInfiniteViewport');
          const bw = Math.min(1620, Math.max(320, (vp?.clientWidth || window.innerWidth - 28) - 12));
          const isMobile = window.innerWidth < 860;
          if (isMobile) {
            const isFull = card.offsetWidth >= bw - 20;
            card.style.left = '8px';
            card.style.width = isFull ? `${Math.max(280, Math.round(bw * 0.85))}px` : `${bw}px`;
          } else {
            const half = Math.floor((bw - 18) / 2);
            const isFull = card.offsetWidth >= bw - 48;
            card.style.left = isFull ? (btn.dataset.toggleWide === 'cortex' || btn.dataset.toggleWide === 'preview' ? `${half + 18}px` : '16px') : '16px';
            card.style.width = isFull ? `${half}px` : `${bw - 4}px`;
          }
          refreshFreeBoardBounds(board);
        } else {
          card.classList.toggle('is-wide');
        }
        saveBrainBoardLayout();
      });
    });

    if ($('btnBrainResetLayout')) {
      $('btnBrainResetLayout').addEventListener('click', () => {
        localStorage.removeItem('nc_brain_layout_v6');
        board.style.width = '';
        board.style.height = '';
        state.brain.zoom = 1.0;
        applyBrainBoardLayout({ order: DEFAULT_BRAIN_ORDER, wide: [], mode: 'free', zoom: 1.0, free: getDefaultFreeCoords() });
        if ($('brainInfiniteViewport')) {
          $('brainInfiniteViewport').scrollTo({ left: 0, top: 0, behavior: 'smooth' });
        }
        showToast('Đã đặt lại không gian tự do vô hạn & Zoom 100%!');
      });
    }

    if ($('btnBrainZoomOut')) {
      $('btnBrainZoomOut').addEventListener('click', () => applyBrainZoom((state.brain.zoom || 1) - 0.12, true));
    }
    if ($('btnBrainZoomIn')) {
      $('btnBrainZoomIn').addEventListener('click', () => applyBrainZoom((state.brain.zoom || 1) + 0.12, true));
    }
    if ($('btnBrainZoomReset')) {
      $('btnBrainZoomReset').addEventListener('click', () => applyBrainZoom(1.0, true));
    }
    if ($('btnBrainZoomFit')) {
      $('btnBrainZoomFit').addEventListener('click', () => {
        const vp = $('brainInfiniteViewport');
        if (!vp) return;
        let minL = Infinity;
        let minT = Infinity;
        let maxR = 400;
        let maxB = 400;
        board.querySelectorAll('.brain-module').forEach((card) => {
          const l = parseFloat(card.style.left) || 0;
          const t = parseFloat(card.style.top) || 0;
          const w = card.offsetWidth || parseFloat(card.style.width) || 340;
          const h = card.offsetHeight || parseFloat(card.style.height) || 440;
          if (l < minL) minL = l;
          if (t < minT) minT = t;
          if (l + w + 24 > maxR) maxR = l + w + 24;
          if (t + h + 24 > maxB) maxB = t + h + 24;
        });
        if (!Number.isFinite(minL)) minL = 0;
        if (!Number.isFinite(minT)) minT = 0;
        const spanW = Math.max(320, maxR - minL);
        const spanH = Math.max(400, maxB - minT);
        const fitZoom = Math.min(1.0, Math.max(0.28, Math.min((vp.clientWidth - 16) / spanW, (vp.clientHeight - 16) / spanH)));
        applyBrainZoom(fitZoom, true);
        vp.scrollTo({ left: Math.max(0, Math.round(minL * fitZoom) - 8), top: Math.max(0, Math.round(minT * fitZoom) - 8), behavior: 'smooth' });
      });
    }

    const vp = $('brainInfiniteViewport');
    if (vp) {
      vp.addEventListener(
        'wheel',
        (e) => {
          if (!(e.ctrlKey || e.metaKey)) return;
          e.preventDefault();
          const step = Math.max(-0.05, Math.min(0.05, -e.deltaY * 0.0024));
          if (Math.abs(step) > 0.001) applyBrainZoom((state.brain.zoom || 1) + step, false);
        },
        { passive: false }
      );

      // Mouse drag on empty infinite background pans the viewport smoothly
      vp.addEventListener('pointerdown', (e) => {
        if (!vp.classList.contains('mode-free') || e.pointerType !== 'mouse' || e.button !== 0) return;
        if (e.target.closest('.brain-module')) return;
        e.preventDefault();
        vp.classList.add('is-panning');
        const startX = e.clientX;
        const startY = e.clientY;
        const startSL = vp.scrollLeft;
        const startST = vp.scrollTop;
        const onPanMove = (ev) => {
          vp.scrollLeft = startSL - (ev.clientX - startX);
          vp.scrollTop = startST - (ev.clientY - startY);
        };
        const onPanUp = () => {
          vp.classList.remove('is-panning');
          window.removeEventListener('pointermove', onPanMove);
          window.removeEventListener('pointerup', onPanUp);
          window.removeEventListener('pointercancel', onPanUp);
        };
        window.addEventListener('pointermove', onPanMove);
        window.addEventListener('pointerup', onPanUp);
        window.addEventListener('pointercancel', onPanUp);
      });

      // 2-finger pinch zoom inside AI Brain viewport on mobile
      let pinchStartDist = 0;
      let pinchStartZoom = 1;
      vp.addEventListener(
        'touchstart',
        (e) => {
          if (!vp.classList.contains('mode-free') || e.touches.length !== 2) return;
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          pinchStartDist = Math.hypot(dx, dy);
          pinchStartZoom = state.brain.zoom || 1;
        },
        { passive: true }
      );
      vp.addEventListener(
        'touchmove',
        (e) => {
          if (!vp.classList.contains('mode-free') || e.touches.length !== 2 || !pinchStartDist) return;
          e.preventDefault();
          const dx = e.touches[0].clientX - e.touches[1].clientX;
          const dy = e.touches[0].clientY - e.touches[1].clientY;
          const dist = Math.hypot(dx, dy);
          if (dist > 10) {
            applyBrainZoom(pinchStartZoom * (dist / pinchStartDist), false);
          }
        },
        { passive: false }
      );
      vp.addEventListener(
        'touchend',
        (e) => {
          if (pinchStartDist && e.touches.length < 2) {
            pinchStartDist = 0;
            saveBrainBoardLayout();
          }
        },
        { passive: true }
      );
    }
  }

  // ==================== 3D NEURAL TORUS & OPTICAL FIBER ENGINE ====================
  const TORUS_CTX = { phase: '', thinking: false, burstUntil: 0, burstColor: '#00e5ff' };

  function triggerTorusBurst(color = '#00e5ff', durationMs = 1300) {
    TORUS_CTX.burstColor = color;
    TORUS_CTX.burstUntil = performance.now() + durationMs;
  }

  function renderHomeSyncedTemplates() {
    const wrap = $('heroSyncedTemplates');
    if (!wrap) return;
    const all = getActiveTemplates();
    const picked = all.slice(0, 3);
    wrap.innerHTML = picked
      .map(
        (t) => `
      <button type="button" class="hero-sync-card" data-hero-tpl="${escapeHtml(t.id)}" title="Bấm để dùng ngay mẫu ${escapeHtml(t.title)}">
        ${t.previewImg ? `<img src="${escapeHtml(t.previewImg)}" alt="${escapeHtml(t.title)}" loading="lazy" />` : ''}
        <div class="sync-scrim"></div>
        <span>${escapeHtml(t.sourcePlatform || t.hotBadge || t.ratio)} • ${escapeHtml(t.transitionStyle)}</span>
        <strong>${escapeHtml(t.title)}</strong>
      </button>`
      )
      .join('');

    wrap.querySelectorAll('[data-hero-tpl]').forEach((card) => {
      card.addEventListener('click', () => {
        const tpl = getActiveTemplates().find((x) => x.id === card.dataset.heroTpl);
        if (!tpl) return;
        applyTemplatePreset(tpl);
        state.brain.ratioMode = tpl.ratio || 'auto';
        document.querySelectorAll('#brainRatioGroup .chip-btn').forEach((b) => {
          b.classList.toggle('active', b.dataset.brainRatio === state.brain.ratioMode);
        });
        showToast(`✨ Đã nạp mẫu "${tpl.title}" từ Bộ Não → Kho Mẫu! Thả video để dựng ngay.`);
        navigateTo('brain', true);
      });
    });
  }

  function initHeroBrainRenderer() {
    const canvas = $('heroBrainCanvas');
    if (!canvas || canvas.dataset.init === '1') return;
    canvas.dataset.init = '1';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const TREND_INPUTS = [
      { label: 'CAPCUT TRENDS', color: '#38bdf8' },
      { label: 'TIKTOK CREATIVE', color: '#facc15' },
      { label: 'ENVATO / MOTION', color: '#a855f7' },
      { label: 'MIXKIT / CANVA', color: '#34d399' },
      { label: 'IG REELS VIRAL', color: '#fb923c' }
    ];

    const SYNC_OUTPUTS = [
      { label: 'KHO MẪU LIVE', color: '#facc15', val: () => `${getActiveTemplates().length} MẪU` },
      { label: 'B-ROLL AI', color: '#00e5ff', val: () => 'KHỚP 100%' },
      { label: 'NHẠC DUCKING', color: '#34d399', val: () => 'AUTO SYNC' },
      { label: 'CAPCUT FX', color: '#a855f7', val: () => 'READY' }
    ];

    let angle = 0;
    let prevTs = performance.now();
    let lastW = 0;
    let lastH = 0;
    let lastBannerIdx = -1;

    function project(x, y, z, cx, cy, fov) {
      const s = fov / Math.max(90, fov + z);
      return { x: cx + x * s, y: cy + y * s, scale: s, z };
    }

    function evalBez(p0, p1, p2, p3, t) {
      const m = 1 - t;
      return {
        x: m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
        y: m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y
      };
    }

    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden || state.view !== 'home') {
        prevTs = now;
        return;
      }
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 50 || rect.height < 50) {
        prevTs = now;
        return;
      }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round(rect.width * dpr);
      const ch = Math.round(rect.height * dpr);
      if (cw !== lastW || ch !== lastH) {
        canvas.width = cw;
        canvas.height = ch;
        lastW = cw;
        lastH = ch;
      }

      const dt = Math.min(0.06, Math.max(0.005, (now - prevTs) / 1000));
      prevTs = now;
      angle += dt * 1.45;

      // Cycle live trend update banner every 3.2s
      const activeList = getActiveTemplates();
      const idx = Math.floor(now / 3200) % Math.max(1, activeList.length);
      if (idx !== lastBannerIdx) {
        lastBannerIdx = idx;
        const t = activeList[idx];
        const pill = $('heroBrainSyncPill');
        if (pill && t) {
          pill.textContent = `🔄 [${t.sourcePlatform || 'AI Sync'}] Đã cập nhật vào Kho Mẫu: ${t.title} (${t.transitionStyle} • ${t.effectPreset})`;
        }
      }

      ctx.save();
      ctx.scale(dpr, dpr);
      const W = rect.width;
      const H = rect.height;
      ctx.clearRect(0, 0, W, H);

      const cx = W * 0.49;
      const cy = H * 0.47;
      const R = Math.min(W * 0.195, H * 0.31);
      const r = R * 0.48;
      const fov = 340;
      const rotY = angle * 0.85;
      const rotX = 0.46 + Math.sin(angle * 0.55) * 0.14;
      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX), sinX = Math.sin(rotX);

      const xform = (u, v) => {
        const px = (R + r * Math.cos(v)) * Math.cos(u);
        const py = (R + r * Math.cos(v)) * Math.sin(u);
        const pz = r * Math.sin(v);
        const x1 = px * cosY - pz * sinY;
        const z1 = px * sinY + pz * cosY;
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;
        return project(x1, y2, z2, cx, cy, fov);
      };

      // Left Trend Feeds -> Spinning Torus
      const leftX = 10;
      const boxW = W < 440 ? 78 : 104;
      const topPad = 32;
      const rowH = (H - 76) / TREND_INPUTS.length;
      const inTarget = { x: cx - R * 0.35, y: cy };

      TREND_INPUTS.forEach((f, i) => {
        const ry = topPad + i * rowH + rowH * 0.5;
        const p0 = { x: leftX + boxW, y: ry };
        const p1 = { x: leftX + boxW + (inTarget.x - (leftX + boxW)) * 0.45, y: ry };
        const p2 = { x: inTarget.x - 24, y: cy + (ry - cy) * 0.32 };

        ctx.strokeStyle = 'rgba(56, 189, 248, 0.30)';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, inTarget.x, inTarget.y);
        ctx.stroke();

        const dot = evalBez(p0, p1, p2, inTarget, (now * 0.0009 + i * 0.19) % 1);
        ctx.fillStyle = f.color;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, 2.7, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(6, 14, 34, 0.88)';
        ctx.strokeStyle = f.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(leftX, ry - 9, boxW, 18, 4) : ctx.rect(leftX, ry - 9, boxW, 18);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#e2e8f0';
        ctx.font = `700 ${W < 440 ? 7.5 : 8.5}px ui-monospace, Menlo, monospace`;
        ctx.textBaseline = 'middle';
        ctx.fillText(f.label, leftX + 6, ry + 0.5);
      });

      // Right Output Cables -> Kho Mau Sync Nodes
      const outW = W < 440 ? 78 : 98;
      const rightX = W - outW - 10;
      const outRowH = (H - 82) / SYNC_OUTPUTS.length;
      const outOrigin = { x: cx + R * 0.35, y: cy };

      SYNC_OUTPUTS.forEach((o, i) => {
        const ry = topPad + 4 + i * outRowH + outRowH * 0.5;
        const p0 = outOrigin;
        const p1 = { x: outOrigin.x + 28, y: cy + (ry - cy) * 0.34 };
        const p2 = { x: rightX - 28, y: ry };
        const p3 = { x: rightX, y: ry };

        ctx.strokeStyle = o.color;
        ctx.globalAlpha = 0.52;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, p3.x, p3.y);
        ctx.stroke();
        ctx.globalAlpha = 1;

        const pkt = evalBez(p0, p1, p2, p3, (now * 0.0011 + i * 0.24) % 1);
        ctx.fillStyle = o.color;
        ctx.beginPath();
        ctx.arc(pkt.x, pkt.y, 2.8, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(6, 14, 34, 0.9)';
        ctx.strokeStyle = o.color;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.roundRect ? ctx.roundRect(rightX, ry - 11, outW, 22, 4) : ctx.rect(rightX, ry - 11, outW, 22);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 7.5px ui-monospace, Menlo, monospace';
        ctx.fillText(o.label, rightX + 6, ry - 4);
        ctx.fillStyle = o.color;
        ctx.font = '800 8.5px ui-monospace, Menlo, monospace';
        ctx.fillText(o.val(), rightX + 6, ry + 5.5);
      });

      // Glowing Big 3D Neural Torus Wireframe
      const glow = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, R * 1.55);
      glow.addColorStop(0, 'rgba(0, 229, 255, 0.24)');
      glow.addColorStop(0.55, 'rgba(168, 85, 247, 0.14)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.55, 0, Math.PI * 2);
      ctx.fill();

      for (let i = 0; i < 24; i++) {
        const u = (i / 24) * Math.PI * 2;
        ctx.beginPath();
        for (let j = 0; j <= 16; j++) {
          const p = xform(u, (j / 16) * Math.PI * 2);
          if (j === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(0, 229, 255, 0.58)' : 'rgba(56, 189, 248, 0.28)';
        ctx.lineWidth = 1.05;
        ctx.stroke();
      }
      for (let j = 0; j < 12; j++) {
        const v = (j / 12) * Math.PI * 2;
        ctx.beginPath();
        for (let i = 0; i <= 24; i++) {
          const p = xform((i / 24) * Math.PI * 2, v);
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.strokeStyle = j % 2 === 0 ? 'rgba(168, 85, 247, 0.44)' : 'rgba(56, 189, 248, 0.24)';
        ctx.lineWidth = 0.85;
        ctx.stroke();
      }

      // Neural core label inside aperture
      ctx.fillStyle = '#e0f2fe';
      ctx.font = '800 9.5px ui-monospace, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText('AI BRAIN CORE', cx, cy - 3);
      ctx.fillStyle = '#facc15';
      ctx.font = '700 8px ui-monospace, Menlo, monospace';
      ctx.fillText('SYNCING...', cx, cy + 9);
      ctx.textAlign = 'left';

      ctx.restore();
    }

    requestAnimationFrame(frame);
  }

  function initNeuralTorusRenderer() {
    const canvas = $('brainTorusCanvas');
    if (!canvas || canvas.dataset.init === '1') return;
    canvas.dataset.init = '1';
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const INPUT_FEEDS = [
      { key: 'KHO MẪU', label: 'KHO MẪU', color: '#facc15', phase: 'planning' },
      { key: 'VISION', label: 'VISION', color: '#38bdf8', phase: 'vision' },
      { key: 'AUDIO', label: 'AUDIO', color: '#34d399', phase: 'voiceover' },
      { key: 'B-ROLL', label: 'B-ROLL', color: '#a855f7', phase: 'cutting' },
      { key: 'COLOR', label: 'COLOR', color: '#fb923c', phase: 'effects' },
      { key: 'SFX', label: 'SFX HIT', color: '#22d3ee', phase: 'effects' }
    ];

    const OUTPUT_NODES = [
      { label: 'PRO SCORE', color: '#00e5ff', getVal: () => (state.brain.lastPlan?.proScoreAfter ? `${state.brain.lastPlan.proScoreAfter}/10` : 'LIVE') },
      { label: 'KHO MẪU', color: '#facc15', getVal: () => (state.brain.selectedTemplate ? 'SYNCED' : `${getActiveTemplates().length} MẪU`) },
      { label: 'B-ROLL/SFX', color: '#a855f7', getVal: () => (state.brain.lastPlan?.storyboard?.brollBeats ? `${state.brain.lastPlan.storyboard.brollBeats.length} CUT` : 'AUTO') },
      { label: 'MP4 STREAM', color: '#34d399', getVal: () => (state.brain.livePct ? `${state.brain.livePct}%` : (state.brain.lastResult ? 'DONE' : 'READY')) }
    ];

    const SWARM_PTS = Array.from({ length: 120 }, (_, i) => ({
      u: (i * 2.39996) % (Math.PI * 2),
      v: (i * 1.61803) % (Math.PI * 2),
      speed: 0.4 + ((i * 17) % 10) * 0.08,
      color: i % 5 === 0 ? '#facc15' : i % 3 === 0 ? '#a855f7' : '#38bdf8'
    }));

    function project3D(x, y, z, cx, cy, fov) {
      const scale = fov / Math.max(80, fov + z);
      return { x: cx + x * scale, y: cy + y * scale, scale, z };
    }

    function evalBezier(p0, p1, p2, p3, t) {
      const m = 1 - t;
      return {
        x: m * m * m * p0.x + 3 * m * m * t * p1.x + 3 * m * t * t * p2.x + t * t * t * p3.x,
        y: m * m * m * p0.y + 3 * m * m * t * p1.y + 3 * m * t * t * p2.y + t * t * t * p3.y
      };
    }

    function drawRoundedBox(x, y, w, h, fill, stroke) {
      ctx.fillStyle = fill;
      ctx.strokeStyle = stroke;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(x, y, w, h, 3) : ctx.rect(x, y, w, h);
      ctx.fill();
      ctx.stroke();
    }

    let lastW = 0;
    let lastH = 0;
    let angle = 0;
    let prevTs = performance.now();

    function frame(now) {
      requestAnimationFrame(frame);
      if (document.hidden) { prevTs = now; return; }
      const rect = canvas.getBoundingClientRect();
      if (rect.width < 40 || rect.height < 40) { prevTs = now; return; }

      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const cw = Math.round(rect.width * dpr);
      const ch = Math.round(rect.height * dpr);
      if (cw !== lastW || ch !== lastH) {
        canvas.width = cw;
        canvas.height = ch;
        lastW = cw;
        lastH = ch;
      }

      const dt = Math.min(0.06, Math.max(0.005, (now - prevTs) / 1000));
      prevTs = now;

      const isThinking = TORUS_CTX.thinking;
      const isBurst = now < TORUS_CTX.burstUntil;
      const spinMult = isBurst ? 3.5 : isThinking ? 2.4 : 1.35;
      angle += dt * 0.95 * spinMult;

      ctx.save();
      ctx.scale(dpr, dpr);
      const W = rect.width;
      const H = rect.height;
      ctx.clearRect(0, 0, W, H);

      const compact = W < 440;
      const cx = compact ? W * 0.49 : W * 0.48;
      const cy = H * 0.54;
      const R = Math.min(W * (compact ? 0.18 : 0.185), H * 0.34);
      const r = R * 0.49;
      const fov = 340;

      const rotY = angle * 0.75;
      const rotX = 0.48 + Math.sin(angle * 0.5) * 0.12;
      const cosY = Math.cos(rotY), sinY = Math.sin(rotY);
      const cosX = Math.cos(rotX), sinX = Math.sin(rotX);

      const transformPt = (u, v) => {
        const px = (R + r * Math.cos(v)) * Math.cos(u);
        const py = (R + r * Math.cos(v)) * Math.sin(u);
        const pz = r * Math.sin(v);
        const x1 = px * cosY - pz * sinY;
        const z1 = px * sinY + pz * cosY;
        const y2 = py * cosX - z1 * sinX;
        const z2 = py * sinX + z1 * cosX;
        return project3D(x1, y2, z2, cx, cy, fov);
      };

      // 1) Left Knowledge Ingestion Channels + continuous glowing data packets -> Torus
      const leftX = 10;
      const busW = compact ? 58 : 74;
      const topPad = 32;
      const availH = H - topPad - 12;
      const rowGap = availH / INPUT_FEEDS.length;
      const coreInTarget = { x: cx - R * 0.35, y: cy };

      INPUT_FEEDS.forEach((feed, i) => {
        const ry = topPad + i * rowGap + rowGap * 0.5;
        const isActive = isThinking && (TORUS_CTX.phase === feed.phase || TORUS_CTX.phase === 'planning');
        const p0 = { x: leftX + busW, y: ry };
        const p1 = { x: leftX + busW + (coreInTarget.x - (leftX + busW)) * 0.45, y: ry };
        const p2 = { x: coreInTarget.x - 24, y: cy + (ry - cy) * 0.35 };

        ctx.strokeStyle = isActive ? feed.color : 'rgba(56, 189, 248, 0.22)';
        ctx.lineWidth = isActive ? 1.5 : 0.9;
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.bezierCurveTo(p1.x, p1.y, p2.x, p2.y, coreInTarget.x, coreInTarget.y);
        ctx.stroke();

        // Continuous knowledge packets streaming into Torus
        const flowSpeed = isBurst ? 1.7 : isThinking ? 1.15 : 0.38;
        const t1 = (now * 0.001 * flowSpeed + i * 0.21) % 1;
        const dot = evalBezier(p0, p1, p2, coreInTarget, t1);
        ctx.fillStyle = feed.color;
        ctx.beginPath();
        ctx.arc(dot.x, dot.y, isActive || isBurst ? 2.8 : 2.0, 0, Math.PI * 2);
        ctx.fill();

        if (!compact || i % 1 === 0) {
          drawRoundedBox(
            leftX,
            ry - 9,
            busW,
            18,
            isActive ? 'rgba(14, 165, 233, 0.24)' : 'rgba(6, 14, 34, 0.85)',
            isActive ? feed.color : 'rgba(56, 189, 248, 0.28)'
          );
          ctx.fillStyle = feed.color;
          ctx.beginPath();
          ctx.arc(leftX + 7, ry, 2.2, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = isActive ? '#f8fafc' : '#94a3b8';
          ctx.font = `700 ${compact ? 8 : 9}px ui-monospace, SFMono-Regular, Menlo, monospace`;
          ctx.textBaseline = 'middle';
          ctx.fillText(feed.label, leftX + 13, ry + 0.5);
        }
      });

      // 2) Inner Torus aperture glow + Burst shockwave
      const coreGrad = ctx.createRadialGradient(cx, cy, r * 0.2, cx, cy, R * 1.45);
      coreGrad.addColorStop(0, 'rgba(2, 6, 20, 0.98)');
      coreGrad.addColorStop(0.45, isThinking ? 'rgba(0, 229, 255, 0.22)' : 'rgba(56, 189, 248, 0.12)');
      coreGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, R * 1.45, 0, Math.PI * 2);
      ctx.fill();

      if (isBurst) {
        const bProg = 1 - Math.max(0, TORUS_CTX.burstUntil - now) / 1300;
        ctx.strokeStyle = TORUS_CTX.burstColor;
        ctx.globalAlpha = Math.max(0, 1 - bProg);
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(cx, cy, R * (0.4 + bProg * 1.5), 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 3) 3D Wireframe Torus rings + helical fiber streams
      const ringCount = 26;
      const segSteps = 16;
      for (let i = 0; i < ringCount; i++) {
        const u = (i / ringCount) * Math.PI * 2;
        for (let j = 0; j < segSteps; j++) {
          const v1 = (j / segSteps) * Math.PI * 2;
          const v2 = ((j + 1) / segSteps) * Math.PI * 2;
          const a = transformPt(u, v1);
          const b = transformPt(u, v2);
          const avgZ = (a.z + b.z) * 0.5;
          const alpha = avgZ < 0 ? 0.42 : 0.12;
          ctx.strokeStyle = avgZ < 0
            ? (i % 4 === 0 ? `rgba(0, 229, 255, ${alpha + 0.16})` : `rgba(226, 232, 240, ${alpha})`)
            : `rgba(99, 102, 241, ${alpha})`;
          ctx.lineWidth = avgZ < 0 ? 1.05 : 0.65;
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
      }

      // Helical fiber trajectories wrapping around the torus
      const helices = 10;
      const helixSteps = 32;
      for (let h = 0; h < helices; h++) {
        const baseV = (h / helices) * Math.PI * 2;
        ctx.strokeStyle = h % 3 === 0 ? 'rgba(0, 229, 255, 0.44)' : h % 3 === 1 ? 'rgba(168, 85, 247, 0.34)' : 'rgba(248, 250, 252, 0.30)';
        ctx.lineWidth = h % 3 === 0 ? 1.2 : 0.85;
        ctx.beginPath();
        for (let s = 0; s <= helixSteps; s++) {
          const u = (s / helixSteps) * Math.PI * 2;
          const v = baseV + u * 2 + angle * 0.4;
          const pt = transformPt(u, v);
          if (s === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }

      // Orbiting bright synapse particles on torus surface
      for (let i = 0; i < SWARM_PTS.length; i++) {
        const sp = SWARM_PTS[i];
        const pt = transformPt(sp.u + angle * 0.35 * sp.speed, sp.v + angle * 0.5);
        if (pt.z < r * 0.5) {
          ctx.fillStyle = sp.color;
          ctx.globalAlpha = pt.z < 0 ? 0.92 : 0.35;
          ctx.beginPath();
          ctx.arc(pt.x, pt.y, pt.z < 0 ? 1.9 : 1.1, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.globalAlpha = 1;

      // 4) Right Multi-Color Fiber-Optic Output Cables -> Telemetry Terminals
      const rightW = compact ? 74 : 96;
      const rightX = W - rightW - 10;
      const outGap = availH / OUTPUT_NODES.length;
      const coreOutOrigin = { x: cx + r * 0.15, y: cy };

      OUTPUT_NODES.forEach((node, i) => {
        const ny = topPad + i * outGap + outGap * 0.5;
        const endPt = { x: rightX, y: ny };
        const c1 = { x: cx + R * 0.95, y: cy + (ny - cy) * 0.25 };
        const c2 = { x: rightX - (rightX - cx) * 0.42, y: ny };

        ctx.strokeStyle = node.color;
        ctx.globalAlpha = isThinking ? 0.82 : 0.45;
        ctx.lineWidth = isThinking ? 1.65 : 1.15;
        ctx.beginPath();
        ctx.moveTo(coreOutOrigin.x, coreOutOrigin.y);
        ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, endPt.x, endPt.y);
        ctx.stroke();
        ctx.globalAlpha = 1;

        const outSpeed = isBurst ? 1.6 : isThinking ? 1.1 : 0.32;
        const ot = (now * 0.001 * outSpeed + i * 0.27) % 1;
        const oDot = evalBezier(coreOutOrigin, c1, c2, endPt, ot);
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(oDot.x, oDot.y, 2.4, 0, Math.PI * 2);
        ctx.fill();

        drawRoundedBox(rightX, ny - 13, rightW, 26, 'rgba(6, 14, 34, 0.9)', node.color);
        ctx.fillStyle = node.color;
        ctx.font = `700 ${compact ? 7.5 : 8.5}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textBaseline = 'top';
        ctx.fillText(node.label, rightX + 6, ny - 10);
        ctx.fillStyle = '#f8fafc';
        ctx.font = `700 ${compact ? 9 : 10}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.fillText(node.getVal(), rightX + 6, ny + 1);
      });

      // 5) Floating HUD callout pinned to rotating 3D anchor node on torus
      if (!compact) {
        const anchorPt = transformPt(angle * 0.55 + 1.1, 0.4);
        const tagText = isThinking
          ? `CORE // ${(TORUS_CTX.phase || 'SCAN').toUpperCase()}`
          : 'FAIR-CUT // AUTO-LEARN';
        ctx.fillStyle = '#fde047';
        ctx.beginPath();
        ctx.arc(anchorPt.x, anchorPt.y, 3.2, 0, Math.PI * 2);
        ctx.fill();

        const tx = Math.max(leftX + busW + 8, Math.min(rightX - 122, anchorPt.x - 56));
        const ty = anchorPt.y < cy ? Math.max(26, anchorPt.y - 30) : Math.min(H - 26, anchorPt.y + 18);
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.75)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(anchorPt.x, anchorPt.y);
        ctx.lineTo(tx + 48, ty + 8);
        ctx.stroke();

        drawRoundedBox(tx, ty, 112, 16, 'rgba(2, 8, 23, 0.92)', 'rgba(250, 204, 21, 0.7)');
        ctx.fillStyle = '#fde047';
        ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textBaseline = 'middle';
        ctx.fillText(tagText, tx + 6, ty + 8.5);
      }

      ctx.restore();
    }

    requestAnimationFrame(frame);
  }

  // ==================== AI BRAIN AUTOPILOT ENGINE ====================
  const BRAIN_PHASES = ['vision', 'planning', 'cutting', 'voiceover', 'effects', 'done'];

  function setBrainPhase(activePhase, isThinking = true) {
    TORUS_CTX.phase = activePhase || '';
    TORUS_CTX.thinking = Boolean(isThinking && activePhase !== 'done');
    const liveStat = $('brainHudLiveStat');
    if (liveStat) {
      liveStat.textContent = TORUS_CTX.thinking
        ? `PHASE: ${(activePhase || 'SCAN').toUpperCase()} • FEED: BOOST`
        : (activePhase === 'done' ? 'SYNAPSES: SYNCED • MP4 READY' : 'SYNAPSES: 4,096 • AUTO-FEED: ON');
    }

    const orb = $('brainOrb');
    if (orb) orb.classList.toggle('thinking', isThinking && activePhase !== 'done');
    const activeIdx = BRAIN_PHASES.indexOf(activePhase);
    document.querySelectorAll('#brainPhaseGrid .brain-phase-chip').forEach((el) => {
      const idx = BRAIN_PHASES.indexOf(el.dataset.phase);
      el.classList.toggle('active', idx === activeIdx && activePhase !== 'done');
      el.classList.toggle('done', idx >= 0 && (activePhase === 'done' || idx < activeIdx));
    });

    const beamIn = $('sigBeamIn');
    const beamOut = $('sigBeamOut');
    const brainNode = $('sigBrainNode');
    const outNode = $('sigOutputNode');
    const wireLine = $('brainWireLine');
    const wireBadge = $('brainPreviewWireBadge');

    if (beamIn) beamIn.classList.toggle('active', isThinking && activeIdx >= 0 && activePhase !== 'done');
    if (beamOut) beamOut.classList.toggle('active', isThinking && activeIdx >= 2 && activePhase !== 'done');
    if (brainNode) brainNode.classList.toggle('lit', activeIdx >= 0);
    if (outNode) {
      outNode.classList.toggle('lit', activePhase === 'done');
      if (activePhase !== 'done') outNode.textContent = isThinking ? '⚙️ ĐANG TẠO MP4...' : '🎬 VIDEO MP4';
    }
    if (wireLine) {
      wireLine.classList.toggle('active', isThinking && activeIdx >= 2 && activePhase !== 'done');
    }
    if (wireBadge) {
      if (activePhase === 'done') {
        wireBadge.textContent = '✅ Đã nhận video qua dây dẫn';
      } else if (isThinking && activeIdx >= 2) {
        wireBadge.textContent = '⚡ Đang truyền tín hiệu...';
      } else if (isThinking && activeIdx >= 0) {
        wireBadge.textContent = '🧠 Bộ Não đang xử lý...';
      } else {
        wireBadge.textContent = 'Chờ tín hiệu';
      }
    }
  }

  function renderBrainLogs(logs) {
    const box = $('brainLogBox');
    if (!box) return;
    box.innerHTML = logs.map((l) => `<div>› ${escapeHtml(l)}</div>`).join('');
    box.scrollTop = box.scrollHeight;
  }

  function syncVoiceoverButtons() {
    const mode = state.brain.voiceoverMode;
    if ($('btnBrVoiceYes')) $('btnBrVoiceYes').classList.toggle('active', mode !== 'no');
    if ($('btnBrVoiceNo')) $('btnBrVoiceNo').classList.toggle('active', mode === 'no');
  }

  function renderBrainPlan(plan) {
    if (!plan) return;
    state.brain.lastPlan = plan;
    $('brainRecCard').style.display = 'flex';
    $('brCategoryBadge').textContent = `🎯 ${plan.categoryLabel || plan.category}`;
    $('brSubjectText').textContent = plan.coreEntity || plan.detectedSubject || '';
    if ($('brainVideoTitleInput') && !$('brainVideoTitleInput').value.trim() && (plan.videoTitle || plan.detectedSubject)) {
      $('brainVideoTitleInput').placeholder = `Gợi ý AI: ${plan.videoTitle || plan.detectedSubject}`;
    }
    $('brConfidenceBadge').textContent = `${plan.confidence || 90}% Tin cậy`;
    $('brRatioReason').textContent = `Khuyến nghị ${plan.recommendedRatio} — ${plan.ratioReason || ''}`;
    if ($('brainRatioHint')) {
      $('brainRatioHint').textContent = `AI khuyên ${plan.recommendedRatio || '9:16'}`;
    }

    // Push live AI music & transition recommendations into Module 3 (Quyền quyết định của bạn)
    if ($('brainBgmAdvice')) {
      const hasNeed = plan.needsBgm === true && Boolean(plan.bgmMood);
      $('brainBgmAdvice').classList.toggle('warn', !hasNeed);
      $('brainBgmAdvice').textContent = hasNeed
        ? `🎵 Khuyến nghị AI: Bật "${plan.bgmMood}" — ${plan.bgmReason || 'Nhạc nhẹ tự giảm âm khi nói.'}`
        : `🔇 Khuyến nghị AI: KHÔNG chèn nhạc nền — ${plan.bgmReason || 'Video có thoại / âm thanh thật — thà tắt nhạc còn hơn ghép lệch tông.'}`;
    }
    if ($('brainTransAdvice')) {
      const moodMap = { gentle: '🌸 Nhẹ nhàng', balanced: '🎬 Cân bằng', dynamic: '⚡ Mạnh mẽ' };
      const moodLabel = moodMap[plan.recommendedTransitionMood || 'gentle'] || '🌸 Nhẹ nhàng';
      $('brainTransAdvice').textContent = `🔀 Khuyến nghị AI: ${moodLabel} (${plan.transitionStyle || 'fade'}) — ${plan.transitionAdvice || 'Chuyển cảnh sạch, đúng nhịp.'}`;
    }

    // Simplicity Audit
    if ($('brSimplicityAudit')) {
      if (plan.simplicityScoreBefore !== undefined || plan.simplicityAudit) {
        $('brSimplicityAudit').style.display = 'flex';
        if ($('brScoreBefore')) $('brScoreBefore').textContent = `Gốc: ${plan.simplicityScoreBefore ?? 3.6}/10`;
        if ($('brScoreAfter')) $('brScoreAfter').textContent = `AI Pro: ${plan.proScoreAfter ?? 9.1}/10`;
        if ($('brSimplicityText')) {
          $('brSimplicityText').textContent = plan.simplicityAudit || 'Video thô cần cắt nhịp, thêm B-Roll & chữ nổi bật để tăng giữ chân người xem.';
        }
      } else {
        $('brSimplicityAudit').style.display = 'none';
      }
    }

    // 6-KPI Pro Editor Scorecard
    if ($('brProScorecard') && $('brProKpiGrid')) {
      const pm = plan.proMetrics;
      if (pm && Array.isArray(pm.items) && pm.items.length > 0) {
        $('brProScorecard').style.display = 'flex';
        if ($('brProOverallBadge')) $('brProOverallBadge').textContent = `Tổng điểm: ${pm.overallScore}/10`;
        if ($('brPacingBadge')) $('brPacingBadge').textContent = `${pm.avgResetSec}s / nhịp`;
        $('brProKpiGrid').innerHTML = pm.items.map((item) => {
          const pct = Math.min(100, Math.max(20, Math.round((Number(item.score) || 8) * 10)));
          return `
            <div class="pro-kpi-item" title="${escapeHtml(item.note || '')}">
              <div class="pro-kpi-top">
                <span>${escapeHtml(item.label)}</span>
                <span class="pro-kpi-score">${escapeHtml(String(item.score))}/10</span>
              </div>
              <div class="pro-kpi-track"><div class="pro-kpi-fill" style="width:${pct}%"></div></div>
              <div class="pro-kpi-meta">${escapeHtml(item.metric || '')}</div>
            </div>
          `;
        }).join('');
      } else {
        $('brProScorecard').style.display = 'none';
      }
    }

    if ($('brTrackingSummary')) {
      const ss = plan.samplingStats || {};
      const mt = plan.modelTiering || {};
      const tracks = Array.isArray(plan.subjectFocusTrack) ? plan.subjectFocusTrack : [];
      const chapters = Array.isArray(plan.narrativeChapters) ? plan.narrativeChapters : [];
      if (ss.candidateFramesCount || tracks.length || chapters.length) {
        const trackTxt = tracks
          .slice(0, 4)
          .map((t) => `${t.label || t.targetType} (${t.startSec}s-${t.endSec}s @ ${Math.round((t.cx || 0.5) * 100)}%,${Math.round((t.cy || 0.45) * 100)}%)`)
          .join(' • ');
        const chapTxt = chapters
          .map((c) => `[${escapeHtml(String(c.stage || 'BODY').toUpperCase())} ${Number(c.startSec || 0).toFixed(1)}-${Number(c.endSec || 0).toFixed(1)}s: ${escapeHtml(c.summary || c.recommendedAction || '')}]`)
          .join(' → ');
        $('brTrackingSummary').style.display = 'block';
        $('brTrackingSummary').innerHTML =
          (ss.candidateFramesCount ? `🔬 <strong>Quét đa tầng &amp; Tracking:</strong> ${ss.sceneCount || 1} cảnh → lọc <strong>${ss.candidateFramesCount || 0}</strong> khung ứng viên → gửi <strong>${ss.sentFramesCount || 0}</strong> khung tinh gọn (${ss.refinementFramesCount || 0} cận bổ sung)<br/>` : '') +
          `🧠 <strong>Phân tầng Model:</strong> Sàng lọc <code>${escapeHtml(mt.stage1Classifier || 'flash-lite')}</code> → Đạo diễn <code>${escapeHtml(mt.stage2Planner || 'flash')}</code>` +
          (trackTxt ? `<br/>🎯 <strong>Object Tracking &amp; Reframe:</strong> ${escapeHtml(trackTxt)}` : '') +
          (chapTxt ? `<br/>📖 <strong>Mạch Kể Chuyện AI (${chapters.length} chương):</strong> ${chapTxt}` : '');
      } else {
        $('brTrackingSummary').style.display = 'none';
      }
    }

    // Frame-by-Frame Shot Inspection Timeline
    if ($('brFrameReadingWrap') && $('brFrameReadingList')) {
      const readings = Array.isArray(plan.frameReading) ? plan.frameReading : [];
      if (readings.length > 0) {
        $('brFrameReadingWrap').style.display = 'block';
        if ($('brShotCountBadge')) {
          const shots = plan.proMetrics?.sceneShotCount || 1;
          $('brShotCountBadge').textContent = `${shots} cảnh gốc • ${readings.length} mốc`;
        }
        $('brFrameReadingList').innerHTML = readings.map((fr) => `
          <div class="frame-reading-row">
            <div class="frame-reading-head">
              <span class="frame-reading-role type-${escapeHtml(fr.badgeType || 'scene')}">${escapeHtml(fr.role || 'FRAME')}</span>
              <span class="frame-reading-time">${escapeHtml(fr.timeRange || '')}</span>
            </div>
            <div class="frame-reading-detail">${escapeHtml(fr.detail || '')}</div>
            <div class="frame-reading-reason">↳ Lý do edit: ${escapeHtml(fr.reason || '')}</div>
          </div>
        `).join('');
      } else {
        $('brFrameReadingWrap').style.display = 'none';
      }
    }

    const transText =
      plan.secondaryTransition && plan.secondaryTransition !== 'none'
        ? `${plan.transitionStyle} + ${plan.secondaryTransition}`
        : plan.transitionStyle || 'fade';
    if ($('brValTransition')) $('brValTransition').textContent = transText;
    if ($('brValVideoFx')) $('brValVideoFx').textContent = plan.videoEffect || 'none';
    if ($('brValColor')) $('brValColor').textContent = plan.effectPreset || 'commercial';
    if ($('brValMotionGfx')) {
      const stk = plan.stickerBadge && plan.stickerBadge !== 'none' ? ` + ${plan.stickerBadge}` : '';
      $('brValMotionGfx').textContent = `${plan.titleAnim || 'pop_bounce'}${stk}`;
    }
    if ($('brEffectReasoning')) {
      const brNote = plan.brollReason ? ` • B-Roll: ${plan.brollReason}` : '';
      $('brEffectReasoning').textContent = (plan.effectReasoning
        ? `💡 Lý do AI chọn combo: ${plan.effectReasoning}`
        : '') + brNote;
    }

    if ($('brAdaptiveKnowledgeBox')) {
      const ak = plan.adaptiveKnowledge;
      if (ak && ak.explanation) {
        const refNames = (ak.similarReferenceVideos || []).map((v) => v.title).filter(Boolean).join(', ');
        $('brAdaptiveKnowledgeBox').style.display = 'block';
        $('brAdaptiveKnowledgeBox').innerHTML =
          `📚 <strong>Bộ Não 3 Tầng Adaptive:</strong> ${escapeHtml(ak.explanation)}` +
          (refNames ? `<br/>🔎 <strong>Video tham khảo tương đồng đã học:</strong> ${escapeHtml(refNames)}` : '');
      } else {
        $('brAdaptiveKnowledgeBox').style.display = 'none';
      }
    }

    if (typeof renderHookDirectorPanel === 'function') {
      renderHookDirectorPanel(plan);
    }

    // Storyboard Breakdown
    const sb = plan.storyboard || {};
    const brollBeats = Array.isArray(sb.brollBeats) ? sb.brollBeats : [];
    const punchBeats = Array.isArray(sb.punchInBeats) ? sb.punchInBeats : [];
    const callouts = Array.isArray(sb.keywordCallouts) ? sb.keywordCallouts : [];
    const sfxCues = Array.isArray(sb.sfxCues) ? sb.sfxCues : [];

    if ($('brStoryboardWrap') && $('brStoryboardList')) {
      const items = [];
      brollBeats.forEach((b, idx) => {
        const modeLbl = b.isSourceCrop
          ? '🔍 Cận Cảnh Crop Bám Chủ Thể (từ video gốc)'
          : (b.layout === 'pip_corner' ? '🪟 PiP Góc Màn Hình' : '🎞️ B-Roll Minh Họa');
        const bStart = Number(b.startSec) || 0;
        const bEnd = b.endSec ? Number(b.endSec) : bStart + (Number(b.durationSec) || 2.2);
        const reasonTag = b.syncReason ? ` (${b.syncReason})` : '';
        items.push({
          t: bStart,
          cls: '',
          text: `${modeLbl}: ${b.topic || b.variantLabel || b.prompt || b.imagePrompt || 'Cảnh minh họa AI'}${reasonTag}`,
          time: `${bStart.toFixed(1)}s–${bEnd.toFixed(1)}s`,
          kind: 'broll',
          idx,
          layout: b.layout || 'fullscreen'
        });
      });
      if (Array.isArray(plan.cutSegments) && plan.cutSegments.length > 0) {
        plan.cutSegments.forEach((cs, idx) => {
          items.push({
            t: Number(cs.startSec) || 0,
            cls: 'is-endcard',
            text: `✂️ Cắt đoạn thừa: ${cs.reason || 'Setup đầu/cuối hoặc khoảng vấp'}`,
            time: `${Number(cs.startSec || 0).toFixed(1)}s–${Number(cs.endSec || 0).toFixed(1)}s`,
            kind: 'cut',
            idx
          });
        });
      }
      if (punchBeats.length > 0) {
        punchBeats.forEach((p, idx) => {
          const zoom = p.zoomPct || (p.scale ? Math.round(Number(p.scale) * 100) : 111);
          const zoomLabel = p.zoomType === 'zoom_out' ? `Thu khung rộng dần (${zoom}%→100%)` : `Phóng mượt ${zoom}%`;
          items.push({
            t: Number(p.startSec) || 0,
            cls: 'is-punch',
            text: `🔍 ${zoomLabel} (${p.reason || 'Nhấn nhẹ câu chốt'})`,
            time: `${Number(p.startSec || 0).toFixed(1)}s–${Number(p.endSec || 0).toFixed(1)}s`,
            kind: 'punch',
            idx
          });
        });
      } else {
        items.push({
          t: 0.2,
          cls: 'is-punch',
          text: '🎯 Giữ nguyên cỡ khung (AI quyết định DỪNG phóng to để tránh rung/cắt cận mặt)',
          time: 'Toàn bài'
        });
      }
      callouts.forEach((c, idx) => {
        const top = c.topLine || c.topText || '';
        const gold = c.goldHighlight || c.highlightText || '';
        items.push({
          t: Number(c.startSec) || 0,
          cls: 'is-callout',
          text: `💥 Chữ nhấn hiện đại: "${top}${top && gold ? ' / ' : ''}${gold}"`,
          time: `${Number(c.startSec || 0).toFixed(1)}s–${Number(c.endSec || 0).toFixed(1)}s`,
          kind: 'callout',
          idx
        });
      });
      if (Array.isArray(plan.segments) && plan.segments.length > 0) {
        items.push({
          t: Number(plan.segments[0].startSec) || 0.1,
          cls: 'is-callout',
          text: `💬 Phụ đề khớp từng nhịp giọng nói (${plan.segments.length} phân đoạn 3-6 từ)`,
          time: 'Theo thoại'
        });
      }
      sfxCues.forEach((s) => {
        const sfxName = String(s.type || s.sfx || 'whoosh').toUpperCase();
        items.push({
          t: Number(s.timeSec) || 0,
          cls: 'is-punch',
          text: `🔊 SFX [${sfxName}]: ${s.label || s.reason || 'Đồng bộ chuyển cảnh'}`,
          time: `${Number(s.timeSec || 0).toFixed(1)}s`
        });
      });
      if (plan.logoEndCard) {
        items.push({
          t: 999,
          cls: 'is-endcard',
          text: `🏷️ Brand Logo Flash End-Card (${plan.watermarkText || '@NeuralCut.AI'})`,
          time: 'Cuối video'
        });
      }
      items.sort((a, b) => a.t - b.t);
      if (items.length > 0) {
        $('brStoryboardWrap').style.display = 'block';
        $('brStoryboardList').innerHTML = items
          .map((it) => {
            const pipBtn = it.kind === 'broll'
              ? `<button type="button" class="sb-mini-btn" data-sb-toggle-pip="${it.idx}" title="Đổi kiểu hiển thị B-Roll: Full màn hình ↔ PiP góc">${it.layout === 'pip_corner' ? 'Full' : 'PiP'}</button>`
              : '';
            const rmBtn = it.kind
              ? `<button type="button" class="sb-mini-btn danger" data-sb-remove="${it.kind}:${it.idx}" title="Bỏ cảnh/hiệu ứng này khỏi bản dựng">✕ Bỏ</button>`
              : '';
            const actions = (pipBtn || rmBtn) ? `<span class="sb-beat-actions">${pipBtn}${rmBtn}</span>` : '';
            return `<div class="storyboard-beat-item ${it.cls}"><span>${escapeHtml(it.text)}</span><span style="display:inline-flex;align-items:center;gap:6px;flex-shrink:0;"><span class="storyboard-beat-time">${escapeHtml(it.time)}</span>${actions}</span></div>`;
          })
          .join('');

        $('brStoryboardList').querySelectorAll('[data-sb-toggle-pip]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const bIdx = Number(btn.dataset.sbTogglePip);
            const targetBeat = state.brain.lastPlan?.storyboard?.brollBeats?.[bIdx];
            if (!targetBeat) return;
            targetBeat.layout = targetBeat.layout === 'pip_corner' ? 'fullscreen' : 'pip_corner';
            renderBrainPlan(state.brain.lastPlan);
            showToast(`Đã đổi cảnh B-Roll #${bIdx + 1} sang ${targetBeat.layout === 'pip_corner' ? 'PiP góc' : 'Toàn màn hình'}`);
          });
        });
        $('brStoryboardList').querySelectorAll('[data-sb-remove]').forEach((btn) => {
          btn.addEventListener('click', () => {
            const [kind, rawIdx] = String(btn.dataset.sbRemove || '').split(':');
            const idxNum = Number(rawIdx);
            const p = state.brain.lastPlan;
            if (!p || !Number.isInteger(idxNum)) return;
            if (kind === 'broll' && p.storyboard?.brollBeats) p.storyboard.brollBeats.splice(idxNum, 1);
            else if (kind === 'punch' && p.storyboard?.punchInBeats) p.storyboard.punchInBeats.splice(idxNum, 1);
            else if (kind === 'callout' && p.storyboard?.keywordCallouts) p.storyboard.keywordCallouts.splice(idxNum, 1);
            else if (kind === 'cut' && Array.isArray(p.cutSegments)) p.cutSegments.splice(idxNum, 1);
            renderBrainPlan(p);
            showToast('Đã cập nhật Storyboard — AI sẽ dựng đúng theo danh sách bạn giữ!');
          });
        });
      } else {
        $('brStoryboardWrap').style.display = 'none';
      }
    }

    const voPrompt = $('brVoiceoverPromptText');
    if (plan.hasSpeech) {
      voPrompt.textContent = '🎤 Video đã có lời thoại gốc — AI sẽ giữ giọng & tạo phụ đề tự động';
    } else if (plan.needsVoiceover) {
      voPrompt.textContent = '⚠️ Video này chưa có lời thoại — Bạn có muốn Bộ Não thêm lời đọc AI bên dưới không?';
    } else {
      voPrompt.textContent = '🎙️ Tùy chọn lời đọc AI tiếng Việt';
    }

    if (plan.voiceoverScript && !$('brVoiceoverScriptInput').dataset.edited) {
      $('brVoiceoverScriptInput').value = plan.voiceoverScript;
    }
    syncVoiceoverButtons();

    const chips = [
      `Đạo diễn: ${plan.directorMode || 'auto'}`,
      `B-Roll: ${brollBeats.length} cảnh`,
      `Punch-In: ${punchBeats.length} nhịp`,
      `SFX: ${sfxCues.length} hits`,
      `Tỷ lệ AI: ${plan.recommendedRatio}`,
      `Transition: ${transText}`,
      `Scene FX: ${plan.videoEffect || 'none'}`,
      `Color: ${plan.effectPreset}`,
      `Tốc độ: ${plan.speed}x`,
      plan.needsBgm === false ? 'Nhạc nền: Giữ nguyên gốc' : (plan.bgmMood ? `Nhạc nền: ${plan.bgmMood}` : 'Nhạc gốc')
    ];
    $('brSpecsRow').innerHTML = chips.map((c) => `<span class="badge badge-blue">${escapeHtml(c)}</span>`).join('');
  }

  function applyBrainPlanToEditor(plan, ratioOverride) {
    if (!plan) return;
    if (plan.recommendedStyle) applyStylePreset(plan.recommendedStyle);
    state.editor.enableDirector = true;
    state.editor.directorMode = plan.directorMode || 'auto';
    state.editor.storyboardOverride = plan.storyboard || null;
    state.editor._storyboardForFile = plan._forFile || state.selectedInput || '';
    state.editor.ratio = ratioOverride || plan.recommendedRatio || state.editor.ratio;
    state.editor.effectPreset = plan.effectPreset || state.editor.effectPreset;
    state.editor.transitionStyle = plan.transitionStyle || 'fade';
    state.editor.secondaryTransition = plan.secondaryTransition || 'none';
    state.editor.videoEffect = plan.videoEffect || 'none';
    state.editor.motionStyle = plan.motionStyle || 'pulse_zoom';
    state.editor.backdropTheme = plan.backdropTheme || 'cyber_neon';
    state.editor.frameStyle = plan.frameStyle || 'blur_fit';
    state.editor.speed = plan.speed || 1.05;
    state.editor.subTheme = plan.subTheme || 'neon_cyan';
    state.editor.titleAnim = plan.titleAnim || 'pop_bounce';
    state.editor.stickerBadge = plan.stickerBadge || 'none';
    state.editor.hookText = plan.hookTitle || '';
    if (plan.bgmMood) state.editor.bgmName = plan.bgmMood;
    if ($('brVoiceoverScriptInput')?.value && state.brain.voiceoverMode !== 'no') {
      state.editor.voiceoverText = $('brVoiceoverScriptInput').value.trim();
    }
    if (plan.segments?.length) {
      state.editor.manualSubtitlesText = plan.segments.map((s) => s.text).join('\n');
    }
    syncEditorControlsFromState();
  }

  function uploadChunkXhr(url, blob, headers, onByteProgress) {
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open('POST', url, true);
      xhr.withCredentials = true;
      xhr.timeout = 90000;
      Object.entries(headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onByteProgress) onByteProgress(e.loaded);
      };
      xhr.onload = () => {
        try {
          const data = JSON.parse(xhr.responseText || '{}');
          if (xhr.status >= 200 && xhr.status < 300 && data.ok) resolve(data);
          else reject(new Error(data.error || `Upload lỗi (HTTP ${xhr.status})`));
        } catch {
          reject(new Error(`Máy chủ phản hồi lỗi (HTTP ${xhr.status})`));
        }
      };
      xhr.ontimeout = () => reject(new Error('Upload mảnh dữ liệu bị quá thời gian (timeout)'));
      xhr.onerror = () => reject(new Error('Mất kết nối khi tải video lên máy chủ'));
      xhr.send(blob);
    });
  }

  async function uploadFileWithProgress(file, onProg) {
    const started = Date.now();
    const CHUNK_THRESHOLD = 3 * 1024 * 1024; // >3MB uses chunked upload to avoid Render 100s proxy timeout
    const CHUNK_SIZE = 1536 * 1024; // 1.5MB per chunk

    if (file.size <= CHUNK_THRESHOLD) {
      return uploadChunkXhr(
        '/api/upload',
        file,
        { 'X-Filename': encodeURIComponent(file.name) },
        (loaded) => {
          if (!onProg) return;
          const pct = Math.min(98, Math.round((loaded / Math.max(1, file.size)) * 100));
          const elapsed = (Date.now() - started) / 1000;
          const etaSec = elapsed > 0.6 && loaded > 0 ? Math.max(1, Math.round((elapsed / loaded) * (file.size - loaded))) : null;
          onProg({ pct, loaded, total: file.size, etaSec });
        }
      );
    }

    const uploadId = `UP_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const totalChunks = Math.ceil(file.size / CHUNK_SIZE);
    let uploadedBase = 0;

    for (let i = 0; i < totalChunks; i++) {
      const start = i * CHUNK_SIZE;
      const end = Math.min(file.size, start + CHUNK_SIZE);
      const chunk = file.slice(start, end);

      await uploadChunkXhr(
        '/api/upload/chunk',
        chunk,
        {
          'X-Upload-Id': uploadId,
          'X-Chunk-Index': String(i)
        },
        (chunkLoaded) => {
          if (!onProg) return;
          const totalLoaded = Math.min(file.size, uploadedBase + chunkLoaded);
          const pct = Math.min(96, Math.round((totalLoaded / Math.max(1, file.size)) * 100));
          const elapsed = (Date.now() - started) / 1000;
          const etaSec = elapsed > 0.8 && totalLoaded > 0 ? Math.max(1, Math.round((elapsed / totalLoaded) * (file.size - totalLoaded))) : null;
          onProg({ pct, loaded: totalLoaded, total: file.size, etaSec });
        }
      );
      uploadedBase = end;
    }

    if (onProg) onProg({ pct: 98, loaded: file.size, total: file.size, etaSec: 2 });
    return api('/api/upload/complete', {
      method: 'POST',
      body: JSON.stringify({ uploadId, totalChunks, fileName: file.name })
    });
  }

  async function handleBrainUpload(file) {
    if (!file) return;
    if (!state.authenticated) return;
    $('brainStatusBadge').textContent = 'Đang tải video lên...';
    $('brainActionHeadline').textContent = `📤 Đang tải lên ${file.name} (${formatBytes(file.size)})...`;
    if ($('brainUploadBarWrap')) $('brainUploadBarWrap').style.display = 'flex';
    if ($('brainUploadBarFill')) $('brainUploadBarFill').style.width = '4%';
    if ($('brainUploadPctLabel')) $('brainUploadPctLabel').textContent = '📤 Đang tải lên: 0%';
    if ($('brainUploadEtaLabel')) $('brainUploadEtaLabel').textContent = 'Đang kết nối...';
    if ($('brainProgressWrap')) $('brainProgressWrap').style.display = 'flex';
    if ($('brainEtaText')) $('brainEtaText').textContent = `Đang tải video (${formatBytes(file.size)}) lên máy chủ...`;
    renderBrainLogs([`[UPLOAD] Đang nạp ${file.name} (${formatBytes(file.size)})...`]);
    try {
      const data = await uploadFileWithProgress(file, ({ pct, etaSec }) => {
        if ($('brainUploadBarFill')) $('brainUploadBarFill').style.width = `${pct}%`;
        if ($('brainUploadPctLabel')) $('brainUploadPctLabel').textContent = `📤 Đang tải lên: ${pct}%`;
        const etaTxt = etaSec ? `Còn ~${formatEtaLabel(etaSec)}` : 'Đang tính tốc độ...';
        if ($('brainUploadEtaLabel')) $('brainUploadEtaLabel').textContent = etaTxt;
        if ($('brainEtaText')) $('brainEtaText').textContent = `Đang tải lên máy chủ: ${pct}% (${etaTxt})`;
        $('brainStatusBadge').textContent = `Tải lên ${pct}%`;
      });
      if ($('brainUploadBarFill')) $('brainUploadBarFill').style.width = '100%';
      if ($('brainUploadPctLabel')) $('brainUploadPctLabel').textContent = '✅ Đã tải lên 100%';
      if ($('brainUploadEtaLabel')) $('brainUploadEtaLabel').textContent = 'Sẵn sàng đưa vào Bộ Não AI';

      await refreshStudioData();
      await selectInputMedia(data.file.name, true);
      launchVideoPacketToBrain(data.file.name);
      state.brain.lastPlan = null;
      if ($('brVoiceoverScriptInput')) {
        $('brVoiceoverScriptInput').value = '';
        delete $('brVoiceoverScriptInput').dataset.edited;
      }

      if ($('brainAutoExecuteToggle')?.checked) {
        await startBrainAutopilot();
      } else {
        await measureBrainOnly();
      }
    } catch (err) {
      $('brainStatusBadge').textContent = 'Lỗi upload';
      if ($('brainUploadEtaLabel')) $('brainUploadEtaLabel').textContent = `❌ ${err.message}`;
      showToast(`Lỗi nạp video: ${err.message}`);
    }
  }

  function getSelectedBrainBrollNames() {
    const sel = $('brainBrollSelect');
    if (!sel) return [];
    return Array.from(sel.selectedOptions || []).map((o) => o.value).filter(Boolean);
  }

  async function assembleStoryClips() {
    const sel = $('brainStoryClipsSelect');
    const clipNames = sel ? Array.from(sel.selectedOptions || []).map((o) => o.value).filter(Boolean) : [];
    if (clipNames.length < 2) {
      showToast('Hãy giữ Ctrl/Cmd (hoặc chạm chọn) ít nhất 2 clip trong danh sách AI Story Director!');
      return;
    }
    const btn = $('btnAssembleStory');
    const st = $('brainStoryStatus');
    if (btn) btn.disabled = true;
    if (st) st.textContent = `⏳ Đang phân loại & sắp xếp ${clipNames.length} clip bằng AI Story Director...`;
    try {
      const r = await api('/api/brain/story-assemble', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clipNames,
          videoTitle: $('brainVideoTitleInput')?.value?.trim() || '',
          videoGoal: $('brainGoalSelect')?.value || state.brain.videoGoal || 'auto',
          ratio: state.brain.ratioMode || 'auto'
        })
      });
      if (!r || !r.masterFileName) throw new Error(r?.error || 'Không ghép được Story');
      await refreshUploads();
      state.selectedInput = r.masterFileName;
      if ($('brainMediaSelect')) $('brainMediaSelect').value = r.masterFileName;
      updateBrainInputPreview(r.masterFileName);
      if (st) {
        st.textContent = `✅ Đã ghép ${r.storyPlan?.totalClipsUsed || clipNames.length} cảnh: ${r.storyPlan?.narrativeArc || r.masterFileName}`;
      }
      renderBrainLogs([
        `📖 AI Story Director (${r.storyPlan?.modelTiering?.clipClassifier} → ${r.storyPlan?.modelTiering?.storySequencer}): ${r.storyPlan?.narrativeArc}`,
        `✅ Đã tạo Master Clip "${r.masterFileName}" (${r.masterProbe?.durationSec || 0}s) và nạp vào Bộ Não!`
      ]);
      showToast('📖 AI Story Director đã ghép câu chuyện! Bấm Đo lường hoặc Kích hoạt Bộ Não ngay.');
    } catch (err) {
      if (st) st.textContent = `❌ ${err.message}`;
      showToast(`Lỗi AI Story Director: ${err.message}`);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  async function measureBrainOnly() {
    const target = $('brainMediaSelect')?.value || state.selectedInput;
    if (!target) {
      showToast('Hãy kéo thả hoặc chọn 1 video trước!');
      return;
    }
    $('btnBrainMeasureOnly').disabled = true;
    $('btnBrainExecute').disabled = true;
    $('brainStatusBadge').textContent = 'Đang đo lường...';
    $('brainActionHeadline').textContent = '👁️ Bộ Não AI đang quan sát hình ảnh, chấm độ giản dị & lên Storyboard...';
    setBrainPhase('vision', true);
    launchVideoPacketToBrain(target);
    renderBrainLogs([`Đang quét khung hình, đo độ giản dị & âm thanh của ${target}...`]);

    try {
      const directorMode = $('brainDirectorMode')?.value || state.brain.directorMode || 'auto';
      const videoTitle = $('brainVideoTitleInput')?.value.trim() || '';
      const videoGoal = $('brainGoalSelect')?.value || 'auto';
      const brollPolicy = $('brainBrollPolicySelect')?.value || 'authentic_only';
      const subtitleTheme = $('brainSubThemeSelect')?.value || 'auto';
      const textStyle = $('brainTextStyleSelect')?.value || 'auto';
      const useKnowledgeBase = $('brainUseKnowledgeToggle') ? $('brainUseKnowledgeToggle').checked : true;
      const photoPrompt = $('brainPhotoPromptInput')?.value.trim() || '';
      const photoDurationSec = Number($('brainPhotoDurationSelect')?.value) || 10;
      const photoCameraMove = $('brainPhotoCameraSelect')?.value || 'auto';
      const photoKey = `${state.brain.mediaMode || 'video'}|${photoPrompt}|${photoDurationSec}|${photoCameraMove}`;
      const briefKey = `${videoGoal}|${brollPolicy}|${directorMode}|${subtitleTheme}|${textStyle}|${useKnowledgeBase}`;
      const brollNames = getSelectedBrainBrollNames();
      const res = await api('/api/brain/measure', {
        method: 'POST',
        body: JSON.stringify({
          inputName: target,
          directorMode,
          brollNames,
          videoTitle,
          videoGoal,
          brollPolicy,
          subtitleTheme,
          textStyle,
          useKnowledgeBase,
          mediaMode: state.brain.mediaMode || 'video',
          photoPrompt,
          photoDurationSec,
          photoCameraMove
        })
      });
      if (res.plan) {
        res.plan._forFile = target;
        res.plan._titleKey = videoTitle;
        res.plan._photoKey = photoKey;
        res.plan._briefKey = briefKey;
      }
      setBrainPhase('planning', false);
      renderBrainPlan(res.plan);
      renderBrainLogs([...(res.plan.reasoningSteps || []), '✅ Đã xong đo lường & Storyboard! Chọn B-Roll / tỷ lệ nếu muốn rồi bấm Kích Hoạt Bộ Não.']);
      $('brainStatusBadge').textContent = 'Đã có khuyến nghị';
      $('brainActionHeadline').textContent = `🎯 ${res.plan.categoryLabel} — Độ chuyên nghiệp dự kiến ${res.plan.proScoreAfter || 9.1}/10`;
      showToast('Bộ Não AI đã đo lường xong!');
    } catch (err) {
      setBrainPhase('', false);
      $('brainStatusBadge').textContent = 'Lỗi đo lường';
      showToast(`Lỗi đo lường: ${err.message}`);
    } finally {
      $('btnBrainMeasureOnly').disabled = false;
      $('btnBrainExecute').disabled = false;
    }
  }

  function formatEtaLabel(sec) {
    const s = Math.max(0, Math.round(Number(sec) || 0));
    if (s < 60) return `${s} giây`;
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem > 0 ? `${m} phút ${rem} giây` : `${m} phút`;
  }

  async function startBrainAutopilot() {
    const target = $('brainMediaSelect')?.value || state.selectedInput;
    if (!target) {
      showToast('Hãy kéo thả hoặc chọn 1 video trước!');
      return;
    }
    state.brain.running = true;
    $('btnBrainMeasureOnly').disabled = true;
    $('btnBrainExecute').disabled = true;
    if ($('brainDoneNoticeBar')) $('brainDoneNoticeBar').classList.remove('active');
    if ($('brainPreviewActions')) $('brainPreviewActions').style.display = 'none';
    if ($('brainQcCard')) $('brainQcCard').style.display = 'none';
    if ($('brainPreviewPlayer')) {
      $('brainPreviewPlayer').pause();
      $('brainPreviewPlayer').removeAttribute('src');
      $('brainPreviewPlayer').style.display = 'none';
    }
    if ($('brainPreviewEmpty')) $('brainPreviewEmpty').style.display = 'flex';
    const isCloudHost = /onrender\.com|railway|herokuapp/i.test(window.location.hostname || '');
    const isPhotoReq = state.brain.mediaMode === 'photo' || /\.(png|jpe?g|webp)$/i.test(target);
    const photoDurationSec = Number($('brainPhotoDurationSelect')?.value) || 10;
    const srcDur = isPhotoReq ? photoDurationSec : (Number(state.currentProbe?.durationSec) || 15);
    const initialEstSec = Math.max(15, Math.round(srcDur * (isCloudHost ? 4.5 : 1.5) + 16));

    state.brain.livePct = 5;
    if ($('brainProgressWrap')) $('brainProgressWrap').style.display = 'flex';
    if ($('brainProgressBar')) $('brainProgressBar').style.width = '5%';
    if ($('brainProgressPct')) $('brainProgressPct').textContent = '5%';
    if ($('brainEtaText')) $('brainEtaText').textContent = `Đã chạy: 0 giây • Dự kiến xong sau ~${formatEtaLabel(initialEstSec)}`;
    $('brainStatusBadge').textContent = `5% (~còn ${formatEtaLabel(initialEstSec)})`;
    $('brainActionHeadline').textContent = isPhotoReq
      ? '🖼️ Bộ Não AI đang biến ảnh thành video, tạo chuyển động & lên kịch bản...'
      : '🧠 Đạo Diễn AI đang tạo B-Roll, Punch-In, SFX & dựng video...';
    setBrainPhase('vision', true);
    launchVideoPacketToBrain(target);
    renderBrainLogs([`🧠 Khởi động Đạo Diễn AI tự hành cho ${target}...`]);

    try {
      const directorMode = $('brainDirectorMode')?.value || state.brain.directorMode || 'auto';
      const videoTitle = $('brainVideoTitleInput')?.value.trim() || '';
      const videoGoal = $('brainGoalSelect')?.value || 'auto';
      const brollPolicy = $('brainBrollPolicySelect')?.value || 'authentic_only';
      const subtitleTheme = $('brainSubThemeSelect')?.value || 'auto';
      const textStyle = $('brainTextStyleSelect')?.value || 'auto';
      const useKnowledgeBase = $('brainUseKnowledgeToggle') ? $('brainUseKnowledgeToggle').checked : true;
      const photoPrompt = $('brainPhotoPromptInput')?.value.trim() || '';
      const photoCameraMove = $('brainPhotoCameraSelect')?.value || 'auto';
      const photoKey = `${state.brain.mediaMode || 'video'}|${photoPrompt}|${photoDurationSec}|${photoCameraMove}`;
      const briefKey = `${videoGoal}|${brollPolicy}|${directorMode}|${subtitleTheme}|${textStyle}|${useKnowledgeBase}`;
      const brollNames = getSelectedBrainBrollNames();
      const selTpl = state.brain.selectedTemplate;
      const canReusePlan = Boolean(
        state.brain.lastPlan &&
        state.brain.lastPlan._forFile === target &&
        (state.brain.lastPlan._titleKey || '') === videoTitle &&
        (state.brain.lastPlan._photoKey || '') === photoKey &&
        (!state.brain.lastPlan._briefKey || state.brain.lastPlan._briefKey === briefKey)
      );
      const startRes = await api('/api/brain/autopilot', {
        method: 'POST',
        body: JSON.stringify({
          inputName: target,
          videoTitle,
          videoGoal,
          brollPolicy,
          subtitleTheme,
          textStyle,
          useKnowledgeBase,
          selectedHookId: state.brain.selectedHookId || '',
          hookLeadOverride: state.brain.hookLeadOverride || null,
          mediaMode: state.brain.mediaMode || 'video',
          photoPrompt,
          photoDurationSec,
          photoCameraMove,
          ratioMode: state.brain.ratioMode || 'auto',
          bgmDecision: $('brainBgmSelect')?.value || state.brain.bgmDecision || 'auto',
          transitionMood: state.brain.transitionMood || 'auto',
          transitionStyleOverride: $('brainTransitionOverride')?.value || state.brain.transitionStyleOverride || 'auto',
          templateOverride: selTpl
            ? {
                id: selTpl.id,
                title: selTpl.title,
                effectPreset: selTpl.effectPreset,
                transitionStyle: selTpl.transitionStyle,
                secondaryTransition: selTpl.secondaryTransition,
                videoEffect: selTpl.videoEffect,
                subTheme: selTpl.subTheme,
                titleAnim: selTpl.titleAnim,
                stickerBadge: selTpl.stickerBadge,
                hookText: selTpl.hookText,
                watermarkText: selTpl.watermarkText,
                speed: selTpl.speed,
                logoEndCard: selTpl.logoEndCard
              }
            : null,
          voiceoverMode: $('brainVoiceoverMode')?.value || state.brain.voiceoverMode || 'auto',
          voiceoverScript: $('brVoiceoverScriptInput')?.value.trim() || '',
          fastPreset: $('brainFastPreset')?.checked !== false,
          directorMode,
          brollNames,
          enableDirector: true,
          enableBroll: $('brainEnableBroll')?.checked !== false,
          enablePunchIn: $('brainEnablePunchIn')?.checked !== false,
          enableSfx: $('brainEnableSfx')?.checked !== false,
          enableLogoEndCard: Boolean($('brainEnableLogoCard')?.checked),
          planOverride: canReusePlan ? state.brain.lastPlan : null
        })
      });

      while (true) {
        await new Promise((r) => setTimeout(r, 1100));
        const { job } = await api(`/api/jobs/${encodeURIComponent(startRes.jobId)}`);
        if (job.brainPlan) {
          job.brainPlan._forFile = target;
          renderBrainPlan(job.brainPlan);
        }
        if (job.brainPhase) setBrainPhase(job.brainPhase, job.status === 'running');
        if (job.logs?.length) renderBrainLogs(job.logs);
        if (job.progressText && job.status !== 'error') {
          $('brainActionHeadline').textContent = String(job.progressText).slice(0, 150);
        }

        const pct = typeof job.progressPct === 'number' ? job.progressPct : 10;
        state.brain.livePct = pct;
        const elapsed = Number(job.elapsedSec) || 0;
        const fallbackEta = Math.max(6, initialEstSec - elapsed);
        const shownEta = job.etaSec > 0 ? job.etaSec : fallbackEta;
        const etaLabel = formatEtaLabel(shownEta);
        if ($('brainProgressBar')) $('brainProgressBar').style.width = `${pct}%`;
        if ($('brainProgressPct')) $('brainProgressPct').textContent = `${pct}%`;
        if ($('brainEtaText') && job.status === 'running') {
          $('brainEtaText').textContent = `Đã chạy: ${formatEtaLabel(elapsed)} • Dự kiến xong sau ~${etaLabel}`;
          $('brainStatusBadge').textContent = `${pct}% (~còn ${etaLabel})`;
        }

        if (job.status === 'done') {
          state.brain.running = false;
          state.brain.livePct = 100;
          setBrainPhase('done', false);
          if ($('brainProgressBar')) $('brainProgressBar').style.width = '100%';
          if ($('brainProgressPct')) $('brainProgressPct').textContent = '100%';
          if ($('brainEtaText')) $('brainEtaText').textContent = `✅ Hoàn tất sau ${formatEtaLabel(elapsed)}`;
          if ($('sigOutputNode')) $('sigOutputNode').textContent = `🎬 ${job.result.outputName}`;
          $('brainStatusBadge').textContent = 'Hoàn tất 100%';
          $('brainActionHeadline').textContent = `✅ Bộ Não AI đã tự dựng xong: ${job.result.outputName}`;
          state.brain.lastResult = job.result;
          state.latestResult = job.result;
          if ($('brainPreviewPlayer')) {
            $('brainPreviewPlayer').src = job.result.outputUrl;
            $('brainPreviewPlayer').style.display = 'block';
            $('brainPreviewPlayer').load();
          }
          if ($('brainPreviewEmpty')) $('brainPreviewEmpty').style.display = 'none';
          if ($('brainPreviewActions')) $('brainPreviewActions').style.display = 'flex';
          if ($('btnBrainDownload')) {
            $('btnBrainDownload').href = `${job.result.outputUrl}?download=1`;
            $('btnBrainDownload').setAttribute('download', job.result.outputName);
            $('btnBrainDownload').style.display = 'inline-flex';
          }
          displayExportResult(job.result, job.result.outputName);
          try {
            applyBrainPlanToEditor(job.result.brainPlan, job.result.appliedRatio);
            await saveCurrentProject('done', job.result.outputName);
          } catch (_) {}
          if ($('brainQcCard') && job.result.qcReport) {
            const qc = job.result.qcReport;
            $('brainQcCard').style.display = 'flex';
            if ($('brainQcScoreBadge')) {
              const aesTxt = qc.aestheticScore !== undefined ? ` • Thẩm mỹ ${qc.aestheticScore}/10` : '';
              $('brainQcScoreBadge').textContent = qc.passed ? `✅ ${qc.score}/10 Đạt chuẩn${aesTxt}` : `⚠️ ${qc.score}/10${aesTxt}`;
              $('brainQcScoreBadge').className = qc.passed ? 'badge badge-green' : 'badge badge-purple';
            }
            if ($('brainQcSummary')) $('brainQcSummary').textContent = qc.summary || '';
            if ($('brainQcChecks') && Array.isArray(qc.checks)) {
              $('brainQcChecks').innerHTML = qc.checks
                .map((c) => `<span class="qc-check-pill ${c.passed ? '' : 'fail'}">${c.passed ? '✓' : '✕'} ${escapeHtml(c.label)}: ${escapeHtml(c.value)}</span>`)
                .join('');
            }
            if ($('brainQcSources')) {
              const srcs = Array.isArray(job.result.brollSources) ? job.result.brollSources : [];
              const srcLabelMap = {
                user_asset: 'Tư liệu bạn nạp',
                source_bcam: 'Cắt cảnh từ video gốc',
                tracked_crop: 'Cận cảnh crop bám chủ thể (video gốc)',
                wikimedia_stock: 'Ảnh thư viện thật',
                ai_generated: 'AI minh họa (đã Vision Gate)'
              };
              $('brainQcSources').textContent = srcs.length
                ? `Nguồn minh họa thực tế: ${srcs.map((s) => `${s.topic} [${srcLabelMap[s.isTrackedCrop ? 'tracked_crop' : s.sourceType] || s.sourceType}]`).join(' • ')}`
                : 'Nguồn hình ảnh: 100% cảnh quay gốc của bạn.';
            }
          }
          if ($('brainDoneFileLabel')) $('brainDoneFileLabel').textContent = job.result.outputName;
          if ($('brainDoneNoticeBar')) $('brainDoneNoticeBar').classList.add('active');
          showToast('🧠 Video đã xong! Xem thử ở khung dây dẫn hoặc qua tab Trả Kết Quả để lấy video.');
          break;
        }
        if (job.status === 'error') {
          throw new Error(job.error || 'Bộ Não AI gặp lỗi');
        }
      }
    } catch (err) {
      setBrainPhase('', false);
      const shortMsg = String(err.message || 'Bộ Não AI gặp lỗi').replace(/\s+/g, ' ').slice(0, 160);
      $('brainStatusBadge').textContent = 'Lỗi xử lý';
      $('brainActionHeadline').textContent = `❌ ${shortMsg}`;
      showToast(`Bộ Não AI lỗi: ${shortMsg}`);
    } finally {
      state.brain.running = false;
      $('btnBrainMeasureOnly').disabled = false;
      $('btnBrainExecute').disabled = false;
      if ($('btnBrainProceed')) $('btnBrainProceed').disabled = false;
    }
  }

  // ==================== AI HOOK DIRECTOR & A/B & STYLE LEARNING UI ====================
  function renderHookDirectorPanel(plan) {
    const wrap = $('brHookDirectorWrap');
    const listEl = $('brHookOptionsList');
    if (!wrap || !listEl) return;
    const hd = plan && plan.hookDirector;
    if (!hd || !Array.isArray(hd.options) || hd.options.length === 0) {
      wrap.style.display = 'none';
      return;
    }
    wrap.style.display = 'block';
    if ($('brHookAudienceBadge')) {
      $('brHookAudienceBadge').textContent = `Khán giả: ${(hd.targetAudience || 'Tổng hợp').slice(0, 38)}`;
    }
    if ($('brHookDisclaimer')) {
      $('brHookDisclaimer').textContent =
        (hd.fallbackUsed ? '⚠️ Độ tin cậy hook thấp — khuyến nghị mở đầu tự nhiên từ video gốc. ' : '') +
        (hd.rankingDisclaimer || '');
    }

    if (!state.brain.selectedHookId || !hd.options.some((o) => o.id === state.brain.selectedHookId)) {
      state.brain.selectedHookId = hd.selectedHookId || hd.options[0].id;
    }

    const activeSubject = plan.coreEntity || plan.detectedSubject || '';
    listEl.innerHTML = hd.options.map((opt, idx) => {
      const isSelected = state.brain.selectedHookId === opt.id;
      const sc = opt.scoring?.criteria || {};
      const vh = opt.visualHook || {};
      const br = opt.continuityBridge || {};
      const visualBadge = opt.leadMode === 'prepend_visual_hook'
        ? `🎬 Visual Hook: đưa cảnh ${Number(vh.sourceStartSec || 0).toFixed(1)}s–${Number(vh.sourceEndSec || 2.2).toFixed(1)}s lên đầu (Khớp ${Math.round((vh.visualMatchScore || 0.8) * 100)}%)`
        : '🎯 Giữ cảnh mở đầu tự nhiên (0.0s)';

      return `
        <div class="hook-option-card ${isSelected ? 'is-selected' : ''}" data-hook-id="${escapeHtml(opt.id)}">
          <div class="hook-card-head">
            <div style="display:flex; gap:6px; align-items:center; flex-wrap:wrap;">
              <button type="button" class="chip-btn ${isSelected ? 'active' : ''}" data-hook-select="${escapeHtml(opt.id)}" style="padding:3px 9px; font-size:11px;">
                ${isSelected ? '✅ Đang chọn mở đầu này' : `Chọn phương án #${idx + 1}`}
              </button>
              <span class="badge badge-purple" style="font-size:10.5px;">${escapeHtml(opt.styleLabel || opt.hookStyle)}</span>
            </div>
            <span class="badge badge-cyan" style="font-size:10.5px;">Điểm nội bộ: ${escapeHtml(String(opt.scoring?.internalScore ?? '8.0'))}/10</span>
          </div>
          <input type="text" class="hook-copy-input" data-hook-input="${escapeHtml(opt.id)}" value="${escapeHtml(opt.hookText || '')}" />
          <div style="font-size:11px; color:var(--cyan-400); line-height:1.4;">
            ${escapeHtml(visualBadge)} • ${escapeHtml(vh.visualVerifyReason || opt.whySelected || '')}
          </div>
          <div style="font-size:11px; color:var(--text-secondary); line-height:1.4;">
            🔗 <strong>Hook Continuity:</strong> ${escapeHtml(br.bridgeNote || 'Chuyển mượt vào phần nội dung chính')}
          </div>
          <div class="hook-score-row">
            <div class="hook-score-pill"><span>Đúng ND</span><strong>${sc.contentRelevance ?? '-'}</strong></div>
            <div class="hook-score-pill"><span>Tò mò</span><strong>${sc.curiosity ?? '-'}</strong></div>
            <div class="hook-score-pill"><span>Hình ảnh</span><strong>${sc.visualImpact ?? '-'}</strong></div>
            <div class="hook-score-pill"><span>Dễ hiểu</span><strong>${sc.clarity ?? '-'}</strong></div>
            <div class="hook-score-pill"><span>Trung thực</span><strong>${sc.authenticity ?? '-'}</strong></div>
            <div class="hook-score-pill"><span>Mạch nối</span><strong>${sc.transitionFit ?? '-'}</strong></div>
          </div>
          <div class="hook-feedback-row">
            <button type="button" class="chip-btn" data-hook-fb="like" data-fb-id="${escapeHtml(opt.id)}">👍 Thích</button>
            <button type="button" class="chip-btn" data-hook-fb="dislike" data-fb-id="${escapeHtml(opt.id)}">👎 Không thích</button>
            <button type="button" class="chip-btn" data-hook-fb="set_default" data-fb-id="${escapeHtml(opt.id)}">⭐ Đặt mặc định</button>
            <button type="button" class="chip-btn" data-hook-fb="save_favorite" data-fb-id="${escapeHtml(opt.id)}">💾 Lưu yêu thích</button>
            <button type="button" class="chip-btn" data-hook-fb="edit_hook" data-fb-id="${escapeHtml(opt.id)}">✏️ Áp dụng câu vừa sửa</button>
          </div>
        </div>
      `;
    }).join('');

    listEl.querySelectorAll('[data-hook-select]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const hid = btn.getAttribute('data-hook-select');
        const matched = hd.options.find((o) => o.id === hid);
        if (!matched) return;
        state.brain.selectedHookId = hid;
        const editedVal = listEl.querySelector(`[data-hook-input="${CSS.escape(hid)}"]`)?.value?.trim();
        state.brain.hookLeadOverride = editedVal ? { ...matched, hookText: editedVal } : matched;
        hd.selectedHookId = hid;
        renderHookDirectorPanel(plan);
        showToast(`Đã chọn mở đầu: "${(editedVal || matched.hookText).slice(0, 40)}"`);
      });
    });

    listEl.querySelectorAll('[data-hook-fb]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const action = btn.getAttribute('data-hook-fb');
        const hid = btn.getAttribute('data-fb-id');
        const matched = hd.options.find((o) => o.id === hid);
        if (!matched) return;
        const editedVal = listEl.querySelector(`[data-hook-input="${CSS.escape(hid)}"]`)?.value?.trim() || matched.hookText;
        matched.hookText = editedVal;
        if (action === 'edit_hook' || action === 'set_default') {
          state.brain.selectedHookId = hid;
          state.brain.hookLeadOverride = { ...matched, hookText: editedVal };
          if (action === 'edit_hook') renderHookDirectorPanel(plan);
        }
        try {
          await api('/api/brain/hook-feedback', {
            method: 'POST',
            body: JSON.stringify({
              action,
              hookStyle: matched.hookStyle,
              textStyle: matched.textStyle || $('brainTextStyleSelect')?.value || 'review',
              hookText: matched.hookText,
              editedHookText: editedVal,
              subject: activeSubject
            })
          });
          refreshStyleLibrarySummary();
          const msgMap = {
            like: 'Đã ghi nhận Thích — ưu tiên phong cách này ở các lần sau!',
            dislike: 'Đã ghi nhận Không thích — giảm ưu tiên phong cách này.',
            set_default: 'Đã đặt làm phong cách Hook mặc định!',
            save_favorite: 'Đã lưu vào Thư viện Phong Cách Yêu Thích!',
            edit_hook: 'Đã cập nhật câu Hook mới cho lần render này!'
          };
          showToast(msgMap[action] || 'Đã lưu phản hồi Hook!');
        } catch (err) {
          showToast(`Lỗi lưu phản hồi: ${err.message}`);
        }
      });
    });

    refreshStyleLibrarySummary();
  }

  function renderAbBatchResults(batch) {
    const wrap = $('brAbTestResultsWrap');
    const grid = $('brAbVariantsGrid');
    const sumEl = $('brAbEvaluationSummary');
    if (!wrap || !grid || !batch) return;
    state.brain.lastAbBatch = batch;
    wrap.style.display = 'block';
    if (sumEl) sumEl.textContent = batch.evaluationSummary || '';
    grid.innerHTML = (batch.variants || []).map((v) => {
      const m = v.metrics || {};
      const winBadge = batch.winningVariantId === v.id
        ? '<span class="badge badge-green" style="font-size:10px;">🏆 Giữ chân tốt nhất</span>'
        : `<span class="badge badge-cyan" style="font-size:10px;">${escapeHtml(v.hookStyle)}</span>`;
      return `
        <div class="ab-variant-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
            <strong>${escapeHtml(v.variantLabel)} (${escapeHtml(String(v.durationSec))}s)</strong>
            ${winBadge}
          </div>
          <div style="font-size:11.5px; font-weight:700; color:#f8fafc;">"${escapeHtml(v.hookText || '')}"</div>
          <div style="font-size:10.5px; color:var(--text-muted);">
            QC ${escapeHtml(String(v.qcScore ?? '-'))}/10 • ${v.leadMode === 'prepend_visual_hook' ? `Visual ${Number(v.sourceStartSec || 0).toFixed(1)}s` : 'Mở gốc'}
          </div>
          <div style="display:flex; gap:6px;">
            <a href="${escapeHtml(v.outputUrl)}" target="_blank" class="chip-btn" style="text-decoration:none; font-size:11px; padding:3px 8px;">▶️ Xem</a>
            <a href="${escapeHtml(v.outputUrl)}?download=1" class="chip-btn" style="text-decoration:none; font-size:11px; padding:3px 8px;">⬇️ Tải</a>
          </div>
          <div class="ab-metrics-inputs" data-ab-var="${escapeHtml(v.id)}">
            <input type="number" step="0.1" placeholder="1s giữ chân %" data-metric="retention1s" value="${m.retention1s ?? ''}" />
            <input type="number" step="0.1" placeholder="3s giữ chân %" data-metric="retention3s" value="${m.retention3s ?? ''}" />
            <input type="number" step="0.1" placeholder="Xem TB (s)" data-metric="avgWatchSec" value="${m.avgWatchSec ?? ''}" />
            <input type="number" step="0.1" placeholder="Xem hết %" data-metric="completionRate" value="${m.completionRate ?? ''}" />
          </div>
        </div>
      `;
    }).join('');
  }

  async function runHookAbTest() {
    const plan = state.brain.lastPlan;
    const target = $('brainMediaSelect')?.value || state.selectedInput;
    if (!target || !plan || !plan.hookDirector || !Array.isArray(plan.hookDirector.options)) {
      showToast('Hãy bấm Đo lường trước để AI tạo phương án Hook!');
      return;
    }
    const variants = plan.hookDirector.options.slice(0, 3).map((opt) => {
      const edited = $('brHookOptionsList')?.querySelector(`[data-hook-input="${CSS.escape(opt.id)}"]`)?.value?.trim();
      return edited ? { ...opt, hookText: edited } : opt;
    });
    if ($('btnRunHookAbTest')) $('btnRunHookAbTest').disabled = true;
    showToast(`🧪 Đang dựng ${variants.length} bản A/B Hook trên cùng thân video...`);
    try {
      const startRes = await api('/api/brain/hook-ab-render', {
        method: 'POST',
        body: JSON.stringify({
          inputName: target,
          variantHooks: variants,
          planOverride: plan,
          subtitleTheme: $('brainSubThemeSelect')?.value || 'auto',
          textStyle: $('brainTextStyleSelect')?.value || 'auto',
          ratioMode: state.brain.ratioMode || 'auto',
          brollPolicy: $('brainBrollPolicySelect')?.value || 'authentic_only'
        })
      });
      while (true) {
        await new Promise((r) => setTimeout(r, 1200));
        const { job } = await api(`/api/jobs/${encodeURIComponent(startRes.jobId)}`);
        if (job.logs?.length) renderBrainLogs(job.logs);
        if (job.progressText && $('brainActionHeadline')) $('brainActionHeadline').textContent = job.progressText;
        if (job.status === 'done') {
          renderAbBatchResults(job.result?.batch);
          showToast('✅ Đã xuất xong các bản A/B Hook!');
          break;
        }
        if (job.status === 'error') throw new Error(job.error || 'A/B Test thất bại');
      }
    } catch (err) {
      showToast(`Lỗi A/B Hook: ${err.message}`);
    } finally {
      if ($('btnRunHookAbTest')) $('btnRunHookAbTest').disabled = false;
    }
  }

  async function refreshStyleLibrarySummary() {
    const el = $('brStyleLearnedSummary');
    if (!el) return;
    try {
      const data = await api('/api/brain/style-library');
      const prefs = data.preferences || {};
      const refs = data.library?.references || [];
      const topStyles = Object.entries(prefs.hookStyleBoosts || {})
        .filter(([, v]) => v !== 0)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4)
        .map(([k, v]) => `${k} (${v > 0 ? '+' : ''}${v})`)
        .join(', ');
      el.textContent = `Đã học ${refs.length} mẫu nguyên tắc • Mặc định: ${prefs.defaultHookStyle || 'tự động'}${topStyles ? ` • Trọng số ưu tiên: ${topStyles}` : ''}`;
    } catch (_) {}
  }

  function bindHookDirectorEvents() {
    if ($('btnRunHookAbTest')) $('btnRunHookAbTest').addEventListener('click', runHookAbTest);
    if ($('btnEvaluateHookAbMetrics')) {
      $('btnEvaluateHookAbMetrics').addEventListener('click', async () => {
        const batch = state.brain.lastAbBatch;
        if (!batch) return;
        const variantMetrics = {};
        $('brAbVariantsGrid')?.querySelectorAll('[data-ab-var]').forEach((box) => {
          const vid = box.getAttribute('data-ab-var');
          variantMetrics[vid] = {
            retention1s: box.querySelector('[data-metric="retention1s"]')?.value,
            retention3s: box.querySelector('[data-metric="retention3s"]')?.value,
            avgWatchSec: box.querySelector('[data-metric="avgWatchSec"]')?.value,
            completionRate: box.querySelector('[data-metric="completionRate"]')?.value
          };
        });
        try {
          const res = await api('/api/brain/hook-ab-evaluate', {
            method: 'POST',
            body: JSON.stringify({ testId: batch.id, variantMetrics })
          });
          renderAbBatchResults(res.batch);
          showToast('Đã đánh giá phương án thắng cuộc theo giữ chân nền tảng!');
        } catch (err) {
          showToast(`Lỗi đánh giá: ${err.message}`);
        }
      });
    }
    if ($('btnToggleLearnStyleForm')) {
      $('btnToggleLearnStyleForm').addEventListener('click', () => {
        const f = $('brLearnStyleForm');
        if (f) f.style.display = f.style.display === 'flex' ? 'none' : 'flex';
      });
    }
    if ($('btnSaveLearnBlueprint')) {
      $('btnSaveLearnBlueprint').addEventListener('click', async () => {
        try {
          await api('/api/brain/style-library/learn', {
            method: 'POST',
            body: JSON.stringify({
              refSource: $('learnRefSourceInput')?.value.trim() || 'manual://reference',
              openingPattern: $('learnOpeningInput')?.value.trim() || '',
              copyStructure: $('learnCopyStructInput')?.value.trim() || '',
              preferredHookStyle: $('learnHookStyleSelect')?.value || 'visual',
              contentType: $('brainTextStyleSelect')?.value || 'review'
            })
          });
          if ($('brLearnStyleForm')) $('brLearnStyleForm').style.display = 'none';
          refreshStyleLibrarySummary();
          showToast('📚 Đã lưu nguyên tắc phong cách dựng vào thư viện học!');
        } catch (err) {
          showToast(`Lỗi lưu mẫu: ${err.message}`);
        }
      });
    }
  }

  // ==================== 3-TIER KNOWLEDGE BASE & AUTO-LEARNING UI ====================
  let kbFilterStatus = 'all';
  let kbCachedStats = null;

  function renderProfileSectionsHtml(p) {
    if (!p) return '';
    const renderList = (arr) => (Array.isArray(arr) && arr.length ? arr.map((x) => `• ${escapeHtml(x)}`).join('<br/>') : '—');
    const skillsHtml = (Array.isArray(p.extractedSkills) ? p.extractedSkills : [])
      .map((sk) => {
        const badgeCls = sk.status === 'verified' ? 'badge-green' : (sk.status === 'rejected' ? 'badge-purple' : 'badge-cyan');
        const stTxt = sk.status === 'verified' ? 'Đã nhận diện' : (sk.status === 'rejected' ? 'Đã loại' : 'Cần xác minh');
        return `<div style="margin-top:4px;"><strong>${escapeHtml(sk.skillName)}</strong> <span class="badge ${badgeCls}" style="font-size:10px;">${stTxt}</span> — <span style="color:var(--text-secondary);">${escapeHtml(sk.exampleNote || '')}</span></div>`;
      })
      .join('');
    return `
      <div class="kb-profile-card">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px;">
          <div>
            <span class="badge badge-purple" style="font-size:10.5px;">${escapeHtml(p.domainLabel || p.domainId)}</span>
            <strong style="margin-left:6px; font-size:13.5px;">${escapeHtml(p.title || p.sourceFileName)}</strong>
          </div>
          <div style="display:flex; gap:6px; align-items:center;">
            <span style="font-size:11px; color:var(--text-muted);">${escapeHtml(p.sourceFileName)} • ${Number(p.probe?.durationSec || 0).toFixed(1)}s • ${escapeHtml(p.sourceModel || '')}</span>
            <button type="button" class="chip-btn" data-kb-del-profile="${escapeHtml(p.id)}" style="padding:2px 7px; font-size:11px;">🗑️</button>
          </div>
        </div>
        <div style="font-size:12px; color:var(--text-secondary);">${escapeHtml(p.summary || '')}</div>
        <div class="kb-profile-cols">
          <div class="kb-profile-sec"><strong>A. Hình ảnh</strong><br/>${renderList(p.visualStyles)}</div>
          <div class="kb-profile-sec"><strong>B. Kỹ thuật quay</strong><br/>${renderList(p.cameraTechniques)}</div>
          <div class="kb-profile-sec"><strong>C. Kỹ thuật dựng</strong><br/>${renderList(p.editingTechniques)}</div>
          <div class="kb-profile-sec"><strong>D. Hậu kỳ</strong><br/>${renderList(p.postProduction)}</div>
        </div>
        <div class="kb-profile-sec"><strong>E. Kỹ năng được tích lũy</strong>${skillsHtml || '<br/>—'}</div>
      </div>
    `;
  }

  function renderKnowledgeDashboard(stats) {
    if (!stats) return;
    kbCachedStats = stats;
    if ($('kbStatVideos')) $('kbStatVideos').textContent = String(stats.referenceVideosCount ?? 0);
    if ($('kbStatVerified')) $('kbStatVerified').textContent = String(stats.verifiedSkillsCount ?? 0);
    if ($('kbStatNeedsVerify')) $('kbStatNeedsVerify').textContent = String(stats.needsVerificationSkillsCount ?? 0);
    if ($('kbStatDomains')) $('kbStatDomains').textContent = `${stats.recognizedDomainsCount ?? 0} / 7`;

    if ($('kbDomainsGrid') && Array.isArray(stats.domainBreakdown)) {
      $('kbDomainsGrid').innerHTML = stats.domainBreakdown.map((d) => `
        <div class="kb-domain-pill ${d.videoCount > 0 ? 'has-data' : ''}">
          <div style="display:flex; justify-content:space-between; align-items:center;">
            <strong>${escapeHtml(d.viLabel)}</strong>
            <span class="badge ${d.videoCount > 0 ? 'badge-cyan' : 'badge-purple'}" style="font-size:10px;">${d.videoCount} video</span>
          </div>
          <span style="font-size:10.5px; color:var(--text-muted);">${escapeHtml(d.standards || '')}</span>
        </div>
      `).join('');
    }

    if ($('kbSharedLinksList')) {
      const links = stats.sharedSkillLinks || [];
      $('kbSharedLinksList').innerHTML = links.length
        ? links.map((l) => `
            <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:6px; padding:6px 8px; border-radius:8px; background:rgba(15,23,42,0.55);">
              <span>🔗 <strong>${escapeHtml(l.skillName)}</strong> (${escapeHtml(l.coreCategory)}) → Ngành: ${escapeHtml((l.domains || []).join(', '))}</span>
              <span class="badge ${l.status === 'verified' ? 'badge-green' : 'badge-cyan'}" style="font-size:10px;">${l.videoCount} video • ${l.status === 'verified' ? 'Đã nhận diện' : 'Cần xác minh'}</span>
            </div>
          `).join('')
        : '<div style="color:var(--text-muted);">Chưa có kỹ năng liên kết liên ngành nào — hãy phân tích thêm video mẫu để hình thành Knowledge Graph.</div>';
    }

    if ($('kbSkillsGrid')) {
      const allSkills = stats.skillsLibrary || [];
      const filtered = kbFilterStatus === 'all' ? allSkills : allSkills.filter((s) => s.status === kbFilterStatus);
      $('kbSkillsGrid').innerHTML = filtered.length
        ? filtered.map((sk) => {
            const stBadge = sk.status === 'verified'
              ? '<span class="badge badge-green" style="font-size:10px;">✅ Đã nhận diện</span>'
              : (sk.status === 'rejected'
                  ? '<span class="badge badge-purple" style="font-size:10px;">✕ Đã loại</span>'
                  : '<span class="badge badge-cyan" style="font-size:10px;">⏳ Cần xác minh</span>');
            const ex = sk.examples?.[0]?.note || '';
            return `
              <div class="kb-skill-card ${sk.status === 'verified' ? 'is-verified' : ''}">
                <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
                  <strong>${escapeHtml(sk.skillName)}</strong>
                  ${stBadge}
                </div>
                <div style="font-size:11px; color:var(--text-muted);">
                  Tầng 1: <code>${escapeHtml(sk.coreCategory)}</code> • Quan sát: <strong>${sk.videoIds?.length || 0}</strong> video • Tin cậy TB: ${Math.round((sk.avgConfidence || 0.7) * 100)}%
                </div>
                ${ex ? `<div style="font-size:11.5px; color:var(--text-secondary);">VD: ${escapeHtml(ex)}</div>` : ''}
                <div style="display:flex; gap:5px; flex-wrap:wrap; margin-top:2px;">
                  <button type="button" class="chip-btn" data-kb-skill-fb="verify" data-skill-key="${escapeHtml(sk.skillKey)}" style="padding:3px 7px; font-size:11px;">✓ Xác nhận</button>
                  <button type="button" class="chip-btn" data-kb-skill-fb="prioritize" data-skill-key="${escapeHtml(sk.skillKey)}" style="padding:3px 7px; font-size:11px;">⭐ Ưu tiên</button>
                  <button type="button" class="chip-btn" data-kb-skill-fb="reject" data-skill-key="${escapeHtml(sk.skillKey)}" style="padding:3px 7px; font-size:11px;">✕ Loại bỏ</button>
                </div>
              </div>
            `;
          }).join('')
        : '<div style="color:var(--text-muted); font-size:12px;">Chưa có kỹ năng nào ở bộ lọc này. Hãy tải video lên mục 1 để AI phân tích và trích xuất.</div>';

      $('kbSkillsGrid').querySelectorAll('[data-kb-skill-fb]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const action = btn.getAttribute('data-kb-skill-fb');
          const skillKey = btn.getAttribute('data-skill-key');
          try {
            const res = await api('/api/knowledge/skill-feedback', {
              method: 'POST',
              body: JSON.stringify({ skillKey, action })
            });
            renderKnowledgeDashboard(res.stats);
            showToast(action === 'reject' ? 'Đã loại bỏ kỹ năng khỏi gợi ý tự động.' : 'Đã xác nhận / cập nhật ưu tiên kỹ năng!');
          } catch (err) {
            showToast(`Lỗi cập nhật kỹ năng: ${err.message}`);
          }
        });
      });
    }

    if ($('kbProfilesList')) {
      const profs = stats.videoProfiles || [];
      $('kbProfilesList').innerHTML = profs.length
        ? profs.map((p) => renderProfileSectionsHtml(p)).join('')
        : '<div style="color:var(--text-muted); font-size:12px;">Chưa có Hồ sơ Kiến thức Video nào. Hãy nạp video mẫu ở mục 1!</div>';

      $('kbProfilesList').querySelectorAll('[data-kb-del-profile]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          try {
            const res = await api('/api/knowledge/profile-delete', {
              method: 'POST',
              body: JSON.stringify({ id: btn.getAttribute('data-kb-del-profile') })
            });
            renderKnowledgeDashboard(res.stats);
            showToast('Đã xóa hồ sơ & tính lại Knowledge Graph.');
          } catch (err) {
            showToast(`Lỗi xóa hồ sơ: ${err.message}`);
          }
        });
      });
    }
  }

  async function loadKnowledgeDashboard() {
    try {
      const res = await api('/api/knowledge/dashboard');
      if (res.stats) renderKnowledgeDashboard(res.stats);
    } catch (_) {}
  }

  async function startKbLearnVideo(fileName) {
    const target = fileName || $('kbSelectUploadedVideo')?.value || '';
    if (!target) {
      showToast('Hãy chọn hoặc kéo thả 1 video MP4/MOV để AI phân tích!');
      return;
    }
    if ($('btnStartKbLearn')) $('btnStartKbLearn').disabled = true;
    if ($('kbLearnProgressBox')) $('kbLearnProgressBox').style.display = 'block';
    if ($('kbLearnProgressBar')) $('kbLearnProgressBar').style.width = '8%';
    if ($('kbLearnProgressPct')) $('kbLearnProgressPct').textContent = '8%';
    if ($('kbLearnProgressText')) $('kbLearnProgressText').textContent = '1/8 Upload Engine: Đang khởi tạo...';

    try {
      const res = await api('/api/knowledge/learn-video', {
        method: 'POST',
        body: JSON.stringify({
          inputName: target,
          videoTitleHint: $('kbVideoTitleHint')?.value.trim() || '',
          domainHint: $('kbDomainHintSelect')?.value || 'auto'
        })
      });
      while (true) {
        await new Promise((r) => setTimeout(r, 1000));
        const { job } = await api(`/api/jobs/${encodeURIComponent(res.jobId)}`);
        const pct = typeof job.progressPct === 'number' ? job.progressPct : 12;
        if ($('kbLearnProgressBar')) $('kbLearnProgressBar').style.width = `${pct}%`;
        if ($('kbLearnProgressPct')) $('kbLearnProgressPct').textContent = `${pct}%`;
        if ($('kbLearnProgressText') && job.progressText) $('kbLearnProgressText').textContent = job.progressText;
        if (job.status === 'done') {
          if ($('kbLatestProfileBox') && job.result?.profile) {
            $('kbLatestProfileBox').style.display = 'block';
            $('kbLatestProfileBox').innerHTML =
              '<div class="control-label" style="margin-bottom:6px;"><span>✨ Hồ Sơ Kiến Thức Vừa Trích Xuất</span></div>' +
              renderProfileSectionsHtml(job.result.profile);
          }
          if (job.result?.stats) renderKnowledgeDashboard(job.result.stats);
          showToast('✅ AI đã giải phẫu & cập nhật Knowledge Graph!');
          break;
        }
        if (job.status === 'error') throw new Error(job.error || 'Lỗi học video');
      }
    } catch (err) {
      showToast(`Lỗi học video: ${err.message}`);
    } finally {
      if ($('btnStartKbLearn')) $('btnStartKbLearn').disabled = false;
    }
  }

  function bindKnowledgeEvents() {
    if ($('btnRefreshKnowledge')) $('btnRefreshKnowledge').addEventListener('click', loadKnowledgeDashboard);
    if ($('btnStartKbLearn')) $('btnStartKbLearn').addEventListener('click', () => startKbLearnVideo());
    document.querySelectorAll('[data-kb-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        kbFilterStatus = btn.getAttribute('data-kb-filter') || 'all';
        document.querySelectorAll('[data-kb-filter]').forEach((b) => b.classList.toggle('active', b === btn));
        if (kbCachedStats) renderKnowledgeDashboard(kbCachedStats);
      });
    });

    if ($('kbDropzone') && $('kbVideoFileInput')) {
      $('kbDropzone').addEventListener('click', () => $('kbVideoFileInput').click());
      $('kbDropzone').addEventListener('dragover', (e) => { e.preventDefault(); $('kbDropzone').classList.add('drag'); });
      $('kbDropzone').addEventListener('dragleave', () => $('kbDropzone').classList.remove('drag'));
      $('kbDropzone').addEventListener('drop', async (e) => {
        e.preventDefault();
        $('kbDropzone').classList.remove('drag');
        const file = e.dataTransfer?.files?.[0];
        if (file) {
          const uploaded = await uploadFileWithProgress(file);
          if (uploaded?.name) {
            await loadUploads();
            if ($('kbSelectUploadedVideo')) $('kbSelectUploadedVideo').value = uploaded.name;
            startKbLearnVideo(uploaded.name);
          }
        }
      });
      $('kbVideoFileInput').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (file) {
          const uploaded = await uploadFileWithProgress(file);
          if (uploaded?.name) {
            await loadUploads();
            if ($('kbSelectUploadedVideo')) $('kbSelectUploadedVideo').value = uploaded.name;
            startKbLearnVideo(uploaded.name);
          }
        }
      });
    }

    if ($('btnImportKnowledge') && $('kbImportFileInput')) {
      $('btnImportKnowledge').addEventListener('click', () => $('kbImportFileInput').click());
      $('kbImportFileInput').addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        try {
          const parsed = JSON.parse(await file.text());
          const res = await api('/api/knowledge/import', { method: 'POST', body: JSON.stringify(parsed) });
          renderKnowledgeDashboard(res.stats);
          showToast('Đã nhập Kho Kiến Thức JSON thành công!');
        } catch (err) {
          showToast(`Lỗi nhập JSON: ${err.message}`);
        }
      });
    }
  }

  // ==================== BOOTSTRAP ====================
  applyTheme(state.theme);
  initNeuralCanvas();
  renderHomeSyncedTemplates();
  initHeroBrainRenderer();
  loadLiveTemplates();
  renderWaveform(15, []);
  bindEvents();
  bindHookDirectorEvents();
  bindKnowledgeEvents();
  checkSessionAndLoad();
})();
