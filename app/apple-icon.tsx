import { ImageResponse } from 'next/og';
import { appIconSvg } from '@/lib/appIconSvg';

export const runtime = 'edge';
export const size = { width: 180, height: 180 };
export const contentType = 'image/png';

export default function AppleIcon() {
  const src = `data:image/svg+xml;utf8,${encodeURIComponent(appIconSvg(true))}`;
  // eslint-disable-next-line @next/next/no-img-element
  return new ImageResponse(<img src={src} width={180} height={180} alt="" />, size);
}
