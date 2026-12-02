const { PERMANENT_REDIRECTS } = require('./lib/seo-redirects')

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async redirects() {
    // Edge/document 308s for crawlers and bookmarks. App Router pages mirror these
    // via permanentRedirect for client-side navigations (next.config does not run then).
    return PERMANENT_REDIRECTS.map((row) => ({ ...row, permanent: true }))
  },
  async headers() {
    // Without application/wasm, hosts often serve .wasm as octet-stream → browser downloads
    // the file instead of feeding instantiateStreaming(); Stellarium stays black.
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
        ],
      },
      // Atlas embeds /stellarium/engine.html in an iframe; DENY above blocks the sky viewer.
      // Last matching rule wins for duplicate keys (Next.js merges headers).
      {
        source: '/stellarium/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" },
        ],
      },
      {
        source: '/stellarium/js/stellarium-web-engine.wasm',
        headers: [{ key: 'Content-Type', value: 'application/wasm' }],
      },
    ]
  },
  images: {
    domains: ['localhost'],
  },
  // Next 14.2 only applies tracing includes from experimental (top-level is ignored).
  experimental: {
    outputFileTracingIncludes: {
      '/*': [
        './Classic DSO Imaging Sequence.json',
        './Classic DSO Imaging Sequence Multi Filter.json',
        './Variable Star Sequence.json',
        './End Night Session.json',
        './EStop.json',
        './Variables/index.csv',
        './Variables/index.cygnus.csv',
        './Exoplanets/index.csv',
        './Exoplanets/index.cygnus.csv',
      ],
      '/api/imaging/variable-stars': ['./Variables/index.csv', './Variables/index.cygnus.csv'],
      '/api/imaging/variable-star-lookup': ['./Variables/index.csv', './Variables/index.cygnus.csv'],
      '/api/imaging/exoplanets': ['./Exoplanets/index.csv', './Exoplanets/index.cygnus.csv'],
    },
  },
}

module.exports = nextConfig

