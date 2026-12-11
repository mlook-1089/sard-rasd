import type { MetadataRoute } from 'next';

// «أضف للشاشة الرئيسية / ثبّت التطبيق»: الاسم والأيقونة واللون
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'منصة رصد — برنامج السرد',
    short_name: 'رصد السرد',
    description: 'منصة تتبع إنجاز طلاب تحفيظ القرآن الكريم',
    start_url: '/',
    // مثبّت على الشاشة الرئيسية: ملء الشاشة بدون أشرطة (وإن ما دعمه الجهاز: بدون شريط المتصفح)
    display: 'fullscreen',
    display_override: ['fullscreen', 'standalone'],
    dir: 'rtl',
    lang: 'ar',
    background_color: '#0B3B5C',
    theme_color: '#0B3B5C',
    icons: [
      { src: '/app-icon/192', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: '/app-icon/512', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: '/app-icon/maskable', sizes: '512x512', type: 'image/png', purpose: 'maskable' }
    ]
  };
}
