/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ["@otak/ui", "@otak/supabase"],
  // Сторінку «Мій профіль» прибрано — старі закладки ведуть на альбом.
  async redirects() {
    return [{ source: "/profile", destination: "/album", permanent: false }];
  },
  images: {
    // Прев'ю фото роздаються через Supabase Storage (signed URLs).
    remotePatterns: [
      { protocol: "https", hostname: "*.supabase.co", pathname: "/storage/v1/object/**" },
    ],
  },
};
module.exports = nextConfig;
