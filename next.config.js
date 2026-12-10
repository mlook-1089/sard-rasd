/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    // the Word template is read from disk at request time
    outputFileTracingIncludes: {
      '/api/reports/committee-sheets': ['./templates/committee-sheets.docx']
    }
  }
};
module.exports = nextConfig;
