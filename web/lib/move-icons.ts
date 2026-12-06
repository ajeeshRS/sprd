import { ChevronsLeftRight, ChevronsRightLeft, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";
import type { MoveKind } from "./moves";

/**
 * One icon per one-tap trade, used everywhere a move appears: Higher and Lower move the
 * curve's centre; Calm pulls it in (narrower), Wild pushes it out (wider).
 */
export const MOVE_ICONS: Record<MoveKind, LucideIcon> = {
  higher: TrendingUp,
  lower: TrendingDown,
  calm: ChevronsRightLeft,
  wild: ChevronsLeftRight,
};
