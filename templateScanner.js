const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { GoogleGenAI } = require('@google/genai');
const { getGeminiApiKey } = require('./envStore');

const STORE_FILENAME = 'templates_store.json';

const TREND_SOURCES = [
  { id: 'capcut', group: 'social', name: 'CapCut Explore', url: 'https://www.capcut.com/explore/popular-templates' },
  { id: 'tiktok', group: 'social', name: 'TikTok Creative Center', url: 'https://ads.tiktok.com/creative/creativeCenter/trends' },
  { id: 'reels', group: 'social', name: 'Instagram Reels', url: 'https://www.instagram.com/reels/' },
  { id: 'envato', group: 'pro', name: 'Envato Elements', url: 'https://elements.envato.com/video-templates' },
  { id: 'motionarray', group: 'pro', name: 'Motion Array', url: 'https://motionarray.com/browse/after-effects-templates/' },
  { id: 'mixkit', group: 'pro', name: 'Mixkit Templates', url: 'https://mixkit.co/free-video-templates/' },
  { id: 'canva', group: 'pro', name: 'Canva Video Ads', url: 'https://www.canva.com/templates/videos/' }
];

const PREVIEW_ASSETS = [
  '/assets/tpl_pip_expert.jpg',
  '/assets/tpl_review_broll.jpg',
  '/assets/tpl_trading_hud.jpg',
  '/assets/tpl_ecom_studio.jpg',
  '/assets/tpl_fashion_luxury.jpg',
  '/assets/tpl_podcast_studio.jpg',
  '/assets/tpl_cinema_story.jpg',
  '/assets/tpl_culinary_warm.jpg'
];

const VALID_TRANSITIONS = [
  'fade', 'dissolve', 'zoom', 'motion_blur', 'glitch', 'whip_pan',
  'light_leak', 'wipe_slide', 'slideright', 'smoothleft', 'mask_transition',
  'spin', '3d_flip', 'pull_in', 'pull_out', 'black_fade', 'white_flash',
  'circle_reveal', 'match_cut'
];

const VALID_EFFECTS = [
  'none', 'slow_motion', 'speed_ramp', 'camera_shake', 'lens_flare',
  'film_grain', 'rgb_split', 'glow_bloom', 'vhs', 'blur', 'sharpen',
  'vignette', 'particle_depth', 'light_rays'
];

const VALID_COLORS = [
  'cinematic', 'warm', 'cool', 'vintage', 'film', 'documentary', 'luxury', 'commercial'
];

