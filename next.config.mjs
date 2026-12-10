/** @type {import('next').NextConfig} */
const nextConfig = {
  devIndicators: false,
  // Para tener una segunda copia en local (sandbox) a la vez que la normal.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
};

export default nextConfig;
