import { ACTION_HEADERS } from "@/lib/chain/actions";

/**
 * Solana Actions discovery: Blink clients map a page URL on this site to its action API.
 * https://<site>/m/<market> unfurls as that market's Blink.
 */
const RULES = {
  rules: [
    { pathPattern: "/m/*", apiPath: "/api/actions/m/*" },
    { pathPattern: "/api/actions/**", apiPath: "/api/actions/**" },
  ],
};

export const GET = () => new Response(JSON.stringify(RULES), { headers: ACTION_HEADERS });
export const OPTIONS = GET;