const BASE_SEED_TEMPLATES = [
  {
    id: 'tpl_pip_expert_viral',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'CapCut Explore',
    sourceUrl: 'https://www.capcut.com/explore/popular-templates',
    title: 'Chuyên Gia PiP Cắt B-Roll 9:16',
    desc: 'Chuẩn TikTok viral: cảnh minh họa B-Roll full màn hình + khung diễn giả PiP góc phải & chữ Trắng-Vàng.',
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
    bgmMood: 'hot_trend_beat.mp3',
    hookText: 'Bí mật để kênh đạt 1 triệu view mỗi tháng',
    watermarkText: '@NeuralCut.AI',
    speed: 1.0,
    contrast: 1.12,
    saturation: 1.14
  },
  {
    id: 'tpl_review_broll_cutaway',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'TikTok Creative',
    sourceUrl: 'https://ads.tiktok.com/creative/creativeCenter/trends',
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
    bgmMood: 'cyber_ai_pulse.mp3',
    hookText: 'Mở hộp siêu phẩm đáng nâng cấp nhất năm nay',
    watermarkText: '@TechReview.AI',
    speed: 1.0,
    contrast: 1.1,
    saturation: 1.16
  },
  {
    id: 'tpl_trading_brief',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'CapCut Explore',
    sourceUrl: 'https://www.capcut.com/explore/new-trending-templates',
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
    bgmMood: 'chill_education.mp3',
    hookText: 'Nhịp sóng & Vùng giá cần chú ý hôm nay',
    watermarkText: '@AlphaSignal',
    speed: 1.0,
    contrast: 1.08,
    saturation: 1.06
  },
  {
    id: 'tpl_ecom_square',
    category: 'business',
    sourceGroup: 'social',
    sourcePlatform: 'TikTok Creative',
    sourceUrl: 'https://ads.tiktok.com/business/creativecenter/',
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
    bgmMood: 'hot_trend_beat.mp3',
    hookText: 'Top sản phẩm đang giảm sốc đáng mua nhất',
    watermarkText: '@BrandStudio',
    speed: 1.06,
    contrast: 1.12,
    saturation: 1.22
  },
  {
    id: 'tpl_mono_luxury',
    category: 'business',
    sourceGroup: 'pro',
    sourcePlatform: 'Envato Elements',
    sourceUrl: 'https://elements.envato.com/video-templates',
    title: 'Luxury Quiet Wealth Editorial 9:16',
    desc: 'Tone trầm sang trọng chuẩn Envato kết hợp Glow Bloom + Circle Reveal cho bất động sản, xe sang, đồng hồ.',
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
    bgmMood: 'chill_education.mp3',
    hookText: 'Thiết kế tối giản — Đẳng cấp khác biệt',
    watermarkText: 'STUDIO EDITION',
    speed: 1.0,
    contrast: 1.16,
    saturation: 0.96
  },
  {
    id: 'tpl_podcast_pro',
    category: 'tech',
    sourceGroup: 'social',
    sourcePlatform: 'Instagram Reels',
    sourceUrl: 'https://www.instagram.com/reels/',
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
    bgmMood: 'chill_education.mp3',
    hookText: 'Góc nhìn chuyên gia về tự động hóa AI',
    watermarkText: '@MindsetLab',
    speed: 1.0,
    contrast: 1.1,
    saturation: 1.04
  },
  {
    id: 'tpl_ai_cinema',
    category: 'tech',
    sourceGroup: 'pro',
    sourcePlatform: 'Motion Array',
    sourceUrl: 'https://motionarray.com/browse/after-effects-templates/',
    title: 'Film & Cinematic Showcase 16:9',
    desc: 'Phong cách điện ảnh Kodak Film chuẩn Motion Array, chuyển cảnh Fade Dissolve + Light Leak cùng Film Grain.',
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
    bgmMood: 'cyber_ai_pulse.mp3',
    hookText: 'Thế hệ Video Studio AI tiếp theo',
    watermarkText: 'NEURALCUT LABS',
    speed: 1.0,
    contrast: 1.14,
    saturation: 1.05
  },
  {
    id: 'tpl_culinary_warm',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'CapCut Explore',
    sourceUrl: 'https://www.capcut.com/explore/latest-trending-templates',
    title: 'Ẩm Thực & Quán Ăn Ấm Áp 9:16',
    desc: 'Color Warm Film tôn màu món ăn hấp dẫn (miến, phở, bún...), cắt nhịp Whip Pan nhẹ nhàng, nhạc Acoustic Warm.',
    previewImg: '/assets/tpl_culinary_warm.jpg',
    hotBadge: '🍜 FOODTOK HIT',
    hotBadgeClass: '',
    directorMode: 'review_broll',
    logoEndCard: false,
    calloutTop: 'QUÁN NGON NỨC TIẾNG',
    calloutGold: 'NHẤT ĐỊNH PHẢI THỬ',
    gradient: 'linear-gradient(135deg, #78350f 0%, #d97706 65%, #1e293b 100%)',
    ratio: '9:16',
    stylePreset: 'product_review',
    effectPreset: 'warm',
    transitionStyle: 'light_leak',
    secondaryTransition: 'fade',
    videoEffect: 'glow_bloom',
    titleAnim: 'pop_bounce',
    stickerBadge: 'hot_trend',
    subTheme: 'tiktok_gold',
    bgmMood: 'acoustic_warm.mp3',
    hookText: 'Trải nghiệm ẩm thực chuẩn vị gây nghiện',
    watermarkText: '@Foodie.VN',
    speed: 1.0,
    contrast: 1.08,
    saturation: 1.24
  },
  {
    id: 'tpl_speed_montage_capcut',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'CapCut Explore',
    sourceUrl: 'https://www.capcut.com/explore/popular-templates',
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
    bgmMood: 'hot_trend_beat.mp3',
    hookText: 'Biến hình cực mượt theo từng nhịp beat',
    watermarkText: '@BeatCut.AI',
    speed: 1.08,
    contrast: 1.14,
    saturation: 1.2
  },
  {
    id: 'tpl_news_split_16_9',
    category: 'tech',
    sourceGroup: 'pro',
    sourcePlatform: 'Mixkit Templates',
    sourceUrl: 'https://mixkit.co/free-video-templates/',
    title: 'Breaking Tech & AI News 16:9',
    desc: 'Bản tin YouTube công nghệ chuẩn Mixkit: HUD phân tích tin tức + khung chuyên gia + phụ đề rõ nét.',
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
    bgmMood: 'cyber_ai_pulse.mp3',
    hookText: 'Toàn cảnh công nghệ mới thay đổi cuộc chơi',
    watermarkText: 'TECH INSIGHT',
    speed: 1.0,
    contrast: 1.12,
    saturation: 1.08
  },
  {
    id: 'tpl_brand_lookbook_1_1',
    category: 'business',
    sourceGroup: 'pro',
    sourcePlatform: 'Canva Video Ads',
    sourceUrl: 'https://www.canva.com/templates/videos/',
    title: 'Lookbook Thời Trang Vuông 1:1',
    desc: 'Khung 1:1 chuẩn Facebook/Instagram Ads từ Canva Business, màu Vintage Film + Light Leak tôn trọn chất liệu.',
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
    bgmMood: 'acoustic_warm.mp3',
    hookText: 'Bộ sưu tập mới nhất — Số lượng giới hạn',
    watermarkText: '@LuxuryAtelier',
    speed: 1.0,
    contrast: 1.14,
    saturation: 1.02
  },
  {
    id: 'tpl_story_documentary',
    category: 'tech',
    sourceGroup: 'pro',
    sourcePlatform: 'Mixkit Templates',
    sourceUrl: 'https://mixkit.co/free-video-templates/',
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
    bgmMood: 'acoustic_warm.mp3',
    hookText: 'Bài học thay đổi tư duy mà bạn cần nghe hôm nay',
    watermarkText: '@DeepStory',
    speed: 1.0,
    contrast: 1.06,
    saturation: 0.95
  }
];

