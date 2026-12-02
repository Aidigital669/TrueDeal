// @ts-check
import { dataContract } from "@prisma/composer-prisma-cloud/orm";
import contractJson from "./contract.json" with { type: "json" };

export const truedealData = dataContract(contractJson);
