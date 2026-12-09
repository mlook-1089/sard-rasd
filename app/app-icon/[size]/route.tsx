import { ImageResponse } from 'next/og';
import { appIconSvg } from '@/lib/appIconSvg';

export const runtime = 'edge';

// /app-icon/192 و /app-icon/512 و /app-icon/maskable — PNG لتطبيق الجوال
export async function GET(_req: Request, { params }: { params: { size: string } }) {
  const maskable = params.size === 'maskable';
  const size = maskable ? 512 : Math.min(1024, Math.max(16, Number(params.size) || 192));
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(appIconSvg(maskable))}`;
  return new ImageResponse(
    // eslint-disable-next-line @next/next/no-img-element
    (<img src={src} width={size} height={size} alt="" />),
    { width: size, height: size, headers: { 'cache-control': 'public, max-age=86400' } }
  );
}