const CURATED_EXPANSION_BANK = [
  {
    id: 'tpl_sync_capcut_broll_food',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'CapCut Explore',
    sourceUrl: 'https://www.capcut.com/explore/popular-templates',
    title: 'Bán Đồ Ăn / Miến Bún Review Cận Cảnh',
    desc: 'Chuyên biệt cho video quay quán ăn, bán miến/phở: giữ giọng thật 1.0x, tự chèn cận cảnh món ăn + nhạc Acoustic êm.',
    previewImg: '/assets/tpl_culinary_warm.jpg',
    pipInsetImg: '/assets/tpl_pip_expert.jpg',
    pipLabel: 'TASTE',
    hotBadge: '🍜 QUÁN ĂN HOT',
    hotBadgeClass: '',
    directorMode: 'review_broll',
    logoEndCard: false,
    calloutTop: 'SỢI DAI NGON ĐẬM VỊ',
    calloutGold: 'KHÁCH ĂN KHEN NGON',
    gradient: 'linear-gradient(135deg, #92400e 0%, #d97706 100%)',
    ratio: '9:16',
    stylePreset: 'product_review',
    effectPreset: 'warm',
    transitionStyle: 'fade',
    secondaryTransition: 'light_leak',
    videoEffect: 'glow_bloom',
    titleAnim: 'pop_bounce',
    stickerBadge: 'hot_trend',
    subTheme: 'tiktok_gold',
    bgmMood: 'acoustic_warm.mp3',
    hookText: 'Ăn thử một tô là nhớ mãi hương vị truyền thống',
    watermarkText: '@AmThucViet',
    speed: 1.0,
    contrast: 1.08,
    saturation: 1.2
  },
  {
    id: 'tpl_sync_tiktok_3d_flip',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'TikTok Creative',
    sourceUrl: 'https://ads.tiktok.com/creative/creativeCenter/trends',
    title: 'TikTok Lật Thẻ 3D Flip + Beat Drop',
    desc: 'Mẫu trend TikTok Creative Center: mở đầu 3D Flip mạnh mẽ chuyển qua Whip Pan, hợp thời trang & phụ kiện.',
    previewImg: '/assets/tpl_fashion_luxury.jpg',
    hotBadge: '🔥 3D FLIP TREND',
    hotBadgeClass: '',
    directorMode: 'montage_fast',
    logoEndCard: true,
    calloutTop: 'OUTFIT XU HƯỚNG 2026',
    calloutGold: 'LÊN DÁNG CỰC SANG',
    gradient: 'linear-gradient(135deg, #1e1b4b 0%, #7c3aed 100%)',
    ratio: '9:16',
    stylePreset: 'tiktok_viral',
    effectPreset: 'commercial',
    transitionStyle: '3d_flip',
    secondaryTransition: 'whip_pan',
    videoEffect: 'sharpen',
    titleAnim: 'pop_bounce',
    stickerBadge: 'new_drop',
    subTheme: 'tiktok_gold',
    bgmMood: 'hot_trend_beat.mp3',
    hookText: 'Biến hóa phong cách chỉ với 1 chi tiết nhỏ',
    watermarkText: '@StyleTrend',
    speed: 1.06,
    contrast: 1.12,
    saturation: 1.15
  },
  {
    id: 'tpl_sync_reels_minimal_quote',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'Instagram Reels',
    sourceUrl: 'https://www.instagram.com/reels/',
    title: 'Reels Triết Lý & Kinh Doanh Nhẹ Nhàng',
    desc: 'Lấy cảm hứng từ Reels viral: chuyển cảnh mờ êm Smooth Left + Lens Flare nhẹ, giữ tông chữ sạch sang trọng.',
    previewImg: '/assets/tpl_cinema_story.jpg',
    hotBadge: '✨ REELS VIRAL',
    hotBadgeClass: 'pro',
    directorMode: 'pip_expert',
    logoEndCard: false,
    calloutTop: 'BÀI HỌC KINH DOANH',
    calloutGold: 'TƯ DUY KHÁC BIỆT',
    gradient: 'linear-gradient(135deg, #0f172a 0%, #334155 100%)',
    ratio: '9:16',
    stylePreset: 'podcast_news',
    effectPreset: 'film',
    transitionStyle: 'smoothleft',
    secondaryTransition: 'fade',
    videoEffect: 'lens_flare',
    titleAnim: 'fade_smooth',
    stickerBadge: 'none',
    subTheme: 'classic_white',
    bgmMood: 'chill_education.mp3',
    hookText: 'Điều người thành công luôn làm mỗi sáng',
    watermarkText: '@FounderNote',
    speed: 1.0,
    contrast: 1.06,
    saturation: 0.96
  },
  {
    id: 'tpl_sync_envato_cyber_hud',
    category: 'tech',
    sourceGroup: 'pro',
    sourcePlatform: 'Envato Elements',
    sourceUrl: 'https://elements.envato.com/video-templates',
    title: 'Envato Cyber Opener & SaaS Demo 16:9',
    desc: 'Template phong cách After Effects từ Envato: Glitch + RGB Split + Particle Depth cho video giới thiệu phần mềm AI.',
    previewImg: '/assets/tpl_review_broll.jpg',
    pipInsetImg: '/assets/tpl_trading_hud.jpg',
    pipLabel: 'UI DEMO',
    hotBadge: '💎 ENVATO PRO',
    hotBadgeClass: 'pro',
    directorMode: 'review_broll',
    logoEndCard: true,
    calloutTop: 'CÔNG NGHỆ TỰ ĐỘNG HÓA',
    calloutGold: 'TĂNG TỐC X10 HIỆU SUẤT',
    gradient: 'linear-gradient(135deg, #082f49 0%, #0284c7 100%)',
    ratio: '16:9',
    stylePreset: 'cinematic_tech',
    effectPreset: 'cool',
    transitionStyle: 'glitch',
    secondaryTransition: 'mask_transition',
    videoEffect: 'particle_depth',
    titleAnim: 'slide_up',
    stickerBadge: 'new_drop',
    subTheme: 'neon_cyan',
    bgmMood: 'cyber_ai_pulse.mp3',
    hookText: 'Nền tảng AI thế hệ mới dành cho đội ngũ sáng tạo',
    watermarkText: 'ENVATO TECH',
    speed: 1.0,
    contrast: 1.14,
    saturation: 1.12
  },
  {
    id: 'tpl_sync_motionarray_whip_pro',
    category: 'business',
    sourceGroup: 'pro',
    sourcePlatform: 'Motion Array',
    sourceUrl: 'https://motionarray.com/browse/after-effects-templates/',
    title: 'Motion Array Dynamic Commercial 9:16',
    desc: 'Chuyển cảnh Pull-In & Spin mượt chuẩn Premiere/AE từ Motion Array, chuyên quay Bất động sản & Nội thất cao cấp.',
    previewImg: '/assets/tpl_pip_expert.jpg',
    hotBadge: '⚡ MOTION ARRAY',
    hotBadgeClass: 'pro',
    directorMode: 'review_broll',
    logoEndCard: true,
    calloutTop: 'KHÔNG GIAN ĐẲNG CẤP',
    calloutGold: 'KIẾN TRÚC HIỆN ĐẠI',
    gradient: 'linear-gradient(135deg, #1e293b 0%, #0ea5e9 100%)',
    ratio: '9:16',
    stylePreset: 'cinematic_tech',
    effectPreset: 'luxury',
    transitionStyle: 'pull_in',
    secondaryTransition: 'spin',
    videoEffect: 'light_rays',
    titleAnim: 'slide_up',
    stickerBadge: 'best_seller',
    subTheme: 'classic_white',
    bgmMood: 'cyber_ai_pulse.mp3',
    hookText: 'Khám phá căn hộ chuẩn sống thượng lưu ngay trung tâm',
    watermarkText: 'LUXURY LIVING',
    speed: 1.0,
    contrast: 1.12,
    saturation: 1.05
  },
  {
    id: 'tpl_sync_mixkit_clean_promo',
    category: 'business',
    sourceGroup: 'pro',
    sourcePlatform: 'Mixkit Templates',
    sourceUrl: 'https://mixkit.co/free-video-templates/',
    title: 'Mixkit Clean Product Slide 1:1',
    desc: 'Thiết kế sạch, dễ đọc trên bảng tin Facebook/Shopee Video theo phong cách Mixkit: Wipe Slide + Match Cut.',
    previewImg: '/assets/tpl_ecom_studio.jpg',
    hotBadge: '🎯 MIXKIT ADS',
    hotBadgeClass: '',
    directorMode: 'montage_fast',
    logoEndCard: true,
    calloutTop: 'ƯU ĐÃI ĐẶC BIỆT',
    calloutGold: 'MIỄN PHÍ VẬN CHUYỂN',
    gradient: 'linear-gradient(135deg, #1d4ed8 0%, #9333ea 100%)',
    ratio: '1:1',
    stylePreset: 'product_review',
    effectPreset: 'commercial',
    transitionStyle: 'wipe_slide',
    secondaryTransition: 'match_cut',
    videoEffect: 'sharpen',
    titleAnim: 'pop_bounce',
    stickerBadge: 'sale_deal',
    subTheme: 'tiktok_gold',
    bgmMood: 'hot_trend_beat.mp3',
    hookText: 'Sản phẩm bán chạy số 1 tuần này — Xem ngay!',
    watermarkText: '@ShopOfficial',
    speed: 1.04,
    contrast: 1.1,
    saturation: 1.18
  },
  {
    id: 'tpl_sync_canva_business_pitch',
    category: 'business',
    sourceGroup: 'pro',
    sourcePlatform: 'Canva Video Ads',
    sourceUrl: 'https://www.canva.com/templates/videos/',
    title: 'Canva Doanh Nghiệp & Khóa Học 16:9',
    desc: 'Phong cách thuyết trình gọn gàng chuẩn Canva: Slide Right + PiP giảng viên góc phải, giữ nguyên âm thanh rõ.',
    previewImg: '/assets/tpl_podcast_studio.jpg',
    pipInsetImg: '/assets/tpl_trading_hud.jpg',
    pipLabel: 'SLIDE',
    hotBadge: '🎓 CANVA PRO',
    hotBadgeClass: 'pro',
    directorMode: 'pip_expert',
    logoEndCard: true,
    calloutTop: 'CHIẾN LƯỢC TĂNG TRƯỞNG',
    calloutGold: '3 BƯỚC ÁP DỤNG NGAY',
    gradient: 'linear-gradient(135deg, #0369a1 0%, #3b82f6 100%)',
    ratio: '16:9',
    stylePreset: 'podcast_news',
    effectPreset: 'documentary',
    transitionStyle: 'slideright',
    secondaryTransition: 'fade',
    videoEffect: 'sharpen',
    titleAnim: 'slide_up',
    stickerBadge: 'none',
    subTheme: 'classic_white',
    bgmMood: 'chill_education.mp3',
    hookText: 'Lộ trình 3 bước xây hệ thống bán hàng tự động',
    watermarkText: '@AcademyPro',
    speed: 1.0,
    contrast: 1.08,
    saturation: 1.04
  },
  {
    id: 'tpl_sync_tiktok_vhs_retro',
    category: 'short',
    sourceGroup: 'social',
    sourcePlatform: 'TikTok Creative',
    sourceUrl: 'https://ads.tiktok.com/creative/creativeCenter/trends',
    title: 'Retro Y2K & VHS Nostalgia 9:16',
    desc: 'Trend hoài niệm Y2K đang bùng nổ trên TikTok/Reels: bộ lọc VHS + Light Leak + màu Film ấm.',
    previewImg: '/assets/tpl_cinema_story.jpg',
    hotBadge: '📼 Y2K TREND',
    hotBadgeClass: '',
    directorMode: 'montage_fast',
    logoEndCard: false,
    calloutTop: 'KÝ ỨC THANH XUÂN',
    calloutGold: 'MÀU PHIM HOÀI NIỆM',
    gradient: 'linear-gradient(135deg, #701a75 0%, #c026d3 100%)',
    ratio: '9:16',
    stylePreset: 'cinematic_tech',
    effectPreset: 'vintage',
    transitionStyle: 'light_leak',
    secondaryTransition: 'white_flash',
    videoEffect: 'vhs',
    titleAnim: 'fade_smooth',
    stickerBadge: 'hot_trend',
    subTheme: 'classic_white',
    bgmMood: 'acoustic_warm.mp3',
    hookText: 'Một chút màu hoài niệm giữa nhịp sống vội vã',
    watermarkText: '@RetroFilm',
    speed: 1.0,
    contrast: 1.05,
    saturation: 0.9
  },
  {
    id: 'tpl_sync_capcut_beauty_glow',
    category: 'business',
    sourceGroup: 'social',
    sourcePlatform: 'CapCut Explore',
    sourceUrl: 'https://www.capcut.com/explore/new-trending-templates',
    title: 'Mỹ Phẩm & Spa Glow Bloom 9:16',
    desc: 'Tôn làn da mịn mượt với hiệu ứng Glow Bloom + Circle Reveal nhẹ nhàng, phù hợp review skincare & thẩm mỹ.',
    previewImg: '/assets/tpl_fashion_luxury.jpg',
    hotBadge: '🌸 BEAUTY HOT',
    hotBadgeClass: '',
    directorMode: 'review_broll',
    logoEndCard: true,
    calloutTop: 'BÍ QUYẾT DA CĂNG BÓNG',
    calloutGold: 'CHUẨN SPA TẠI NHÀ',
    gradient: 'linear-gradient(135deg, #be185d 0%, #f472b6 100%)',
    ratio: '9:16',
    stylePreset: 'product_review',
    effectPreset: 'warm',
    transitionStyle: 'circle_reveal',
    secondaryTransition: 'dissolve',
    videoEffect: 'glow_bloom',
    titleAnim: 'fade_smooth',
    stickerBadge: 'best_seller',
    subTheme: 'classic_white',
    bgmMood: 'acoustic_warm.mp3',
    hookText: 'Chu trình dưỡng da 3 phút mỗi tối cực kỳ hiệu quả',
    watermarkText: '@BeautyGlow',
    speed: 1.0,
    contrast: 1.04,
    saturation: 1.08
  },
  {
    id: 'tpl_sync_envato_fitness_shake',
    category: 'short',
    sourceGroup: 'pro',
    sourcePlatform: 'Envato Elements',
    sourceUrl: 'https://elements.envato.com/video-templates',
    title: 'Sport / Gym Camera Shake Bass 9:16',
    desc: 'Nhịp mạnh Camera Shake + Motion Blur + Whip Pan lấy từ kho Envato Action, dành cho Gym, Xe cộ & Thể thao.',
    previewImg: '/assets/tpl_ecom_studio.jpg',
    hotBadge: '💪 ACTION PRO',
    hotBadgeClass: '',
    directorMode: 'montage_fast',
    logoEndCard: true,
    calloutTop: 'BỨT PHÁ GIỚI HẠN',
    calloutGold: 'KHÔNG BAO GIỜ BỎ CUỘC',
    gradient: 'linear-gradient(135deg, #7f1d1d 0%, #ea580c 100%)',
    ratio: '9:16',
    stylePreset: 'tiktok_viral',
    effectPreset: 'commercial',
    transitionStyle: 'whip_pan',
    secondaryTransition: 'motion_blur',
    videoEffect: 'camera_shake',
    titleAnim: 'pop_bounce',
    stickerBadge: 'hot_trend',
    subTheme: 'tiktok_gold',
    bgmMood: 'hot_trend_beat.mp3',
    hookText: '30 ngày thay đổi vóc dáng bắt đầu ngay hôm nay',
    watermarkText: '@FitForce',
    speed: 1.08,
    contrast: 1.18,
    saturation: 1.18
  }
];

