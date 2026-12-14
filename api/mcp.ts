import { mcp } from "../server/mcp.ts";
import { productionStore } from "../server/store.ts";
export default {
  fetch(request: Request) {
    return mcp(
      request,
      process.env.VERCEL_ENV === "production" ? process.env.KOLEK_ORIGIN : undefined,
      productionStore,
      process.env.KOLEK_ENROLLMENT,
    );
  },
};
