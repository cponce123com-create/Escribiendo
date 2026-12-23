import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/$", "/_next/static/", "/images/studio/", "/icon.png", "/favicon.ico"],
        disallow: "/",
      },
    ],
  };
}
