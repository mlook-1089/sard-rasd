import { NextResponse } from 'next/server';
import { getHonorData } from '@/lib/honorData';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;
export const fetchCache = 'force-no-store';

function noStore(json: any) {
  return new NextResponse(JSON.stringify(json), {
    status: 200,
    headers: {
      'content-type': 'application/json',
      'cache-control': 'no-store, no-cache, must-revalidate, proxy-revalidate',
      pragma: 'no-cache',
      expires: '0'
    }
  });
}

export async function GET() {
  return noStore(await getHonorData());
}
