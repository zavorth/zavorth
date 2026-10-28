import createNextIntlPlugin from "next-intl/plugin";
import path from "node:path";

const withNextIntl = createNextIntlPlugin("./i18n/request.ts");

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  turbopack: {
    root: path.resolve(process.cwd(), "../.."),
  },
  experimental: {
    externalDir: true,
  },
  webpack(config) {
    config.externals = [...(config.externals || []), { keytar: 'commonjs keytar', 'zlib-sync': 'commonjs zlib-sync' }];
    config.resolve.modules = [
      path.resolve(process.cwd(), '../../node_modules'),
      ...(config.resolve.modules || ['node_modules']),
    ];
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias || {}),
      '.js': ['.ts', '.tsx', '.js'],
    };
    return config;
  },
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  async redirects() {
    return [
      {
        source: '/zavorthControl',
        destination: '/control',
        permanent: true,
      },
      {
        source: '/zavorthControl/:path*',
        destination: '/control/:path*',
        permanent: true,
      },
    ];
  },
};

export default withNextIntl(nextConfig);