function fetchPublicPage(url, timeoutMs = 5500) {
  return new Promise((resolve) => {
    try {
      const mod = url.startsWith('https') ? https : http;
      const req = mod.get(
        url,
        {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; NeuralCutTrendBot/1.0)',
            Accept: 'text/html,application/xml,text/xml;q=0.9,*/*;q=0.8'
          },
          timeout: timeoutMs
        },
        (res) => {
          if (res.statusCode !== 200) {
            res.resume();
            return resolve({ ok: false, status: res.statusCode, text: '' });
          }
          let body = '';
          res.on('data', (c) => {
            if (body.length < 180000) body += c.toString();
          });
          res.on('end', () => resolve({ ok: true, status: 200, text: body }));
        }
      );
      req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 408, text: '' }); });
      req.on('error', () => resolve({ ok: false, status: 0, text: '' }));
    } catch (_) {
      resolve({ ok: false, status: 0, text: '' });
    }
  });
}

async function harvestLivePublicSignals() {
  const headlines = [];
  const sourceLogs = [];

  // 1) Mixkit public templates page
  const mix = await fetchPublicPage('https://mixkit.co/free-video-templates/', 5000);
  if (mix.ok && mix.text) {
    const matches = Array.from(mix.text.matchAll(/<h[23][^>]*class="[^"]*item-grid-card__title[^"]*"[^>]*>([^<]+)</gi))
      .map((m) => m[1].replace(/\s+/g, ' ').trim())
      .filter((t) => t.length > 4 && t.length < 70)
      .slice(0, 8);
    if (matches.length) headlines.push(...matches.map((t) => `Mixkit: ${t}`));
    sourceLogs.push({ id: 'mixkit', status: 'live_200', found: matches.length });
  } else {
    sourceLogs.push({ id: 'mixkit', status: `http_${mix.status || 'offline'}`, found: 0 });
  }

  // 2) Google Trends Vietnam RSS (discover real trending Vietnamese subjects)
  const gtr = await fetchPublicPage('https://trends.google.com/trending/rss?geo=VN', 5000);
  if (gtr.ok && gtr.text) {
    const titles = Array.from(gtr.text.matchAll(/<title><!\[CDATA\[([^\]]+)\]\]><\/title>|<title>([^<]+)<\/title>/gi))
      .map((m) => (m[1] || m[2] || '').trim())
      .filter((t) => t && !/daily search trends/i.test(t))
      .slice(0, 8);
    if (titles.length) headlines.push(...titles.map((t) => `Trend VN: ${t}`));
    sourceLogs.push({ id: 'tiktok', status: 'vn_trends_200', found: titles.length });
  } else {
    sourceLogs.push({ id: 'tiktok', status: `http_${gtr.status || 'offline'}`, found: 0 });
  }

  // Note: CapCut/Envato/Canva/IG may return 403 to raw bots — treat respectfully without anti-bot bypass
  return { headlines, sourceLogs };
}

