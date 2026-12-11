/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // Files read from disk at request time
    outputFileTracingIncludes: {
      '/api/reports/committee-sheets': ['./templates/committee-sheets.docx'],
      // The student portal resolves each mistake's word using the same mushaf
      // page JSON that the client draws from.
      '/student': ['./public/data/mushaf/**']
    }
  }
};
module.exports = nextConfig;
