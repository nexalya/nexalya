import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        // Geist: cara de trabajo del panel. Urbanist: titulares de la
        // landing (geométrica, en la línea de Nexa, la fuente de la marca).
        sans: ["var(--font-geist)", "ui-sans-serif", "system-ui", "sans-serif"],
        display: ["var(--font-urbanist)", "var(--font-geist)", "ui-sans-serif", "sans-serif"],
      },
      boxShadow: {
        sheet: "0 1px 2px rgba(10, 28, 27, 0.05), 0 10px 30px -14px rgba(10, 28, 27, 0.16)",
        pill: "0 1px 2px rgba(10, 28, 27, 0.06), 0 4px 12px -6px rgba(10, 28, 27, 0.18)",
      },
      borderRadius: {
        sheet: "20px",
      },
      colors: {
        // Gris del panel, teñido de petróleo (no gris neutro).
        canvas: { DEFAULT: "#ECEFEE", deep: "#E2E6E5", line: "#D9DFDD" },
        ink: { DEFAULT: "#0E1A19", 2: "#465453", 3: "#7A8786" },
        // Paleta oficial de Nexalya: verde de acento (#00DD6E) y petróleo
        // oscuro (#004042), tomados del logo. "brand" es el petróleo (se usa
        // en botones, enlaces, focus rings y bordes activos en toda la app;
        // brand-600 es el color exacto del logo). "accent" es el verde, para
        // detalles puntuales.
        brand: {
          50: "#f5f7f7",
          100: "#e8eeee",
          200: "#c7d5d5",
          300: "#94afb0",
          400: "#578182",
          500: "#245b5c",
          600: "#004042",
          700: "#003436",
          800: "#002a2c",
          900: "#002122",
        },
        accent: {
          50: "#e6fdf1",
          100: "#c0fadd",
          200: "#80f4bb",
          300: "#40ee99",
          400: "#12e57e",
          500: "#00dd6e",
          600: "#00b45a",
          700: "#008c46",
          800: "#006533",
          900: "#004321",
        },
      },
    },
  },
  plugins: [],
};

export default config;
