/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,ts,jsx,tsx}"],
  theme: {
    extend: {
      // the real values are in src/index.css
      colors: Object.fromEntries(
        [
          "table",
          "deep",
          "raised",
          "line",
          "ink",
          "muted",
          "brass",
          "feather",
          "yes",
          "maybe",
          "no",
          "tint",
          "field",
        ].map((name) => [name, `var(--${name})`]),
      ),
      fontFamily: { display: "var(--display)" },
    },
  },
  plugins: [],
};
