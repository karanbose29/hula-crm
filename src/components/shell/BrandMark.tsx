import Image from "next/image";
import type React from "react";
import { STRINGS } from "@/constants/strings";

const WORDMARK_WIDTH = 300;
const WORDMARK_HEIGHT = 92;

export function BrandMark(): React.ReactNode {
  return (
    <Image
      src={STRINGS.app.logo}
      alt={STRINGS.app.name}
      width={WORDMARK_WIDTH}
      height={WORDMARK_HEIGHT}
      priority
      unoptimized
      className="h-6 w-auto"
    />
  );
}