function getStorePath(dataDir) {
  return path.join(dataDir, STORE_FILENAME);
}

function loadTemplateStore(dataDir) {
  const p = getStorePath(dataDir);
  try {
    if (fs.existsSync(p)) {
      const parsed = JSON.parse(fs.readFileSync(p, 'utf8'));
      if (parsed && Array.isArray(parsed.templates) && parsed.templates.length > 0) {
        return parsed;
      }
    }
  } catch (_) {}

  const initial = {
    lastScanAt: new Date().toISOString(),
    scanCount: 1,
    sourceLogs: [],
    templates: BASE_SEED_TEMPLATES.map((t) => ({ ...t, isNew: false }))
  };
  saveTemplateStore(dataDir, initial);
  return initial;
}

function saveTemplateStore(dataDir, store) {
  if (!fs.existsSync(dataDir)) fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(getStorePath(dataDir), JSON.stringify(store, null, 2), 'utf8');
}

function sanitizeTemplateItem(raw, idx = 0, fallbackSource = 'CapCut Explore') {
  const ratio = ['9:16', '16:9', '1:1'].includes(raw.ratio) ? raw.ratio : '9:16';
  const category = ['short', 'tech', 'business'].includes(raw.category)
    ? raw.category
    : (ratio === '16:9' ? 'tech' : ratio === '1:1' ? 'business' : 'short');
  const transitionStyle = VALID_TRANSITIONS.includes(raw.transitionStyle) ? raw.transitionStyle : 'whip_pan';
  const secondaryTransition = VALID_TRANSITIONS.includes(raw.secondaryTransition) ? raw.secondaryTransition : 'zoom';
  const videoEffect = VALID_EFFECTS.includes(raw.videoEffect) ? raw.videoEffect : 'sharpen';
  const effectPreset = VALID_COLORS.includes(raw.effectPreset) ? raw.effectPreset : 'commercial';
  const directorMode = ['review_broll', 'pip_expert', 'montage_fast'].includes(raw.directorMode)
    ? raw.directorMode
    : 'review_broll';
  const bgmMood = ['hot_trend_beat.mp3', 'cyber_ai_pulse.mp3', 'chill_education.mp3', 'acoustic_warm.mp3'].includes(raw.bgmMood)
    ? raw.bgmMood
    : 'hot_trend_beat.mp3';

  const id = String(raw.id || `tpl_scan_${Date.now()}_${idx}`).replace(/[^a-zA-Z0-9_-]/g, '_');
  const previewImg = PREVIEW_ASSETS.includes(raw.previewImg)
    ? raw.previewImg
    : PREVIEW_ASSETS[idx % PREVIEW_ASSETS.length];
  const srcName = String(raw.sourcePlatform || fallbackSource);
  const srcGroup = ['Envato Elements', 'Motion Array', 'Mixkit Templates', 'Canva Video Ads'].includes(srcName)
    ? 'pro'
    : 'social';

  return {
    id,
    category,
    sourceGroup: raw.sourceGroup || srcGroup,
    sourcePlatform: srcName,
    sourceUrl: String(raw.sourceUrl || 'https://www.capcut.com/explore/popular-templates'),
    title: String(raw.title || `Mẫu Trend AI #${idx + 1}`).trim().slice(0, 65),
    desc: String(raw.desc || 'Cấu hình dựng tự động đồng bộ từ kho xu hướng mới nhất.').trim().slice(0, 170),
    previewImg,
    pipInsetImg: directorMode === 'pip_expert' ? PREVIEW_ASSETS[(idx + 2) % PREVIEW_ASSETS.length] : undefined,
    pipLabel: directorMode === 'pip_expert' ? 'PiP PRO' : undefined,
    hotBadge: String(raw.hotBadge || '🆕 MỚI QUÉT').slice(0, 22),
    hotBadgeClass: srcGroup === 'pro' ? 'pro' : '',
    directorMode,
    logoEndCard: Boolean(raw.logoEndCard),
    calloutTop: String(raw.calloutTop || 'XU HƯỚNG MỚI').toUpperCase().slice(0, 28),
    calloutGold: String(raw.calloutGold || 'ĐỘT PHÁ VIEW').toUpperCase().slice(0, 28),
    gradient: 'linear-gradient(135deg, #0ea5e9 0%, #7c3aed 100%)',
    ratio,
    stylePreset: ratio === '16:9' ? 'cinematic_tech' : ratio === '1:1' ? 'product_review' : 'tiktok_viral',
    effectPreset,
    transitionStyle,
    secondaryTransition,
    videoEffect,
    titleAnim: ['pop_bounce', 'slide_up', 'fade_smooth'].includes(raw.titleAnim) ? raw.titleAnim : 'pop_bounce',
    stickerBadge: ['none', 'hot_trend', 'best_seller', 'new_drop', 'sale_deal', 'rec_dot'].includes(raw.stickerBadge)
      ? raw.stickerBadge
      : 'hot_trend',
    subTheme: effectPreset === 'warm' || effectPreset === 'commercial' ? 'tiktok_gold' : 'neon_cyan',
    bgmMood,
    hookText: String(raw.hookText || 'Điểm nhấn viral thu hút ngay 3 giây đầu').slice(0, 90),
    watermarkText: String(raw.watermarkText || '@NeuralCut.AI').slice(0, 24),
    speed: Math.min(1.12, Math.max(0.95, Number(raw.speed) || 1.0)),
    contrast: 1.1,
    saturation: 1.12,
    isNew: true,
    syncedAt: new Date().toISOString()
  };
}

