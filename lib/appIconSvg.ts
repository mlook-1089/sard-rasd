// أيقونة المنصة: مصحف مفتوح ذهبي ونجمة على كحلي. full=true يملأ المربع (للأيقونات المقصوصة بالجوال).
export function appIconSvg(full = false): string {
  const bg = full
    ? '<rect width="512" height="512" fill="#0B3B5C"/>'
    : '<rect width="512" height="512" rx="116" fill="#0B3B5C"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${bg}
<g transform="translate(256 262) scale(${full ? 0.78 : 1}) translate(-256 -262)">
<path d="M92 196c56-22 112-16 156 14v176c-44-28-100-34-156-14z" fill="#E2B84A"/>
<path d="M420 196c-56-22-112-16-156 14v176c44-28 100-34 156-14z" fill="#C99A2E"/>
<path d="M256 74l13 22 25-6-6 25 22 13-22 13 6 25-25-6-13 22-13-22-25 6 6-25-22-13 22-13-6-25 25 6z" fill="#F4EFE3"/>
</g></svg>`;
}
