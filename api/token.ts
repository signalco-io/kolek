import { token } from "../server/oauth.ts";
import { productionStore } from "../server/store.ts";

export default {
  fetch(request: Request) {
    return token(
      request,
      process.env.VERCEL_ENV === "production" ? process.env.KOLEK_ORIGIN : undefined,
      productionStore,
    );
  },
};
