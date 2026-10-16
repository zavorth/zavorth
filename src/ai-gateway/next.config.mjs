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
  webpack(config, options) {
    config.externals = [...(config.externals || []), { keytar: 'commonjs keytar', 'zlib-sync': 'commonjs zlib-sync' }];
    config.resolve.extensionAlias = {
      ...(config.resolve.extensionAlias || {}),
      '.js': ['.ts', '.tsx', '.js'],
    };
    // L9: legacy server modules (logger -> logEnv -> zavorthYaml) leak
    // `node:` scheme imports into the client bundle. Rewrite the scheme to a
    // bare specifier (webpack cannot resolve `node:` schemes in browser
    // chunks) and alias the bare names to browser-safe shims; the server
    // build keeps the real Node builtins.
    if (!options.isServer) {
      const webpackLib = options.webpack;
      const nodeShims = path.resolve(process.cwd(), 'lib/client-node-shims.ts');
      if (webpackLib) {
        config.plugins.push(
          new webpackLib.NormalModuleReplacementPlugin(/^node:/, (resource) => {
            resource.request = resource.request.replace(/^node:/, '');
          }),
        );
      }
      config.resolve.alias = {
        ...(config.resolve.alias || {}),
        fs: nodeShims,
        path: nodeShims,
        crypto: nodeShims,
        'node:fs': nodeShims,
        'node:path': nodeShims,
        'node:crypto': nodeShims,
      };
    }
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
