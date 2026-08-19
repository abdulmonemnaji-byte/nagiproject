import { dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  {
    // next-env.d.ts يولّده Next.js في كل بناء ويستخدم مراجع ثلاثية الشرطة.
    // تدقيقه بلا معنى: أي إصلاح فيه يُمحى مع البناء القادم.
    ignores: [".next/**", "node_modules/**", ".data/**", "next-env.d.ts"],
  },
];

export default config;
