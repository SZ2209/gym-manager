import Image from "next/image";

export function StudioLogo({ className }: { className: string }) {
  return (
    <span className={`block ${className}`}>
      <Image src="/fit-studio-dv.webp" width={512} height={520} alt="Fit Studio DV"
        unoptimized className="h-auto w-full dark:hidden" />
      <Image src="/fit-studio-dv-dark.webp" width={512} height={520} alt="Fit Studio DV"
        unoptimized className="hidden h-auto w-full dark:block" />
    </span>
  );
}
