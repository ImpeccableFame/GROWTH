import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "GROWTH — Personal Development",
    short_name: "GROWTH",
    description: "Your personal growth management space.",
    start_url: "/dashboard",
    display: "standalone",
    background_color: "#f2f1f5",
    theme_color: "#24252a",
    icons: [
      { src: "/icon", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
  };
}