async function generateGeminiTrendTemplates({ headlines, focusSource, topic, count = 6 }) {
  const apiKey = getGeminiApiKey();
  if (!apiKey) return [];
  try {
    const ai = new GoogleGenAI({ apiKey });
    const srcHint = focusSource && focusSource !== 'all'
      ? `Ưu tiên nguồn: ${focusSource}`
      : 'Tổng hợp đa dạng từ CapCut Explore, TikTok Creative Center, Instagram Reels, Envato Elements, Motion Array, Mixkit, Canva Video Ads';
    const topicHint = topic ? `Chủ đề người dùng yêu cầu: "${topic}".` : 'Đa dạng ngành nghề: quán ăn/bán miến, thời trang, công nghệ AI, bất động sản, spa, chốt đơn Shopee.';
    const signalText = headlines.length
      ? `Tín hiệu vừa quét trực tiếp từ web/trends: ${headlines.join(' | ')}.`
      : 'Áp dụng công thức edit thịnh hành 2026.';

    const prompt = [
      `Hãy thiết kế ${count} mẫu (Templates) dựng video chuyên nghiệp hoàn toàn mới để nạp vào Kho Mẫu NeuralCut AI Studio.`,
      srcHint,
      topicHint,
      signalText,
      'Mỗi mẫu phải dùng ĐÚNG giá trị hợp lệ của FFmpeg Engine:',
      `- ratio: "9:16" | "16:9" | "1:1"`,
      `- category: "short" | "tech" | "business"`,
      `- sourcePlatform: "CapCut Explore" | "TikTok Creative" | "Instagram Reels" | "Envato Elements" | "Motion Array" | "Mixkit Templates" | "Canva Video Ads"`,
      `- directorMode: "review_broll" | "pip_expert" | "montage_fast"`,
      `- transitionStyle & secondaryTransition trong [${VALID_TRANSITIONS.join(', ')}]`,
      `- videoEffect trong [${VALID_EFFECTS.join(', ')}]`,
      `- effectPreset trong [${VALID_COLORS.join(', ')}]`,
      `- bgmMood trong ["hot_trend_beat.mp3", "cyber_ai_pulse.mp3", "chill_education.mp3", "acoustic_warm.mp3"]`,
      `- previewImg chọn 1 trong [${PREVIEW_ASSETS.join(', ')}] khớp chủ đề mẫu nhất!`,
      'Viết title, desc, calloutTop, calloutGold, hookText bằng tiếng Việt hấp dẫn thực chiến.'
    ].join('\n');

    const schema = {
      type: 'object',
      properties: {
        templates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string' },
              desc: { type: 'string' },
              category: { type: 'string' },
              sourcePlatform: { type: 'string' },
              ratio: { type: 'string' },
              directorMode: { type: 'string' },
              transitionStyle: { type: 'string' },
              secondaryTransition: { type: 'string' },
              videoEffect: { type: 'string' },
              effectPreset: { type: 'string' },
              bgmMood: { type: 'string' },
              previewImg: { type: 'string' },
              calloutTop: { type: 'string' },
              calloutGold: { type: 'string' },
              hookText: { type: 'string' },
              watermarkText: { type: 'string' },
              logoEndCard: { type: 'boolean' }
            },
            required: ['title', 'desc', 'category', 'sourcePlatform', 'ratio', 'directorMode', 'transitionStyle', 'videoEffect', 'effectPreset', 'calloutTop', 'calloutGold', 'hookText']
          }
        }
      },
      required: ['templates']
    };

    const r = await Promise.race([
      ai.interactions.create({
        model: 'gemini-3.5-flash-lite',
        input: [{ type: 'text', text: prompt }],
        response_format: { type: 'text', mime_type: 'application/json', schema }
      }),
      new Promise((_, rej) => setTimeout(() => rej(new Error('GEMINI_TEMPLATE_SCAN_TIMEOUT')), 18000))
    ]);

    const txt = String((r && r.output_text) || '');
    const s = txt.indexOf('{');
    const e = txt.lastIndexOf('}');
    if (s >= 0 && e > s) {
      const parsed = JSON.parse(txt.slice(s, e + 1));
      if (Array.isArray(parsed.templates)) {
        return parsed.templates.slice(0, count).map((t, i) => sanitizeTemplateItem(t, i, t.sourcePlatform));
      }
    }
  } catch (_) {}
  return [];
}

