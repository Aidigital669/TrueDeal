// @ts-check
import nextjs from "@prisma/composer/nextjs";
import { compute } from "@prisma/composer-prisma-cloud";
import { postgres } from "@prisma/composer-prisma-cloud/orm";
import { truedealData } from "./src/prisma/data.mjs";

export default compute({
  name: "true-deal",
  deps: { db: postgres(truedealData) },
  build: nextjs({ module: import.meta.url, appDir: "." }),
});
