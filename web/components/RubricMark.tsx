import Image from "next/image";

export function RubricMark({ size = 32 }: { size?: number }) {
  return <Image src="/rubric-mark.png" alt="" width={size} height={size} unoptimized />;
}