/**
 * Runs a full Trend Scan across public feeds, AI synthesizer, and curated pro bank,
 * persisting newly discovered executable templates into data/templates_store.json.
 */
async function scanAndGrowTemplates({ dataDir, count = 6, focusSource = 'all', topic = '' }) {
  const store = loadTemplateStore(dataDir);
  const existingTitles = new Set(store.templates.map((t) => String(t.title || '').toLowerCase()));

  const { headlines, sourceLogs } = await harvestLivePublicSignals();
  let newlyAdded = await generateGeminiTrendTemplates({ headlines, focusSource, topic, count });

  // Fill remaining slots from curated multi-source expansion bank (and personalize by topic if requested)
  if (newlyAdded.length < count) {
    const cleanTopic = String(topic || '').trim();
    const candidates = CURATED_EXPANSION_BANK.filter((item) => {
      if (focusSource && focusSource !== 'all') {
        const sLower = item.sourcePlatform.toLowerCase();
        if (focusSource === 'social' && item.sourceGroup !== 'social') return false;
        if (focusSource === 'pro' && item.sourceGroup !== 'pro') return false;
        if (!['social', 'pro'].includes(focusSource) && !sLower.includes(focusSource.toLowerCase())) return false;
      }
      return true;
    });
    const pool = candidates.length > 0 ? candidates : CURATED_EXPANSION_BANK;

    for (let i = 0; i < pool.length && newlyAdded.length < count; i++) {
      const base = pool[i];
      if (!cleanTopic && existingTitles.has(base.title.toLowerCase())) continue;

      const customTitle = cleanTopic ? `${cleanTopic} • ${base.title}` : base.title;
      if (existingTitles.has(customTitle.toLowerCase())) continue;

      newlyAdded.push(
        sanitizeTemplateItem(
          {
            ...base,
            id: cleanTopic ? `tpl_topic_${Date.now()}_${i}` : base.id,
            title: customTitle,
            calloutTop: cleanTopic ? cleanTopic.toUpperCase() : base.calloutTop,
            hookText: cleanTopic ? `${cleanTopic}: ${base.hookText}` : base.hookText
          },
          i,
          base.sourcePlatform
        )
      );
    }
  }

  // If every curated item was already added, synthesize fresh variation from headlines or remix
  if (newlyAdded.length === 0) {
    const cleanTopic = String(topic || '').trim() || (headlines[0] ? headlines[0].replace(/^[^:]+:\s*/, '') : 'Viral Studio 2026');
    const remix = CURATED_EXPANSION_BANK[store.scanCount % CURATED_EXPANSION_BANK.length];
    newlyAdded.push(
      sanitizeTemplateItem(
        {
          ...remix,
          id: `tpl_live_${Date.now()}`,
          title: `${cleanTopic} (${remix.sourcePlatform})`,
          calloutTop: cleanTopic.toUpperCase().slice(0, 26),
          hookText: `${cleanTopic} — Bắt nhịp xu hướng mới nhất`
        },
        0,
        remix.sourcePlatform
      )
    );
  }

  // Deduplicate & prepend newly discovered templates
  const dedupedNew = [];
  for (const item of newlyAdded) {
    const key = item.title.toLowerCase();
    if (!existingTitles.has(key)) {
      existingTitles.add(key);
      dedupedNew.push(item);
    }
  }

  // Demote old isNew flags cleanly if keeping a tidy window
  const updatedOld = store.templates.map((t) => ({ ...t, isNew: false }));
  const merged = [...dedupedNew, ...updatedOld].slice(0, 60);

  const nextStore = {
    lastScanAt: new Date().toISOString(),
    scanCount: (store.scanCount || 0) + 1,
    sourceLogs,
    templates: merged
  };
  saveTemplateStore(dataDir, nextStore);

  return {
    addedCount: dedupedNew.length,
    totalCount: merged.length,
    lastScanAt: nextStore.lastScanAt,
    sourceLogs,
    addedTemplates: dedupedNew,
    templates: merged
  };
}

