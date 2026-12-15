export const hostedOrigin = "https://kolek-seven.vercel.app";
export const siteOrigin = new URL(process.env.KOLEK_SITE_ORIGIN || hostedOrigin).origin;

export const policies = {
  legal: {
    path: "/legal/",
    title: "Legal notice",
    description:
      "Who runs Kolek, how to get help, request deletion or report a security issue, and where to find the source code.",
  },
  privacy: {
    path: "/legal/privacy-policy/",
    title: "Privacy policy",
    description:
      "How Kolek handles passkeys, private workspaces, backups, agent access and feedback, and how to exercise your privacy rights.",
  },
  cookies: {
    path: "/legal/cookie-policy/",
    title: "Cookie policy",
    description:
      "What Kolek stores in your browser, how long the sign-in cookie lasts and how to clear preferences and review data.",
  },
  terms: {
    path: "/legal/terms-of-service/",
    title: "Terms of service",
    description:
      "Terms for using the hosted Kolek inventory, managing access, backing up projects and closing your account.",
  },
  use: {
    path: "/legal/acceptable-use-policy/",
    title: "Acceptable use policy",
    description:
      "Rules for storing project information, connecting agents and reporting misuse of the hosted Kolek service.",
  },
  processing: {
    path: "/legal/data-processing-agreement/",
    title: "Data processing agreement",
    description:
      "Processing instructions, security measures and provider terms for organisations using Kolek to store personal data on their behalf.",
  },
};
