import { TokenBNB, TokenBTC, TokenDOGE, TokenETH, TokenHYPE, TokenPYTH, TokenXRP } from "@web3icons/react";
import { clsx } from "clsx";
import type { ComponentType } from "react";
import { siTesla } from "simple-icons";

/**
 * An asset's logo as a rounded tile, so a list of markets is identifiable at a glance.
 * Crypto: the token icons from web3icons ("background" variant: the brand colour with the mark
 * in white), except Solana, which uses its official gradient mark on black. Tesla: Simple Icons,
 * on Tesla red. QQQ has no logo in either set (its brand is Invesco's wordmark), so it gets a
 * plain navy tile with its ticker. Unknown symbols fall back to the ticker on a neutral tile.
 */

type TokenIcon = ComponentType<{ variant?: "branded" | "mono" | "background"; size?: number | string; className?: string }>;

const TOKENS: Record<string, TokenIcon> = {
  BTC: TokenBTC,
  ETH: TokenETH,
  BNB: TokenBNB,
  XRP: TokenXRP,
  DOGE: TokenDOGE,
  HYPE: TokenHYPE,
  PYTH: TokenPYTH,
};

export function AssetIcon({ symbol, size = 40, className }: { symbol: string; size?: number; className?: string }) {
  // A faint hairline keeps dark tiles (Solana, Ethereum) from melting into the dark page.
  const box = clsx("grid shrink-0 place-items-center overflow-hidden rounded-xl ring-1 ring-white/12", className);
  const style = { width: size, height: size };

  // Solana: the official mark (from solana.com's own logo SVG) in its purple-to-green gradient,
  // on black. The icon set's version (white on teal) isn't how Solana presents itself.
  if (symbol === "SOL") {
    return (
      <span className={box} style={{ ...style, background: "#000" }} aria-hidden>
        <svg viewBox="0 0 25.2 22.2" width={size * 0.56} height={size * 0.5}>
          <defs>
            <linearGradient id="sol-mark" x1="2.494" x2="22.809" y1="22.671" y2="-0.233" gradientUnits="userSpaceOnUse">
              <stop offset="0.08" stopColor="#9945FF" />
              <stop offset="0.3" stopColor="#8752F3" />
              <stop offset="0.5" stopColor="#5497D5" />
              <stop offset="0.6" stopColor="#43B4CA" />
              <stop offset="0.72" stopColor="#28E0B9" />
              <stop offset="0.97" stopColor="#19FB9B" />
            </linearGradient>
          </defs>
          <path
            fill="url(#sol-mark)"
            d="m25.033 17.458-4.087 4.382a.95.95 0 0 1-.692.302H.879a.476.476 0 0 1-.348-.798l4.082-4.382a.95.95 0 0 1 .692-.302H24.68a.473.473 0 0 1 .353.798m-4.087-8.827a.96.96 0 0 0-.692-.302H.879a.475.475 0 0 0-.348.798l4.082 4.385a.96.96 0 0 0 .692.302H24.68a.476.476 0 0 0 .346-.798zM.879 5.483h19.375a.95.95 0 0 0 .692-.302L25.033.798a.475.475 0 0 0-.09-.724A.47.47 0 0 0 24.68 0H5.305a.95.95 0 0 0-.692.302L.531 4.685a.475.475 0 0 0 .348.798"
          />
        </svg>
      </span>
    );
  }

  const Token = TOKENS[symbol];
  if (Token) {
    return (
      <span className={box} style={style} aria-hidden>
        <Token variant="background" size={size} />
      </span>
    );
  }
  if (symbol === "TSLA") {
    return (
      <span className={box} style={{ ...style, background: `#${siTesla.hex}` }} aria-hidden>
        <svg viewBox="0 0 24 24" width={size * 0.55} height={size * 0.55} fill="#fff">
          <path d={siTesla.path} />
        </svg>
      </span>
    );
  }
  return (
    <span
      className={clsx(box, symbol === "QQQ" ? "bg-[#1b2a6b] text-white" : "bg-raised text-ink")}
      style={{ ...style, fontSize: size * 0.27 }}
      aria-hidden
    >
      <span className="font-semibold tracking-[-0.02em]">{symbol}</span>
    </span>
  );
}
