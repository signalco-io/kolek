import { createHash, randomBytes } from "node:crypto";

if (!process.stdout.isTTY) throw new Error("Run in a private terminal without output redirection.");
const invite = randomBytes(24).toString("base64url");
const expires = Date.now() + 24 * 60 * 60 * 1000;
const hash = createHash("sha256").update(invite).digest("hex");
console.log("Production KOLEK_ENROLLMENT setting", `${expires}.${hash}`);
console.log("Single-use invitation code", invite);
console.log("Expires", new Date(expires).toISOString());
