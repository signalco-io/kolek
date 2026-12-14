import { cloud } from "../server/cloud.ts";
import { productionStore } from "../server/store.ts";

export default {
  fetch(request: Request) {
    const production = process.env.VERCEL_ENV === "production";
    return cloud(
      request,
      production ? process.env.KOLEK_ORIGIN : undefined,
      productionStore,
      process.env.KOLEK_ENROLLMENT === "enabled",
    );
  },
};
