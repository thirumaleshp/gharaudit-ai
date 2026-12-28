import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        forest: {
          DEFAULT: "#143A2E",
          dark: "#0E2B22",
          light: "#1E5242",
        },
        canvas: "#F7F7F4",
        borderSubtle: "#E2E5DF",
      },
    },
  },
  plugins: [],
};

export default config;
