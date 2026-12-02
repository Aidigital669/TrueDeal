// @ts-check
import { appRoot } from "@prisma/composer";
import trueDealService from "./service.mjs";

export default appRoot("truedeal", ({ provision }) => {
  provision(trueDealService, { id: "truedeal" });
});