/**
 * Converts cloned TikTok Reference Video DNA directly into a permanent reusable template card.
 */
function addTemplateFromReferenceDna({ dataDir, dna = {}, refName = '' }) {
  const store = loadTemplateStore(dataDir);
  const title = dna.styleName
    ? `${dna.styleName} (${path.parse(refName || 'TikTok').name.slice(0, 18)})`
    : `TikTok Clone Style #${store.templates.length + 1}`;
  const item = sanitizeTemplateItem(
    {
      id: `tpl_dna_${Date.now()}`,
      category: 'short',
      sourceGroup: 'social',
      sourcePlatform: 'TikTok Clone DNA',
      sourceUrl: 'https://www.tiktok.com/',
      title,
      desc: dna.summary || 'Mẫu học trực tiếp từ video tham chiếu TikTok của bạn.',
      previewImg: '/assets/tpl_pip_expert.jpg',
      hotBadge: '🧬 TỪ VIDEO MẪU',
      directorMode: dna.directorMode || 'montage_fast',
      transitionStyle: dna.transitionStyle || 'whip_pan',
      secondaryTransition: dna.secondaryTransition || 'zoom',
      videoEffect: dna.videoEffect || 'sharpen',
      effectPreset: dna.effectPreset || 'commercial',
      titleAnim: dna.titleAnim || 'pop_bounce',
      stickerBadge: dna.stickerBadge || 'hot_trend',
      logoEndCard: Boolean(dna.logoEndCard),
      calloutTop: 'SAO CHÉP PHONG CÁCH',
      calloutGold: 'CHUẨN VIDEO TRIỆU VIEW',
      hookText: dna.summary ? dna.summary.slice(0, 75) : 'Công thức dựng nhân bản từ video mẫu'
    },
    0,
    'TikTok Clone DNA'
  );

  const merged = [item, ...store.templates].slice(0, 60);
  const nextStore = {
    ...store,
    lastScanAt: new Date().toISOString(),
    templates: merged
  };
  saveTemplateStore(dataDir, nextStore);
  return { template: item, templates: merged };
}

module.exports = {
  TREND_SOURCES,
  loadTemplateStore,
  scanAndGrowTemplates,
  addTemplateFromReferenceDna
};
