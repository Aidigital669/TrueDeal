// @ts-check
import { appRoot } from "@prisma/composer";
import { postgres } from "@prisma/composer-prisma-cloud/orm";
import { truedealData } from "./src/prisma/data.mjs";
import trueDealService from "./service.mjs";

export default appRoot("truedeal", ({ provision }) => {
  const db = provision(
    postgres({
      name: "database",
      contract: truedealData,
      config: "./prisma.config.ts",
    })
  );

  provision(trueDealService, {
    id: "truedeal",
    deps: { db },
  });
});
